"""Checks that need a real Postgres. Set TEST_DATABASE_URL to an EMPTY, throwaway
database with pgvector available. Skipped otherwise. CI always runs them."""
import asyncio
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import AsyncMock, patch

import asyncpg
import httpx
import pytest
import pytest_asyncio
from sqlalchemy import select, text, update
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from db import migrate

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
    from db import brands
    from jobs import publish_due as job

    Session = async_sessionmaker(db, expire_on_commit=False)
    with patch.object(job, "SessionLocal", Session), \
         patch.object(brands, "SessionLocal", Session), \
         patch.object(job, "write_audit", AsyncMock()), \
         patch.object(job, "send", AsyncMock()) as notify, \
         patch.object(job, "get_account", AsyncMock(return_value=None)) as account, \
         patch.object(job, "_dispatch_publisher", AsyncMock(return_value="ext-1")) as dispatch:
        yield {"job": job, "Session": Session, "dispatch": dispatch, "notify": notify, "account": account}


async def _add(Session, **values):
    from db.models import FIRST_BRAND, Post

    async with Session() as s:
        post = Post(**{"brand_id": FIRST_BRAND, "platform": "facebook", "format": "image", "state": "approved", **values})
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
    async def slow(*_):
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
    from db.models import FIRST_BRAND, Publication

    post_id = await _add(publishing["Session"], state="publishing",
                         updated_at=datetime.now(timezone.utc) - timedelta(hours=2))
    async with publishing["Session"]() as s:
        s.add(Publication(brand_id=FIRST_BRAND, post_id=post_id, platform="facebook"))
        await s.commit()
    await publishing["job"].publish_due()
    post, statuses = await _read(publishing["Session"], post_id)
    assert (post.state, statuses) == ("publish_unknown", ["unknown"])
    publishing["dispatch"].assert_not_awaited()


@pytest.mark.asyncio
async def test_expiring_login_holds_and_tells_once(publishing):
    from db.accounts import Account
    from db.models import FIRST_BRAND

    publishing["account"].return_value = Account(
        FIRST_BRAND, "facebook", expires_at=datetime.now(timezone.utc) + timedelta(days=3))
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


@pytest.mark.asyncio
async def test_each_brand_has_its_own_limit_and_pause(publishing):
    from db.models import Brand

    Session = publishing["Session"]
    async with Session() as s:
        other = Brand(slug="other", status="active", caps={"facebook": 1})
        paused = Brand(slug="resting", status="paused")
        s.add_all([other, paused])
        await s.commit()
    for brand_id in (other.id, other.id, paused.id):
        await _add(Session, brand_id=brand_id)
    first = await _add(Session)
    await publishing["job"].publish_due()
    sent = {call.args[0].brand_id for call in publishing["dispatch"].await_args_list}
    assert publishing["dispatch"].await_count == 2 and paused.id not in sent and other.id in sent
    assert (await _read(Session, first))[0].state == "published"


@pytest.mark.asyncio
async def test_planning_saves_a_week_and_carries_on_from_it(db):
    from db.models import FIRST_BRAND, Brand, Brief, ContentPillar
    from engine import planner, sources

    Session = async_sessionmaker(db, expire_on_commit=False)
    ideas = AsyncMock(side_effect=lambda brand, slots, used: [
        planner.Idea(topic=f"Topic {n}", angle="One point", audience="Buyers") for n in range(len(slots))])
    with patch.object(planner, "SessionLocal", Session), patch.object(planner, "write_audit", AsyncMock()), \
         patch.object(planner, "propose_topics", ideas), \
         patch.object(sources, "SessionLocal", Session):  # planning reads new source links first
        async with Session() as s:
            brand = await s.get(Brand, FIRST_BRAND)
        assert await planner.plan_week(brand) == 7
        assert await planner.plan_week(brand) == 7
        assert await planner.plan_week(brand) == 1  # the queue limit is 15
    async with Session() as s:
        days = sorted(b.planned_for.date() for b in (await s.execute(select(Brief))).scalars())
        pillars = (await s.execute(select(ContentPillar))).scalars().all()
    assert len(set(days)) == 15 and sum(float(p.target_share) for p in pillars) == pytest.approx(1)


