"""Meta publisher — Week 3, Step 4.

Facebook Page + Instagram publishing via Graph API (version pinned by META_GRAPH_VERSION).
Every function writes an audit_log row on success and on failure.
Does NOT catch exceptions silently — let them bubble (caller handles state).
"""
import asyncio
import json
import logging
from datetime import datetime, timezone
from typing import Optional

import httpx

from audit import write_audit
from config import settings
from db.accounts import Account

logger = logging.getLogger("worker.meta")

GRAPH_API = f"https://graph.facebook.com/{settings.META_GRAPH_VERSION}"


async def _get_page_token(account: Account) -> str:
    """Get the Facebook Page access token from config or credentials.

    A System User (or regular User) token that manages a Page is NOT
    itself a valid token for posting to /{page-id}/photos — Graph API
    needs the derived PAGE-scoped token for that specific page. Confirmed
    live: pasting a System User's own token into META_PAGE_TOKEN made
    every publish attempt fail with a 403 "(#200) The permission(s)
    publish_actions are not available. It has been deprecated." — a
    known, common Graph API trap (Meta's own dev forum has multiple open
    threads about exactly this token-type confusion). Auto-derive the
    real page token via GET /{page-id}?fields=access_token so this can't
    recur regardless of which token type ends up configured; if that
    derivation call itself fails (e.g. the configured token is already
    page-scoped, which doesn't support this same derivation), fall back
    to using the configured token as-is rather than hard-failing.
    """
    raw_token = account.access_token
    if not raw_token:
        raise ValueError("No Facebook token for this brand. Connect the account first.")

    page_id = account.external_id if account.platform == "facebook" else account.meta.get("page_id", "")
    if account.from_env:
        page_id = settings.META_PAGE_ID
    if not page_id:
        # Can't derive a page-scoped token without knowing which page —
        # use the configured token as-is (existing behavior).
        return raw_token

    try:
        async with httpx.AsyncClient() as client:
            resp = await client.get(
                f"{GRAPH_API}/{page_id}",
                params={"fields": "access_token", "access_token": raw_token},
                timeout=15.0,
            )
            resp.raise_for_status()
            derived = resp.json().get("access_token")
            return derived or raw_token
    except Exception as e:
        logger.warning(
            "Could not derive a page-scoped token from the configured META_PAGE_TOKEN "
            "(may already be page-scoped) — using it as-is: %s", e,
        )
        return raw_token


async def _write_audit(actor: str, action: str, subject_id: str, payload: dict):
    """Write an audit_log row."""
    await write_audit(actor, action, subject_id, payload)


async def post_image(page_id: str, image_url: str, caption: str, alt_text: str | None = None, *, account: Account) -> str:
    """Post an image to a Facebook Page.

    Args:
        page_id: Facebook Page ID
        image_url: Public URL of the image (R2 public URL)
        caption: Post caption text
        alt_text: Accessible image description (Graph API's `alt_text_custom`
            field on /photos) — indexed for accessibility and discoverability.
            Optional; omitted from the request entirely if not given, never
            defaulted to a generic placeholder.

    Returns:
        The Facebook post ID (external_id)

    Raises:
        httpx.HTTPStatusError: If the API call fails
    """
    token = await _get_page_token(account)

    try:
        async with httpx.AsyncClient() as client:
            # A single POST to /{page-id}/photos with url+caption and no
            # `published` param already publishes the photo immediately
            # (Meta's Page Photos API defaults `published` to true) — this
            # is NOT the same two-step container-then-publish model
            # Instagram uses. There used to be a second "publish the
            # container" POST here, redundant at best and actively harmful
            # in practice: confirmed live, that second call sometimes
            # returned 400 for a photo that was already live from this
            # first call, which made this whole function raise — so
            # publish_due.py marked a post that had ALREADY published
            # successfully as `failed`. Two serious downstream effects:
            # the daily cap check (which only counts state='published')
            # never engaged since posts never reached that state, and a
            # human re-approving one of those "failed" posts later would
            # have posted a live duplicate. 33 real posts went out in
            # ~6 minutes before this was caught.
            payload = {
                "url": image_url,
                "caption": caption,
                "access_token": token,
            }
            if alt_text:
                payload["alt_text_custom"] = alt_text
            response = await client.post(
                f"{GRAPH_API}/{page_id}/photos",
                data=payload,
                timeout=60.0,
            )
            response.raise_for_status()
            response_data = response.json()
            post_id = response_data.get("id")

            if not post_id:
                raise RuntimeError(f"No photo ID returned: {response_data}")

            # Write audit log
            await _write_audit(
                actor="meta_publisher",
                action="post_image_success",
                subject_id=post_id,
                payload={
                    "page_id": page_id,
                    "image_url": image_url,
                    "caption_length": len(caption),
                    "platform": "facebook",
                },
            )
            
            logger.info("Posted image to Facebook page %s: %s", page_id, post_id)
            return post_id
    
    except Exception as e:
        # Write audit log on failure
        await _write_audit(
            actor="meta_publisher",
            action="post_image_failed",
            subject_id=page_id,
            payload={
                "page_id": page_id,
                "image_url": image_url,
                "error": str(e),
                "platform": "facebook",
            },
        )
        raise


