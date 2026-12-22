"""Publish due job — Week 3, Step 7.

Runs every 15 minutes (§9). Queries posts WHERE state='approved' AND scheduled_at <= now().
Applies per-platform daily cap check. For each eligible post, calls the right publisher.
Each post is claimed (state='publishing') before anything is sent, so overlapping
runs cannot both send it. Then: 'published', 'tiktok_ready' (handed over),
'failed' (clearly refused) or 'publish_unknown' (may be live, a person decides).
"""
import json
import logging
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

import httpx
from sqlalchemy import and_, or_, select, func, update

from audit import write_audit
from config import settings
from db.accounts import Account, expires_within, get_account
from db.brands import get_brand, label, may_publish, timezone_of
from db.models import Asset, Brand, DraftVersion, Post, Publication, Rendition, Source
from engine import sources
from db.session import SessionLocal
from notify.discord import send

logger = logging.getLogger("worker.publish_due")


async def _build_alt_text(asset_id: Optional[str], brand_name: str | None) -> str | None:
    """Accessible image description for Facebook/Instagram (Graph API's
    alt_text_custom/alt_text fields — indexed for accessibility and image
    discoverability). Built only from real asset data: `piece` is a
    structural field ("bed", "wardrobe", "side table"); `tier`/`variant`
    are pricing labels (e.g. "Premium", "Save 40%"), not visual
    descriptors, so mixing them in would read as nonsense ("Save 40%
    Premium bed"). No piece on record means no alt_text at all — never a
    generic placeholder, same no-fabricated-content rule as everywhere
    else in this codebase."""
    if not asset_id:
        return None
    async with SessionLocal() as session:
        asset = await session.get(Asset, asset_id)
    if not asset or not asset.piece or not asset.piece.strip():
        return None
    piece = asset.piece.strip().capitalize()
    return f"{piece} by {brand_name}" if brand_name else piece

# Platform-specific cap env vars
CAP_VARS = {
    "facebook": "CAP_FACEBOOK_PER_DAY",
    "instagram": "CAP_INSTAGRAM_PER_DAY",
    "youtube_shorts": "CAP_YOUTUBE_PER_DAY",
    "tiktok": "CAP_TIKTOK_PER_DAY",
}


async def _write_audit(actor: str, action: str, subject_id: str, payload: dict):
    """Write an audit_log row."""
    await write_audit(actor, action, subject_id, payload)


async def _check_platform_cap(brand: Brand, platform: str, format_type: str) -> bool:
    """True if `brand` may send another post of this kind to `platform` today.
    A limit set on the brand wins over the installation's default."""
    stories = platform == "instagram" and format_type == "story"
    key = "instagram_stories" if stories else platform
    cap = (brand.caps or {}).get(key)
    if cap is None:
        if stories:
            cap = settings.CAP_INSTAGRAM_STORIES_PER_DAY
        else:
            cap_var = CAP_VARS.get(platform)
            if not cap_var:
                return True  # unknown platform
            cap = getattr(settings, cap_var, 2)

    # "Today" is the brand's day, not the UTC day.
    today_start = datetime.now(timezone_of(brand)).replace(hour=0, minute=0, second=0, microsecond=0)
    same_kind = Post.format == "story" if format_type == "story" else Post.format != "story"

    async with SessionLocal() as session:
        result = await session.execute(
            select(func.count(Post.id)).where(
                Post.brand_id == brand.id,
                Post.platform == platform,
                same_kind,
                or_(
                    and_(Post.state == "published", Post.published_at >= today_start),
                    # In flight, possibly live, or handed over: all use up a slot.
                    and_(
                        Post.state.in_(["publishing", "publish_unknown", "tiktok_ready"]),
                        Post.updated_at >= today_start,
                    ),
                ),
            )
        )
        count = result.scalar() or 0

        return count < cap


STUCK_AFTER = timedelta(hours=1)


async def _claim(post: Post, account: Account):
    """Take the post for sending. Returns the publication id, or None if another
    run got there first or the approval was withdrawn. One conditional UPDATE,
    so two overlapping runs cannot both win."""
    async with SessionLocal() as session:
        claimed = await session.execute(
            update(Post)
            .where(Post.id == post.id, Post.state == "approved", Post.is_test.is_(False))
            .values(state="publishing", error=None, updated_at=datetime.now(timezone.utc))
            .returning(Post.id)
        )
        if claimed.scalar_one_or_none() is None:
            await session.rollback()
            return None
        publication = Publication(
            brand_id=post.brand_id, post_id=post.id, platform=post.platform,
            social_account_id=account.id, status="sending",
        )
        session.add(publication)
        await session.commit()
        return publication.id


