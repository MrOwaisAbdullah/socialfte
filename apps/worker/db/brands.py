"""The brands and what each allows."""
import uuid
from zoneinfo import ZoneInfo

from sqlalchemy import select

from config import settings
from db.models import Brand
from db.session import SessionLocal


async def get_brand(brand_id: uuid.UUID) -> Brand | None:
    async with SessionLocal() as session:
        return await session.get(Brand, brand_id)


async def list_brands() -> list[Brand]:
    """Brands that work is done for, oldest first. A brand still in setup is
    included: drafting before it is finished is how it gets tried out."""
    async with SessionLocal() as session:
        result = await session.execute(
            select(Brand).where(Brand.status.not_in(["paused", "archived"])).order_by(Brand.created_at)
        )
        return list(result.scalars().all())


def may_publish(brand: Brand) -> bool:
    return brand.status not in ("paused", "archived") and not brand.publishing_paused


def timezone_of(brand: Brand) -> ZoneInfo:
    try:
        return ZoneInfo(brand.timezone or settings.SCHEDULER_TIMEZONE)
    except (KeyError, ValueError):
        return ZoneInfo(settings.SCHEDULER_TIMEZONE)


def label(brand: Brand) -> str:
    return brand.name or brand.slug