@pytest.mark.asyncio
async def test_a_test_draft_is_saved_whole_and_is_never_published(db, publishing):
    from db.models import FIRST_BRAND, Brand, Brief, DraftVersion, Post, Rendition
    from engine import pipeline
    from tests.test_engine import message

    Session = publishing["Session"]
    async with Session() as s:
        brand = await s.get(Brand, FIRST_BRAND)
        brief = Brief(brand_id=FIRST_BRAND, content_type="faq", payload={"topic": "Care", "angle": "Dry cloth"})
        s.add(brief)
        await s.commit()
    with patch.object(pipeline, "SessionLocal", Session), patch.object(pipeline, "write_audit", AsyncMock()), \
         patch.object(pipeline, "render", AsyncMock(return_value={"url": "https://r.example/a.jpg", "measured": {}})), \
         patch.object(pipeline.review, "compare", AsyncMock(side_effect=RuntimeError("no model"))), \
         patch.object(pipeline.hooks, "propose", AsyncMock(side_effect=RuntimeError("no model"))), \
         patch.object(pipeline.writer, "write", AsyncMock(
             return_value=message(body_points=["One", "Two", "Three"]))):
        post_id = await pipeline.draft_brief(brand, brief.id, seed=1)
    async with Session() as s:
        post = await s.get(Post, post_id)
        version = (await s.execute(select(DraftVersion))).scalar_one()
        assert (await s.execute(select(Rendition))).scalar_one().url == post.render_url
        assert (await s.get(Brief, brief.id)).status == "drafted"
        assert post.is_test and post.state == "review" and version.layout_family in ("chat", "poster", "checklist", "type_led")
        post.state = "approved"  # even if something marks it approved
        await s.commit()
    await publishing["job"].publish_due()
    publishing["dispatch"].assert_not_awaited()


# ── Migrations ────────────────────────────────────────────────────────────────

V1 = Path(__file__).resolve().parent / "fixtures" / "schema_v1.sql"  # the schema before brands


@pytest_asyncio.fixture
async def empty():
    """Makes raw connections, each to a new empty schema."""
    admin = await asyncpg.connect(URL)
    await admin.execute("CREATE EXTENSION IF NOT EXISTS vector")
    await admin.execute("CREATE EXTENSION IF NOT EXISTS pgcrypto")
    made = []

    async def new():
        schema = f"m_{os.urandom(6).hex()}"
        await admin.execute(f"CREATE SCHEMA {schema}")
        conn = await asyncpg.connect(URL, server_settings={"search_path": f"{schema},public"})
        made.append((schema, conn))
        return schema, conn

    yield new
    for schema, conn in made:
        await conn.close()
        await admin.execute(f"DROP SCHEMA {schema} CASCADE")
    await admin.close()


async def _shape(conn, schema):
    columns = await conn.fetch(
        "SELECT table_name, column_name, udt_name, is_nullable, column_default "
        "FROM information_schema.columns WHERE table_schema = $1", schema)
    constraints = await conn.fetch(
        "SELECT conrelid::regclass::text, conname, pg_get_constraintdef(oid) "
        "FROM pg_constraint WHERE connamespace = $1::regnamespace", schema)
    indexes = await conn.fetch("SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = $1", schema)
    return (
        {tuple(r) for r in columns},
        {tuple(r) for r in constraints},
        {(r[0], r[1].replace(f"{schema}.", "")) for r in indexes},
    )


@pytest.mark.asyncio
async def test_new_and_upgraded_databases_match(empty):
    new_schema, new = await empty()
    old_schema, old = await empty()
    assert "schema.sql" in await migrate.apply(new)
    await old.execute(V1.read_text(encoding="utf-8"))
    assert await migrate.apply(old) == [p.name for p in migrate.migration_files()]
    for fresh, upgraded in zip(await _shape(new, new_schema), await _shape(old, old_schema)):
        assert fresh ^ upgraded == set()
    assert await migrate.apply(new) == [] and await migrate.apply(old) == []


