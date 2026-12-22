"""Turns one brief into a rendered test draft: ground, write, choose a layout,
render, save. Test drafts can be looked at but never approved or published."""
import hashlib
import json
import random
import logging
import uuid

import httpx
from sqlalchemy import select

from audit import write_audit
from brain.base import embed
from composer import anti_repeat
from config import settings
from db.models import Asset, Brand, Brief, DraftVersion, Fact, Post, Rendition, Source
from db.session import SessionLocal
from engine import designer, ground, learning, protect, review, scenes, sources, writer
from engine.packs import pack_for
from jobs.compose_batch import _build_brand_tokens
from templates import FAMILIES

WIDTH, HEIGHT = 1080, 1350
MAX_REPAIRS = 2  # for a failed measurement; then the draft is thrown away
logger = logging.getLogger("worker.pipeline")


class BadRender(Exception):
    """No version of the image passed the measurements."""


async def render(brand_id, family: str, props: dict, tokens: dict, aspect: str = "feed") -> dict:
    """{url, measured}. The same layout and words are only rendered once."""
    request = {"templateId": family, "props": props, "aspect": aspect, "brandId": str(brand_id), "brand": tokens}
    request["requestId"] = hashlib.sha256(json.dumps(request, sort_keys=True, default=str).encode()).hexdigest()[:40]
    async with httpx.AsyncClient(timeout=120.0) as client:
        response = await client.post(
            f"{settings.RENDER_INTERNAL_URL}/api/internal/render",
            headers={"x-render-secret": settings.RENDER_INTERNAL_SECRET},
            json=request,
        )
        response.raise_for_status()
        return response.json()["outputs"][0]


async def caption_vector(brand_id, caption: str) -> list[float]:
    """For a post that may be published: refuses a caption close to a recent one."""
    vector = await embed(caption)
    if not await anti_repeat.check_caption(brand_id, vector):
        raise ValueError("The caption is too close to a recent one")
    return vector


