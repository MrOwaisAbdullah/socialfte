"""What the models are told about a brand. Everything here comes from the brand's
own record, never from code."""
from sqlalchemy import select, update

from brain.base import REPO
from db.models import FIRST_BRAND, Brand
from db.session import SessionLocal


def brand_profile(brand: Brand) -> str:
    lines = [f"Brand: {brand.name or brand.slug}"]
    if brand.vertical:
        lines.append(f"Line of business: {brand.vertical}")
    if brand.about:
        lines.append(f"What it sells: {brand.about}")
    guide = (brand.voice or {}).get("guide")
    if guide:
        lines.append(f"Brand guide:\n{guide}")
    else:
        lines.append("No brand guide yet. State no price, offer, number or claim that the item details do not give.")
    return "\n".join(lines)


async def adopt_brand_file() -> bool:
    """Once, for the brand this installation already ran: BRAND.md becomes its
    voice guide, so its captions keep the same facts and tone."""
    path = REPO / "BRAND.md"
    if not path.exists():
        return False
    async with SessionLocal() as session:
        brand = (await session.execute(select(Brand).where(Brand.id == FIRST_BRAND))).scalar_one_or_none()
        if brand is None or brand.voice is not None or brand.status != "active":
            return False
        await session.execute(update(Brand).where(Brand.id == FIRST_BRAND)
                              .values(voice={"guide": path.read_text(encoding="utf-8")}))
        await session.commit()
    return True
