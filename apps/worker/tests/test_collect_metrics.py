"""Tests for the metrics collector — Week 4, US4.

Verifies a successful post writes a metrics row for both windows, a draft-only post
is skipped without raising, and missing yt-analytics scope is handled gracefully.
"""
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from db.accounts import Account
from db.models import FIRST_BRAND


def _make_scalar_result(rows):
    """Create an execute result mock that returns rows via .scalars().all()"""
    scalar = MagicMock()
    scalar.all.return_value = rows
    result = MagicMock()
    result.scalars.return_value = scalar
    result.all.return_value = []  # no measurements stored yet
    return result


def _make_post(id_str, platform="facebook", state="published", external_id="ext-1"):
    post = MagicMock(spec=["id", "platform", "state", "external_id", "published_at", "brand_id"])
    post.id = id_str
    post.platform = platform
    post.state = state
    post.external_id = external_id
    post.brand_id = FIRST_BRAND
    post.published_at = datetime.now(timezone.utc) - timedelta(hours=25)
    return post


@pytest.fixture(autouse=True)
def mock_deps():
    with patch("jobs.collect_metrics.SessionLocal") as mock_session_factory:
        mock_session = AsyncMock()
        mock_session_factory.return_value.__aenter__ = AsyncMock(return_value=mock_session)
        mock_session_factory.return_value.__aexit__ = AsyncMock(return_value=False)
        yield {"session": mock_session}


@pytest.mark.asyncio
async def test_collect_metrics_writes_rows(mock_deps):
    """A successful Facebook post with an external_id writes the measurement its age allows."""
    from jobs.collect_metrics import collect_metrics

    mock_post = _make_post("post-1", platform="facebook")
    mock_session = mock_deps["session"]

    async def execute_side_effect(stmt, **kwargs):
        return _make_scalar_result([mock_post])

    mock_session.execute = execute_side_effect
    account = Account(FIRST_BRAND, "facebook", "page", "tok")

    with patch("jobs.collect_metrics.get_account", AsyncMock(return_value=account)), \
         patch("jobs.collect_metrics._fetch_page_insights", new_callable=AsyncMock) as mock_fetch:
        mock_fetch.return_value = {"reach": 100, "likes": 10, "saves": 5, "comments": 2, "shares": 3}
        await collect_metrics()
        assert mock_fetch.call_count == 1  # 25 hours old: only the 24h measurement is due
        written = [c.args[0] for c in mock_session.add.call_args_list if hasattr(c.args[0], "window")]
        assert [(m.window, m.reach) for m in written] == [("24h", 100)]


@pytest.mark.asyncio
async def test_manual_post_skipped(mock_deps):
    """A manually-posted post (no external_id) is skipped without raising."""
    from jobs.collect_metrics import collect_metrics

    mock_post = _make_post("post-2", external_id=None)
    mock_session = mock_deps["session"]

    async def execute_side_effect(stmt, **kwargs):
        return _make_scalar_result([mock_post])

    mock_session.execute = execute_side_effect

    with patch("jobs.collect_metrics._fetch_page_insights", new_callable=AsyncMock) as mock_fetch:
        await collect_metrics()
        mock_fetch.assert_not_called()


@pytest.mark.asyncio
async def test_youtube_shorts_dispatches_to_fetch_youtube_metrics(mock_deps):
    """A published youtube_shorts post with an external_id calls _fetch_youtube_metrics.

    (The missing-scope skip itself lives inside _fetch_youtube_metrics, which reads
    the real token file's granted scopes — see test_youtube_missing_scope_skipped
    below for that behavior in isolation.)
    """
    from jobs.collect_metrics import collect_metrics

    mock_post = _make_post("post-3", platform="youtube_shorts")
    mock_session = mock_deps["session"]

    async def execute_side_effect(stmt, **kwargs):
        return _make_scalar_result([mock_post])

    mock_session.execute = execute_side_effect

    with patch("jobs.collect_metrics.get_account", AsyncMock(return_value=None)), \
         patch("jobs.collect_metrics._fetch_youtube_metrics", new_callable=AsyncMock) as mock_fetch:
        mock_fetch.return_value = None
        await collect_metrics()
        mock_fetch.assert_called_once_with(mock_post, None)


@pytest.mark.asyncio
async def test_youtube_missing_scope_skipped(tmp_path):
    """_fetch_youtube_metrics skips (returns None) when the token file lacks
    yt-analytics.readonly, without raising."""
    from jobs.collect_metrics import _fetch_youtube_metrics

    token_file = tmp_path / "token.json"
    token_file.write_text("{}", encoding="utf-8")

    mock_post = _make_post("post-3", platform="youtube_shorts")
    mock_creds = MagicMock(expired=False, scopes=["https://www.googleapis.com/auth/youtube.upload"])

    with patch("jobs.collect_metrics.settings") as mock_settings, \
         patch("google.oauth2.credentials.Credentials.from_authorized_user_file", return_value=mock_creds):
        mock_settings.YOUTUBE_TOKEN_PATH = str(token_file)

        result = await _fetch_youtube_metrics(mock_post)

        assert result is None