async def post_reel(page_id: str, video_url: str, caption: str, *, account: Account) -> str:
    """Post a reel/video to a Facebook Page.

    Facebook Page Reels use the dedicated /{page-id}/video_reels edge (start ->
    upload -> finish), not the generic /{page-id}/videos endpoint — that endpoint
    accepts the upload but the result lands as a regular video, not a Reel.

    Args:
        page_id: Facebook Page ID
        video_url: Public URL of the video (R2 public URL)
        caption: Post caption text

    Returns:
        The Facebook video ID (external_id)

    Raises:
        httpx.HTTPStatusError: If the API call fails
    """
    token = await _get_page_token(account)

    try:
        async with httpx.AsyncClient() as client:
            # Step 1: Start the upload session — returns a video_id + upload_url
            start_response = await client.post(
                f"{GRAPH_API}/{page_id}/video_reels",
                json={
                    "upload_phase": "start",
                    "access_token": token,
                },
                timeout=60.0,
            )
            start_response.raise_for_status()
            start_data = start_response.json()
            video_id = start_data.get("video_id")
            upload_url = start_data.get("upload_url")

            if not video_id or not upload_url:
                raise ValueError(f"No video_id/upload_url returned: {start_data}")

            # Step 2: Upload the video. The upload_url host is rupload.facebook.com,
            # not graph.facebook.com. Pointing it at our public R2 URL via the
            # file_url header lets Meta's servers pull the bytes directly instead
            # of us downloading and re-uploading them.
            upload_response = await client.post(
                upload_url,
                headers={
                    "Authorization": f"OAuth {token}",
                    "file_url": video_url,
                },
                timeout=300.0,  # 5 minutes for large videos
            )
            upload_response.raise_for_status()

            # Step 3: Finish the session — publishes the Reel with caption
            finish_response = await client.post(
                f"{GRAPH_API}/{page_id}/video_reels",
                json={
                    "upload_phase": "finish",
                    "video_id": video_id,
                    "video_state": "PUBLISHED",
                    "description": caption,
                    "access_token": token,
                },
                timeout=60.0,
            )
            finish_response.raise_for_status()
            
            # Write audit log
            await _write_audit(
                actor="meta_publisher",
                action="post_reel_success",
                subject_id=video_id,
                payload={
                    "page_id": page_id,
                    "video_url": video_url,
                    "caption_length": len(caption),
                    "platform": "facebook",
                },
            )
            
            logger.info("Posted reel to Facebook page %s: %s", page_id, video_id)
            return video_id
    
    except Exception as e:
        # Write audit log on failure
        await _write_audit(
            actor="meta_publisher",
            action="post_reel_failed",
            subject_id=page_id,
            payload={
                "page_id": page_id,
                "video_url": video_url,
                "error": str(e),
                "platform": "facebook",
            },
        )
        raise


