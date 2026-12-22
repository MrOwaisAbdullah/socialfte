"""Puts one group of test briefs in a brand's queue, to be drafted by the
"make test drafts" job.

    uv run python -m scripts.load_test_briefs <brand-slug> <group>
"""
import asyncio
import sys
from pathlib import Path

import yaml
from sqlalchemy import select

from db.models import Brand, Brief
from db.session import SessionLocal

GROUPS = yaml.safe_load((Path(__file__).parent.parent / "testset" / "briefs.yaml").read_text(encoding="utf-8"))


async def main(slug: str, group: str) -> None:
    async with SessionLocal() as session:
        brand = (await session.execute(select(Brand).where(Brand.slug == slug))).scalar_one()
        for content_type, topic, angle in GROUPS[group]:
            session.add(Brief(brand_id=brand.id, content_type=content_type,
                              payload={"topic": topic, "angle": angle, "audience": "", "fact_ids": []}))
        await session.commit()
    print(f"Added {len(GROUPS[group])} briefs to {slug}.")


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[2] not in GROUPS:
        raise SystemExit(f"Give a brand slug and one of: {', '.join(GROUPS)}")
    asyncio.run(main(*sys.argv[1:]))
