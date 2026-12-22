"""Checks that need a real Postgres. Set TEST_DATABASE_URL to an EMPTY, throwaway
database with pgvector available. Skipped otherwise. CI always runs them."""
import asyncio
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import AsyncMock, patch

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import select, text, update
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

URL = os.environ.get("TEST_DATABASE_URL", "")
pytestmark = pytest.mark.skipif(not URL, reason="TEST_DATABASE_URL not set")
DB_DIR = Path(__file__).resolve().parent.parent / "db"


@pytest_asyncio.fixture
async def db():
    engine = create_async_engine(URL.replace("postgresql://", "postgresql+asyncpg://", 1))
    schema = f"t_{os.urandom(6).hex()}"  # each test gets its own, dropped afterwards
    async with engine.begin() as conn:
        await conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
        await conn.execute(text("CREATE EXTENSION IF NOT EXISTS pgcrypto"))
        await conn.execute(text(f"CREATE SCHEMA {schema}"))
    scoped = create_async_engine(
        engine.url, connect_args={"server_settings": {"search_path": f"{schema},public"}}
    )
    async with scoped.connect() as conn:
        raw = (await conn.get_raw_connection()).driver_connection
        for name in ("schema.sql", "schema_concepts.sql"):
            await raw.execute((DB_DIR / name).read_text(encoding="utf-8"))
    yield scoped
    await scoped.dispose()
    async with engine.begin() as conn:
        await conn.execute(text(f"DROP SCHEMA {schema} CASCADE"))
    await engine.dispose()


@pytest_asyncio.fixture
async def publishing(db):
    """publish_due wired to the test database, with sending and messages faked."""
    from jobs import publish_due as job

    Session = async_sessionmaker(db, expire_on_commit=False)
    with patch.object(job, "SessionLocal", Session), \
         patch.object(job, "write_audit", AsyncMock()), \
         patch.object(job, "send", AsyncMock()) as notify, \
         patch.object(job, "get_token", AsyncMock(return_value=None)) as token, \
         patch.object(job.settings, "META_PAGE_TOKEN", ""), \
         patch.object(job, "_dispatch_publisher", AsyncMock(return_value="ext-1")) as dispatch:
        yield {"job": job, "Session": Session, "dispatch": dispatch, "notify": notify, "token": token}


async def _add(Session, **values):
    from db.models import Post

    async with Session() as s:
        post = Post(**{"platform": "facebook", "format": "image", "state": "approved", **values})
        s.add(post)
        await s.commit()
        return post.id


async def _read(Session, post_id):
    from db.models import Post, Publication

    async with Session() as s:
        post = await s.get(Post, post_id)
        pubs = (await s.execute(select(Publication).where(Publication.post_id == post_id))).scalars().all()
        return post, [p.status for p in pubs]


@pytest.mark.asyncio
async def test_schema_matches_models(db):
    from db.models import Base

    async with db.connect() as conn:
        rows = await conn.execute(text(
            "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = current_schema()"
        ))
        actual = {(t, c) for t, c in rows}
    expected = {(t.name, c.name) for t in Base.metadata.tables.values() for c in t.columns}
    assert expected - actual == set()


@pytest.mark.asyncio
async def test_overlapping_runs_send_once(publishing):
    async def slow(_post):
        await asyncio.sleep(0.2)
        return "ext-1"

    publishing["dispatch"].side_effect = slow
    post_id = await _add(publishing["Session"])
    await asyncio.gather(*(publishing["job"].publish_due() for _ in range(4)))
    assert publishing["dispatch"].await_count == 1
    post, statuses = await _read(publishing["Session"], post_id)
    assert (post.state, post.external_id, statuses) == ("published", "ext-1", ["published"])


@pytest.mark.asyncio
@pytest.mark.parametrize("error,state,status", [
    (httpx.ReadTimeout("slow"), "publish_unknown", "unknown"),
    (RuntimeError("crashed after sending"), "publish_unknown", "unknown"),
    (ValueError("bad image"), "failed", "failed"),
])
async def test_unclear_result_is_never_resent(publishing, error, state, status):
    publishing["dispatch"].side_effect = error
    post_id = await _add(publishing["Session"])
    await publishing["job"].publish_due()
    await publishing["job"].publish_due()
    assert publishing["dispatch"].await_count == 1
    post, statuses = await _read(publishing["Session"], post_id)
    assert (post.state, statuses) == (state, [status])


@pytest.mark.asyncio
async def test_crash_while_sending_goes_to_a_person(publishing):
    from db.models import Publication

    post_id = await _add(publishing["Session"], state="publishing",
                         updated_at=datetime.now(timezone.utc) - timedelta(hours=2))
    async with publishing["Session"]() as s:
        s.add(Publication(post_id=post_id, platform="facebook"))
        await s.commit()
    await publishing["job"].publish_due()
    post, statuses = await _read(publishing["Session"], post_id)
    assert (post.state, statuses) == ("publish_unknown", ["unknown"])
    publishing["dispatch"].assert_not_awaited()


@pytest.mark.asyncio
async def test_expiring_login_holds_and_tells_once(publishing):
    publishing["token"].return_value = {"expires_at": datetime.now(timezone.utc) + timedelta(days=3)}
    post_id = await _add(publishing["Session"])
    await publishing["job"].publish_due()
    await publishing["job"].publish_due()
    post, _ = await _read(publishing["Session"], post_id)
    assert post.state == "approved" and post.error.startswith("Held:")
    assert publishing["notify"].await_count == 1
    publishing["dispatch"].assert_not_awaited()


@pytest.mark.asyncio
async def test_tiktok_handover_is_not_called_published(publishing):
    publishing["dispatch"].return_value = None
    post_id = await _add(publishing["Session"], platform="tiktok", format="video")
    await publishing["job"].publish_due()
    post, statuses = await _read(publishing["Session"], post_id)
    assert (post.state, post.published_at, statuses) == ("tiktok_ready", None, ["delivered_as_draft"])


@pytest.mark.asyncio
async def test_daily_limit_and_pause(publishing):
    job = publishing["job"]
    for _ in range(3):
        await _add(publishing["Session"])
    with patch.object(job.settings, "PUBLISH_PAUSED", True):
        await job.publish_due()
    assert publishing["dispatch"].await_count == 0
    with patch.object(job.settings, "CAP_FACEBOOK_PER_DAY", 2):
        await job.publish_due()
    assert publishing["dispatch"].await_count == 2
