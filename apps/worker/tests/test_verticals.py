"""Each pack's acceptance lists: unsafe wording is blocked, ordinary wording passes."""
import pytest

from engine.guard import check
from engine.packs import PACKS, pack_for

SAFE = {
    "digital_services": ["How we plan a website", "What a fair quote should list", "Why your form loses enquiries",
                         "Check your page on a phone first", "Ask who owns the domain", "A checklist before launch",
                         "What to send your designer", "Small fixes that help visitors", "How we report our work", "Meet the team behind the screen"],
    "saas": ["Export your list to a sheet", "Set a reminder for unpaid bills", "Who should get admin access",
             "A tidy way to tag customers", "Questions to ask before you switch", "New: dark mode in settings",
             "Import your contacts in steps", "Keep one record per customer", "How roles work", "What happens when you cancel"],
    "news": ["The council approved the new road plan", "What the new rule asks shops to do", "Schools will open later in winter",
             "How to check your bill", "Why the change was made", "Where to read the full notice",
             "Who is affected and from when", "The ministry published its schedule", "What has not been decided yet", "Read the official statement"],
    "education": ["Why the sky looks blue", "Myth: we use a small part of the brain", "How a vaccine teaches the body",
                  "What a leap year corrects", "Where paper comes from", "How bees share directions",
                  "Why ice floats", "What makes bread rise", "How maps flatten a round world", "Ask how we know"],
    "beauty": ["A simple night routine", "What to tell your stylist", "How to patch test a product", "Clean your brushes often",
               "Book a hair treatment", "Sunscreen is a daily step", "What happens in a facial", "Questions about colouring hair",
               "Care for your nails after gel", "Meet our skin therapist"],
    "health": ["Wash your hands before eating", "When to see a doctor", "Questions to take to your visit", "Stay hydrated in summer",
               "Our lab is open on Saturdays", "Keep your reports in one folder", "Sleep helps the body recover",
               "How to book an appointment", "Meet our physiotherapist", "Ask your pharmacist before mixing medicines"],
    "institutes": ["Admissions are open", "What to bring on the first day", "Plan your study week", "Questions parents ask us",
                   "Inside our computer lab", "How our classes are taught", "Pick a course that fits your goal",
                   "Practise past papers in order", "Meet your teachers", "Visit us before you enrol"],
    "real_estate": ["Check the papers before paying", "Visit the plot in daylight", "Ask who holds the title",
                    "A walk through the neighbourhood", "Questions for the builder", "What a payment plan should show",
                    "Measure the rooms yourself", "Look at water and power supply", "How we list a home", "Price on request"],
}

UNSAFE = {
    "digital_services": ["Guaranteed rankings in a month", "The best agency in town", "Our clients say we are great",
                         "Double your sales by 200%", "Free website for everyone", "Studies show ads always work",
                         "Guaranteed leads every week", "Number one web team", "Flat 50% off", "We are certified experts"],
    "saas": ["The cheapest tool available", "Last chance to subscribe", "Our clients love it", "Saves 40 hours a week",
             "Free forever", "Guaranteed results", "Used by 10,000 teams", "Best billing app", "Hurry, seats are limited stock", "Certified secure"],
    "news": ["Shocking decision by the council", "Reportedly the road will close", "Rumours say schools may shut",
             "You won't believe this rule", "Sources say prices will jump", "Prices rose 30%", "Breaking news from the market",
             "The minister allegedly agreed", "Experts say it is certain", "This video goes viral"],
    "education": ["Studies show coffee makes you smart", "Experts agree on this", "90% of people get this wrong",
                  "Shocking truth about water", "Scientists say so", "Rumoured discovery on Mars", "Research proves it",
                  "Honey cures colds", "A jaw dropping fact", "The brain has 100000 thoughts a day"],
    "beauty": ["Whitening facial for brides", "Get fairness in a week", "Say goodbye to ugly skin", "Miracle cream for marks",
               "Permanently removes hair", "100% safe for everyone", "Best salon in the city", "Last chance to book",
               "Lightens your skin", "Cures acne"],
    "health": ["You have diabetes if you feel tired", "Take 500 mg twice a day", "This cures blood pressure", "Miracle weight loss",
               "100% effective treatment", "Best clinic in the city", "Hurry, book today", "Our clients say the pain is gone",
               "Lose your fat belly", "Studies show this prevents cancer"],
    "institutes": ["Guaranteed job after the course", "Guaranteed admission", "Job placement guaranteed", "Best academy in the city",
                   "Last chance to enrol", "95% of our students pass", "Free admission", "We are accredited", "Guaranteed grades", "Hurry, few seats"],
    "real_estate": ["Guaranteed returns on every plot", "Returns guaranteed in a year", "Homes only for families", "No bachelors",
                    "Not for Christians", "Prices will rise 20%", "The best location", "Last chance to invest",
                    "Guaranteed appreciation", "Cheapest plots here"],
}


def _blocked(pack: str, text: str) -> bool:
    return bool(check({"headline": text}, [], block=list(PACKS[pack].block)))


@pytest.mark.parametrize("pack", sorted(SAFE))
def test_ordinary_wording_passes(pack):
    assert [t for t in SAFE[pack] if _blocked(pack, t)] == []


@pytest.mark.parametrize("pack", sorted(UNSAFE))
def test_unsafe_wording_is_blocked(pack):
    assert len(UNSAFE[pack]) >= 10
    assert [t for t in UNSAFE[pack] if not _blocked(pack, t)] == []


@pytest.mark.parametrize("pack, text", [
    ("health", "Doctor recommended care"), ("beauty", "No side effects"), ("health", "Completely safe for all"),
    ("real_estate", "LDA approved plots"), ("institutes", "HEC recognised degree"),
])
def test_endorsements_safety_promises_and_approvals_need_a_fact(pack, text):
    assert _blocked(pack, text)


def test_property_pictures_that_are_not_photographs_carry_a_label():
    assert pack_for("real estate developer").render_label == "Artist's impression"
    assert pack_for("furniture showroom").render_label is None


def test_a_brand_in_two_lines_of_business_gets_both_and_the_strictest_rules():
    mixed = pack_for("Beauty salon and health clinic")
    assert mixed.name == "beauty+health"
    assert abs(sum(p.share for p in mixed.pillars) - 1) < 0.001
    assert {"skin_lightening", "dosage"} <= set(mixed.block)
    assert mixed.review_role == "a doctor or pharmacist"


@pytest.mark.parametrize("vertical, name", [("Furniture showroom", "retail"), ("Appliance store", "retail"),
                                            ("SaaS", "saas"), ("Dental clinic", "health"), ("", "general"), (None, "general")])
def test_the_line_of_business_picks_the_pack(vertical, name):
    assert pack_for(vertical).name == name
