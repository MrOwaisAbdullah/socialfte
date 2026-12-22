"""Makes one test reel. Only when someone presses "Run now": it costs model calls,
voice and GitHub minutes."""
from brain import usage
from db.brands import label, list_brands
from engine.reels import draft_reel
from job_runs import current_trigger
from jobs.shadow_drafts import _open_briefs
from engine.planner import plan_week


async def shadow_reel():
    if current_trigger.get() != "manual":
        return
    failures = []
    for brand in await list_brands():
        try:
            if await usage.over_budget(brand):
                continue
            briefs = await _open_briefs(brand)
            if not briefs:
                await plan_week(brand, count=1)
                briefs = await _open_briefs(brand)
            if briefs:
                await draft_reel(brand, briefs[0])
        except Exception as e:
            failures.append(f"{label(brand)}: {e}")
    if failures:
        raise RuntimeError("; ".join(failures)[:1000])
