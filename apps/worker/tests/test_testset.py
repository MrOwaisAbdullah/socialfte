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


def test_a_new_database_has_every_column_the_models_use():
    """An empty database is built from schema.sql alone, so a column added only
    in db/migrations/ would be missing there."""
    import re
    from pathlib import Path

    from db.models import Base

    db = Path(__file__).resolve().parent.parent / "db"
    sql = "\n".join((db / name).read_text(encoding="utf-8") for name in ("schema.sql", "schema_concepts.sql"))
    missing = []
    for table in Base.metadata.tables.values():
        body = "".join(re.findall(rf"CREATE TABLE (?:IF NOT EXISTS )?{table.name}\s*\((.*?)\n\);", sql, re.S))
        body += "".join(re.findall(rf"ALTER TABLE {table.name}\b[^;]*;", sql))
        missing += [f"{table.name}.{c.name}" for c in table.columns if not re.search(rf"\b{c.name}\b", body)]
    assert missing == []
