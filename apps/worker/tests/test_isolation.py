"""Brands keep to themselves (SC-011, SC-013)."""
import asyncio
import json
import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from config import settings
from jobs import compose_batch

FIELDS = ("name", "logo_url", "social_handle", "phone", "website", "about", "vertical", "caption_language",
          "primary_color", "accent_color", "light_color", "dark_color", "muted_color", "secondary_color",
          "ink_color", "font_heading", "font_body")


def brand(**values):
    base = dict.fromkeys(FIELDS)
    base.update(id=uuid.uuid4(), slug="slug", show_brand_mark=True, voice=None, monthly_budget_usd=None,
                target_platforms=["instagram"])
    return SimpleNamespace(**{**base, **values})


@pytest.mark.asyncio
async def test_two_brands_share_no_name_colour_logo_or_contact(monkeypatch):
    # The installation's own settings belong to the first brand only.
    for name, value in (("BRAND_NAME", "Installed Name"), ("BRAND_PHONE", "+92 300 0000000"),
                        ("BRAND_WEBSITE", "installed.example"), ("BRAND_PRIMARY_COLOR", "#123456"),
                        ("BRAND_LOGO_URL", "https://installed.example/logo.png")):
        monkeypatch.setattr(settings, name, value)
    one = brand(slug="alpha", name="Alpha Dental", phone="+92 311 1111111", website="alpha.example",
                primary_color="#aa0000", logo_url="https://alpha.example/a.png")
    two = brand(slug="beta", name="Beta School")  # nothing else filled in

    first, second = [await compose_batch._build_brand_tokens(b) for b in (one, two)]

    text = json.dumps(second)
    for leaked in ("Alpha", "alpha", "311 1111111", "#aa0000", "Installed", "300 0000000", "#123456", "installed"):
        assert leaked not in text
    assert first["wordmark"] != second["wordmark"] and second["phone"] is None and second["logoUrl"] is None


@pytest.mark.asyncio
async def test_ten_brands_and_one_that_fails_or_hangs_stop_nobody(monkeypatch):
    brands = [brand(slug=f"b{i}", name=f"B{i}") for i in range(10)]
    done = []

    async def compose(one):
        if one.slug == "b2":
            raise RuntimeError("broken")
        if one.slug == "b5":
            await asyncio.sleep(60)
        done.append(one.slug)

    monkeypatch.setattr(compose_batch, "list_brands", AsyncMock(return_value=brands))
    monkeypatch.setattr(compose_batch, "_claim_due", AsyncMock(side_effect=lambda found, _: found))
    monkeypatch.setattr(compose_batch.usage, "over_budget", AsyncMock(return_value=False))
    monkeypatch.setattr(compose_batch, "compose_for_brand", compose)
    monkeypatch.setattr("engine.daily.uses_new_engine", lambda one: False)
    monkeypatch.setattr(compose_batch, "write_audit", AsyncMock())
    monkeypatch.setattr(compose_batch, "BRAND_TIME_LIMIT", 0.2)

    await compose_batch.compose_batch()

    assert done == [f"b{i}" for i in range(10) if i not in (2, 5)]
    assert compose_batch.write_audit.await_count == 2
