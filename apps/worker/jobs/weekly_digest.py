"""Weekly performance digest — Week 4, US5.

Summarizes the past week's publishing activity and performance, sends the summary
to the configured notification channel (Discord).

Runs on WEEKLY_DIGEST_CRON (default Sundays at 05:00).
"""
import logging
from datetime import datetime, timedelta, timezone

from agents import Agent, ModelSettings, Runner
from sqlalchemy import select, func as sqlfunc

from audit import write_audit
from brain import usage
from brain.base import MODEL_MAP, model, load_prompt
from db.brands import label, list_brands
from db.models import Brand, Metric, Post
from db.session import SessionLocal

logger = logging.getLogger("worker.weekly_digest")


async def _query_weekly_data(brand_id) -> dict:
    """Query the past 7 days of posts and metrics for the digest."""
    week_ago = datetime.now(timezone.utc) - timedelta(days=7)
    async with SessionLocal() as session:
        posts = (
            await session.execute(
                select(Post).where(Post.brand_id == brand_id, Post.published_at >= week_ago).order_by(Post.published_at.desc())
            )
        ).scalars().all()

        metrics = (
            await session.execute(
                select(Metric).where(Metric.brand_id == brand_id, Metric.collected_at >= week_ago).order_by(Metric.collected_at.desc())
            )
        ).scalars().all()

        total_published = len(posts)
        by_platform = {}
        for p in posts:
            by_platform.setdefault(p.platform, {"count": 0, "external_ids": []})
            by_platform[p.platform]["count"] += 1
            if p.external_id:
                by_platform[p.platform]["external_ids"].append(p.external_id)

        top_reach = None
        for m in metrics:
            if m.reach and (top_reach is None or m.reach > top_reach[1]):
                top_reach = (m.post_id, m.reach)

        errors = []
        for p in posts:
            if p.error:
                errors.append({"post_id": str(p.id), "error": p.error})

        return {
            "total_published": total_published,
            "by_platform": by_platform,
            "top_reach": top_reach,
            "errors": errors,
            "metrics_count": len(metrics),
        }


async def _write_digest(weekly_data: dict, brand_id=None) -> str:
    """Call the judgement model to write the prose summary."""
    if weekly_data["total_published"] == 0:
        return "No posts were published this week."

    prompt = (
        f"Write a brief weekly performance summary based on this data:\n"
        f"- Total posts published: {weekly_data['total_published']}\n"
        f"- Per platform: {weekly_data['by_platform']}\n"
        f"- Top reach post ID: {weekly_data['top_reach']}\n"
        f"- Errors: {weekly_data['errors']}\n"
        f"- Total metric records: {weekly_data['metrics_count']}\n\n"
        f"Keep it to 2-3 paragraphs. Focus on what's working and what needs attention."
        f" Be direct and factual."
    )

    agent = Agent(
        name="WeeklyDigestWriter",
        instructions="You write short, factual performance summaries for a social media operator.",
        model=model("caption"),
        model_settings=ModelSettings(max_tokens=2000),
    )
    result = await Runner.run(agent, prompt)
    await usage.record(brand_id, "digest", MODEL_MAP["caption"], result)
    return result.final_output


async def weekly_digest():
    """A summary for every brand in turn."""
    for brand in await list_brands():
        try:
            await _digest_for_brand(brand)
        except Exception as e:
            logger.error("Weekly digest for %s failed: %s", label(brand), e)


async def _digest_for_brand(brand: Brand):
    """Generate and deliver the weekly performance summary."""
    logger.info("Starting weekly digest generation")

    data = await _query_weekly_data(brand.id)

    try:
        summary = await _write_digest(data, brand.id)
    except Exception as e:
        logger.error("Failed to generate weekly digest prose: %s", e)
        summary = f"Weekly digest generation failed: {e}"

    from notify.discord import send
    await send(f"**Weekly Digest: {label(brand)}**\n\n{summary}")

    await write_audit(
        "weekly_digest",
        "digest_generated",
        str(brand.id),
        {
            "total_published": data["total_published"],
            "summary_length": len(summary),
        },
    )

    logger.info("Weekly digest complete")
