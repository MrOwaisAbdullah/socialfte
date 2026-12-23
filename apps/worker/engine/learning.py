"""What the reviewer's decisions and the results teach (FR-050). Rules only: no
model decides what was learned, so every change can be explained."""
from collections import Counter

from sqlalchemy import select

from db.models import Brief, ContentPillar, DraftVersion, Metric, Post, ReviewDecision

MIN_RESULTS = 20  # published posts with numbers before results change the plan
EXPLORE = 0.2  # this much of every plan ignores what has worked so far
LAYOUT_PENALTY, MAX_PENALTY = 10, 30
MIN_DECISIONS, LIKED = 3, 12  # decisions on a layout before they count, and the most points they add
RECENT = 40

REASON_NOTES = {
    "wrong_facts": "State nothing that is not written in the facts or sources.",
    "bad_wording": "Write shorter and plainer.",
    "off_brand": "Keep closely to the brand's own voice.",
}


def enabled(brand) -> bool:
    """The owner can switch learning off on the Brand settings page."""
    return (getattr(brand, "voice", None) or {}).get("learn") is not False


def writer_notes(decisions: list, edits: list[tuple[str, str]]) -> str:
    """`decisions` are (decision, reason_code, note), newest first. `edits` are
    (headline as written, headline as the person changed it)."""
    reasons = Counter(code for decision, code, _ in decisions if decision == "reject")
    lines = [REASON_NOTES[code] for code, count in reasons.most_common() if count >= 2 and code in REASON_NOTES]
    said = [note.strip()[:200] for decision, _, note in decisions if decision == "reject" and (note or "").strip()]
    lines += [f"The reviewer wrote about a rejected draft: {note}" for note in said[:3]]
    lines += [f"The reviewer changed '{before}' to '{after}'. Write more like the second."
              for before, after in edits[:3] if before and after and before != after]
    return "\n".join(f"- {line}" for line in lines)


def layout_penalties(rejections: list[tuple[str, str]]) -> dict[str, int]:
    """`rejections` are (layout, reason_code)."""
    counts = Counter(layout for layout, code in rejections if code == "bad_image" and layout)
    return {layout: min(MAX_PENALTY, LAYOUT_PENALTY * n) for layout, n in counts.items()}


def layout_points(decisions: list[tuple[str, str]]) -> dict[str, float]:
    """`decisions` are (layout, decision). A layout approved more often than this brand's
    usual gains up to LIKED points."""
    decisions = [(layout, decision) for layout, decision in decisions if layout and decision in ("approve", "reject")]
    if not decisions:
        return {}
    usual = sum(decision == "approve" for _, decision in decisions) / len(decisions)
    points = {}
    for layout in {name for name, _ in decisions}:
        own = [decision == "approve" for name, decision in decisions if name == layout]
        if len(own) >= MIN_DECISIONS and (better := sum(own) / len(own) - usual) > 0:
            points[layout] = round(LIKED * better, 1)
    return points


def reader_points(results: list[tuple[str, float]]) -> dict[str, float]:
    """`results` are (layout, engagement rate), one per published post. Up to LIKED points
    either way for a layout that does better or worse with readers than the brand's average."""
    results = [(layout, rate) for layout, rate in results if layout]
    overall = sum(rate for _, rate in results) / len(results) if results else 0
    if len(results) < MIN_RESULTS or overall <= 0:
        return {}
    points = {}
    for layout in {name for name, _ in results}:
        own = [rate for name, rate in results if name == layout]
        if len(own) >= MIN_DECISIONS:
            points[layout] = round(LIKED * max(-1.0, min(1.0, sum(own) / len(own) / overall - 1)), 1)
    return points


def adjusted_shares(base: dict[str, float], results: list[tuple[str, float]]) -> dict[str, float]:
    """`results` are (pillar, engagement rate), one per published post."""
    results = [(name, rate) for name, rate in results if name in base]
    overall = sum(rate for _, rate in results) / len(results) if results else 0
    if len(results) < MIN_RESULTS or overall <= 0:
        return dict(base)
    weighted = {}
    for name, share in base.items():
        own = [rate for pillar, rate in results if pillar == name]
        weighted[name] = share * (sum(own) / len(own) / overall if own else 1)
    total = sum(weighted.values()) or 1
    return {name: (1 - EXPLORE) * weighted[name] / total + EXPLORE * share for name, share in base.items()}


def engagement(metric) -> float | None:
    if not metric.reach:
        return None
    return sum(getattr(metric, key) or 0 for key in ("likes", "saves", "comments", "shares")) / metric.reach


def _headline(content: dict) -> str:
    pages = content.get("pages") or []
    return (pages[0].get("props") or {}).get("headline", "") if pages else ""


async def lessons(session, brand_id) -> tuple[str, dict[str, int]]:
    """(notes for the writer, points taken off layouts). A layout people like has points below zero."""
    rows = (await session.execute(
        select(ReviewDecision.decision, ReviewDecision.reason_code, ReviewDecision.note, DraftVersion.layout_family)
        .join(DraftVersion, ReviewDecision.draft_version_id == DraftVersion.id)
        .where(ReviewDecision.brand_id == brand_id)
        .order_by(ReviewDecision.created_at.desc()).limit(RECENT))).all()
    changed = list((await session.execute(
        select(DraftVersion).where(DraftVersion.brand_id == brand_id, DraftVersion.created_by != "engine")
        .order_by(DraftVersion.created_at.desc()).limit(10))).scalars())
    edits = []
    for version in changed:
        first = await session.scalar(select(DraftVersion.content).where(
            DraftVersion.post_id == version.post_id, DraftVersion.version == 1))
        edits.append((_headline(first or {}), _headline(version.content)))
    points: Counter = Counter(layout_penalties([(layout, code) for decision, code, _, layout in rows if decision == "reject"]))
    for liked in (layout_points([(layout, decision) for decision, _, _, layout in rows]),
                  reader_points(await _results(session, brand_id, DraftVersion.layout_family))):
        for layout, gained in liked.items():
            points[layout] -= gained
    return writer_notes([(d, c, n) for d, c, n, _ in rows], edits), dict(points)


async def _results(session, brand_id, label) -> list[tuple[str, float]]:
    """One (label, rate) per published post that has numbers, the latest taken."""
    rows = (await session.execute(
        select(Post.id, label, Metric)
        .join(Metric, Metric.post_id == Post.id)
        .join(DraftVersion, DraftVersion.post_id == Post.id)
        .join(Brief, Brief.id == DraftVersion.content["brief_id"].astext.cast(Brief.id.type))
        .join(ContentPillar, ContentPillar.id == Brief.pillar_id)
        .where(Post.brand_id == brand_id, Post.state == "published")
        .order_by(Metric.collected_at))).all()
    latest = {post_id: (name, engagement(metric)) for post_id, name, metric in rows}
    return [(name, rate) for name, rate in latest.values() if rate is not None]


async def pillar_results(session, brand_id) -> list[tuple[str, float]]:
    return await _results(session, brand_id, ContentPillar.name)
