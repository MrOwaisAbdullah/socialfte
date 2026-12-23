import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace as NS
from unittest.mock import AsyncMock, patch

import pytest

from engine import ground, packs, planner, writer
from engine.guard import Fact

NOW = datetime(2026, 8, 10, tzinfo=timezone.utc)
RETAIL = packs.pack_for("Furniture maker")
PILLARS = [NS(id=None, name=p.name, target_share=p.share) for p in RETAIL.pillars]


def fact(kind, statement="x", **kw):
    return NS(id=uuid.uuid4(), kind=kind, statement=statement, value=None, subject=kw.pop("subject", None),
              valid_from=None, valid_until=None, consent_ref=None, confirmed_at=NOW - timedelta(days=1), **kw)


def test_packs_load_and_match_the_line_of_business():
    assert RETAIL.name == "retail"
    assert packs.pack_for("bakery").name == packs.pack_for(None).name == "general"
    with pytest.raises(ValueError):
        packs.parse({"name": "bad", "pillars": [{"name": "a", "share": 0.5, "content_types": ["product"]}]})
    with pytest.raises(ValueError):
        packs.parse({"name": "bad", "claims": {"block": ["nothing"]},
                     "pillars": [{"name": "a", "share": 1, "content_types": ["product"]}]})


def test_a_month_follows_the_pillar_shares_and_skips_what_has_no_facts():
    slots = planner.plan_slots(PILLARS, RETAIL, [], [], NOW, 14, waiting=0)
    by_pillar = {name: sum(s["pillar"] == name for s in slots) for name in ("Products", "Care and use", "Offers", "Trust")}
    assert by_pillar["Offers"] == 0, "no offer on record"
    assert by_pillar["Products"] > by_pillar["Care and use"] >= by_pillar["Trust"]
    assert not {"offer", "testimonial"} & {s["content_type"] for s in slots}
    assert [s["planned_for"] for s in slots] == [NOW + timedelta(days=n) for n in range(14)]
    assert any(s["occasion"] == "Independence Day" for s in slots)


def test_an_offer_is_planned_only_from_a_current_offer_and_not_twice_in_a_row():
    offer = fact("offer", "10% off beds")
    slots = planner.plan_slots(PILLARS, RETAIL, [offer], [], NOW, 14, waiting=0)
    assert [s["fact_ids"] for s in slots if s["content_type"] == "offer"][0] == [str(offer.id)]
    offers = [n for n, s in enumerate(slots) if s["content_type"] == "offer"]
    assert all(b - a > planner.REPEAT_WINDOW for a, b in zip(offers, offers[1:]))
    offer.valid_until = NOW - timedelta(days=1)
    assert all(s["content_type"] != "offer" for s in planner.plan_slots(PILLARS, RETAIL, [offer], [], NOW, 14, 0))


def test_planning_stops_at_the_review_queue_limit():
    assert len(planner.plan_slots(PILLARS, RETAIL, [], [], NOW, 7, waiting=13)) == 2
    assert planner.plan_slots(PILLARS, RETAIL, [], [], NOW, 7, waiting=20) == []


def asset(piece="bed", kind="photo", used=0, **kw):
    return NS(id=uuid.uuid4(), piece=piece, kind=kind, processed=True, reject_reason=None,
              times_used=used, quality_score=5, has_people=False, has_text=False, consent=False, description=None, **kw)


def test_only_approved_photos_fill_photo_slots():
    clip, rejected = asset(kind="clip"), asset()
    rejected.reject_reason = "blurry"
    assert ground.pick_photo([clip, rejected], "bed") is None
    bed, sofa = asset("bed", used=3), asset("sofa")
    assert ground.pick_photo([clip, sofa, bed], "a solid wood bed") is bed
    assert ground.pick_photo([bed, sofa], "a bed", recent_ids=[bed.id]) is None, "a sofa is not a bed"
    assert ground.pick_photo([bed, sofa], "our workshop", recent_ids=[bed.id]) is sofa
    assert ground.pick_photo([sofa], "a new couch", subjects=(("sofa", ("couch",)),)) is sofa
    assert ground.pick_photo([sofa], "a wardrobe", subjects=(("wardrobe", ("almirah",)),)) is None
    assert ground.pick_photo([bed, sofa], "a bed", recent_ids=[sofa.id, bed.id]) is bed, "oldest use when all are recent"


def test_grounding_takes_the_briefs_facts_and_the_subjects_price():
    wanted, price, other, stale = (
        fact("offer"), fact("price", subject="bed"), fact("price", subject="sofa"), fact("price", subject="bed"))
    stale.valid_until = NOW - timedelta(days=1)
    chosen = ground.pick_facts([other, stale, price, wanted], [str(wanted.id)], "A new bed", now=NOW)
    assert chosen == [wanted, price]


def message(**changes):
    data = dict(
        headline="A bed that fits your wall", emphasis=["fits your wall"], support="Made to your measurements.",
        body_points=[], cta="Send your room size", eyebrow="", left_title="", right_title="", left=[], right=[], point_icons=[],
        caption=writer.Captions(instagram="Made to measure.", facebook="Made to measure.",
                                tiktok="Made to measure.", youtube_shorts="Made to measure."),
        video_title="Made to measure", hashtags=["#furniture"], alt_text="A wooden bed.", claims=[])
    return writer.Message(**{**data, **changes})


def test_a_good_message_passes():
    assert writer.problems(message(), [], RETAIL) == []


@pytest.mark.parametrize("changes,expected", [
    ({"headline": "x" * 43, "emphasis": []}, "headline is 43"),
    ({"emphasis": ["not there"]}, "not part of the headline"),
    ({"support": "Only Rs 5,000."}, "unsupported number"),
    ({"cta": "Hurry, last chance"}, "false urgency"),
    ({"hashtags": ["#a"] * 6}, "hashtags"),
    ({"claims": [writer.Claim(text="x", fact_id="made-up")]}, "not given"),
    ({"body_points": ["y" * 61]}, "body point 1"),
])
def test_a_bad_message_says_what_to_fix(changes, expected):
    assert any(expected in p for p in writer.problems(message(**changes), [], RETAIL))


@pytest.mark.asyncio
@pytest.mark.parametrize("good_on", [2, None])
async def test_the_writer_retries_then_gives_up(good_on):
    brand = NS(id=uuid.uuid4(), slug="b", name="B", vertical="furniture", about=None, voice=None,
               caption_language=None, phone=None, website=None)
    bad = NS(final_output=message(cta="Buy now!"))
    runs = [bad, NS(final_output=message())] if good_on else [bad] * 10
    run = AsyncMock(side_effect=runs)
    with patch.object(writer.Runner, "run", run), patch.object(writer.usage, "record", AsyncMock()):
        if good_on:
            assert (await writer.write(brand, {"content_type": "product"}, [], RETAIL)).cta == "Send your room size"
            assert "exclamation" in run.await_args_list[1].args[1]
        else:
            with pytest.raises(writer.DraftRejected):
                await writer.write(brand, {"content_type": "product"}, [], RETAIL)
            assert run.await_count == writer.settings.LLM_MAX_RETRIES + 1
