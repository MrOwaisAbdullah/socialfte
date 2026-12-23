import uuid
from datetime import datetime, timezone

import pytest

from engine import designer, writer
from templates import FAMILIES
from tests.test_engine import NOW, RETAIL, fact, message


def test_every_layout_the_designer_can_name_exists_with_limits():
    named = {f for families in designer.CONTENT_FAMILIES.values() for f in families}
    named -= {designer.CAROUSEL}
    assert named <= set(FAMILIES)
    assert all("headline" in FAMILIES[f]["limits"] and "headline" in FAMILIES[f]["limitsUr"] for f in named)


def test_layouts_need_what_they_show():
    for seed in range(30):
        family, _ = designer.choose("product", False, [], [], seed)
        assert family in designer.NO_PHOTO, "no photo, so no photo layout"
        family, _ = designer.choose("product", True, [], [], seed)
        assert family not in ("price_plate", "ticket"), "no price on record"
        assert family != "photo_trio", "one photo is not three"
        assert designer.choose("testimonial", True, [], [], seed)[0] in designer.NO_PHOTO


def test_a_layout_is_not_reused_within_four_drafts():
    recent: list[str] = []
    for seed in range(48):
        family, scores = designer.choose("product", True, [fact("price", "Rs 95,000")], recent, seed, photos=3)
        assert family not in recent[:4] and family in scores
        recent.insert(0, family)
    assert set(recent) == set(designer.CONTENT_FAMILIES["product"]), "all the product layouts get used"


def test_every_kind_of_post_has_more_than_one_layout():
    from engine.packs import CONTENT_FACT_KINDS
    for content_type in CONTENT_FACT_KINDS:
        assert len(designer.CONTENT_FAMILIES[content_type]) >= 2, content_type
    assert set(designer.SKELETON) >= {f for families in designer.CONTENT_FAMILIES.values() for f in families}


def test_two_posts_in_a_row_are_seldom_built_alike():
    recent, alike = [], 0
    for seed in range(60):
        family, _ = designer.choose("service", True, [], recent, seed)
        alike += bool(recent) and designer.SKELETON[family] == designer.SKELETON[recent[0]]
        recent.insert(0, family)
    assert alike <= 3


def test_an_amount_on_record_is_made_the_picture():
    offer = fact("offer", "40% off all beds")
    offer.valid_until = datetime(2027, 1, 31, tzinfo=timezone.utc)
    _, scores = designer.choose("offer", True, [offer], [], 1)
    assert max(scores, key=scores.get) in ("ticket", "photo_hero", "strips", "framed_product", "shape_window", "circle_window", "magazine")
    assert scores["ticket"] > scores["poster"]
    out = designer.props("ticket", message(), [offer], None, FAMILIES["ticket"]["limits"], {})
    assert (out["badge"], out["validity"]) == ("40%", "Until 31 January 2027")


def test_the_look_does_not_repeat_the_last_two_backgrounds():
    before = [{"surface": "dark", "heading": "bold", "highlight": "box"}, {"surface": "sand", "heading": "bold", "highlight": "colour"}]
    for seed in range(40):
        look = designer.style(before, seed)
        assert look["surface"] not in ("dark", "sand") and look["heading"] == "serif", "never the same heading a third time"
        assert designer.style([], seed, urdu=True)["heading"] == "serif"


def test_prices_offers_and_quotes_come_from_facts_word_for_word():
    price = fact("price", "King bed is Rs 95,000")
    price.valid_until = datetime(2027, 1, 31, tzinfo=timezone.utc)
    two = fact("price", "Rs 40,000 or Rs 60,000")
    assert designer.price_of([two, price]) == ("Rs 95,000", "Until 31 January 2027")
    assert designer.offer_of([fact("offer", "10% off all beds")]) == ("10%", "")

    said = fact("testimonial", "It fit the corner exactly", subject="Ayesha")
    out = designer.props("quote_card", message(), [said], "photo", FAMILIES["quote_card"]["limits"], {})
    assert (out["headline"], out["attribution"], "imageUrl" in out) == (said.statement, "Ayesha", False)


def test_only_the_layouts_own_fields_reach_the_renderer():
    number = designer.props("number_poster", message(headline="15 days from order to your room", emphasis=["15 days", "your room"]), [], None,
                            FAMILIES["number_poster"]["limits"], {}, source="A, 18 Dec 2026")
    assert (number["number"], number["headline"], number["emphasis"]) == ("15", "days from order to your room", ["your room"])
    out = designer.props("circle_window", message(eyebrow="New"), [fact("price", "Rs 9")], "http://p",
                         FAMILIES["circle_window"]["limits"], {"surface": "light"})
    assert out["imageUrl"] == "http://p" and not {"support", "eyebrow", "price"} & set(out)


def test_columns_and_required_fields_are_checked():
    limits = FAMILIES["comparison"]["limits"]
    good = dict(left_title="Ply", right_title="Solid", left=["Costs less", "Stays flat"],
                right=["Costs more", "Refinishes"], headline="Ply or solid?", emphasis=[])
    assert writer.problems(message(**good), [], RETAIL, limits=limits) == []
    assert writer.problems(message(**{**good, "left": []}), [], RETAIL, limits=limits)
    myth = writer.problems(message(support=""), [], RETAIL, limits=FAMILIES["myth_fact"]["limits"], required=["support"])
    assert myth == ["support is needed by this layout"]


def test_the_worker_sends_what_each_layout_requires():
    """The renderer refuses a layout whose required fields are missing."""
    import re
    from pathlib import Path

    source = (Path(__file__).resolve().parents[2] / "dashboard" / "components" / "families" / "registry.ts").read_text()
    required = {name: ["headline", *re.findall(r"'(\w+)'", rest)]
                for name, rest in re.findall(r"(\w+): family\(\w+([^)]*)\)", source)}
    facts = [fact("price", "Rs 95,000"), fact("testimonial", "It fits", subject="Ayesha")]
    full = message(headline="Sales rose 12%", emphasis=[], support="s", body_points=["a", "b", "c"], left_title="A", right_title="B",
                   left=["1", "2"], right=["3", "4"])
    for name, out in designer.slides(full, {}):
        assert [key for key in required[name] if not out.get(key)] == [], name
    for name in {f for families in designer.CONTENT_FAMILIES.values() for f in families} - {designer.CAROUSEL}:
        out = designer.props(name, full, facts, "http://p", FAMILIES[name]["limits"], {}, source="A, 18 Dec 2026",
                             gallery=[{"url": "http://q"}])
        assert [key for key in required[name] if not out.get(key)] == [], name
