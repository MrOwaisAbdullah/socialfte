"""How often a brand posts, at what times and in what shape. Set on Brand settings.

brands.posting: {"per_day": 3, "times": ["12:00", "18:00"], "days": [1, 2, 3, 4, 5],
"shapes": {"facebook": "square"}}. Days are 1 (Monday) to 7. Anything left out keeps
the built-in way: one topic a day, every day, portrait pictures."""
from datetime import datetime, time, timedelta

SHAPES = {"feed": (1080, 1350), "square": (1080, 1080)}
QUEUE = 15  # FR-017


def _of(brand) -> dict:
    value = getattr(brand, "posting", None)
    return value if isinstance(value, dict) else {}


def per_day(brand) -> int | None:
    return _of(brand).get("per_day")


def queue(brand) -> int:
    """How many may wait for review before no more are planned."""
    return max(QUEUE, 5 * (per_day(brand) or 0))


def days(brand) -> set[int]:
    return set(_of(brand).get("days") or range(1, 8))


def times(brand) -> list[time]:
    return sorted(time.fromisoformat(t) for t in _of(brand).get("times") or [])


def shape(brand, platform: str, otherwise: str = "feed") -> str:
    chosen = (_of(brand).get("shapes") or {}).get(platform)
    return chosen if chosen in SHAPES else otherwise


def dates(start: datetime, count: int, each_day: int = 1, on=(), at=()) -> list[datetime]:
    """The next `count` moments to plan for: `each_day` on every posting day."""
    out, day = [], start
    while len(out) < count:
        if not on or day.isoweekday() in on:
            for i in range(each_day):
                moment = at[i % len(at)] if at else start.time()
                out.append(day.replace(hour=moment.hour, minute=moment.minute))
        day += timedelta(days=1)
    return out[:count]