@pytest.mark.asyncio
async def test_upgrade_keeps_every_record(empty):
    _, conn = await empty()
    await conn.execute(V1.read_text(encoding="utf-8"))
    await conn.execute("""
        INSERT INTO brand_config (key, brand_name, primary_color, setup_complete)
        VALUES ('default', 'Old Brand', '#123456', true);
        INSERT INTO assets (r2_key) VALUES ('a.jpg'), ('b.jpg');
        INSERT INTO posts (platform, format, state, published_at, scheduled_at, external_id) VALUES
          ('facebook', 'image', 'published', now(), NULL, 'x1'),
          ('tiktok', 'video', 'tiktok_ready', NULL, NULL, NULL),
          ('instagram', 'image', 'approved', NULL, NULL, NULL),
          ('instagram', 'image', 'approved', NULL, now() + interval '1 day', NULL);
        INSERT INTO metrics (post_id, "window", reach) SELECT id, '24h', 5 FROM posts WHERE external_id = 'x1';
    """)
    count = "SELECT (SELECT count(*) FROM assets), (SELECT count(*) FROM posts), (SELECT count(*) FROM metrics)"
    before = tuple(await conn.fetchrow(count))
    await migrate.apply(conn)
    assert tuple(await conn.fetchrow(count)) == before

    brand = await conn.fetchrow("SELECT name, primary_color, status FROM brands")
    assert tuple(brand) == ("Old Brand", "#123456", "active")
    sent = await conn.fetch("SELECT platform, status FROM publications ORDER BY platform")
    assert [tuple(r) for r in sent] == [("facebook", "published"), ("tiktok", "delivered_as_draft")]
    states = await conn.fetch("SELECT state, count(*) FROM posts GROUP BY state ORDER BY state")
    assert [tuple(r) for r in states] == [("approved", 1), ("published", 1), ("review", 1), ("tiktok_ready", 1)]
    assert await conn.fetchval("SELECT count(*) FROM audit_log WHERE action = 'returned_to_review'") == 1
    # Finished posts gain a first version. Posts still waiting are left as they were.
    versioned = await conn.fetch("SELECT p.state FROM draft_versions v JOIN posts p ON p.id = v.post_id ORDER BY p.state")
    assert [r["state"] for r in versioned] == ["published", "tiktok_ready"]
    assert await conn.fetchval("SELECT count(*) FROM audit_log WHERE action = 'version_added'") == 2


@pytest.mark.asyncio
async def test_database_refuses_another_brands_photo(empty):
    _, conn = await empty()
    await migrate.apply(conn)
    other = await conn.fetchval("INSERT INTO brands (slug) VALUES ('other') RETURNING id")
    asset = await conn.fetchval("INSERT INTO assets (brand_id, r2_key) VALUES ($1, 'a.jpg') RETURNING id", other)
    first = await conn.fetchval("SELECT id FROM brands WHERE slug = 'default'")
    with pytest.raises(asyncpg.ForeignKeyViolationError):
        await conn.execute(
            "INSERT INTO posts (brand_id, platform, format, state, asset_id) VALUES ($1, 'facebook', 'image', 'review', $2)",
            first, asset)


@pytest.mark.asyncio
async def test_only_drafts_past_their_date_leave_the_queue(publishing):
    import hashlib

    from db.models import FIRST_BRAND, DraftVersion
    from engine import sources

    Session = publishing["Session"]
    old = await _add(Session, state="review")
    fresh = await _add(Session, state="review")
    async with Session() as s:
        for post_id, when in ((old, "2000-01-01T00:00:00+00:00"), (fresh, "2999-01-01T00:00:00+00:00")):
            s.add(DraftVersion(brand_id=FIRST_BRAND, post_id=post_id, version=1, content={"expires_at": when},
                               created_by="engine", content_hash=hashlib.sha256(when.encode()).hexdigest()))
        await s.commit()
    with patch.object(sources, "SessionLocal", Session), patch.object(sources, "write_audit", AsyncMock()), \
         patch.object(sources, "fetch_new", AsyncMock()):
        await sources.read_and_expire()
    assert (await _read(Session, old))[0].state == "rejected"
    assert (await _read(Session, fresh))[0].state == "review"


