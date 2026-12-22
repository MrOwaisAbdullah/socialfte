"""Industry packs (verticals/*.yaml). A pack is data: it names the usual content
pillars and the claims that line of business must not make. Packs can only add
rules to the global ones. An invalid pack stops the worker."""
from dataclasses import dataclass
from pathlib import Path

import yaml

from engine.guard import CLAIM_RULES

_DIR = Path(__file__).resolve().parent.parent / "verticals"

# What each content type needs before it may be planned. () means nothing.
# news and statistic need stored sources, which do not exist yet.
CONTENT_FACT_KINDS = {
    "offer": ("offer",), "listing": ("listing",), "testimonial": ("testimonial",),
    "before_after": ("result",), "case_study": ("result",), "event": ("event",),
    "product": (), "service": (), "feature": (), "how_to": (), "myth_fact": (), "comparison": (),
    "checklist": (), "announcement": (), "faq": (), "quote": (), "behind_the_scenes": (),
}


@dataclass(frozen=True)
class Pillar:
    name: str
    share: float
    content_types: tuple[str, ...]


@dataclass(frozen=True)
class Pack:
    name: str
    match: tuple[str, ...]
    pillars: tuple[Pillar, ...]
    block: tuple[str, ...]
    tone: tuple[str, ...]
    subjects: tuple[tuple[str, tuple[str, ...]], ...] = ()  # (subject, words that name it)


def parse(data: dict) -> Pack:
    pack = Pack(
        name=data["name"],
        match=tuple(data.get("match") or []),
        pillars=tuple(Pillar(p["name"], float(p["share"]), tuple(p["content_types"])) for p in data["pillars"]),
        block=tuple((data.get("claims") or {}).get("block") or []),
        tone=tuple(data.get("tone") or []),
        subjects=tuple((name, tuple(words)) for name, words in (data.get("subjects") or {}).items()),
    )
    if unknown := set(pack.block) - set(CLAIM_RULES):
        raise ValueError(f"Pack {pack.name}: unknown claim rules {sorted(unknown)}")
    types = {t for p in pack.pillars for t in p.content_types}
    if unknown := types - set(CONTENT_FACT_KINDS):
        raise ValueError(f"Pack {pack.name}: unknown content types {sorted(unknown)}")
    if abs(sum(p.share for p in pack.pillars) - 1) > 0.001:
        raise ValueError(f"Pack {pack.name}: pillar shares must add up to 1")
    return pack


PACKS = {
    pack.name: pack
    for pack in (parse(yaml.safe_load(f.read_text(encoding="utf-8"))) for f in sorted(_DIR.glob("*.yaml")))
}


def pack_for(vertical: str | None) -> Pack:
    """The brand's line of business is free text, so packs list words to match."""
    text = (vertical or "").lower()
    for pack in PACKS.values():
        if pack.name == text or any(word in text for word in pack.match):
            return pack
    return PACKS["general"]
