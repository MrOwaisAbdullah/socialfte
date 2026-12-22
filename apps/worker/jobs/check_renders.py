"""Video renders that never reported back: ask once more, then say it failed (B53, FR-037)."""
import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from audit import write_audit
from db.models import DraftVersion, Post, Rendition
from db.session import SessionLocal
from engine.reels import RENDER_MINUTES
from jobs.dispatch_render import dispatch_video_render
from notify.discord import send

logger = logging.getLogger("worker.check_renders")

MAX_ATTEMPTS = 2
OLD_STYLE_LIMIT = timedelta(hours=2)  # videos from the earlier engine have no deadline of their own


async def check_renders(now: datetime | None = None) -> None:
    now = now or datetime.now(timezone.utc)
    retry, failed = [], []
    async with SessionLocal() as session:
        waiting = list((await session.execute(select(Post).where(Post.state == "render"))).scalars())
        for post in waiting:
            found = (await session.execute(
                select(Rendition, DraftVersion).join(DraftVersion, Rendition.draft_version_id == DraftVersion.id)
                .where(DraftVersion.post_id == post.id, Rendition.role == "reel")
                .order_by(DraftVersion.version.desc()).limit(1))).first()
            if found is None:
                if post.updated_at < now - OLD_STYLE_LIMIT:
                    post.state, post.error = "failed", "The video render never finished"
                    failed.append(post.id)
                continue
            rendition, version = found
            if not rendition.deadline_at or rendition.deadline_at > now:
                continue
            if rendition.attempt < MAX_ATTEMPTS:
                rendition.attempt += 1
                rendition.deadline_at = now + timedelta(minutes=RENDER_MINUTES)
                retry.append((post.id, version.content["reel"]))
            else:
                rendition.status = "failed"
                post.state, post.error = "failed", "The video render did not finish after two tries"
                failed.append(post.id)
        await session.commit()
    for post_id, props in retry:
        try:
            await dispatch_video_render(str(post_id), "SceneReel", props)
        except Exception as e:
            logger.warning("Render %s could not be sent again: %s", post_id, e)
        await write_audit("check_renders", "render_retried", str(post_id), {})
    for post_id in failed:
        await write_audit("check_renders", "render_failed", str(post_id), {})
    if failed:
        try:
            await send(f"{len(failed)} video render(s) failed. See the dashboard.")
        except Exception as e:
            logger.warning("Could not send the message: %s", e)
