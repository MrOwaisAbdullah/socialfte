import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from engine import pipeline, review, writer
from tests.test_engine import message

BRAND = SimpleNamespace(id=uuid.uuid4(), vertical="retail", caption_language="en")


class Saved(list):
    """A database that holds one brief and nothing else, and keeps what is added."""

    def __call__(self):
        session = MagicMock()
        session.__aenter__ = AsyncMock(return_value=session)
        session.__aexit__ = AsyncMock(return_value=False)
        brief = SimpleNamespace(id=uuid.uuid4(), content_type="faq", payload={"topic": "Care"}, status="proposed")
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


def verdicts(*calls):
    """Each call is the scores given to the options it was shown."""
    return AsyncMock(side_effect=[
        call if isinstance(call, Exception) else (max(range(len(call)), key=lambda i: call[i].score), list(call)) for call in calls])


async def run(renders: list, reviews: list, write=None, **extra):
    saved = Saved()
    write = write or AsyncMock(return_value=message(body_points=["One", "Two", "Three"]))
    with patch.object(pipeline, "SessionLocal", saved), patch.object(pipeline, "write_audit", AsyncMock()), \
         patch.object(pipeline, "_build_brand_tokens", AsyncMock(return_value={"colors": {}})), \
         patch.object(pipeline.writer, "write", write), \
         patch.object(pipeline.hooks, "propose", AsyncMock(return_value=extra.get("lines", []))), \
         patch.object(pipeline, "render", AsyncMock(side_effect=renders)) as render, \
         patch.object(pipeline.review, "compare", verdicts(*reviews)):
        await pipeline.draft_brief(BRAND, uuid.uuid4(), seed=3, **{k: v for k, v in extra.items() if k != "lines"})
    return saved, render


def checks_of(saved):
    return next(row.checks for row in saved if hasattr(row, "checks"))


@pytest.mark.asyncio
async def test_two_designs_are_made_and_the_better_is_kept():
    good = rendered()
    saved, render = await run([rendered(), good], [[scored(4), scored(5)]])
    assert saved[0].render_url == good["url"]
    first, second = render.await_args_list
    assert first.args[1] != second.args[1] and first.args[2]["surface"] != second.args[2]["surface"]
    assert len(checks_of(saved)["compared"]) == 2


@pytest.mark.asyncio
async def test_a_layout_that_fails_the_checks_is_swapped():
    saved, render = await run([rendered("overlap"), rendered(), rendered()], [[scored(4), scored(4)]])
    names = [call.args[1] for call in render.await_args_list]
    assert len(set(names)) == 3 and checks_of(saved)["repairs"] == 1


@pytest.mark.asyncio
async def test_a_draft_that_never_passes_is_not_saved():
    with pytest.raises(pipeline.BadRender):
        await run([rendered("overlap")] * 3, [])


@pytest.mark.asyncio
@pytest.mark.parametrize("trouble", [writer.DraftRejected("too long"), RuntimeError("the provider is down")])
async def test_one_good_design_is_enough_when_the_second_cannot_be_written(trouble):
    words = message(body_points=["One", "Two", "Three"])
    write = AsyncMock(side_effect=[words, trouble])
    saved, render = await run([rendered()], [[scored(4)]], write)
    assert render.await_count == 1 and checks_of(saved)["vision"]["score"] == 4


@pytest.mark.asyncio
async def test_a_low_score_gets_one_repair_and_the_better_one_is_kept():
    again = rendered()
    saved, render = await run([rendered(), rendered(), again], [[scored(3, ["change_surface"]), scored(2)], [scored(3), scored(4)]])
    names = [call.args[1] for call in render.await_args_list]
    assert saved[0].render_url == again["url"] and names[2] == names[0], "only the colours had to change"
    assert checks_of(saved)["vision"]["score"] == 4

    original = rendered()
    saved, _ = await run([original, rendered(), rendered()], [[scored(3, ["change_variant"]), scored(2)], [scored(3), scored(2)]])
    assert saved[0].render_url == original["url"]


@pytest.mark.asyncio
async def test_a_repair_that_cannot_be_made_keeps_the_first_verdict():
    saved, _ = await run([rendered(), rendered(), RuntimeError("renderer is down")], [[scored(3, ["change_surface"]), scored(2)]])
    assert checks_of(saved)["vision"]["score"] == 3


@pytest.mark.asyncio
async def test_no_scorer_still_reaches_a_person():
    saved, _ = await run([rendered(), rendered()], [RuntimeError("out of credit")])
    assert "error" in checks_of(saved)["vision"]


@pytest.mark.asyncio
async def test_each_design_tries_another_headline_and_each_platform_gets_its_own_caption():
    from engine.hooks import Hook
    lines = [Hook(text="Ask what wood is inside", kind="command"), Hook(text="Is your bed base dry?", kind="question")]
    captions = writer.Captions(instagram="For Instagram.", facebook="For Facebook.", tiktok="T.", youtube_shorts="Y.")
    write = AsyncMock(return_value=message(body_points=["One", "Two", "Three"], caption=captions, hashtags=["#a", "#b", "#c"]))
    saved, _ = await run([rendered(), rendered()], [[scored(4), scored(4)]], write, lines=lines, platform="facebook")
    assert saved[0].caption == "For Facebook.\n\n#a #b"
    given = [call.kwargs["headline"] for call in write.await_args_list]
    assert set(given) <= {h.text for h in lines} and any(given)


@pytest.mark.asyncio
async def test_a_carousel_is_saved_as_ordered_slides():
    write = AsyncMock(return_value=message(body_points=["One", "Two", "Three"]))
    saved = Saved()
    with patch.object(pipeline, "SessionLocal", saved), patch.object(pipeline, "write_audit", AsyncMock()), \
         patch.object(pipeline, "_build_brand_tokens", AsyncMock(return_value={"colors": {}})), \
         patch.object(pipeline.writer, "write", write), \
         patch.object(pipeline.designer, "choose", MagicMock(return_value=("carousel", {}))), \
         patch.object(pipeline.hooks, "propose", AsyncMock(return_value=[])), \
         patch.object(pipeline, "CANDIDATES", 1), \
         patch.object(pipeline, "render", AsyncMock(side_effect=lambda *a, **k: rendered())) as render, \
         patch.object(pipeline.review, "compare", verdicts([scored(4)])):
        await pipeline.draft_brief(BRAND, uuid.uuid4(), seed=1)
    assert [c.args[1] for c in render.await_args_list] == ["carousel_cover", *["carousel_body"] * 3, "carousel_end"]
    slides = [row for row in saved if hasattr(row, "position")]
    assert [s.position for s in slides] == [0, 1, 2, 3, 4] and {s.role for s in slides} == {"slide"}
    assert saved[0].format == "carousel" and saved[0].render_url == slides[0].url
