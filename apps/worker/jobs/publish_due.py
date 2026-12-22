"""Publish due job — Week 3, Step 7.

Runs every 15 minutes (§9). Queries posts WHERE state='approved' AND scheduled_at <= now().
Applies per-platform daily cap check. For each eligible post, calls the right publisher.
Each post is claimed (state='publishing') before anything is sent, so overlapping
runs cannot both send it. Then: 'published', 'tiktok_ready' (handed over),
'failed' (clearly refused) or 'publish_unknown' (may be live, a person decides).
"""
import json
import logging
from datetime import datetime, timedelta, timezone
from typing import Optional
from zoneinfo import ZoneInfo

import httpx
from sqlalchemy import and_, or_, select, func, update

from audit import write_audit
from config import settings
from db.credentials import get_token
from db.models import Asset, Post, Publication
from db.session import SessionLocal
from notify.discord import send

logger = logging.getLogger("worker.publish_due")


async def _build_alt_text(asset_id: Optional[str]) -> str | None:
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
    wordmark = settings.BRAND_NAME
    return f"{piece} by {wordmark}" if wordmark else piece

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


async def _check_platform_cap(platform: str, format_type: str) -> bool:
    """Check if the platform has exceeded its daily cap.
    
    Args:
        platform: Platform name (facebook, instagram, youtube_shorts, tiktok)
        format_type: Format type (image, reel, story, short)
    
    Returns:
        True if under cap (can publish), False if cap reached
    """
    # Special case: Instagram stories have their own cap
    if platform == "instagram" and format_type == "story":
        cap = settings.CAP_INSTAGRAM_STORIES_PER_DAY
    else:
        cap_var = CAP_VARS.get(platform)
        if not cap_var:
            # Unknown platform, allow by default
            return True
        cap = getattr(settings, cap_var, 2)
    
    # "Today" is the brand's day, not the UTC day.
    today_start = datetime.now(ZoneInfo(settings.SCHEDULER_TIMEZONE)).replace(
        hour=0, minute=0, second=0, microsecond=0
    )
    same_kind = Post.format == "story" if format_type == "story" else Post.format != "story"

    async with SessionLocal() as session:
        result = await session.execute(
            select(func.count(Post.id)).where(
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


async def _claim(post: Post):
    """Take the post for sending. Returns the publication id, or None if another
    run got there first or the approval was withdrawn. One conditional UPDATE,
    so two overlapping runs cannot both win."""
    async with SessionLocal() as session:
        claimed = await session.execute(
            update(Post)
            .where(Post.id == post.id, Post.state == "approved")
            .values(state="publishing", error=None, updated_at=datetime.now(timezone.utc))
            .returning(Post.id)
        )
        if claimed.scalar_one_or_none() is None:
            await session.rollback()
            return None
        publication = Publication(post_id=post.id, platform=post.platform, status="sending")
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


async def _hold_reason(platform: str) -> str | None:
    """Why this platform must not publish now, or None."""
    if platform in ("facebook", "instagram"):
        if settings.META_PAGE_TOKEN:
            # Meta publishing uses this token, not the stored one, and its expiry
            # is not recorded anywhere we can read.
            logger.warning("META_PAGE_TOKEN is set, so its expiry cannot be checked")
            return None
        cred = await get_token("facebook")
    elif platform == "tiktok" and settings.TIKTOK_MODE != "direct_post":
        return None  # handed over by hand, no credential involved
    else:
        cred = await get_token(platform)
    expires_at = cred.get("expires_at") if cred else None
    if expires_at and expires_at <= datetime.now(timezone.utc) + timedelta(days=7):
        return f"Held: the {platform} login expires on {expires_at:%d %b %Y}. Renew it to publish."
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


async def _dispatch_publisher(post: Post) -> str:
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
        from publishers.meta import post_image, post_reel
        page_id = settings.META_PAGE_ID
        if not page_id:
            raise ValueError("META_PAGE_ID not configured")
        
        if format_type == "image":
            alt_text = await _build_alt_text(post.asset_id)
            return await post_image(page_id, post.render_url, post.caption, alt_text)
        elif format_type in ("reel", "video"):
            # compose_batch.py's PLATFORM_FORMATS calls Facebook's video
            # format "video", not "reel" — but post_reel() is the only
            # Facebook video publisher that exists (it uses the dedicated
            # /video_reels edge; there's no separate plain-feed-video
            # function). That vocabulary mismatch meant every composed
            # Facebook video post hit the `else` below and failed with
            # "Unsupported Facebook format: video" before ever reaching
            # the API — confirmed live, 7 posts failed exactly this way.
            return await post_reel(page_id, post.render_url, post.caption)
        else:
            raise ValueError(f"Unsupported Facebook format: {format_type}")

    elif platform == "instagram":
        from publishers.meta import post_ig_image, post_ig_reel, post_story
        ig_user_id = settings.META_IG_USER_ID
        if not ig_user_id:
            raise ValueError("META_IG_USER_ID not configured")

        if format_type == "image":
            alt_text = await _build_alt_text(post.asset_id)
            return await post_ig_image(ig_user_id, post.render_url, post.caption, alt_text)
        elif format_type in ("reel", "video"):
            # Same "video" vs "reel" vocabulary mismatch as the Facebook
            # branch above — compose_batch.py's PLATFORM_FORMATS calls
            # Instagram's video format "video" too, and post_ig_reel() is
            # the only Instagram video publisher that exists.
            return await post_ig_reel(ig_user_id, post.render_url, post.caption)
        elif format_type == "story":
            return await post_story(ig_user_id, post.render_url)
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
        return await upload_video(plan)
    
    elif platform == "tiktok":
        from publishers.tiktok import publish_video
        return await publish_video(
            post_id=str(post.id),
            video_url=post.render_url,
            caption=post.caption or "",
        )
    
    else:
        raise ValueError(f"Unknown platform: {platform}")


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
                or_(Post.scheduled_at.is_(None), Post.scheduled_at <= now),
            ).order_by(Post.scheduled_at.asc().nulls_first())
        )
        posts = result.scalars().all()
    
    if not posts:
        logger.info("No posts due for publishing")
        return
    
    logger.info("Found %d posts due for publishing", len(posts))
    
    published_count = 0
    failed_count = 0
    skipped_count = 0
    
    for post in posts:
        logger.info(
            "Processing post %s: platform=%s, format=%s, scheduled_at=%s",
            post.id, post.platform, post.format, post.scheduled_at,
        )
        
        # Check platform cap
        if not await _check_platform_cap(post.platform, post.format):
            logger.info("Post %s skipped: %s daily cap reached", post.id, post.platform)
            skipped_count += 1
            continue
        
        reason = await _hold_reason(post.platform)
        if reason:
            skipped_count += 1
            if post.error != reason:  # say it once, not every 15 minutes
                async with SessionLocal() as session:
                    await session.execute(
                        update(Post).where(Post.id == post.id, Post.state == "approved").values(error=reason)
                    )
                    await session.commit()
                await _write_audit("publish_due", "publish_held", str(post.id), {"reason": reason})
                await _notify(reason)
            continue

        publication_id = await _claim(post)
        if publication_id is None:
            logger.info("Post %s is already being handled, skipping", post.id)
            skipped_count += 1
            continue

        try:
            external_id = await _dispatch_publisher(post)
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
                await _notify(f"**Publish Failed**\n\nPost `{post.id}` on **{post.platform}** failed:\n`{error[:500]}`")
            else:
                await _notify(
                    f"**Check this post.** `{post.id}` on **{post.platform}** gave no clear answer, so it may be live. "
                    f"It will not be sent again by itself.\n`{error[:500]}`"
                )
            failed_count += 1
            logger.error("Publishing post %s to %s: %s (%s)", post.id, post.platform, error,
                         "not sent" if not_sent else "outcome unknown")
            continue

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
        published_count += 1
        logger.info("Sent post %s to %s: %s", post.id, post.platform, external_id or "draft")

    logger.info(
        "Publish due job complete: %d published, %d failed, %d skipped out of %d posts",
        published_count,
        failed_count,
        skipped_count,
        len(posts),
    )
