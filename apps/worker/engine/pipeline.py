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
from engine import designer, ground, hooks, learning, posting, protect, review, scenes, sources, writer
from engine.packs import pack_for
from jobs.compose_batch import _build_brand_tokens
from templates import FAMILIES

CANDIDATES = 2  # finished designs made for each post, of which the better is kept
MAX_REPAIRS = 2  # tries spent on designs that fail; then the draft is thrown away
REMEMBERED = 20  # drafts looked back on for layouts, looks and headlines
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


def caption_for(message, platform: str, credit: str = "") -> str:
    """The caption written for this platform. Facebook posts read better with few hashtags."""
    texts = message.caption.model_dump()
    text = texts.get(platform) or texts.get({"youtube": "youtube_shorts"}.get(platform, "")) or texts["instagram"]
    tags = message.hashtags[:2] if platform == "facebook" else message.hashtags
    return "\n\n".join(filter(None, [text, credit, " ".join(tags)]))


def headline_of(version) -> str:
    pages = (version.content or {}).get("pages") or []
    return ((pages[0].get("props") or {}).get("headline") or "") if pages else ""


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
            .order_by(DraftVersion.created_at.desc()).limit(REMEMBERED)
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
    photo = ground.pick_photo(assets, topic, used, pack.subjects)
    looks = [r.tokens or {} for r in recent]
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

    try:
        lines = await hooks.propose(brand, {**payload, "content_type": brief.content_type}, chosen, pack,
                                    [headline_of(r) for r in recent], notes)
    except Exception as e:  # the writer then finds its own headline
        logger.warning("No headlines to choose from: %s", e)
        lines = []

    async def looked_at(photo) -> dict:
        """Where its subject and faces are. A photo added a moment ago has not been looked at yet."""
        if getattr(photo, "protect", False) is None:
            try:
                photo.protect = await protect.for_asset(photo)
            except Exception as e:
                logger.warning("Faces and subject not found in %s: %s", photo.r2_key, e)
        return getattr(photo, "protect", None) or {}

    def address(photo) -> str:
        return f"{settings.R2_PUBLIC_URL.rstrip('/')}/{photo.r2_key}"

    def framing(photo) -> dict:
        """How a layout has to treat this photo."""
        out = {}
        if photo.focus_x is not None and photo.focus_y is not None:
            out["focus"] = f"{round(photo.focus_x * 100)}% {round(photo.focus_y * 100)}%"
        if getattr(photo, "protect", None):
            out["protect"] = photo.protect
        if pack.render_label and (photo is scene or getattr(photo, "is_render", False) is True):
            out["disclosure"] = pack.render_label
        return out

    async def attempt(number: int, exclude: set, looks: list[dict], shorter: bool = False, photo=photo, same: dict | None = None) -> dict:
        """`same` is a draft whose layout and headline are kept while its look or length changes."""
        found = await looked_at(photo) if photo is not None else {}
        # When nothing stands out, words are never laid over the photo (art direction, 1).
        if "size" in found and not found.get("subject") and not found.get("faces"):
            exclude = exclude | designer.OVER_PHOTO
        others = ground.more_photos(assets, photo, topic) if photo is not None and photo is not scene else []
        for other in others:
            await looked_at(other)
        related = photo is not None and (photo is scene or bool(ground.subjects_in(topic, [photo], pack.subjects)))
        family, scores = (same["family"], same["scores"]) if same else designer.choose(
            brief.content_type, photo is not None, chosen, [r.layout_family for r in recent],
            seed + number, urdu, exclude, penalty, photos=1 + len(others), related=related)
        carousel = family == designer.CAROUSEL
        limits = dict(designer.CAROUSEL_LIMITS[urdu] if carousel else FAMILIES[family]["limitsUr" if urdu else "limits"])
        needs = designer.CAROUSEL_NEEDS if carousel else FAMILIES[family].get("needs", [])
        if shorter:
            limits["headline"] = int(limits["headline"] * 0.7)
        look = designer.style(looks, seed + number, urdu)
        # A layout that can do without a photo only takes one of its subject.
        shown = photo if family in designer.PHOTO_FAMILIES or (related and family in designer.MAY_SHOW_PHOTO) else None
        message = await writer.write(brand, {**payload, "content_type": brief.content_type}, chosen, pack,
                                     photo=shown, limits=limits, required=needs, sources=story, notes=notes,
                                     direction=designer.DIRECTIONS.get(family, ""),
                                     headline=hooks.pick(lines, same["number"] if same else number, question=family == "chat"))
        picture = {"imageUrl": address(shown), **framing(shown)} if shown else {}
        if carousel:
            pages = designer.slides(message, look, urdu, picture)
        else:
            page = designer.props(family, message, chosen, picture.get("imageUrl"), limits, look, urdu,
                                  sources.credit(story) if story else "", [{"url": address(o), **framing(o)} for o in others])
            if page.get("imageUrl"):
                page |= picture
            pages = [(family, page)]
        shape = posting.shape(brand, platform)
        outputs = [await render(brand.id, layout, props, brand_tokens, aspect=shape) for layout, props in pages]
        failures = [f for o in outputs for f in (o.get("measured") or {}).get("failures") or []]
        return {"family": family, "shape": shape, "scores": scores, "look": look, "shown": shown, "message": message,
                "photos": [shown, *(others if family == "photo_trio" else [])] if shown else [],
                "pages": [{"layout": layout, "props": props} for layout, props in pages],
                "urls": [o["url"] for o in outputs],
                "measured": {**(outputs[0].get("measured") or {}), "failures": failures}, "seed": seed + number, "number": number}

    # Two designs of the same post, each with its own layout, colours and headline.
    drafts, tried, repairs, trouble = [], set(), 0, None
    while len(drafts) < CANDIDATES and repairs <= MAX_REPAIRS:
        number = len(drafts) + repairs
        try:
            draft = await attempt(number, tried, [*(d["look"] for d in reversed(drafts)), *looks])
        except Exception as e:
            if drafts:  # one good design is enough
                logger.warning("Only one design was made: %s", e)
                break
            if not isinstance(e, writer.DraftRejected):
                raise
            trouble, repairs = e, repairs + 1
            continue
        tried.add(draft["family"])
        if failures := draft["measured"].get("failures"):
            logger.warning("Layout %s failed its checks: %s", draft["family"], "; ".join(failures)[:500])
            trouble, repairs = BadRender(f"no layout passed the checks: {'; '.join(failures)}"[:500]), repairs + 1
            continue
        drafts.append(draft)
    if not drafts:
        raise trouble

    draft, checks = drafts[0], {"repairs": repairs}
    try:
        best, reviews = await review.compare(brand.id, [d["urls"] for d in drafts], payload)
        draft, seen = drafts[best], reviews[best]
        checks["compared"] = [{"layout": d["family"], "score": r.score} for d, r in zip(drafts, reviews)]
        checks["vision"] = seen.model_dump(include={"note", "repairs"}) | {"score": seen.score}
        if seen.score < review.GOOD and seen.repairs:
            wanted = set(seen.repairs)
            other_photo = (ground.pick_photo(assets, topic, [*used, str(draft["shown"].id)], pack.subjects) or photo) \
                if "change_photo" in wanted and draft["shown"] and draft["shown"] is not scene else photo
            keep = not {"change_variant", "change_crop", "change_photo"} & wanted
            again = await attempt(
                CANDIDATES + repairs, tried, [draft["look"], *looks], shorter="shorten_headline" in wanted,
                photo=other_photo, same=draft if keep else None,
            )
            if not again["measured"].get("failures"):
                best, reviews = await review.compare(brand.id, [draft["urls"], again["urls"]], payload)
                checks["compared"].append({"layout": again["family"], "score": reviews[1].score})
                draft, seen = (draft, again)[best], reviews[best]
                checks["vision"] = seen.model_dump(include={"note", "repairs"}) | {"score": seen.score}
    except Exception as e:  # the scorer is not trusted yet: a person still reviews every draft
        logger.warning("Visual review did not run: %s", e)
        checks.setdefault("vision", {"error": str(e)[:300]})
    checks["measured"] = draft["measured"]

    family, scores, look, shown = draft["family"], draft["scores"], draft["look"], draft["shown"]
    message, pages, urls, seed = draft["message"], draft["pages"], draft["urls"], draft["seed"]
    carousel = family == designer.CAROUSEL
    credit = f"Source: {sources.credit(story)}" if story else ""
    caption = caption_for(message, platform, credit)
    content = {**message.model_dump(), "asset_id": str(shown.id) if shown and shown.id else None, "brief_id": str(brief.id),
               "pages": pages, "brand": brand_tokens, "shape": draft["shape"]}  # what the dashboard needs to re-render an edit
    if story:
        content["sources"] = [{"id": str(s.id), "url": s.url, "publisher": s.publisher,
                               "date": f"{s.published_at:%d %b %Y}"} for s in story]
        content["expires_at"] = sources.expiry(story, brief.content_type).isoformat()
    if pack.review_role:
        content["review_role"] = pack.review_role
    if scene is not None and shown is scene:
        content["ai_image"] = True  # shown to the reviewer; set the platform's AI label when posting
    vector = await caption_vector(brand.id, caption) if send_at else None
    width, height = posting.SHAPES[draft["shape"]]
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
                position=position, url=url, mime="image/jpeg", width=width, height=height, status="ready",
                checks=checks if position == 0 else None,
            ))
        await ground.mark_used(session, [p.id for p in draft["photos"] if p.id])
        (await session.get(Brief, brief.id)).status = "drafted"
        await session.commit()
        post_id = post.id
    await write_audit("engine", "draft_made" if send_at else "test_draft_made", str(post_id), {"layout": family, "surface": look["surface"]})
    return post_id
