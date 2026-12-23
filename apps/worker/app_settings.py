"""Settings an owner changes on the dashboard's System page. A saved one wins over
the environment variable of the same name. Removing it brings that one back.
Keys and passwords are not among them: those stay in the environment."""
import logging

import httpx
from sqlalchemy import delete, select

from brain import usage
from brain.base import MODEL_MAP, usable
from config import settings
from db.models import AppSetting
from db.session import SessionLocal

logger = logging.getLogger("worker.settings")

MODELS = {"MODEL_CAPTION": "caption", "MODEL_JUDGEMENT": "judgement", "MODEL_VISION": "vision"}
NUMBERS = {"CLOUDFLARE_IMAGES_PER_DAY": (0, 500), "NOTIFY_REVIEW_BATCH_LIMIT": (1, 100)}
NAMES = [*MODELS, "PUBLISH_PAUSED", *NUMBERS]
# Compared on this product's own writing, review and planning instructions, 2026-12-24.
SUGGESTED = ["deepseek/deepseek-v4.1-flash-1214", "google/gemini-3.8-flash", "google/gemini-3.5-flash-lite"]
CATALOGUE = "https://openrouter.ai/api/v1/models"

FROM_ENV = {name: getattr(settings, name) for name in NAMES}


class Refused(ValueError):
    """Why a value was not saved, in words for the owner."""


def apply(saved: dict) -> None:
    for name in NAMES:
        value = saved.get(name, FROM_ENV[name])
        if name in MODELS:
            if isinstance(value, dict):
                if value.get("price"):
                    usage.PRICES[value["name"]] = tuple(value["price"])
                value = value["name"]
            MODEL_MAP[MODELS[name]] = usable(MODELS[name], value)
        setattr(settings, name, value)


async def _saved() -> dict:
    async with SessionLocal() as session:
        return {row.name: row.value for row in (await session.execute(select(AppSetting))).scalars()}


async def load() -> None:
    apply(await _saved())


async def current() -> dict:
    saved = await _saved()
    return {
        "values": {name: getattr(settings, name) for name in NAMES},
        "defaults": FROM_ENV,
        "saved": [name for name in saved if name in NAMES],
        "suggested": SUGGESTED,
    }


async def _catalogue_entry(name: str) -> dict:
    async with httpx.AsyncClient(timeout=20.0) as client:
        response = await client.get(CATALOGUE)
        response.raise_for_status()
    found = next((m for m in response.json()["data"] if m["id"] == name), None)
    if not found:
        raise Refused(f"OpenRouter has no model called {name}")
    return found


async def _checked(name: str, value):
    if name in MODELS:
        if not isinstance(value, str) or not value.strip():
            raise Refused("Give a model name")
        entry = await _catalogue_entry(value.strip())
        if name == "MODEL_VISION" and "image" not in (entry.get("architecture") or {}).get("input_modalities", []):
            raise Refused(f"{entry['id']} cannot read pictures, so it cannot review designs")
        price = entry.get("pricing") or {}
        # Kept with the name, so the monthly limit can count what the model costs.
        return {"name": entry["id"], "price": [float(price.get(k) or 0) * 1_000_000 for k in ("prompt", "completion")]}
    if name == "PUBLISH_PAUSED":
        if not isinstance(value, bool):
            raise Refused("Publishing is either paused or not")
        return value
    low, high = NUMBERS[name]
    if type(value) is not int or not low <= value <= high:
        raise Refused(f"{name} must be a whole number from {low} to {high}")
    return value


async def save(changes: dict) -> dict:
    """{name: value, or None to go back to the environment's}. All or nothing."""
    unknown = sorted(set(changes) - set(NAMES))
    if unknown or not changes:
        raise Refused(f"Not a setting: {', '.join(unknown)}" if unknown else "Nothing to change")
    checked = {name: None if value is None else await _checked(name, value) for name, value in changes.items()}
    async with SessionLocal() as session:
        for name, value in checked.items():
            if value is None:
                await session.execute(delete(AppSetting).where(AppSetting.name == name))
            else:
                await session.merge(AppSetting(name=name, value=value))
        await session.commit()
    await load()
    return await current()
