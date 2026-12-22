"""The new engine as the daily drafter."""
import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from engine import daily, pipeline

TUESDAY = datetime(2026, 10, 6, 0, 0, tzinfo=timezone.utc)


def brand(**values):
    return SimpleNamespace(id=uuid.uuid4(), voice={"engine": "v2"}, target_platforms=["instagram", "facebook"],
                           timezone="Asia/Karachi", name="B", **values)


def brief(days):
    return SimpleNamespace(id=uuid.uuid4(), planned_for=TUESDAY + timedelta(days=days))


def wire(monkeypatch, briefs, draft=None):
    for name, value in (("_open_briefs", AsyncMock(return_value=briefs)), ("_made_so_far", AsyncMock(return_value=0)),
                        ("plan_week", AsyncMock()), ("draft_brief", draft or AsyncMock()), ("draft_reel", AsyncMock()),
                        ("write_audit", AsyncMock())):
        monkeypatch.setattr(daily, name, value)


def test_only_a_brand_that_chose_it_and_posts_pictures_uses_it():
    assert daily.uses_new_engine(brand())
    assert not daily.uses_new_engine(SimpleNamespace(voice=None, target_platforms=None))
    assert not daily.uses_new_engine(SimpleNamespace(voice={"engine": "v2"}, target_platforms=["tiktok"]))


@pytest.mark.asyncio
async def test_near_topics_become_scheduled_posts_on_each_platform_in_turn(monkeypatch):
    wire(monkeypatch, [brief(1), brief(2), brief(5)])
    assert await daily.draft_daily(brand(), TUESDAY) == 2
    calls = daily.draft_brief.await_args_list
    assert [c.kwargs["platform"] for c in calls] == ["instagram", "facebook"]
    assert [c.kwargs["send_at"] for c in calls] == [TUESDAY + timedelta(days=1), TUESDAY + timedelta(days=2)]
    daily.plan_week.assert_not_awaited()


@pytest.mark.asyncio
async def test_an_empty_plan_is_filled_first(monkeypatch):
    wire(monkeypatch, [])
    assert await daily.draft_daily(brand(), TUESDAY) == 0
    daily.plan_week.assert_awaited_once()


@pytest.mark.asyncio
async def test_a_run_where_nothing_could_be_made_says_so(monkeypatch):
    wire(monkeypatch, [brief(1), brief(1), brief(1)], AsyncMock(side_effect=ValueError("no model")))
    monkeypatch.setattr(daily, "SessionLocal", session_factory())
    with pytest.raises(RuntimeError, match="no model"):
        await daily.draft_daily(brand(), TUESDAY)


def session_factory():
    from unittest.mock import MagicMock
    factory = MagicMock()
    factory.return_value.__aenter__ = AsyncMock(return_value=AsyncMock())
    factory.return_value.__aexit__ = AsyncMock(return_value=False)
    return factory


@pytest.mark.asyncio
async def test_a_repeated_caption_is_refused(monkeypatch):
    monkeypatch.setattr(pipeline, "embed", AsyncMock(return_value=[0.1]))
    monkeypatch.setattr(pipeline.anti_repeat, "check_caption", AsyncMock(return_value=False))
    with pytest.raises(ValueError, match="too close"):
        await pipeline.caption_vector(uuid.uuid4(), "Same words")


def session_with(post, version, taken=1):
    from unittest.mock import MagicMock
    session = AsyncMock()
    session.get = AsyncMock(return_value=post)
    found = MagicMock()
    found.scalars.return_value.first.return_value = version
    session.execute = AsyncMock(side_effect=[found, SimpleNamespace(rowcount=taken)])
    factory = MagicMock()
    factory.return_value.__aenter__ = AsyncMock(return_value=session)
    factory.return_value.__aexit__ = AsyncMock(return_value=False)
    return factory


@pytest.mark.asyncio
async def test_only_a_waiting_post_of_this_brand_is_made_again_and_only_once(monkeypatch):
    mine, brief_id = uuid.uuid4(), uuid.uuid4()
    post = SimpleNamespace(brand_id=mine, state="review", caption_vec=[1], error="old")
    version = SimpleNamespace(content={"brief_id": str(brief_id)})

    monkeypatch.setattr(daily, "SessionLocal", session_with(post, version))
    assert await daily.claim_again(mine, uuid.uuid4()) == brief_id
    assert post.caption_vec is None and post.error is None

    for brand_id, state, taken, words in ((uuid.uuid4(), "review", 1, "not found"),
                                          (mine, "approved", 1, "waiting for review"),
                                          (mine, "review", 0, "already being made")):
        monkeypatch.setattr(daily, "SessionLocal", session_with(
            SimpleNamespace(brand_id=mine, state=state, caption_vec=None, error=None), version, taken))
        with pytest.raises(daily.CannotRedo, match=words):
            await daily.claim_again(brand_id, uuid.uuid4())


@pytest.mark.asyncio
async def test_a_failed_second_try_keeps_the_old_post(monkeypatch):
    from unittest.mock import MagicMock
    session = AsyncMock()
    session.get = AsyncMock(return_value=SimpleNamespace(platform="instagram", format="image", is_test=True, scheduled_at=None))
    factory = MagicMock()
    factory.return_value.__aenter__ = AsyncMock(return_value=session)
    factory.return_value.__aexit__ = AsyncMock(return_value=False)
    monkeypatch.setattr(daily, "SessionLocal", factory)
    monkeypatch.setattr(daily, "draft_brief", AsyncMock(side_effect=ValueError("no layout passed")))
    monkeypatch.setattr(daily, "write_audit", AsyncMock())

    await daily.make_again(brand(), uuid.uuid4(), uuid.uuid4())

    written = [str(c.args[0].compile(compile_kwargs={"literal_binds": False})) for c in session.execute.await_args_list]
    assert not any("state" in sql for sql in written)
    daily.write_audit.assert_awaited_with("engine", "draft_again_failed", daily.write_audit.await_args.args[2],
                                          {"error": "no layout passed"})


@pytest.mark.asyncio
async def test_drafts_asked_for_by_a_person_are_for_that_brand_and_report_the_outcome(monkeypatch):
    from jobs import compose_batch as job
    asked = brand()
    factory = session_factory()
    factory.return_value.__aenter__.return_value.scalar = AsyncMock(return_value=2)
    monkeypatch.setattr(job, "SessionLocal", factory)
    monkeypatch.setattr(job, "write_audit", AsyncMock())
    monkeypatch.setattr(job.usage, "over_budget", AsyncMock(return_value=False))
    monkeypatch.setattr(job, "_draft", AsyncMock())
    assert job.claim_drafting(asked) and not job.claim_drafting(asked)
    await job.draft_now(asked)
    job._draft.assert_awaited_once_with(asked)
    job.write_audit.assert_awaited_with("compose_batch", "drafting_finished", str(asked.id), {"made": 2, "error": None})

    # It is free again, and a failure is told, not lost.
    assert job.claim_drafting(asked)
    job._draft.side_effect = RuntimeError("no model")
    await job.draft_now(asked)
    assert job.write_audit.await_args.args[3]["error"] == "no model"
    assert asked.id not in job._drafting