async def _finish(post_id, publication_id, *, state: str, status: str,
                  external_id: str | None = None, error: str | None = None) -> None:
    now = datetime.now(timezone.utc)
    values = {"state": state, "error": error, "updated_at": now}
    if state == "published":
        values |= {"published_at": now, "external_id": external_id}
    async with SessionLocal() as session:
        await session.execute(update(Post).where(Post.id == post_id).values(**values))
        await session.execute(
            update(Publication)
            .where(Publication.id == publication_id)
            .values(status=status, external_id=external_id, error=error, finished_at=now)
        )
        await session.commit()


def _definitely_not_sent(exc: Exception) -> bool:
    """True only when the platform clearly refused, or was never reached.
    Everything else (timeouts, 5xx, an unreadable reply, our own crash after
    the call) may already be live, and must not be retried automatically."""
    if isinstance(exc, httpx.HTTPStatusError):
        return 400 <= exc.response.status_code < 500
    if isinstance(exc, (httpx.ConnectError, httpx.ConnectTimeout)):
        # No connection means that step never arrived, and the step that makes
        # a post public is always the last one that can raise this.
        return True
    if isinstance(exc, json.JSONDecodeError):
        return False
    return isinstance(exc, (ValueError, FileNotFoundError))


def _hold_reason(account: Account) -> str | None:
    """Why this account must not be used now, or None."""
    platform = account.platform
    if platform == "tiktok" and settings.TIKTOK_MODE != "direct_post":
        return None  # handed over by hand, no login involved
    if account.from_env:
        # The token comes from the environment and its expiry is recorded nowhere.
        logger.warning("The %s token is set in the environment, so its expiry cannot be checked", platform)
        return None
    if expires_within(account, 7):
        return f"Held: the {platform} login expires on {account.expires_at:%d %b %Y}. Renew it to publish."
    return None


async def _notify(message: str) -> None:
    try:
        await send(message)
    except Exception as e:
        logger.error("Failed to send notification: %s", e)


async def _flag_stuck() -> None:
    """A run that died while sending leaves its post in 'publishing'. It may be
    live, so it goes to a person, never back into the queue."""
    async with SessionLocal() as session:
        result = await session.execute(
            update(Post)
            .where(Post.state == "publishing", Post.updated_at < datetime.now(timezone.utc) - STUCK_AFTER)
            .values(state="publish_unknown", error="The worker stopped while sending. Check the platform.",
                    updated_at=datetime.now(timezone.utc))
            .returning(Post.id)
        )
        stuck = list(result.scalars().all())
        if stuck:
            await session.execute(
                update(Publication)
                .where(Publication.post_id.in_(stuck), Publication.status == "sending")
                .values(status="unknown", finished_at=datetime.now(timezone.utc))
            )
        await session.commit()
    for post_id in stuck:
        await _write_audit("publish_due", "publish_unknown", str(post_id), {"reason": "worker stopped while sending"})
        await _notify(f"**Check this post.** `{post_id}` may or may not be live. It will not be sent again by itself.")


async def _slides(post: Post) -> list[str]:
    """The slide images of the post's newest version, in order."""
    async with SessionLocal() as session:
        newest = select(DraftVersion.id).where(DraftVersion.post_id == post.id) \
            .order_by(DraftVersion.version.desc()).limit(1).scalar_subquery()
        urls = list((await session.execute(
            select(Rendition.url).where(Rendition.draft_version_id == newest, Rendition.role == "slide")
            .order_by(Rendition.position)
        )).scalars())
    if len(urls) < 2:
        raise ValueError("This carousel has no slides on record")
    return urls


