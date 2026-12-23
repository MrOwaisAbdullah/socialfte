"""Headline options, topic choice and comparing designs (no model is called)."""
import re
import uuid
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from engine import hooks, planner, review
from engine.alike import closest, likeness
from engine.hooks import Hook
from tests.test_engine import RETAIL, fact
from tests.test_repair import scored


def hook(text, kind="plain_fact"):
    return Hook(text=text, kind=kind)


def test_the_same_idea_in_other_words_is_noticed():
    assert likeness("Measure the door before buying a wardrobe", "Wardrobe buying: measure your doors") == 1
    assert closest("Which wood stays flat in damp rooms", ["How to clean velvet", "Pick a bed size"]) < 0.3
    assert closest("Anything", []) == 0


def test_headlines_that_may_not_be_used_are_dropped():
    given = [hook("Measure the door first."), hook("Measure the door first, always"), hook("Beds at 50% off today"),
             hook("Stunning beds for your home"), hook("Pick the right bed size"), hook("Wood"), hook("x " * 30),
             hook("What wood is inside?", "question")]
    good = hooks.fit_to_use(given, [], RETAIL, limit=40, recent=["Pick the right mattress"])
    assert [h.text for h in good] == ["Measure the door first", "What wood is inside?"]
    offer = fact("offer", "50% off beds today")
    assert hooks.fit_to_use([given[2]], [offer], RETAIL, limit=40), "a fact makes the number sayable"


def test_the_judges_order_is_used_even_when_it_is_careless():
    given = [hook("One a"), hook("Two b"), hook("Three c")]
    assert [h.text for h in hooks.in_order(given, [3, 9, 3, 1])] == ["Three c", "One a", "Two b"]


def test_each_design_gets_its_own_headline_and_a_question_only_where_one_is_needed():
    given = [hook("Measure the door"), hook("Is ply weaker?", "question"), hook("Ask for the wood")]
    assert [hooks.pick(given, n) for n in range(4)] == ["Measure the door", "Is ply weaker?", "Ask for the wood", "Measure the door"]
    assert hooks.pick(given, 5, question=True) == "Is ply weaker?"
    assert hooks.pick([], 0) == "" == hooks.pick(given[:1], 0, question=True)


@pytest.mark.asyncio
async def test_headlines_still_come_when_the_judge_is_away():
    brand = SimpleNamespace(id=uuid.uuid4(), name="B", voice=None, caption_language="en", phone=None, website=None)
    answer = SimpleNamespace(final_output=hooks.Hooks(hooks=[hook("Measure the door first"), hook("What wood is inside?")]))
    run = AsyncMock(side_effect=[answer, RuntimeError("no credit")])
    with patch.object(hooks, "Runner", SimpleNamespace(run=run)), patch.object(hooks.usage, "record", AsyncMock()), \
         patch.object(hooks, "brand_profile", lambda b: "Profile"):
        found = await hooks.propose(brand, {"content_type": "how_to", "topic": "Wardrobes"}, [], RETAIL)
        assert len(found) == 2
        assert await hooks.propose(brand, {"content_type": "myth_fact"}, [], RETAIL) == []


def option(slot, topic):
    return planner.Option(slot=slot, topic=topic, angle="a", audience="b", why="w")


def test_an_old_topic_in_new_words_gives_way_to_the_next_idea():
    ideas = [option(1, "How to clean a velvet sofa"), option(1, "Why drawers stick in the monsoon"),
             option(2, "Why drawers stick in monsoon months"), option(2, "Choosing a bed height")]
    chosen = planner.best_ideas(ideas, 2, ["Cleaning your velvet sofa: how to clean it"])
    assert [i.topic for i in chosen] == ["Why drawers stick in the monsoon", "Choosing a bed height"]
    assert "slot" not in chosen[0].model_dump()
    with pytest.raises(ValueError, match="slot 2"):
        planner.best_ideas(ideas[:2], 2, [])


@pytest.mark.asyncio
async def test_designs_are_compared_in_a_random_order_and_told_apart():
    seen = []

    async def run(agent, asked):
        images = [part["image_url"] for part in asked[0]["content"] if part["type"] == "input_image"]
        seen.append(images)
        best = next(n for n, url in enumerate([i for i in images if i.endswith("0")], 1) if url == "b0")
        return SimpleNamespace(final_output=review.Verdict(options=[scored(3), scored(3)], best=best, reason="r"))

    with patch.object(review, "Runner", SimpleNamespace(run=run)), patch.object(review.usage, "record", AsyncMock()):
        for _ in range(12):
            best, reviews = await review.compare(uuid.uuid4(), [["a0"], ["b0", "b1", "b2", "b3", "b4"]], {})
            assert best == 1 and len(reviews) == 2
    assert {images[0] for images in seen} == {"a0", "b0"} and all("b4" not in images for images in seen)


def test_every_model_call_limits_its_answer():
    """Without a limit the provider sets aside credit for the longest answer there is, and
    refuses the call while there is still money for thousands of posts."""
    root = Path(__file__).parents[1]
    for path in (p for folder in ("brain", "engine", "jobs") for p in (root / folder).glob("*.py")):
        source = path.read_text(encoding="utf-8")
        for call in re.finditer(r"\bAgent\(", source):
            depth, end = 1, call.end()
            while depth:
                depth += {"(": 1, ")": -1}.get(source[end], 0)
                end += 1
            assert "max_tokens" in source[call.start():end], f"{path.name}: {source[call.start():end][:80]}"
