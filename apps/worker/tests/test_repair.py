import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from engine import pipeline, review
from tests.test_engine import message

BRAND = SimpleNamespace(id=uuid.uuid4(), vertical="retail", caption_language="en")


class Saved(list):
    """A database that holds one brief and nothing else, and keeps what is added."""

    def __call__(self):
        session = MagicMock()
        session.__aenter__ = AsyncMock(return_value=session)
        session.__aexit__ = AsyncMock(return_value=False)
        brief = SimpleNamespace(id=uuid.uuid4(), content_type="how_to", payload={"topic": "Care"}, status="proposed")
        session.get = AsyncMock(return_value=brief)
        empty = MagicMock()
        empty.scalars.return_value = []
        session.execute = AsyncMock(return_value=empty)
        session.add = self.append
        session.flush = session.commit = AsyncMock()
        return session


def rendered(*failures):
    return {"url": f"https://r.example/{uuid.uuid4()}.jpg", "measured": {"failures": list(failures)}}


def scored(score, repairs=()):
    return review.Review(hierarchy=score, photo_treatment=score, balance=score, brand_fit=score,
                         message_match=score, repairs=list(repairs), note="n")


async def run(renders: list, reviews: list):
    saved = Saved()
    write = AsyncMock(return_value=message(body_points=["One", "Two", "Three"]))
    with patch.object(pipeline, "SessionLocal", saved), patch.object(pipeline, "write_audit", AsyncMock()), \
         patch.object(pipeline, "_build_brand_tokens", AsyncMock(return_value={"colors": {}})), \
         patch.object(pipeline.writer, "write", write), \
         patch.object(pipeline, "render", AsyncMock(side_effect=renders)) as render, \
         patch.object(pipeline.review, "look_at", AsyncMock(side_effect=reviews)):
        await pipeline.draft_brief(BRAND, uuid.uuid4(), seed=3)
    return saved, render


def checks_of(saved):
    return next(row.checks for row in saved if hasattr(row, "checks"))


@pytest.mark.asyncio
async def test_a_layout_that_fails_the_checks_is_swapped():
    saved, render = await run([rendered("overlap"), rendered()], [scored(4)])
    first, second = (call.args[1] for call in render.await_args_list)
    assert first != second and checks_of(saved)["repairs"] == 1


@pytest.mark.asyncio
async def test_a_draft_that_never_passes_is_not_saved():
    with pytest.raises(pipeline.BadRender):
        await run([rendered("overlap")] * 3, [])


@pytest.mark.asyncio
async def test_a_low_score_gets_one_repair_and_the_better_one_is_kept():
    again = rendered()
    saved, render = await run([rendered(), again], [scored(2, ["change_surface"]), scored(4)])
    assert render.await_count == 2 and saved[0].render_url == again["url"]
    assert checks_of(saved)["vision"]["score"] == 4

    original = rendered()
    saved, _ = await run([original, rendered()], [scored(3, ["change_variant"]), scored(2)])
    assert saved[0].render_url == original["url"]


@pytest.mark.asyncio
async def test_no_scorer_still_reaches_a_person():
    saved, _ = await run([rendered()], [RuntimeError("out of credit")])
    assert "error" in checks_of(saved)["vision"]
