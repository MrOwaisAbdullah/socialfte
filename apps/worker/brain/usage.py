"""What each model call cost, per brand, and the brand's monthly limit."""
import logging
import uuid
from datetime import datetime, timezone

from sqlalchemy import func, select

from config import settings
from db.brands import timezone_of
from db.models import Brand, UsageCost
from db.session import SessionLocal

logger = logging.getLogger("worker.usage")

# USD per million tokens (input, output), for models litellm has no price for.
PRICES = {
    "deepseek/deepseek-v4.1-flash-1214": (0.02, 0.10),
    "~deepseek/deepseek-v4-flash-latest": (0.06, 0.18),
    "google/gemini-3.8-flash": (0.825, 4.125),
    "google/gemini-3.7-flash": (0.75, 3.75),
    "deepseek/deepseek-v4-flash-vision-exp": (0.22, 0.66),
    "openai/text-embedding-3-small": (0.02, 0.0),
}


def cost_of(model: str, tokens_in: int, tokens_out: int) -> float | None:
    """None when the price is not known."""
    if model.endswith(":free"):
        return 0.0
    if model in PRICES:
        per_in, per_out = PRICES[model]
        return (tokens_in * per_in + tokens_out * per_out) / 1_000_000
    try:
        import litellm

        return sum(litellm.cost_per_token(
            model=f"openrouter/{model}", prompt_tokens=tokens_in, completion_tokens=tokens_out))
    except Exception:
        return None


async def record(brand_id, stage: str, model: str, result) -> None:
    """Store the cost of an Agents SDK run. Never breaks the work it is counting."""
    if not brand_id:
        return
    try:
        usage = result.context_wrapper.usage
        tokens_in, tokens_out = int(usage.input_tokens), int(usage.output_tokens)
        cost = cost_of(model, tokens_in, tokens_out)
        async with SessionLocal() as session:
            session.add(UsageCost(
                brand_id=uuid.UUID(str(brand_id)), stage=stage, provider="openrouter", model=model,
                units={"input_tokens": tokens_in, "output_tokens": tokens_out},
                cost_usd=cost or 0, outcome="ok" if cost is not None else "unpriced",
            ))
            await session.commit()
    except Exception as e:
        logger.warning("Could not record the cost of a %s call: %s", stage, e)


async def spent_this_month(brand: Brand | None = None) -> float:
    """One brand's spend in its own month, or everyone's when no brand is given."""
    now = datetime.now(timezone_of(brand) if brand else timezone.utc)
    start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    query = select(func.coalesce(func.sum(UsageCost.cost_usd), 0)).where(UsageCost.created_at >= start)
    if brand:
        query = query.where(UsageCost.brand_id == brand.id)
    async with SessionLocal() as session:
        return float(await session.scalar(query) or 0)


async def over_budget(brand: Brand) -> bool:
    overall = settings.MONTHLY_BUDGET_USD
    if overall is not None and await spent_this_month() >= overall:
        return True
    if brand.monthly_budget_usd is None:
        return False
    return await spent_this_month(brand) >= float(brand.monthly_budget_usd)
