from engine.packs import CONTENT_FACT_KINDS
from scripts.load_test_briefs import GROUPS
from scripts.scoring_sheet import page


def test_sixty_briefs_that_need_no_facts():
    briefs = [b for group in GROUPS.values() for b in group]
    assert len(briefs) == 60
    assert all(CONTENT_FACT_KINDS[kind] in ((), ("event",)) for kind, _, _ in briefs)
    assert not any(ch.isdigit() for _, topic, angle in briefs for ch in topic + angle)


def test_the_sheet_shows_no_engine_and_escapes_addresses():
    out = page(["https://r.example/a.jpg'><script>"])
    assert "<script>" not in out and "current" not in out
