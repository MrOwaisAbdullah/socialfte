"""The new engine as a brand's daily drafter. Off until the owner chooses it on the
Brands page. Its posts are ordinary ones: they wait for a person like any other."""
import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select, update

from audit import write_audit
from config import settings
from db.brands import label, timezone_of
from db.models import Brand, Brief, Post
from db.session import SessionLocal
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
    """A brand that only posts video stays on the old drafting."""
    return (getattr(brand, "voice", None) or {}).get("engine") == "v2" and bool(platforms_of(brand))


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
    if len(briefs) < KEEP_PLANNED:
        await plan_week(brand, now)
        briefs = await _open_briefs(brand, now)
    due = [b for b in briefs if b.planned_for is None or b.planned_for <= now + AHEAD][:PER_RUN]
    platforms = platforms_of(brand)
    count = await _made_so_far(brand)
    # One reel a week, on the brand's Monday, where video can be rendered.
    reel = bool(settings.GITHUB_TOKEN) and "instagram" in platforms and now.astimezone(timezone_of(brand)).weekday() == 0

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
