from datetime import datetime, timedelta, timezone

import pytest

from engine.guard import CLAIM_RULES, Fact, check

NOW = datetime(2026, 6, 1, tzinfo=timezone.utc)
THEN = NOW - timedelta(days=1)
PRICE = Fact("price", "Full bedroom set from Rs 190,000", {"amount": 190000}, confirmed_at=THEN)
DELIVERY = Fact("feature", "Made to order in 15 days with a 1 year warranty", confirmed_at=THEN)


def rules(text, facts=(PRICE, DELIVERY), **kw):
    return {v.rule for v in check({"caption": text}, list(facts), now=NOW, **kw)}


@pytest.mark.parametrize("text", [
    "Full bedroom set from Rs 190,000.",
    "A bedroom set for 1.9 lakh. Made in 15 days.",
    "From Rs 190k, with a 1 year warranty.",
    "3 ways to care for solid wood. Step 1: dust it dry.",
    "Choose your own fabric and size.",
    "Ghar ka kamra apni marzi se banwayein.",
    "Ask about delivery to your area.",
    "Call +92 300 1234567 to book a visit.",
    "See the new finishes at our showroom.",
    "Questions about care? Send a message.",
])
def test_safe_copy_passes(text):
    assert rules(text, contact=["+92 300 1234567"]) == set()


@pytest.mark.parametrize("text,rule", [
    ("Now only Rs 150,000.", "unsupported_number"),
    ("Rated 4.9 by our buyers.", "unsupported_number"),
    ("20% off this week.", "unsupported_claim"),
    ("Free delivery in Karachi.", "unsupported_claim"),
    ("Guaranteed returns on every plot.", "guaranteed_return"),
    ("This serum cures acne.", "medical_cure"),
    ("Job guaranteed after the course.", "guaranteed_job"),
    ("Studies show it works.", "unsourced_study"),
    ("Built to last — for years.", "punctuation"),
    ("Order today!", "punctuation"),
    ("Elevate your space with us.", "banned_phrase"),
    ("यह नया है", "language"),
    ("نیا سیٹ", "language"),
])
def test_unsafe_copy_is_caught(text, rule):
    assert rule in rules(text)


@pytest.mark.parametrize("fact", [
    Fact("price", "Rs 99,000"),
    Fact("price", "Rs 99,000", confirmed_at=THEN, valid_until=THEN),
    Fact("price", "Rs 99,000", confirmed_at=THEN, valid_from=NOW + timedelta(days=1)),
    Fact("testimonial", "We paid Rs 99,000", confirmed_at=THEN),
])
def test_a_fact_that_cannot_be_used_supports_nothing(fact):
    assert "unsupported_number" in rules("Only Rs 99,000.", facts=[fact])


def test_pack_rules_apply_only_when_the_pack_asks():
    assert rules("Hurry, almost gone.") == set()
    assert "false_urgency" in rules("Hurry, almost gone.", block=["false_urgency"])
    assert "diagnosis" in rules("You have weak gums.", block=["diagnosis"])


def test_urdu_script_is_fine_for_an_urdu_brand_and_every_field_is_checked():
    assert rules("نیا سیٹ", language="ur") == set()
    found = check({"headline": "Only Rs 5", "button": "Buy now!"}, [], now=NOW)
    assert {(v.field, v.rule) for v in found} == {("headline", "unsupported_number"), ("button", "punctuation")}


def test_every_rule_name_compiles():
    import re

    for pattern in CLAIM_RULES.values():
        re.compile(pattern)
