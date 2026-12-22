import base64
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from engine import scenes

BRAND = SimpleNamespace(id="b", vertical="clinic", monthly_budget_usd=None)


@pytest.fixture
def world():
    scenes._failures.clear()
    with patch.object(scenes, "upload_buffer") as upload, patch.object(scenes, "_record", AsyncMock()) as record, \
         patch.object(scenes, "used_today", AsyncMock(return_value=0)), \
         patch.object(scenes.usage, "over_budget", AsyncMock(return_value=False)), \
         patch.object(scenes.settings, "CLOUDFLARE_ACCOUNT_ID", "a"), \
         patch.object(scenes.settings, "CLOUDFLARE_AI_TOKEN", "t"), \
         patch.object(scenes.settings, "IMAGE_FALLBACK_MODEL", "m"), \
         patch.object(scenes.settings, "OPENROUTER_API_KEY", "k"):
        yield SimpleNamespace(upload=upload, record=record)


def seen(has_text=False):
    return SimpleNamespace(has_text=has_text, focus_x=0.5, focus_y=0.6)


@pytest.mark.asyncio
async def test_the_free_provider_goes_first_and_lettering_is_discarded(world):
    image = (b"\xff\xd8jpg", "model", 0.0)
    with patch.object(scenes, "_cloudflare", AsyncMock(return_value=image)), \
         patch.object(scenes, "_openrouter", AsyncMock(return_value=image)) as paid, \
         patch.object(scenes.vision, "_analyze_asset", AsyncMock(side_effect=[seen(), seen(True), seen()])):
        assert (await scenes.make(BRAND, "new timings")).provider == "cloudflare"
        paid.assert_not_awaited()
        assert (await scenes.make(BRAND, "new timings")).provider == "openrouter"


@pytest.mark.asyncio
async def test_a_failing_provider_is_rested_and_the_allowance_keeps_a_reserve(world):
    with patch.object(scenes, "_cloudflare", AsyncMock(side_effect=RuntimeError("down"))), \
         patch.object(scenes, "_openrouter", AsyncMock(side_effect=RuntimeError("down"))):
        for _ in range(3):
            assert await scenes.make(BRAND, "t") is None
        assert await scenes.routes(BRAND) == []
    scenes._failures.clear()
    limit = scenes.settings.CLOUDFLARE_IMAGES_PER_DAY
    with patch.object(scenes, "used_today", AsyncMock(return_value=int(limit * 0.8))):
        assert [name for name, _ in await scenes.routes(BRAND)] == ["openrouter"]


def test_scenes_are_never_made_for_real_items():
    assert not scenes.SCENE_TYPES & {"product", "offer", "listing", "testimonial", "before_after", "case_study"}
