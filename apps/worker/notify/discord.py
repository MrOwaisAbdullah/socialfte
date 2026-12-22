"""Discord notification — Week 3, Step 8.

Sends approval cards and basic notifications to Discord.
Uses bot token (not webhook) for sending interactive messages with buttons.

Approval card shows:
- Rendered image
- Caption (truncated to 2000 chars)
- Platform badge
- Scheduled time
- Three buttons: Approve / Edit / Skip
"""
import hashlib
import json
import logging
from datetime import datetime
from typing import Optional

import httpx

from config import settings

from sqlalchemy import select

from db.models import DraftVersion
from db.session import SessionLocal

logger = logging.getLogger("worker.discord")

API = "https://discord.com/api/v10"


def _get_headers() -> dict:
    """Get Discord bot headers."""
    return {"Authorization": f"Bot {settings.DISCORD_BOT_TOKEN}"}


async def _seen(post) -> str:
    """The start of what the dashboard calls this post's content hash, so an
    Approve on an old card is refused once the post has changed."""
    try:
        async with SessionLocal() as session:
            stored = await session.scalar(
                select(DraftVersion.content_hash).where(DraftVersion.post_id == post.id)
                .order_by(DraftVersion.version.desc()).limit(1))
    except Exception:  # without it an edited post's card is refused, which is the safe side
        stored = None
    if stored:
        return stored[:12]
    # The same bytes as JSON.stringify([caption, renderUrl]).
    plain = json.dumps([post.caption, post.render_url], ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(plain.encode()).hexdigest()[:12]


async def send(text: str, media_url: Optional[str] = None) -> str:
    """Send a basic text message to Discord.
    
    Args:
        text: Message text (can include markdown)
        media_url: Optional URL to attach as an embed image
    
    Returns:
        The message ID
    """
    if not settings.DISCORD_BOT_TOKEN:
        logger.error("DISCORD_BOT_TOKEN not configured")
        raise ValueError("DISCORD_BOT_TOKEN not configured")
    
    if not settings.DISCORD_CHANNEL_ID:
        logger.error("DISCORD_CHANNEL_ID not configured")
        raise ValueError("DISCORD_CHANNEL_ID not configured")
    
    payload = {"content": text}
    
    if media_url:
        payload["embeds"] = [{"image": {"url": media_url}}]
    
    try:
        async with httpx.AsyncClient() as client:
            response = await client.post(
                f"{API}/channels/{settings.DISCORD_CHANNEL_ID}/messages",
                headers=_get_headers(),
                json=payload,
                timeout=30.0,
            )
            response.raise_for_status()
            data = response.json()
            
            logger.info("Sent Discord message: %s", data.get("id"))
            return data.get("id")
    
    except httpx.HTTPStatusError as e:
        logger.error("Discord send failed: HTTP %s — %s", e.response.status_code, e.response.text)
        raise
    except Exception as e:
        logger.error("Discord send failed: %s", e)
        raise


async def send_approval(post, brand_name: str | None = None) -> str:
    """Send an approval card to Discord.
    
    The approval card shows:
    - Rendered image
    - Caption (truncated to 2000 chars)
    - Platform badge
    - Scheduled time
    - Three buttons: Approve / Edit / Skip
    
    Args:
        post: Post object with id, platform, format, caption, render_url, scheduled_at
    
    Returns:
        The message ID
    """
    if not settings.DISCORD_BOT_TOKEN:
        raise ValueError("DISCORD_BOT_TOKEN not configured")
    
    if not settings.DISCORD_CHANNEL_ID:
        raise ValueError("DISCORD_CHANNEL_ID not configured")
    
    # Platform badge emoji
    platform_badges = {
        "facebook": "📘",
        "instagram": "📸",
        "youtube_shorts": "🎬",
        "tiktok": "🎵",
    }
    badge = platform_badges.get(post.platform, "📱")
    
    # Format scheduled time
    scheduled = post.scheduled_at.strftime("%a %d %b, %H:%M") if post.scheduled_at else "Not scheduled"
    
    # Truncate caption to 2000 chars
    caption = (post.caption[:2000] + "...") if post.caption and len(post.caption) > 2000 else (post.caption or "No caption")
    
    # Build the embed
    embed = {
        "title": f"{badge} {post.platform.upper()} · {post.format}" + (f" · {brand_name}" if brand_name else ""),
        "description": caption,
        "color": 0x1B4332,  # Brand primary (Forest Green)
        "footer": {"text": f"Scheduled {scheduled}"},
    }
    
    # Add image if render_url exists
    if post.render_url:
        embed["image"] = {"url": post.render_url}

    embeds = [embed]
    components = [{
        "type": 1,  # Action Row
        "components": [
            {
                "type": 2,  # Button
                "style": 3,  # Success (green)
                "label": "Approve",
                "custom_id": f"approve:{post.id}:{await _seen(post)}",
            },
            {
                "type": 2,
                "style": 2,  # Secondary (grey)
                "label": "Edit",
                "custom_id": f"edit:{post.id}",
            },
            {
                "type": 2,
                "style": 4,  # Danger (red)
                "label": "Skip",
                "custom_id": f"skip:{post.id}",
            },
        ],
    }]

    # Cover-frame candidates (Week 5, Step 4): Discord buttons can't carry an
    # image themselves, so each candidate gets its own preview embed alongside
    # a "Pick a cover frame" row of buttons referencing it by position.
    candidates = getattr(post, "cover_frame_candidates", None)
    if candidates:
        for idx, candidate in enumerate(candidates, start=1):
            embeds.append({
                "title": f"Cover option {idx} — score {candidate.get('score', '?')}/10",
                "image": {"url": candidate["url"]},
            })
        components.append({
            "type": 1,  # Action Row
            "components": [
                {
                    "type": 2,
                    "style": 1,  # Primary (blurple)
                    "label": f"Use cover {idx}",
                    "custom_id": f"cover:{post.id}:{idx}",
                }
                for idx in range(1, len(candidates) + 1)
            ],
        })

    payload = {
        "embeds": embeds,
        "components": components,
    }
    
    try:
        async with httpx.AsyncClient() as client:
            response = await client.post(
                f"{API}/channels/{settings.DISCORD_CHANNEL_ID}/messages",
                headers=_get_headers(),
                json=payload,
                timeout=30.0,
            )
            response.raise_for_status()
            data = response.json()
            
            logger.info("Sent approval card for post %s: %s", post.id, data.get("id"))
            return data.get("id")
    
    except httpx.HTTPStatusError as e:
        logger.error("Discord approval card failed: HTTP %s — %s", e.response.status_code, e.response.text)
        raise
    except Exception as e:
        logger.error("Discord approval card failed: %s", e)
        raise


async def send_batch_approval(posts: list, summary: Optional[str] = None) -> str:
    """Send a batch of approval cards to Discord.
    
    If more than 10 posts, sends a summary card first, then individual cards.
    
    Args:
        posts: List of post objects
        summary: Optional summary text (e.g., "You have 15 posts to review")
    
    Returns:
        The message ID of the summary card (or first approval card if no summary)
    """
    if not posts:
        raise ValueError("No posts to send")
    
    # Send summary card if provided
    if summary:
        await send(summary)
    
    # Send individual approval cards (max 10)
    batch_limit = settings.NOTIFY_REVIEW_BATCH_LIMIT
    sent_count = 0
    
    for post in posts[:batch_limit]:
        await send_approval(post)
        sent_count += 1
    
    logger.info("Sent %d approval cards", sent_count)
    return f"Sent {sent_count} approval cards"