async def _dispatch_publisher(post: Post, account: Account, brand: Brand) -> str:
    """Dispatch to the appropriate publisher based on platform + format.
    
    Args:
        post: The post to publish
    
    Returns:
        The external_id from the platform
    
    Raises:
        ValueError: If no publisher found for platform/format
    """
    platform = post.platform
    format_type = post.format
    
    if platform == "facebook":
        from publishers.meta import post_carousel, post_image, post_reel
        page_id = account.external_id
        if not page_id:
            raise ValueError(f"No Facebook page is set for {label(brand)}")
        
        if format_type == "carousel":
            return await post_carousel(page_id, await _slides(post), post.caption, account=account)
        if format_type == "image":
            alt_text = await _build_alt_text(post.asset_id, brand.name)
            return await post_image(page_id, post.render_url, post.caption, alt_text, account=account)
        elif format_type in ("reel", "video"):
            # compose_batch.py's PLATFORM_FORMATS calls Facebook's video
            # format "video", not "reel" — but post_reel() is the only
            # Facebook video publisher that exists (it uses the dedicated
            # /video_reels edge; there's no separate plain-feed-video
            # function). That vocabulary mismatch meant every composed
            # Facebook video post hit the `else` below and failed with
            # "Unsupported Facebook format: video" before ever reaching
            # the API — confirmed live, 7 posts failed exactly this way.
            return await post_reel(page_id, post.render_url, post.caption, account=account)
        else:
            raise ValueError(f"Unsupported Facebook format: {format_type}")

    elif platform == "instagram":
        from publishers.meta import post_ig_carousel, post_ig_image, post_ig_reel, post_story
        ig_user_id = account.external_id
        if not ig_user_id:
            raise ValueError(f"No Instagram account is set for {label(brand)}")

        if format_type == "carousel":
            return await post_ig_carousel(ig_user_id, await _slides(post), post.caption, account=account)
        if format_type == "image":
            alt_text = await _build_alt_text(post.asset_id, brand.name)
            return await post_ig_image(ig_user_id, post.render_url, post.caption, alt_text, account=account)
        elif format_type in ("reel", "video"):
            # Same "video" vs "reel" vocabulary mismatch as the Facebook
            # branch above — compose_batch.py's PLATFORM_FORMATS calls
            # Instagram's video format "video" too, and post_ig_reel() is
            # the only Instagram video publisher that exists.
            return await post_ig_reel(ig_user_id, post.render_url, post.caption, account=account)
        elif format_type == "story":
            return await post_story(ig_user_id, post.render_url, account=account)
        else:
            raise ValueError(f"Unsupported Instagram format: {format_type}")
    
    elif platform == "youtube_shorts":
        from publishers.youtube import upload_video
        plan = {
            "video": post.render_url,
            "title": post.caption[:100] if post.caption else "Untitled",
            "description": post.caption or "",
            "tags": [],
            "privacy": settings.YOUTUBE_PRIVACY_ON_UPLOAD,
        }
        return await upload_video(plan, account=account)
    
    elif platform == "tiktok":
        from publishers.tiktok import publish_video
        return await publish_video(
            post_id=str(post.id),
            video_url=post.render_url,
            caption=post.caption or "",
            account=account,
        )
    
    else:
        raise ValueError(f"Unknown platform: {platform}")


def _take_turns(posts: list[Post]) -> list[Post]:
    """One post per brand in turn, so a long queue does not hold back a short one."""
    queues: dict[uuid.UUID, list[Post]] = {}
    for post in posts:
        queues.setdefault(post.brand_id, []).append(post)
    ordered = []
    while queues:
        for brand_id in list(queues):
            ordered.append(queues[brand_id].pop(0))
            if not queues[brand_id]:
                del queues[brand_id]
    return ordered


async def _stale_sources(post: Post) -> str | None:
    """For a post resting on web pages: why it must go back to review, or None."""
    async with SessionLocal() as session:
        content = await session.scalar(
            select(DraftVersion.content).where(DraftVersion.post_id == post.id)
            .order_by(DraftVersion.version.desc()).limit(1))
        if not isinstance(content, dict) or not content.get("sources"):
            return None
        if datetime.fromisoformat(content["expires_at"]) < datetime.now(timezone.utc):
            return "This news is out of date"
        rows = list((await session.execute(select(Source).where(
            Source.brand_id == post.brand_id,
            Source.id.in_([uuid.UUID(item["id"]) for item in content["sources"]])))).scalars())
    if len(rows) < len(content["sources"]):
        return "A source of this post was removed"
    return await sources.still_as_read(rows)


