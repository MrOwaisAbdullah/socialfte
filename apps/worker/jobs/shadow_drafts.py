"""Makes a few test drafts with the new engine, so they can be compared with the
current ones. Runs only when someone presses "Run now": each draft costs model calls."""
import logging

from sqlalchemy import select, update

from audit import write_audit
from brain import usage
from db.brands import label, list_brands
from db.models import Brand, Brief
from db.session import SessionLocal
from engine.pipeline import draft_brief
from engine.planner import plan_week
from job_runs import current_trigger

logger = logging.getLogger("worker.shadow_drafts")

PER_RUN = 3


async def _open_briefs(brand: Brand) -> list:
    async with SessionLocal() as session:
        return list((await session.execute(
            select(Brief.id).where(Brief.brand_id == brand.id, Brief.status == "proposed")
            .order_by(Brief.planned_for.asc().nulls_last()).limit(PER_RUN)
        )).scalars())


async def _draft_for(brand: Brand) -> None:
    briefs = await _open_briefs(brand)
    if not briefs:
        await plan_week(brand, count=PER_RUN)
        briefs = await _open_briefs(brand)
    for brief_id in briefs:
        try:
            await draft_brief(brand, brief_id)
        except Exception as e:  # one bad topic must not stop the others
            error = str(e) or type(e).__name__
            logger.error("Test draft for %s failed: %s", label(brand), error)
            async with SessionLocal() as session:
                await session.execute(update(Brief).where(Brief.id == brief_id).values(status="failed"))
                await session.commit()
            await write_audit("engine", "test_draft_failed", str(brief_id), {"error": error[:500]})


async def shadow_drafts():
    if current_trigger.get() != "manual":
        return
    failures = []
    for brand in await list_brands():
        try:
            if not await usage.over_budget(brand):
                await _draft_for(brand)
        except Exception as e:
            logger.error("Test drafts for %s failed: %s", label(brand), e)
            failures.append(f"{label(brand)}: {e}")
    if failures:  # so the Automations page shows the run as failed, with the reason
        raise RuntimeError("; ".join(failures)[:1000])
