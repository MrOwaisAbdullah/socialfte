"""Finds the faces and subject of photos that have not been looked at, old and new (T064)."""
import logging

from sqlalchemy import select

from db.models import Asset
from db.session import SessionLocal
from engine import protect

logger = logging.getLogger(__name__)
BATCH = 20


async def protect_photos() -> None:
    async with SessionLocal() as session:
        waiting = list((await session.execute(
            select(Asset).where(Asset.protect.is_(None), Asset.kind == "photo")
            .order_by(Asset.created_at.desc()).limit(BATCH))).scalars())
        for asset in waiting:
            try:
                asset.protect = await protect.for_asset(asset)
            except Exception as e:  # stored, so one bad file is not fetched for ever
                logger.warning("Photo %s could not be read: %s", asset.id, e)
                asset.protect = {"error": str(e)[:200]}
            await session.commit()
