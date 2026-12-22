"""Performance metrics collector — Week 4, US4.

Collects published-post performance data (reach, likes, saves, comments, shares) on
a recurring schedule for platforms that expose it via API. Runs every 6 hours by
default (COLLECT_METRICS_CRON).

Per FR-009: manually-posted/draft-only posts are skipped without failing the run.
Per research.md Decision 4: Meta Graph API GET /{id}?fields=insights is broken
since ~May 2026. All insight fetches use the POST batch syntax (?ids=...) instead.
Per research.md Decision 5: YouTube credentials missing yt-analytics.readonly scope
are skipped with the reason recorded, not a hard failure.
"""
import json
import logging
from datetime import datetime, timedelta, timezone

import httpx
from sqlalchemy import select

from audit import write_audit
from config import settings
from db.accounts import Account, get_account
from db.models import FIRST_BRAND, Metric, Post
from db.session import SessionLocal

logger = logging.getLogger("worker.collect_metrics")

try:
    import googleapiclient.discovery
    import googleapiclient.errors
except ImportError:
    googleapiclient = None  # type: ignore[assignment]


async def _fetch_page_insights(post: Post, access_token: str) -> dict | None:
    """Fetch Facebook Page post insights via the Graph API.

    Uses POST batch syntax (?ids=...) per research.md Decision 4 — the GET
    /{id}?fields=insights endpoint has been broken since ~May 2026.
    Returns a dict with reach/likes/comments/shares or None if unavailable.
    """
    if not post.external_id:
        return None
    async with httpx.AsyncClient() as client:
        url = f"https://graph.facebook.com/{settings.META_GRAPH_VERSION}/"
        params = {
            "ids": post.external_id,
            "fields": "insights.metric(post_total_media_view_unique,post_reactions_like_total),shares,comments.limit(0).summary(true)",
            "access_token": access_token,
        }
        resp = await client.post(url, params=params, timeout=15.0)
        if resp.status_code != 200:
            logger.warning("Facebook insights fetch failed for %s: %s", post.id, resp.text[:200])
            return None
        data = resp.json()
        post_data = data.get(post.external_id, {})
        return {
            "reach": _get_insight_value(post_data, "post_total_media_view_unique"),
            "likes": _get_insight_value(post_data, "post_reactions_like_total"),
            "comments": post_data.get("comments", {}).get("summary", {}).get("total_count"),
            "saves": None,  # Facebook does not report saves for Page posts
            "shares": post_data.get("shares", {}).get("count"),
        }


def _get_insight_value(data: dict, metric_name: str) -> int | None:
    """Extract a metric value from the Graph API insights response format.

    Handles both direct response (data.insights.data) and batch response
    where data is already extracted from under the post ID key.
    """
    insights = data.get("insights", {}).get("data", [])
    for entry in insights:
        if entry.get("name") == metric_name:
            values = entry.get("values", [])
            if values:
                return values[-1].get("value")
    return None


async def _fetch_instagram_insights(post: Post, ig_user_id: str, access_token: str) -> dict | None:
    """Fetch Instagram media insights via the Graph API.

    Uses the same POST batch syntax (?ids=...) as Facebook Page posts, per
    research.md Decision 4 — the single-ID GET /{media-id}?fields=insights pattern
    has been broken (400 Authorization Error) for page tokens since ~May 2026, and
    that break applies to Instagram Business media insights the same way it does to
    Facebook Page posts, not just the Facebook side.
    """
    if not post.external_id:
        return None
    async with httpx.AsyncClient() as client:
        url = f"https://graph.facebook.com/{settings.META_GRAPH_VERSION}/"
        params = {
            "ids": post.external_id,
            "fields": "insights.metric(reach,likes,saved,comments,shares)",
            "access_token": access_token,
        }
        resp = await client.post(url, params=params, timeout=15.0)
        if resp.status_code != 200:
            logger.warning("Instagram insights fetch failed for %s: %s", post.id, resp.text[:200])
            return None
        data = resp.json().get(post.external_id, {})
        insights = data.get("insights", {}).get("data", [])
        result = {}
        for entry in insights:
            name = entry.get("name", "")
            values = entry.get("values", [])
            value = values[-1].get("value") if values else None
            if name == "reach":
                result["reach"] = value
            elif name == "likes":
                result["likes"] = value
            elif name == "saved":
                result["saves"] = value
            elif name == "comments":
                result["comments"] = value
            elif name == "shares":
                result["shares"] = value
        return result or None