async def post_ig_image(ig_user_id: str, image_url: str, caption: str, alt_text: str | None = None, *, account: Account) -> str:
    """Post an image to Instagram.

    Instagram image publishing requires a two-step flow:
    1. Create a container (POST /{ig-user-id}/media)
    2. Publish the container (POST /{ig-user-id}/media_publish)

    Args:
        ig_user_id: Instagram Business Account ID
        image_url: Public URL of the image (R2 public URL)
        caption: Post caption text
        alt_text: Accessible image description (`alt_text` field, image
            posts only — Instagram does not support it on Reels/Stories,
            per Meta's Content Publishing docs). Optional; omitted from the
            request entirely if not given.

    Returns:
        The Instagram media ID (external_id)

    Raises:
        httpx.HTTPStatusError: If the API call fails
    """
    token = await _get_page_token(account)

    try:
        async with httpx.AsyncClient() as client:
            # Step 1: Create the container
            container_data_payload = {
                "image_url": image_url,
                "caption": caption,
                "access_token": token,
            }
            if alt_text:
                container_data_payload["alt_text"] = alt_text
            container_response = await client.post(
                f"{GRAPH_API}/{ig_user_id}/media",
                data=container_data_payload,
                timeout=60.0,
            )
            container_response.raise_for_status()
            container_data = container_response.json()
            container_id = container_data.get("id")
            
            if not container_id:
                raise ValueError(f"No container ID returned: {container_data}")
            
            # Step 2: Wait for container to be ready (poll status)
            max_retries = 30
            for i in range(max_retries):
                status_response = await client.get(
                    f"{GRAPH_API}/{container_id}",
                    params={
                        "fields": "status_code",
                        "access_token": token,
                    },
                    timeout=30.0,
                )
                status_response.raise_for_status()
                status_data = status_response.json()
                
                if status_data.get("status_code") == "FINISHED":
                    break
                elif status_data.get("status_code") == "ERROR":
                    raise ValueError(f"Container processing failed: {status_data}")
                
                # Wait before next poll
                import asyncio
                await asyncio.sleep(2)
            else:
                raise ValueError(f"Container not ready after {max_retries} retries")
            
            # Step 3: Publish the container
            publish_response = await client.post(
                f"{GRAPH_API}/{ig_user_id}/media_publish",
                data={
                    "creation_id": container_id,
                    "access_token": token,
                },
                timeout=60.0,
            )
            publish_response.raise_for_status()
            publish_data = publish_response.json()
            
            post_id = publish_data.get("id", container_id)
            
            # Write audit log
            await _write_audit(
                actor="meta_publisher",
                action="post_ig_image_success",
                subject_id=post_id,
                payload={
                    "ig_user_id": ig_user_id,
                    "image_url": image_url,
                    "caption_length": len(caption),
                    "platform": "instagram",
                },
            )
            
            logger.info("Posted image to Instagram %s: %s", ig_user_id, post_id)
            return post_id
    
    except Exception as e:
        # Write audit log on failure
        await _write_audit(
            actor="meta_publisher",
            action="post_ig_image_failed",
            subject_id=ig_user_id,
            payload={
                "ig_user_id": ig_user_id,
                "image_url": image_url,
                "error": str(e),
                "platform": "instagram",
            },
        )
        raise


async def post_ig_reel(ig_user_id: str, video_url: str, caption: str, *, account: Account) -> str:
    """Post a reel/video to Instagram.
    
    Instagram reel publishing requires:
    1. Create a container (POST /{ig-user-id}/media with media_type=REELS)
    2. Wait for container to be ready
    3. Publish the container
    
    Args:
        ig_user_id: Instagram Business Account ID
        video_url: Public URL of the video (R2 public URL)
        caption: Post caption text
    
    Returns:
        The Instagram media ID (external_id)
    
    Raises:
        httpx.HTTPStatusError: If the API call fails
    """
    token = await _get_page_token(account)
    
    try:
        async with httpx.AsyncClient() as client:
            # Step 1: Create the container for reels
            container_response = await client.post(
                f"{GRAPH_API}/{ig_user_id}/media",
                data={
                    "media_type": "REELS",
                    "video_url": video_url,
                    "caption": caption,
                    "share_to_feed": "false",
                    "access_token": token,
                },
                timeout=60.0,
            )
            container_response.raise_for_status()
            container_data = container_response.json()
            container_id = container_data.get("id")
            
            if not container_id:
                raise ValueError(f"No container ID returned: {container_data}")
            
            # Step 2: Wait for container to be ready (poll status)
            max_retries = 60  # Reels take longer to process
            for i in range(max_retries):
                status_response = await client.get(
                    f"{GRAPH_API}/{container_id}",
                    params={
                        "fields": "status_code",
                        "access_token": token,
                    },
                    timeout=30.0,
                )
                status_response.raise_for_status()
                status_data = status_response.json()
                
                if status_data.get("status_code") == "FINISHED":
                    break
                elif status_data.get("status_code") == "ERROR":
                    raise ValueError(f"Container processing failed: {status_data}")
                
                # Wait before next poll
                import asyncio
                await asyncio.sleep(5)  # Reels need more time
            else:
                raise ValueError(f"Container not ready after {max_retries} retries")
            
            # Step 3: Publish the container
            publish_response = await client.post(
                f"{GRAPH_API}/{ig_user_id}/media_publish",
                data={
                    "creation_id": container_id,
                    "access_token": token,
                },
                timeout=60.0,
            )
            publish_response.raise_for_status()
            publish_data = publish_response.json()
            
            post_id = publish_data.get("id", container_id)
            
            # Write audit log
            await _write_audit(
                actor="meta_publisher",
                action="post_ig_reel_success",
                subject_id=post_id,
                payload={
                    "ig_user_id": ig_user_id,
                    "video_url": video_url,
                    "caption_length": len(caption),
                    "platform": "instagram",
                },
            )
            
            logger.info("Posted reel to Instagram %s: %s", ig_user_id, post_id)
            return post_id
    
    except Exception as e:
        # Write audit log on failure
        await _write_audit(
            actor="meta_publisher",
            action="post_ig_reel_failed",
            subject_id=ig_user_id,
            payload={
                "ig_user_id": ig_user_id,
                "video_url": video_url,
                "error": str(e),
                "platform": "instagram",
            },
        )
        raise


