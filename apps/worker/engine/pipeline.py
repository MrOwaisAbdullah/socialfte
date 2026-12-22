"""Turns one brief into a rendered test draft: ground, write, choose a layout,
render, save. Test drafts can be looked at but never approved or published."""
import hashlib
import json
import random
import uuid

import httpx
from sqlalchemy import select

from audit import write_audit
from config import settings
from db.models import Asset, Brand, Brief, DraftVersion, Fact, Post, Rendition
from db.session import SessionLocal
from engine import designer, ground, writer
from engine.packs import pack_for
from jobs.compose_batch import _build_brand_tokens
from templates import FAMILIES

WIDTH, HEIGHT = 1080, 1350


async def render(brand_id, family: str, props: dict, tokens: dict) -> str:
    async with httpx.AsyncClient(timeout=120.0) as client:
        response = await client.post(
            f"{settings.RENDER_INTERNAL_URL}/api/internal/render",
            headers={"x-render-secret": settings.RENDER_INTERNAL_SECRET},
            json={"templateId": family, "props": props, "aspect": "feed", "brandId": str(brand_id), "brand": tokens},
        )
        response.raise_for_status()
        return response.json()["url"]


async def draft_brief(brand: Brand, brief_id: uuid.UUID, seed: int | None = None) -> uuid.UUID:
    """Returns the new post's id. Raises without saving anything if a step fails."""
    seed = random.randrange(2**31) if seed is None else seed
    async with SessionLocal() as session:
        brief = await session.get(Brief, brief_id)
        facts = list((await session.execute(select(Fact).where(Fact.brand_id == brand.id))).scalars())
        assets = list((await session.execute(select(Asset).where(Asset.brand_id == brand.id))).scalars())
        recent = list((await session.execute(
            select(DraftVersion).where(DraftVersion.brand_id == brand.id)
            .order_by(DraftVersion.created_at.desc()).limit(10)
        )).scalars())

    payload = brief.payload or {}
    pack = pack_for(brand.vertical)
    urdu = (brand.caption_language or "").lower() in ("ur", "urdu")
    topic = payload.get("topic") or ""
    chosen = ground.pick_facts(facts, payload.get("fact_ids") or [], topic)
    photo = ground.pick_photo(assets, topic, [r.content.get("asset_id") for r in recent if r.content.get("asset_id")])
    family, scores = designer.choose(brief.content_type, photo is not None, chosen,
                                     [r.layout_family for r in recent], seed, urdu)
    limits = FAMILIES[family]["limitsUr" if urdu else "limits"]
    look = designer.style([(r.tokens or {}).get("surface") for r in recent], seed, urdu)
    shown = photo if family in designer.PHOTO_FAMILIES or family == "checklist" else None

    message = await writer.write(brand, {**payload, "content_type": brief.content_type}, chosen, pack,
                                 photo=shown, limits=limits, required=FAMILIES[family].get("needs", []))
    photo_url = f"{settings.R2_PUBLIC_URL.rstrip('/')}/{shown.r2_key}" if shown else None
    props = designer.props(family, message, chosen, photo_url, limits, look, urdu)
    tokens = await _build_brand_tokens(brand)
    url = await render(brand.id, family, props,
                       {k: v for k, v in tokens.items() if k not in ("id", "profile") and v is not None})

    caption = "\n\n".join(filter(None, [message.caption.instagram, " ".join(message.hashtags)]))
    content = {**message.model_dump(), "asset_id": str(shown.id) if shown else None, "brief_id": str(brief.id)}
    async with SessionLocal() as session:
        post = Post(brand_id=brand.id, platform="instagram", format="image", state="review", is_test=True,
                    caption=caption, render_url=url, asset_id=shown.id if shown else None)
        session.add(post)
        await session.flush()
        version = DraftVersion(
            brand_id=brand.id, post_id=post.id, version=1, content=content, layout_family=family,
            tokens={**look, "seed": seed, "scores": scores}, claims=content["claims"], created_by="engine",
            content_hash=hashlib.sha256(json.dumps([content, props], sort_keys=True).encode()).hexdigest(),
        )
        session.add(version)
        await session.flush()
        session.add(Rendition(brand_id=brand.id, draft_version_id=version.id, role="feed", url=url,
                              mime="image/jpeg", width=WIDTH, height=HEIGHT, status="ready"))
        (await session.get(Brief, brief.id)).status = "drafted"
        await session.commit()
        post_id = post.id
    await write_audit("engine", "test_draft_made", str(post_id), {"layout": family, "surface": look["surface"]})
    return post_id
