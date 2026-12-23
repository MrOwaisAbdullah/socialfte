"""What is learned from decisions and results, and replaying a history (T091 to T093)."""
from types import SimpleNamespace

from engine import designer, learning

BASE = {"Products": 0.5, "Advice": 0.3, "Trust": 0.2}


def history(n):
    """Advice does three times as well as the rest."""
    return [(name, {"Advice": 0.09}.get(name, 0.03)) for i in range(n) for name in [list(BASE)[i % 3]]]


def test_too_few_results_change_nothing():
    assert learning.adjusted_shares(BASE, history(19)) == BASE


def test_what_works_gets_more_but_a_fifth_still_follows_the_owner():
    shares = learning.adjusted_shares(BASE, history(30))
    assert shares["Advice"] > BASE["Advice"] and shares["Products"] < BASE["Products"]
    assert abs(sum(shares.values()) - 1) < 1e-9
    assert all(shares[name] >= learning.EXPLORE * share for name, share in BASE.items())
    # a pillar that never does anything keeps its part of the exploring fifth
    worst = learning.adjusted_shares(BASE, [(name, 0.0 if name == "Trust" else 0.05) for name, _ in history(30)])
    assert abs(worst["Trust"] - learning.EXPLORE * BASE["Trust"]) < 1e-9


def test_one_rejection_teaches_nothing_two_of_a_kind_do():
    one = learning.writer_notes([("reject", "bad_wording", None), ("approve", None, None)], [])
    assert one == ""
    two = learning.writer_notes([("reject", "bad_wording", "too salesy"), ("reject", "bad_wording", None)],
                                [("Huge deals now", "New prices this week")])
    assert "plainer" in two and "too salesy" in two and "New prices this week" in two


def test_a_layout_rejected_for_its_look_is_chosen_less():
    penalties = learning.layout_penalties([("type_led", "bad_image")] * 5 + [("checklist", "bad_wording")])
    assert penalties == {"type_led": learning.MAX_PENALTY}
    _, plain = designer.choose("faq", False, [], [], 1)
    _, after = designer.choose("faq", False, [], [], 1, penalty=penalties)
    assert after["type_led"] == plain["type_led"] - 30 and after["checklist"] == plain["checklist"]


def test_a_layout_people_like_is_chosen_more():
    said = [("poster", "approve")] * 4 + [("chat", "reject")] * 4 + [("bands", "approve")]
    assert learning.layout_points(said) == {"poster": 5.3}, "one approval is too little to go on"
    read = [("poster", 0.09)] * 10 + [("chat", 0.03)] * 10
    points = learning.reader_points(read)
    assert points["poster"] > 0 > points["chat"] and learning.reader_points(read[:15]) == {}


def test_the_owner_can_switch_it_off():
    assert learning.enabled(SimpleNamespace(voice=None))
    assert not learning.enabled(SimpleNamespace(voice={"learn": False}))