@pytest.mark.asyncio
async def test_a_render_that_never_reports_is_asked_once_more_then_failed(publishing):
    from datetime import datetime, timedelta, timezone

    from db.models import FIRST_BRAND, DraftVersion, Rendition
    from jobs import check_renders as job

    Session = publishing["Session"]
    post_id = await _add(Session, state="render", format="reel")
    now = datetime.now(timezone.utc)
    async with Session() as s:
        version = DraftVersion(brand_id=FIRST_BRAND, post_id=post_id, version=1, content={"reel": {"scenes": []}},
                               created_by="engine", content_hash="x")
        s.add(version)
        await s.flush()
        s.add(Rendition(brand_id=FIRST_BRAND, draft_version_id=version.id, role="reel", status="queued",
                        attempt=1, deadline_at=now - timedelta(minutes=1)))
        await s.commit()
    with patch.object(job, "SessionLocal", Session), patch.object(job, "write_audit", AsyncMock()), \
         patch.object(job, "send", AsyncMock()), patch.object(job, "dispatch_video_render", AsyncMock()) as again:
        await job.check_renders(now)
        assert again.await_count == 1 and (await _read(Session, post_id))[0].state == "render"
        await job.check_renders(now + timedelta(hours=1))
    assert again.await_count == 1 and (await _read(Session, post_id))[0].state == "failed"


@pytest.mark.asyncio
async def test_what_was_decided_and_measured_can_be_read_back(publishing):
    from db.models import FIRST_BRAND, Brief, ContentPillar, DraftVersion, Metric, ReviewDecision
    from engine import learning

    Session = publishing["Session"]
    post_id = await _add(Session, state="published")
    async with Session() as s:
        pillar = ContentPillar(brand_id=FIRST_BRAND, name="Advice", target_share=1)
        s.add(pillar)
        await s.flush()
        brief = Brief(brand_id=FIRST_BRAND, pillar_id=pillar.id, content_type="faq", payload={})
        s.add(brief)
        await s.flush()
        version = DraftVersion(brand_id=FIRST_BRAND, post_id=post_id, version=1, content={"brief_id": str(brief.id)},
                               layout_family="type_led", created_by="engine", content_hash="x")
        s.add(version)
        await s.flush()
        s.add(ReviewDecision(brand_id=FIRST_BRAND, draft_version_id=version.id, content_hash="x",
                             decision="reject", reason_code="bad_image", actor="dashboard"))
        s.add(Metric(brand_id=FIRST_BRAND, post_id=post_id, window="7d", reach=100, likes=5))
        await s.commit()
    async with Session() as s:
        assert await learning.pillar_results(s, FIRST_BRAND) == [("Advice", 0.05)]
        assert (await learning.lessons(s, FIRST_BRAND))[1] == {"type_led": 10}


@pytest.mark.asyncio
async def test_two_hundred_overlapping_attempts_send_nothing_twice(publishing, monkeypatch):
    """SC-002: twenty due posts and ten runs at once."""
    from config import settings

    monkeypatch.setattr(settings, "CAP_FACEBOOK_PER_DAY", 100)

    async def slow(*_):
        await asyncio.sleep(0.02)
        return "ext-1"

    publishing["dispatch"].side_effect = slow
    ids = [await _add(publishing["Session"]) for _ in range(20)]
    await asyncio.gather(*(publishing["job"].publish_due() for _ in range(10)))

    sent = [str(c.args[0].id) for c in publishing["dispatch"].await_args_list]
    assert sorted(sent) == sorted(str(i) for i in ids)
    for post_id in ids:
        post, statuses = await _read(publishing["Session"], post_id)
        assert (post.state, statuses) == ("published", ["published"])