async def post_story(ig_user_id: str, image_url: str, *, account: Account) -> str:
    """Post a story to Instagram.
    
    Stories expire after 24 hours automatically.
    
    Args:
        ig_user_id: Instagram Business Account ID
        image_url: Public URL of the image (R2 public URL)
    
    Returns:
        The Instagram media ID (external_id)
    
    Raises:
        httpx.HTTPStatusError: If the API call fails
    """
    token = await _get_page_token(account)
    
    try:
        async with httpx.AsyncClient() as client:
            # Create the story container
            container_response = await client.post(
                f"{GRAPH_API}/{ig_user_id}/media",
                data={
                    "media_type": "STORIES",
                    "image_url": image_url,
                    "access_token": token,
                },
                timeout=60.0,
            )
            container_response.raise_for_status()
            container_data = container_response.json()
            container_id = container_data.get("id")
            
            if not container_id:
                raise ValueError(f"No container ID returned: {container_data}")
            
            # Publish the story
            publish_response = await client.post(
                f"{GRAPH_API}/{ig_user_id}/media_publish",
                data={
                    "creation_id": container_id,
                    "access_token": token,
                },
                timeout=60.0,
            )
            publish_response.raise_for_status()
            publish_data = publish_response.json()
            
            story_id = publish_data.get("id", container_id)
            
            # Write audit log
            await _write_audit(
                actor="meta_publisher",
                action="post_story_success",
                subject_id=story_id,
                payload={
                    "ig_user_id": ig_user_id,
                    "image_url": image_url,
                    "platform": "instagram",
                    "format": "story",
                },
            )
            
            logger.info("Posted story to Instagram %s: %s", ig_user_id, story_id)
            return story_id
    
    except Exception as e:
        # Write audit log on failure
        await _write_audit(
            actor="meta_publisher",
            action="post_story_failed",
            subject_id=ig_user_id,
            payload={
                "ig_user_id": ig_user_id,
                "image_url": image_url,
                "error": str(e),
                "platform": "instagram",
                "format": "story",
            },
        )
        raise


MAX_SLIDES = 10


async def post_carousel(page_id: str, image_urls: list[str], caption: str, *, account: Account) -> str:
    """Several photos in one Facebook Page post: upload each unpublished, then
    one feed post that attaches them."""
    token = await _get_page_token(account)
    async with httpx.AsyncClient(timeout=60.0) as client:
        photos = []
        for url in image_urls[:MAX_SLIDES]:
            response = await client.post(f"{GRAPH_API}/{page_id}/photos",
                                         data={"url": url, "published": "false", "access_token": token})
            response.raise_for_status()
            photos.append(response.json()["id"])
        attached = {f"attached_media[{n}]": json.dumps({"media_fbid": photo}) for n, photo in enumerate(photos)}
        response = await client.post(f"{GRAPH_API}/{page_id}/feed",
                                     data={"message": caption, "access_token": token, **attached})
        response.raise_for_status()
        post_id = response.json()["id"]
    await _write_audit("meta_publisher", "post_carousel_success", post_id,
                       {"page_id": page_id, "slides": len(photos), "platform": "facebook"})
    return post_id


async def post_ig_carousel(ig_user_id: str, image_urls: list[str], caption: str, *, account: Account) -> str:
    """Instagram carousel: one container per slide, one for the set, then publish."""
    token = await _get_page_token(account)
    async with httpx.AsyncClient(timeout=60.0) as client:
        async def container(data: dict) -> str:
            response = await client.post(f"{GRAPH_API}/{ig_user_id}/media", data={**data, "access_token": token})
            response.raise_for_status()
            return response.json()["id"]

        async def ready(container_id: str) -> None:
            for _ in range(30):
                response = await client.get(f"{GRAPH_API}/{container_id}",
                                            params={"fields": "status_code", "access_token": token})
                response.raise_for_status()
                status = response.json().get("status_code")
                if status == "FINISHED":
                    return
                if status == "ERROR":
                    raise ValueError(f"Instagram could not process a slide: {response.json()}")
                await asyncio.sleep(2)
            raise ValueError("Instagram did not finish processing the carousel")

        children = [await container({"image_url": url, "is_carousel_item": "true"}) for url in image_urls[:MAX_SLIDES]]
        parent = await container({"media_type": "CAROUSEL", "children": ",".join(children), "caption": caption})
        await ready(parent)
        response = await client.post(f"{GRAPH_API}/{ig_user_id}/media_publish",
                                     data={"creation_id": parent, "access_token": token})
        response.raise_for_status()
        post_id = response.json().get("id", parent)
    await _write_audit("meta_publisher", "post_ig_carousel_success", post_id,
                       {"ig_user_id": ig_user_id, "slides": len(children), "platform": "instagram"})
    return post_id