async def draft_brief(brand: Brand, brief_id: uuid.UUID, seed: int | None = None,
                      platform: str = "instagram", send_at=None) -> uuid.UUID:
    """Returns the new post's id. Raises without saving anything if a step fails.
    Without `send_at` it is a test draft, which can never be approved or published."""
    seed = random.randrange(2**31) if seed is None else seed
    async with SessionLocal() as session:
        brief = await session.get(Brief, brief_id)
        facts = list((await session.execute(select(Fact).where(Fact.brand_id == brand.id))).scalars())
        assets = list((await session.execute(select(Asset).where(Asset.brand_id == brand.id))).scalars())
        recent = list((await session.execute(
            select(DraftVersion).where(DraftVersion.brand_id == brand.id)
            .order_by(DraftVersion.created_at.desc()).limit(10)
        )).scalars())
        notes, penalty = await learning.lessons(session, brand.id) if learning.enabled(brand) else ("", {})
        story, wanted = [], (brief.payload or {}).get("source_ids") or []
        if brief.content_type in sources.SOURCE_TYPES:
            rows = (await session.execute(select(Source).where(
                Source.brand_id == brand.id, Source.id.in_([uuid.UUID(i) for i in wanted])))).scalars()
            # Still enough today: a draft never rests on a story that has gone stale.
            story = next(iter(sources.stories(list(rows), brief.content_type)), [])
            if not story:
                raise ValueError("The sources for this topic are no longer enough or have expired")

    payload = brief.payload or {}
    pack = pack_for(brand.vertical)
    urdu = (brand.caption_language or "").lower() in ("ur", "urdu")
    topic = payload.get("topic") or ""
    chosen = ground.pick_facts(facts, payload.get("fact_ids") or [], topic)
    used = [r.content.get("asset_id") for r in recent if r.content.get("asset_id")]
    photo = ground.pick_photo(assets, topic, used)
    surfaces = [(r.tokens or {}).get("surface") for r in recent]
    scene = None
    if photo is None and getattr(brand, "ai_images", False) is True and brief.content_type in scenes.SCENE_TYPES:
        photo = scene = await scenes.make(brand, topic)
    elif (photo is not None and getattr(brand, "ai_images", False) is True
          and brief.content_type in scenes.CUTOUT_TYPES and seed % 2 == 0):
        placed = await scenes.place_product(brand, topic, photo)
        if placed is not None:
            photo = scene = placed
    tokens = await _build_brand_tokens(brand)
    brand_tokens = {k: v for k, v in tokens.items() if k not in ("id", "profile") and v is not None}

    async def attempt(number: int, exclude: set, shorter: bool = False, photo=photo, bad_surface=None) -> dict:
        # A photo added a moment ago, or a scene just made, has not been looked at yet.
        if photo is not None and getattr(photo, "protect", False) is None:
            try:
                photo.protect = await protect.for_asset(photo)
            except Exception as e:
                logger.warning("Faces and subject not found in %s: %s", photo.r2_key, e)
        found = getattr(photo, "protect", None) or {}
        # When nothing stands out, words are never laid over the photo (art direction, 1).
        if "size" in found and not found.get("subject") and not found.get("faces"):
            exclude = exclude | {"photo_hero"}
        family, scores = designer.choose(brief.content_type, photo is not None, chosen,
                                         [r.layout_family for r in recent], seed + number, urdu, exclude, penalty)
        carousel = family == designer.CAROUSEL
        limits = dict(designer.CAROUSEL_LIMITS[urdu] if carousel else FAMILIES[family]["limitsUr" if urdu else "limits"])
        needs = designer.CAROUSEL_NEEDS if carousel else FAMILIES[family].get("needs", [])
        if shorter:
            limits["headline"] = int(limits["headline"] * 0.7)
        look = designer.style([bad_surface, *surfaces] if bad_surface else surfaces, seed + number, urdu)
        shown = photo if family in designer.PHOTO_FAMILIES or family == "checklist" else None
        message = await writer.write(brand, {**payload, "content_type": brief.content_type}, chosen, pack,
                                     photo=shown, limits=limits, required=needs, sources=story, notes=notes)
        if carousel:
            pages = designer.slides(message, look, urdu)
        else:
            photo_url = f"{settings.R2_PUBLIC_URL.rstrip('/')}/{shown.r2_key}" if shown else None
            page = designer.props(family, message, chosen, photo_url, limits, look, urdu,
                                  sources.credit(story) if story else "")
            if photo_url and page.get("imageUrl") and shown.focus_x is not None and shown.focus_y is not None:
                page["focus"] = f"{round(shown.focus_x * 100)}% {round(shown.focus_y * 100)}%"
            if photo_url and page.get("imageUrl"):
                if getattr(shown, "protect", None):
                    page["protect"] = shown.protect
                if pack.render_label and (shown is scene or getattr(shown, "is_render", False) is True):
                    page["disclosure"] = pack.render_label
            pages = [(family, page)]
        outputs = [await render(brand.id, layout, props, brand_tokens) for layout, props in pages]
        failures = [f for o in outputs for f in (o.get("measured") or {}).get("failures") or []]
        return {"family": family, "scores": scores, "look": look, "shown": shown, "message": message,
                "pages": [{"layout": layout, "props": props} for layout, props in pages],
                "urls": [o["url"] for o in outputs],
                "measured": {**(outputs[0].get("measured") or {}), "failures": failures}, "seed": seed + number}

    failed: set = set()
    for number in range(MAX_REPAIRS + 1):
        draft = await attempt(number, failed)
        problems = draft["measured"].get("failures") or []
        if not problems:
            break
        logger.warning("Layout %s failed its checks: %s", draft["family"], "; ".join(problems)[:500])
        failed.add(draft["family"])
    else:
        raise BadRender(f"no layout passed the checks: {'; '.join(problems)}"[:500])

    checks = {"measured": draft["measured"], "repairs": number}
    try:
        first = await review.look_at(brand.id, draft["urls"][0], payload)
        checks["vision"] = {"score": first.score, "note": first.note, "repairs": first.repairs}
        if first.score < review.GOOD and first.repairs:
            other_photo = ground.pick_photo(assets, topic, [*used, str(draft["shown"].id)]) \
                if "change_photo" in first.repairs and draft["shown"] and draft["shown"] is not scene else photo
            keep = not {"change_variant", "change_crop", "change_photo"} & set(first.repairs)
            again = await attempt(
                number + 1, failed if keep else failed | {draft["family"]},
                shorter="shorten_headline" in first.repairs, photo=other_photo,
                bad_surface=draft["look"]["surface"],
            )
            if not again["measured"].get("failures"):
                second = await review.look_at(brand.id, again["urls"][0], payload)
                if second.score > first.score:
                    draft = again
                    checks |= {"measured": again["measured"],
                               "vision": {"score": second.score, "note": second.note, "repairs": second.repairs}}
    except Exception as e:  # the scorer is not trusted yet: a person still reviews every draft
        logger.warning("Visual review did not run: %s", e)
        checks.setdefault("vision", {"error": str(e)[:300]})

    family, scores, look, shown = draft["family"], draft["scores"], draft["look"], draft["shown"]
    message, pages, urls, seed = draft["message"], draft["pages"], draft["urls"], draft["seed"]
    carousel = family == designer.CAROUSEL
    credit = f"Source: {sources.credit(story)}" if story else ""
    caption = "\n\n".join(filter(None, [message.caption.instagram, credit, " ".join(message.hashtags)]))
    content = {**message.model_dump(), "asset_id": str(shown.id) if shown and shown.id else None, "brief_id": str(brief.id),
               "pages": pages, "brand": brand_tokens}  # what the dashboard needs to re-render an edit
    if story:
        content["sources"] = [{"id": str(s.id), "url": s.url, "publisher": s.publisher,
                               "date": f"{s.published_at:%d %b %Y}"} for s in story]
        content["expires_at"] = sources.expiry(story, brief.content_type).isoformat()
    if pack.review_role:
        content["review_role"] = pack.review_role
    if scene is not None and shown is scene:
        content["ai_image"] = True  # shown to the reviewer; set the platform's AI label when posting
    vector = await caption_vector(brand.id, caption) if send_at else None
    async with SessionLocal() as session:
        post = Post(brand_id=brand.id, platform=platform, format="carousel" if carousel else "image", state="review",
                    is_test=send_at is None, scheduled_at=send_at, caption_vec=vector,
                    caption=caption, render_url=urls[0], asset_id=shown.id if shown else None)
        session.add(post)
        await session.flush()
        version = DraftVersion(
            brand_id=brand.id, post_id=post.id, version=1, content=content, layout_family=family,
            tokens={**look, "seed": seed, "scores": scores}, claims=content["claims"], created_by="engine",
            content_hash=hashlib.sha256(json.dumps(content, sort_keys=True, default=str).encode()).hexdigest(),
        )
        session.add(version)
        await session.flush()
        for position, url in enumerate(urls):
            session.add(Rendition(
                brand_id=brand.id, draft_version_id=version.id, role="slide" if carousel else "feed",
                position=position, url=url, mime="image/jpeg", width=WIDTH, height=HEIGHT, status="ready",
                checks=checks if position == 0 else None,
            ))
        await ground.mark_used(session, [shown.id] if shown and shown.id else [])
        (await session.get(Brief, brief.id)).status = "drafted"
        await session.commit()
        post_id = post.id
    await write_audit("engine", "draft_made" if send_at else "test_draft_made", str(post_id), {"layout": family, "surface": look["surface"]})
    return post_id
