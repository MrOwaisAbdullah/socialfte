"""Regression tests for specs/006-content-engine-v2 Phase 0."""
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from zoneinfo import ZoneInfo

import pytest
from fastapi import HTTPException

from scheduling import cron_to_trigger, humanize_cron, trigger_to_cron

ROOT = Path(__file__).resolve().parents[3]


@pytest.mark.parametrize("cron,weekdays,shown", [
    ("0 5 * * 0", {6}, "0 5 * * 0"),
    ("0 5 * * 7", {6}, "0 5 * * 0"),
    ("0 5 * * sun", {6}, "0 5 * * 0"),
    ("0 5 * * 1-5", {0, 1, 2, 3, 4}, "0 5 * * 1,2,3,4,5"),
    ("0 5 * * 5-1", {4, 5, 6, 0}, "0 5 * * 0,1,5,6"),
    ("0 5 * * *", set(range(7)), "0 5 * * *"),
])
def test_weekday_and_timezone(cron, weekdays, shown):
    tz = ZoneInfo("Asia/Karachi")
    trigger = cron_to_trigger(cron, "Asia/Karachi")
    fires, now = [], datetime(2026, 12, 1, tzinfo=tz)
    for _ in range(14):
        now = trigger.get_next_fire_time(None, now)
        fires.append(now)
        now += timedelta(minutes=1)
    assert {f.weekday() for f in fires} == weekdays
    assert {(f.hour, f.utcoffset()) for f in fires} == {(5, timedelta(hours=5))}
    assert trigger_to_cron(trigger) == shown


def test_saved_sunday_schedule_still_reads_as_sunday():
    assert humanize_cron(trigger_to_cron(cron_to_trigger("0 5 * * 0", "UTC"))) == "Weekly on Sunday at 5:00 AM"


@pytest.mark.parametrize("configured,given,ok", [
    ("s3cret", "s3cret", True), ("s3cret", "wrong", False), ("s3cret", None, False),
    ("", "", False), ("", None, False),
])
def test_internal_calls_need_the_secret(configured, given, ok):
    import main

    request = SimpleNamespace(headers={"x-internal-secret": given} if given is not None else {})
    with patch.object(main.settings, "RENDER_INTERNAL_SECRET", configured):
        if ok:
            main._require_secret(request, "x-internal-secret")
        else:
            with pytest.raises(HTTPException) as e:
                main._require_secret(request, "x-internal-secret")
            assert e.value.status_code == 401


@pytest.mark.asyncio
async def test_worker_will_not_start_without_secret():
    import main

    with patch.object(main.settings, "RENDER_INTERNAL_SECRET", ""):
        with pytest.raises(RuntimeError, match="RENDER_INTERNAL_SECRET"):
            async with main.lifespan(main.app):
                pass


def test_every_still_template_gets_its_required_props():
    from jobs.compose_batch import NEEDS_FACTS, STILL_TEMPLATES, _build_image_props

    source = (ROOT / "apps/dashboard/components/templates/registry.ts").read_text(encoding="utf-8")
    registry = {
        slug: re.findall(r"'(\w+)'", props)
        for slug, props in re.findall(r"^  '?([\w-]+)'?: \{.*?requiredProps: \[(.*?)\]", source, re.S | re.M)
    }
    assert set(registry) == STILL_TEMPLATES
    for slug, required in registry.items():
        if slug in NEEDS_FACTS:
            with pytest.raises(ValueError):
                _build_image_props(slug, "https://x/a.jpg", "Caption", "Headline")
        else:
            props = _build_image_props(slug, "https://x/a.jpg", "Caption", "Headline")
            assert all(props.get(k) for k in required), slug


def test_every_video_template_builds_props():
    from jobs.compose_batch import NEEDS_FACTS, VIDEO_COMPOSITION_MAP, _build_video_props

    for slug, composition in VIDEO_COMPOSITION_MAP.items():
        if slug not in NEEDS_FACTS:
            assert _build_video_props(composition, "https://x/a.jpg", "Headline")["imageUrl"]
    with pytest.raises(ValueError):
        _build_video_props("PriceReveal", "https://x/a.jpg", "Headline")


@pytest.mark.parametrize("hours,done,expected", [
    (5, set(), None), (25, set(), "24h"), (25, {"24h"}, None), (100, set(), None),
    (24 * 7 + 1, {"24h"}, "7d"), (24 * 7 + 1, {"24h", "7d"}, None), (24 * 30, set(), None),
])
def test_each_metric_age_is_measured_once(hours, done, expected):
    from jobs.collect_metrics import _due_window

    post = SimpleNamespace(id="p", published_at=datetime.now(timezone.utc) - timedelta(hours=hours))
    assert _due_window(post, {("p", w) for w in done}) == expected


@pytest.mark.asyncio
async def test_youtube_columns_are_read_by_name(tmp_path):
    from jobs import collect_metrics as job

    token = tmp_path / "token.json"
    token.write_text("{}")
    creds = MagicMock(expired=False, scopes=["https://www.googleapis.com/auth/yt-analytics.readonly"])
    api = MagicMock()
    api.reports().query().execute.return_value = {
        "columnHeaders": [{"name": n} for n in ("video", "views", "likes", "comments", "shares")],
        "rows": [["abc123", 500, 40, 3, 2]],
    }
    post = SimpleNamespace(id="p", external_id="abc123", published_at=datetime.now(timezone.utc))
    with patch.object(job.settings, "YOUTUBE_TOKEN_PATH", str(token)), \
         patch("google.oauth2.credentials.Credentials.from_authorized_user_file", return_value=creds), \
         patch.object(job.googleapiclient.discovery, "build", return_value=api):
        assert await job._fetch_youtube_metrics(post) == {"reach": 500, "likes": 40, "comments": 3, "shares": 2}


def test_prompts_are_found():
    from brain.base import load_prompt

    for name in ("SOUL.md", "BRAND.md", "skills/caption-writer.md", "skills/caption-reviewer.md", "skills/asset-tagging.md"):
        assert load_prompt(name), name
