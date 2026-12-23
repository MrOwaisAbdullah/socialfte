"""Attaches facts and media to a brief (FR-015). Only confirmed, current facts
and only approved photos. With no suitable photo the draft uses a layout without
one, instead of filling the space with the wrong thing."""
import re
from datetime import datetime, timezone

from sqlalchemy import update

from db.models import Asset
from engine.guard import usable

ASSET_REPEAT = 10  # documented limit (FR-028)


def pick_facts(facts: list, wanted_ids: list[str], topic: str, now: datetime | None = None) -> list:
    """The brief's own facts first, then prices and contact details that name the subject."""
    now = now or datetime.now(timezone.utc)
    good = [f for f in facts if usable(f, now)]
    chosen = [f for f in good if str(f.id) in wanted_ids]
    words = topic.lower()
    chosen += [
        f for f in good
        if f not in chosen and (f.kind == "contact" or (f.subject and f.subject.lower() in words))
    ]
    return chosen


def _names(word: str, text: str) -> bool:
    return bool(re.search(rf"\b{re.escape(word.lower())}(s|es)?\b", text))


def subjects_in(topic: str, assets: list, subjects: tuple = ()) -> dict[str, set[str]]:
    """The things a topic is about, each with the words that name it. `subjects` is the
    pack's list; a brand's own photo labels count too."""
    known = {name.lower(): {name.lower(), *(w.lower() for w in words)} for name, words in subjects}
    for asset in assets:
        if asset.piece:
            known.setdefault(asset.piece.strip().lower(), {asset.piece.strip().lower()})
    text = topic.lower()
    return {name: words for name, words in known.items() if any(_names(w, text) for w in words)}


def pick_photo(assets: list, topic: str, recent_ids: list = (), subjects: tuple = ()):
    """An approved photo of the subject that was not used lately. A post about a bed never
    gets the photo of a sofa: with no photo of the subject to use, the answer is None and
    the draft takes a layout without one. When every photo is recent, as in a small
    library, the oldest use is repeated."""
    photos = [a for a in assets if a.kind == "photo" and a.processed and not a.reject_reason
              and (a.consent or not a.has_people) and not a.has_text]  # our layouts add the words
    if not photos:
        return None
    recent = [str(i) for i in recent_ids][:ASSET_REPEAT]  # newest first
    words = topic.lower()
    small = all(str(a.id) in recent for a in photos)
    if named := subjects_in(topic, photos, subjects):
        def shows(asset) -> bool:
            label, seen = (asset.piece or "").strip().lower(), (asset.description or "").lower()
            return any(label in ways or (not label and any(_names(w, seen) for w in ways)) for ways in named.values())

        photos = [a for a in photos if shows(a) and (small or str(a.id) not in recent)]
        if not photos:
            return None

    def rank(asset):
        used = str(asset.id)
        return (
            0 if used not in recent else len(recent) - recent.index(used),
            0 if asset.piece and asset.piece.lower() in words else 1,
            -len(set(words.split()) & set((asset.description or "").lower().split())),
            asset.times_used or 0,
            -(asset.quality_score or 0),
        )

    return min(photos, key=rank)


def more_photos(assets: list, photo, topic: str) -> list:
    """Up to two other photos of the same thing."""
    piece = (photo.piece or "").strip().lower() if photo else ""
    if not piece:
        return []
    others = [a for a in assets if a.id != photo.id and (a.piece or "").strip().lower() == piece]
    found = []
    while len(found) < 2 and (one := pick_photo([a for a in others if a not in found], topic)):
        found.append(one)
    return found


async def mark_used(session, asset_ids: list) -> None:
    """Call in the same transaction that saves the draft, so a failed draft uses nothing (B55)."""
    if asset_ids:
        await session.execute(
            update(Asset).where(Asset.id.in_(asset_ids)).values(times_used=Asset.times_used + 1)
        )