async def _fetch_youtube_metrics(post: Post, account: Account | None = None) -> dict | None:
    """Fetch YouTube video analytics via the YouTube Reporting API.

    Uses reports.query with dimensions=video, filters=video==<id>.

    YouTube credentials are NOT stored in the `credentials` DB table — Week 3's
    publishers/youtube.py OAuth flow persists them to a local token file
    (YOUTUBE_TOKEN_PATH), a different mechanism than Meta/TikTok's DB-backed
    storage. Read from that same file here rather than assuming a `credentials`
    row exists for youtube_shorts (it never does).

    Checks the token's actual granted `scopes` (a real attribute on the loaded
    Credentials object) for yt-analytics.readonly before calling the API — tokens
    issued before that scope was added to SCOPES (research.md Decision 5) will be
    missing it and are skipped, not treated as a hard failure. This does NOT
    attempt interactive re-auth (unlike publishers/youtube.py's get_creds()) since
    this runs from an unattended cron job — a missing/unrefreshable token is
    logged and skipped, never blocks on a browser flow.
    """
    if not post.external_id:
        return None
    from pathlib import Path

    from google.auth.transport.requests import Request
    from google.oauth2.credentials import Credentials

    if account is not None and account.brand_id != FIRST_BRAND:
        # Another brand's stored sign-in. The token file is the first brand's.
        if not account.access_token:
            return None
        creds = Credentials.from_authorized_user_info(json.loads(account.access_token))
    else:
        if not settings.YOUTUBE_TOKEN_PATH:
            return None
        token_path = Path(settings.YOUTUBE_TOKEN_PATH)
        if not token_path.exists():
            logger.info("No YouTube token file at %s, skipping metrics for post %s", token_path, post.id)
            return None
        creds = Credentials.from_authorized_user_file(str(token_path))

    if creds.expired and creds.refresh_token:
        creds.refresh(Request())

    if "https://www.googleapis.com/auth/yt-analytics.readonly" not in (creds.scopes or []):
        logger.info("YouTube token missing yt-analytics.readonly scope — skipping metrics for post %s", post.id)
        return None

    try:
        youtube_analytics = googleapiclient.discovery.build("youtubeAnalytics", "v2", credentials=creds)
        published = post.published_at or datetime.now(timezone.utc)
        response = youtube_analytics.reports().query(
            ids="channel==MINE",
            startDate=published.strftime("%Y-%m-%d"),
            endDate=datetime.now(timezone.utc).strftime("%Y-%m-%d"),
            metrics="views,likes,comments,shares",
            dimensions="video",
            filters=f"video=={post.external_id}",
        ).execute()
        rows = response.get("rows") or []
        if not rows:
            return None
        # Dimensions come before metrics, so read by header name, not position.
        values = dict(zip((h["name"] for h in response["columnHeaders"]), rows[0]))
        return {
            "reach": values.get("views"),
            "likes": values.get("likes"),
            "comments": values.get("comments"),
            "shares": values.get("shares"),
        }
    except googleapiclient.errors.HttpError as e:
        if "accessNotConfigured" in str(e) or "yt-analytics" in str(e):
            logger.warning("YouTube analytics not configured for post %s — skipping", post.id)
            return None
        raise


async def _write_metric(post: Post, window, metrics: dict | None, error: str | None = None):
    async with SessionLocal() as session:
        session.add(
            Metric(
                brand_id=post.brand_id,
                post_id=post.id,
                window=window,
                reach=metrics.get("reach") if metrics else None,
                likes=metrics.get("likes") if metrics else None,
                saves=metrics.get("saves") if metrics else None,
                comments=metrics.get("comments") if metrics else None,
                shares=metrics.get("shares") if metrics else None,
                error=error,
            )
        )
        await session.commit()


async def _write_audit(action: str, subject_id: str, payload: dict):
    await write_audit("collect_metrics", action, subject_id, payload)


async def collect_metrics():
    """Collect performance metrics for published posts.
    
    Iterates all published posts with external_ids. For each, fetches metrics
    from the appropriate platform API and writes rows to the metrics table.
    Isolates per-post failures so one broken post doesn't abort the entire run.
    """
    logger.info("Starting metrics collection")

    async with SessionLocal() as session:
        published = (
            await session.execute(
                select(Post).where(
                    Post.state == "published",
                    Post.external_id.isnot(None),
                    Post.platform.in_(["facebook", "instagram", "youtube_shorts"]),
                )
            )
        ).scalars().all()

    if not published:
        logger.info("No published posts with external IDs to collect metrics for")
        return

    async with SessionLocal() as session:
        done = {
            (post_id, window)
            for post_id, window in (
                await session.execute(select(Metric.post_id, Metric.window).where(Metric.error.is_(None)))
            ).all()
        }

    for post in published:
        window = _due_window(post, done)
        if window is None:
            continue
        try:
            await _collect_for_post(post, window)
        except Exception as e:
            logger.error("Failed to collect metrics for post %s: %s", post.id, e)
            await _write_metric(post, window, None, error=str(e)[:500])


# window -> (earliest age, latest age). Platform totals are lifetime figures, so
# a "24h" figure read on day 5 would be wrong. A missed window stays empty.
WINDOWS = {
    "24h": (timedelta(hours=24), timedelta(hours=48)),
    "7d": (timedelta(days=7), timedelta(days=9)),
}


def _due_window(post: Post, done: set) -> str | None:
    """The one measurement this post is old enough for and does not have yet."""
    if not post.published_at:
        return None
    age = datetime.now(timezone.utc) - post.published_at
    for window, (earliest, latest) in WINDOWS.items():
        if earliest <= age < latest and (post.id, window) not in done:
            return window
    return None


async def _collect_for_post(post: Post, window: str):
    platform = post.platform
    metrics = None

    # Each post is measured with its own brand's account.
    account = await get_account(post.brand_id, platform)
    if platform == "facebook" and account and account.access_token:
        metrics = await _fetch_page_insights(post, account.access_token)
    elif platform == "instagram" and account and account.access_token:
        metrics = await _fetch_instagram_insights(post, account.external_id, account.access_token)
    elif platform == "youtube_shorts":
        metrics = await _fetch_youtube_metrics(post, account)

    if metrics is not None:
        await _write_metric(post, window, metrics)

    await _write_audit(
        "metrics_collected" if metrics is not None else "metrics_unavailable",
        str(post.id),
        {"platform": platform, "window": window},
    )
