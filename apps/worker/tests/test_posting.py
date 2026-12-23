"""A brand's posting schedule and the settings of the System page."""
from datetime import datetime, time
from types import SimpleNamespace

import pytest

import app_settings
from brain.base import MODEL_MAP, model
from config import settings
from engine import posting


def test_a_brand_without_a_schedule_keeps_the_built_in_way():
    brand = SimpleNamespace(posting=None)
    assert posting.per_day(brand) is None
    assert posting.queue(brand) == 15
    assert posting.days(brand) == set(range(1, 8))
    assert posting.times(brand) == []
    assert posting.shape(brand, "instagram") == "feed"


def test_dates_fill_each_posting_day_at_the_brands_times():
    friday = datetime(2026, 3, 6, 10, 0)
    got = posting.dates(friday, 4, 2, on={1, 5}, at=[time(12), time(18)])
    assert got == [datetime(2026, 3, 6, 12), datetime(2026, 3, 6, 18), datetime(2026, 3, 9, 12), datetime(2026, 3, 9, 18)]


def test_a_saved_model_is_used_by_the_next_call_and_can_be_taken_back():
    before = str(model("caption"))
    agents_model = model("caption")
    try:
        app_settings.apply({"MODEL_CAPTION": {"name": "made/up", "price": [1.0, 2.0]}, "PUBLISH_PAUSED": True})
        assert str(agents_model) == "litellm/openrouter/made/up"
        assert settings.PUBLISH_PAUSED and MODEL_MAP["caption"] == "made/up"
    finally:
        app_settings.apply({})
    assert str(agents_model) == before and not settings.PUBLISH_PAUSED


@pytest.mark.asyncio
async def test_a_wrong_setting_is_refused():
    with pytest.raises(app_settings.Refused):
        await app_settings.save({"OPENROUTER_API_KEY": "x"})
    with pytest.raises(app_settings.Refused):
        await app_settings.save({"CLOUDFLARE_IMAGES_PER_DAY": -1})
