"""AI-made background scenes for posts that are not about a real item (FR-052 to
FR-054), and the router that picks who makes them: the free allowance first, a
paid model only if one is set, and a provider that keeps failing is rested.

The image never carries words: the layout adds them. One found to contain
lettering is thrown away."""
import asyncio
import base64
import logging
import time
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone

import httpx
from sqlalchemy import func, select

from brain import usage, vision
from config import settings
from db.models import UsageCost
from db.session import SessionLocal
from engine import cutout
from storage.r2 import get_public_url, upload_buffer

logger = logging.getLogger("worker.scenes")

# Never a product, offer, listing or result: the real thing comes from a real photo.
SCENE_TYPES = {"announcement", "service", "event"}
RESERVE = 0.2  # of the free allowance, kept for edits the owner asks for
RESTING_AFTER, RESTING_SECONDS = 3, 15 * 60
_failures: dict[str, tuple[int, float]] = {}  # provider -> (in a row, when the last one was)


@dataclass
class Scene:
    """Stands where a photo record would, in one draft."""
    r2_key: str
    focus_x: float
    focus_y: float
    provider: str
    model: str
    id: None = None
    protect: dict | None = None


def prompt_for(brand, topic: str) -> str:
    return (
        f"Photograph of a real-looking setting for a {brand.vertical or 'small business'} post about: {topic[:200]}. "
        "Soft natural light, uncluttered, one clear subject low in the frame with calm empty space above it. "
        "No text, no letters, no numbers, no logos, no signs, no screens with writing, no people's faces."
    )


def rested(provider: str) -> bool:
    count, when = _failures.get(provider, (0, 0.0))
    return count >= RESTING_AFTER and time.monotonic() - when < RESTING_SECONDS


async def used_today(provider: str) -> int:
    """Images from this provider since 00:00 UTC, when the free allowance resets."""
    midnight = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    async with SessionLocal() as session:
        return int(await session.scalar(select(func.count()).select_from(UsageCost).where(
            UsageCost.provider == provider, UsageCost.stage == "scene", UsageCost.created_at >= midnight)) or 0)


async def _cloudflare(client: httpx.AsyncClient, prompt: str) -> tuple[bytes, str, float]:
    model = settings.CLOUDFLARE_IMAGE_MODEL
    response = await client.post(
        f"https://api.cloudflare.com/client/v4/accounts/{settings.CLOUDFLARE_ACCOUNT_ID}/ai/run/{model}",
        headers={"Authorization": f"Bearer {settings.CLOUDFLARE_AI_TOKEN}"},
        files={"prompt": (None, prompt), "width": (None, "1088"), "height": (None, "1360")},
    )
    response.raise_for_status()
    return base64.b64decode(response.json()["result"]["image"]), model, 0.0


async def _openrouter(client: httpx.AsyncClient, prompt: str) -> tuple[bytes, str, float]:
    model = settings.IMAGE_FALLBACK_MODEL
    response = await client.post(
        "https://openrouter.ai/api/v1/images",
        headers={"Authorization": f"Bearer {settings.OPENROUTER_API_KEY}"},
        json={"model": model, "prompt": prompt},
    )
    response.raise_for_status()
    body = response.json()
    return base64.b64decode(body["data"][0]["b64_json"]), model, float((body.get("usage") or {}).get("cost") or 0)


async def routes(brand) -> list:
    """(name, call) in the order to try them."""
    found = []
    allowance = int(settings.CLOUDFLARE_IMAGES_PER_DAY * (1 - RESERVE))
    if settings.CLOUDFLARE_ACCOUNT_ID and settings.CLOUDFLARE_AI_TOKEN and await used_today("cloudflare") < allowance:
        found.append(("cloudflare", _cloudflare))
    if settings.IMAGE_FALLBACK_MODEL and settings.OPENROUTER_API_KEY and not await usage.over_budget(brand):
        found.append(("openrouter", _openrouter))
    return [(name, call) for name, call in found if not rested(name)]


async def _record(brand, provider: str, model: str, cost: float, outcome: str) -> None:
    async with SessionLocal() as session:
        session.add(UsageCost(brand_id=brand.id, stage="scene", provider=provider, model=model,
                              cost_usd=cost, outcome=outcome))
        await session.commit()


async def make(brand, topic: str, prompt: str | None = None) -> Scene | None:
    """None when nobody can make one now, or the result had lettering in it."""
    for provider, call in await routes(brand):
        try:
            async with httpx.AsyncClient(timeout=90.0) as client:
                data, model, cost = await call(client, prompt or prompt_for(brand, topic))
            key = f"brands/{brand.id}/scenes/{uuid.uuid4()}.jpg"
            kind = "image/png" if data[:4] == b"\x89PNG" else "image/jpeg"
            upload_buffer(key, data, kind)
            seen = await vision._analyze_asset(f"{settings.R2_PUBLIC_URL}/{key}", brand_id=brand.id)
        except Exception as e:
            count = _failures.get(provider, (0, 0.0))[0] + 1
            _failures[provider] = (count, time.monotonic())
            logger.warning("%s could not make a scene: %s", provider, e)
            continue
        _failures.pop(provider, None)
        await _record(brand, provider, model, cost, "has_text" if seen.has_text else "ok")
        if seen.has_text:
            logger.warning("Scene from %s had lettering in it and was discarded", provider)
            continue
        return Scene(key, seen.focus_x, seen.focus_y, provider, model)
    return None


# Posts about a real item, where the item itself must be the real photo.
CUTOUT_TYPES = {"product", "offer"}


def backdrop_for(brand) -> str:
    return (
        f"Empty photo backdrop for a {brand.vertical or 'small business'}: a plain wall and floor in soft natural "
        "light. Nothing stands in the middle or lower half. No furniture, no products, no people, no text, no logos."
    )


async def place_product(brand, topic: str, photo) -> Scene | None:
    """The real item on a made background. None keeps the original photo."""
    if getattr(photo, "has_people", False) or not await routes(brand):
        return None
    try:
        url = photo.r2_key if photo.r2_key.startswith("http") else get_public_url(photo.r2_key)
        async with httpx.AsyncClient(timeout=60.0) as client:
            original = await client.get(url)
            original.raise_for_status()
            product = await asyncio.to_thread(cutout.lift, original.content)
            if product is None:
                return None
            scene = await make(brand, topic, backdrop_for(brand))
            if scene is None:
                return None
            behind = await client.get(get_public_url(scene.r2_key))
            behind.raise_for_status()
        key = f"brands/{brand.id}/scenes/{uuid.uuid4()}.jpg"
        upload_buffer(key, await asyncio.to_thread(cutout.stand, behind.content, product), "image/jpeg")
    except Exception as e:  # the real photo is always there to fall back on
        logger.warning("The product could not be placed on a background: %s", e)
        return None
    return Scene(key, 0.5, 0.65, scene.provider, scene.model, id=photo.id)