@pytest.mark.asyncio
async def test_the_dashboards_brand_overview_counts_each_brand_alone(db):
    """The dashboard has no database of its own to test against, so its query runs here."""
    import re
    from db.models import FIRST_BRAND

    source = (DB_DIR.parent.parent / "dashboard/lib/overview.ts").read_text(encoding="utf-8")
    query = re.search(r"sql`(.*?)`", source, re.S).group(1)
    assert "${" not in query
    async with db.begin() as conn:
        raw = (await conn.get_raw_connection()).driver_connection
        other = await raw.fetchval("INSERT INTO brands (slug, name, status) VALUES ('second', 'Second', 'active') RETURNING id")
        for state, test in (("review", False), ("review", True), ("approved", False), ("failed", False)):
            await raw.execute("INSERT INTO posts (brand_id, platform, format, state, is_test, scheduled_at, render_url) "
                              "VALUES ($1, 'instagram', 'image', $2, $3, now(), 'https://x/a.png')", FIRST_BRAND, state, test)
        await raw.execute("INSERT INTO audit_log (actor, action, subject_id, payload) "
                          "VALUES ('compose_batch', 'drafting_finished', $1, '{\"made\": 2, \"error\": null}')", str(FIRST_BRAND))
        await raw.execute("INSERT INTO audit_log (actor, action, subject_id) VALUES ('compose_batch', 'drafting_started', $1)", str(other))
        rows = {r["id"]: r for r in await raw.fetch(query)}
    first, second = rows[FIRST_BRAND], rows[other]
    assert (first["waiting"], first["scheduled"], first["problems"], first["published"]) == (1, 1, 1, 0)
    assert first["nextAt"].endswith("Z") and first["lastDraft"]["made"] == 2 and not first["drafting"]
    assert (second["waiting"], second["scheduled"], second["name"]) == (0, 0, "Second")
    assert second["drafting"] and second["lastDraft"] is None


@pytest.mark.asyncio
async def test_a_published_post_can_be_deleted_once_its_results_are(publishing):
    """What the dashboard's lib/delete-posts.ts does, in its order. The record of the sending stays."""
    from db.models import FIRST_BRAND, Metric, Publication

    Session = publishing["Session"]
    post_id = await _add(Session, state="published")
    async with Session() as s:
        s.add_all([
            Metric(brand_id=FIRST_BRAND, post_id=post_id, window="24h", reach=10),
            Publication(brand_id=FIRST_BRAND, post_id=post_id, platform="facebook", status="published"),
        ])
        await s.commit()
    async with Session() as s:
        await s.execute(text("DELETE FROM metrics WHERE post_id = :id"), {"id": post_id})
        await s.execute(text("DELETE FROM posts WHERE id = :id"), {"id": post_id})
        await s.commit()
    async with Session() as s:
        assert (await s.execute(text("SELECT count(*) FROM posts WHERE id = :id"), {"id": post_id})).scalar() == 0
        assert (await s.execute(select(Publication.post_id))).scalars().all() == [None]


@pytest.mark.asyncio
async def test_how_a_brands_last_reels_moved_is_read_newest_first(publishing):
    from datetime import datetime, timezone

    from db.models import FIRST_BRAND, DraftVersion
    from engine.reels import recent_motions

    Session = publishing["Session"]
    for day, content in enumerate(({"reel": {"motion": "glide"}}, {"reel": {}}, {"reel": {"motion": "drop"}}), 1):
        post_id = await _add(Session, state="review")
        async with Session() as s:
            s.add(DraftVersion(brand_id=FIRST_BRAND, post_id=post_id, version=1, content=content, layout_family="scene_reel",
                               created_by="engine", content_hash=str(day), created_at=datetime(2026, 1, day, tzinfo=timezone.utc)))
            await s.commit()
    async with Session() as s:
        assert await recent_motions(s, FIRST_BRAND) == ["drop", "glide"]
