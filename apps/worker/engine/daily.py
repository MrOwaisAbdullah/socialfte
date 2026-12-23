"""A brand's daily drafter. Its posts wait for a person like any other."""
import logging
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select, update

from audit import write_audit
from config import settings
from db.brands import label, timezone_of
from db.models import Brand, Brief, DraftVersion, Post
from db.session import SessionLocal
from engine import posting
from engine.pipeline import draft_brief
from engine.planner import plan_week
from engine.reels import draft_reel

logger = logging.getLogger("worker.daily")

PER_RUN = 2
AHEAD = timedelta(days=2)   # a topic is drafted this long before its day
STALE = timedelta(days=1)   # a day missed by more than this is dropped, not posted late
KEEP_PLANNED = 3            # fewer open topics than this and another week is planned
STILL_PLATFORMS = ("instagram", "facebook")


def platforms_of(brand: Brand) -> list[str]:
    wanted = brand.target_platforms or list(STILL_PLATFORMS)
    return [p for p in STILL_PLATFORMS if p in wanted]


def uses_new_engine(brand: Brand) -> bool:
    """Every brand, except one that only posts video: this engine cannot make those yet."""
    return bool(platforms_of(brand))


async def _open_briefs(brand: Brand, now: datetime) -> list:
    async with SessionLocal() as session:
        await session.execute(update(Brief).where(
            Brief.brand_id == brand.id, Brief.status == "proposed", Brief.planned_for < now - STALE,
        ).values(status="skipped"))
        await session.commit()
        return list((await session.execute(
            select(Brief).where(Brief.brand_id == brand.id, Brief.status == "proposed")
            .order_by(Brief.planned_for.asc().nulls_last()))).scalars())


async def _made_so_far(brand: Brand) -> int:
    async with SessionLocal() as session:
        return int(await session.scalar(select(func.count(Post.id)).where(
            Post.brand_id == brand.id, Post.is_test.is_(False))) or 0)


async def draft_daily(brand: Brand, now: datetime | None = None) -> int:
    """Drafts the topics whose day is near. Returns how many posts were made."""
    now = now or datetime.now(timezone.utc)
    briefs = await _open_briefs(brand, now)
    each_day = posting.per_day(brand) or 0
    if len(briefs) < max(KEEP_PLANNED, 2 * each_day):
        await plan_week(brand, now)
        briefs = await _open_briefs(brand, now)
    due = [b for b in briefs if b.planned_for is None or b.planned_for <= now + AHEAD][:max(PER_RUN, each_day)]
    platforms = platforms_of(brand)
    count = await _made_so_far(brand)
    # One reel a week, on the brand's first posting day, where video can be rendered.
    reel = bool(settings.GITHUB_TOKEN) and "instagram" in platforms and now.astimezone(timezone_of(brand)).isoweekday() == min(posting.days(brand))

    made, errors = 0, []
    for brief in due:
        send_at = max(brief.planned_for or now, now + timedelta(hours=1))
        try:
            if reel:
                reel = False
                await draft_reel(brand, brief.id, send_at=send_at)
            else:
                await draft_brief(brand, brief.id, platform=platforms[(count + made) % len(platforms)], send_at=send_at)
            made += 1
        except Exception as e:  # one bad topic must not stop the others
            error = str(e) or type(e).__name__
            logger.error("Draft for %s failed: %s", label(brand), error)
            errors.append(error)
            async with SessionLocal() as session:
                await session.execute(update(Brief).where(Brief.id == brief.id).values(status="failed"))
                await session.commit()
            await write_audit("engine", "draft_failed", str(brief.id), {"error": error[:500]})
    if errors and not made:
        raise RuntimeError(f"No draft could be made: {errors[0]}"[:500])
    return made


class CannotRedo(Exception):
    """Why this post has no topic to draft again, in words for the reviewer."""


async def claim_again(brand_id, post_id) -> uuid.UUID:
    """Checks the post and takes its topic, so two presses make one draft. Returns the topic's id."""
    async with SessionLocal() as session:
        post = await session.get(Post, post_id)
        if not post or post.brand_id != brand_id:
            raise CannotRedo("Post not found")
        if post.state != "review":
            raise CannotRedo("Only a post waiting for review can be made again")
        version = (await session.execute(select(DraftVersion).where(DraftVersion.post_id == post_id)
                                         .order_by(DraftVersion.version.desc()).limit(1))).scalars().first()
        brief_id = (version.content or {}).get("brief_id") if version else None
        if not brief_id:
            raise CannotRedo("This post was not made by the new engine, so it has no topic to redo")
        taken = await session.execute(update(Brief).where(
            Brief.id == uuid.UUID(brief_id), Brief.brand_id == brand_id, Brief.status != "drafting",
        ).values(status="drafting"))
        if not taken.rowcount:
            raise CannotRedo("Another one is already being made")
        # Its own caption must not count against the new one.
        post.caption_vec = None
        post.error = None
        await session.commit()
    return uuid.UUID(brief_id)


async def make_again(brand: Brand, post_id, brief_id) -> None:
    """Drafts the topic once more. The old post is set aside only when the new one exists."""
    async with SessionLocal() as session:
        old = await session.get(Post, post_id)
        platform, is_reel = old.platform, old.format == "reel"
        send_at = None if old.is_test else old.scheduled_at or datetime.now(timezone.utc) + timedelta(hours=1)
    try:
        if is_reel:
            await draft_reel(brand, brief_id, send_at=send_at)
        else:
            await draft_brief(brand, brief_id, platform=platform, send_at=send_at)
    except Exception as e:
        error = str(e) or type(e).__name__
        logger.error("Another draft for %s failed: %s", label(brand), error)
        async with SessionLocal() as session:
            await session.execute(update(Brief).where(Brief.id == brief_id).values(status="drafted"))
            await session.execute(update(Post).where(Post.id == post_id).values(
                error=f"A fresh one could not be made: {error}"[:500]))
            await session.commit()
        await write_audit("engine", "draft_again_failed", str(post_id), {"error": error[:500]})
        return
    async with SessionLocal() as session:
        await session.execute(update(Post).where(Post.id == post_id, Post.state == "review").values(state="skipped"))
        await session.commit()
    await write_audit("engine", "draft_replaced", str(post_id), {})
