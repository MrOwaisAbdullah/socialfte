"""Attaches facts and media to a brief (FR-015). Only confirmed, current facts
and only approved photos. With no suitable photo the draft uses a layout without
one, instead of filling the space with the wrong thing."""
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


def pick_photo(assets: list, topic: str, recent_ids: list = ()):
    """An approved photo, preferring one of the subject and one not used lately.
    With few photos the oldest use is repeated rather than nothing. None means
    the brand has no usable photo."""
    photos = [a for a in assets if a.kind == "photo" and a.processed and not a.reject_reason
              and (a.consent or not a.has_people) and not a.has_text]  # our layouts add the words
    if not photos:
        return None
    recent = [str(i) for i in recent_ids][:ASSET_REPEAT]  # newest first
    words = topic.lower()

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


async def mark_used(session, asset_ids: list) -> None:
    """Call in the same transaction that saves the draft, so a failed draft uses nothing (B55)."""
    if asset_ids:
        await session.execute(
            update(Asset).where(Asset.id.in_(asset_ids)).values(times_used=Asset.times_used + 1)
        )