async def _publish_one(post: Post, brands: dict[uuid.UUID, Brand]) -> str:
    """Send one post. Returns 'published', 'failed' or 'skipped'."""
    logger.info(
        "Processing post %s: platform=%s, format=%s, scheduled_at=%s",
        post.id, post.platform, post.format, post.scheduled_at,
    )
    
    brand = brands.get(post.brand_id)
    if brand is None or not may_publish(brand):
        logger.info("Post %s skipped: publishing is paused for its brand", post.id)
        return "skipped"

    if not await _check_platform_cap(brand, post.platform, post.format):
        logger.info("Post %s skipped: %s daily cap reached", post.id, post.platform)
        return "skipped"

    account = await get_account(brand.id, post.platform) or Account(brand.id, post.platform)
    reason = _hold_reason(account)
    if reason:
        if post.error != reason:  # say it once, not every 15 minutes
            async with SessionLocal() as session:
                await session.execute(
                    update(Post).where(Post.id == post.id, Post.state == "approved").values(error=reason)
                )
                await session.commit()
            await _write_audit("publish_due", "publish_held", str(post.id), {"reason": reason})
            await _notify(f"**{label(brand)}**: {reason}")
        return "skipped"

    if stale := await _stale_sources(post):
        async with SessionLocal() as session:
            await session.execute(
                update(Post).where(Post.id == post.id, Post.state == "approved").values(state="review", error=stale)
            )
            await session.commit()
        await _write_audit("publish_due", "publish_held", str(post.id), {"reason": stale})
        await _notify(f"**{label(brand)}**: {stale}. The post is back in review.")
        return "skipped"

    publication_id = await _claim(post, account)
    if publication_id is None:
        logger.info("Post %s is already being handled, skipping", post.id)
        return "skipped"

    try:
        external_id = await _dispatch_publisher(post, account, brand)
    except Exception as e:
        not_sent = _definitely_not_sent(e)
        error = str(e) or type(e).__name__
        await _finish(
            post.id, publication_id,
            state="failed" if not_sent else "publish_unknown",
            status="failed" if not_sent else "unknown",
            error=error,
        )
        await _write_audit(
            "publish_due",
            "publish_failed" if not_sent else "publish_unknown",
            str(post.id),
            {"platform": post.platform, "format": post.format, "error": error},
        )
        if not_sent:
            await _notify(f"**Publish Failed** ({label(brand)})\n\nPost `{post.id}` on **{post.platform}** failed:\n`{error[:500]}`")
        else:
            await _notify(
                f"**Check this post** ({label(brand)}). `{post.id}` on **{post.platform}** gave no clear answer, so it may be live. "
                f"It will not be sent again by itself.\n`{error[:500]}`"
            )
        logger.error("Publishing post %s to %s: %s (%s)", post.id, post.platform, error,
                     "not sent" if not_sent else "outcome unknown")
        return "failed"

    # TikTok draft mode returns no id: the file was handed over, not posted.
    handed_over = post.platform == "tiktok" and external_id is None
    await _finish(
        post.id, publication_id,
        state="tiktok_ready" if handed_over else "published",
        status="delivered_as_draft" if handed_over else "published",
        external_id=external_id,
    )
    await _write_audit(
        "publish_due",
        "delivered_as_draft" if handed_over else "publish_success",
        str(post.id),
        {"platform": post.platform, "format": post.format, "external_id": external_id},
    )
    logger.info("Sent post %s to %s: %s", post.id, post.platform, external_id or "draft")
    return "published"


async def publish_due():
    """Publish approved posts past their scheduled_at.
    
    See the module docstring for the outcomes.
    """
    logger.info("Starting publish_due job")

    if settings.PUBLISH_PAUSED:
        logger.warning("PUBLISH_PAUSED is on. Nothing will be published.")
        return

    await _flag_stuck()
    
    now = datetime.now(timezone.utc)
    
    async with SessionLocal() as session:
        # Query posts that are approved and past their scheduled time.
        # NULL scheduled_at means "approved with no explicit schedule" (the
        # normal case — approving a post via the dashboard/Discord doesn't
        # set scheduled_at at all, only dragging it onto the Calendar does),
        # not "never publish". `scheduled_at <= now` alone silently drops
        # every NULL row (SQL NULL comparisons are neither true nor false),
        # so every approved-but-unscheduled post sat invisible to this query
        # forever — confirmed live: 44 approved posts, all NULL scheduled_at,
        # 0 ever picked up despite the job running every 15 minutes. Treat
        # NULL as "due now", same convention already used for credential
        # expiry (None => not expiring, not excluded).
        result = await session.execute(
            select(Post).where(
                Post.state == "approved",
                Post.is_test.is_(False),
                or_(Post.scheduled_at.is_(None), Post.scheduled_at <= now),
            ).order_by(Post.scheduled_at.asc().nulls_first())
        )
        posts = result.scalars().all()
    
    if not posts:
        logger.info("No posts due for publishing")
        return
    
    logger.info("Found %d posts due for publishing", len(posts))
    
    brands = {b: await get_brand(b) for b in {p.brand_id for p in posts}}
    counts = {"published": 0, "failed": 0, "skipped": 0}
    for post in _take_turns(posts):
        try:
            counts[await _publish_one(post, brands)] += 1
        except Exception as e:  # one brand's problem must not stop the others
            logger.error("Post %s could not be processed: %s", post.id, e)
            counts["failed"] += 1
    published_count, failed_count, skipped_count = counts["published"], counts["failed"], counts["skipped"]

    logger.info(
        "Publish due job complete: %d published, %d failed, %d skipped out of %d posts",
        published_count,
        failed_count,
        skipped_count,
        len(posts),
    )
