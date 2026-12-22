"""Chooses the layout and its look for one draft, and fills in what comes from
facts rather than from the writer. The scores and seed are kept (B15)."""
import random
import re

from templates import FAMILIES, ICONS

# content type -> layouts that can carry it
_PRODUCT = ["photo_hero", "framed_product", "shape_window", "circle_window", "split_panel", "magazine",
            "price_plate", "spec_grid"]
_ABOUT = ["photo_hero", "framed_product", "split_panel", "magazine", "type_led"]
CONTENT_FAMILIES = {
    "product": _PRODUCT,
    "offer": ["photo_hero", "framed_product", "shape_window", "circle_window", "magazine", "price_plate", "type_led"],
    "listing": ["photo_hero", "spec_grid", "magazine", "price_plate"],
    "service": _ABOUT, "announcement": _ABOUT, "event": _ABOUT, "behind_the_scenes": _ABOUT,
    "feature": [*_ABOUT, "screen_frame"],
    "how_to": ["carousel", "checklist", "type_led"], "checklist": ["carousel", "checklist", "type_led"],
    "faq": ["type_led", "checklist"],
    "myth_fact": ["myth_fact"], "comparison": ["comparison"], "testimonial": ["quote_card"], "quote": ["quote_card"],
    "news": ["news_card"], "statistic": ["big_number", "news_card"],
}
PHOTO_FAMILIES = {"photo_hero", "framed_product", "shape_window", "circle_window", "split_panel", "magazine",
                  "price_plate", "spec_grid", "screen_frame"}
SURFACES = ["light", "tint", "sand", "brand", "deep", "dark", "accent", "bold"]
# A carousel is several layouts in a row, so its limits are its own: the cover's
# headline, one short line per middle slide, then a closing line and the button.
CAROUSEL = "carousel"
CAROUSEL_LIMITS = {
    False: {"headline": 36, "eyebrow": 22, "point": 36, "support": 36, "cta": 24},
    True: {"headline": 26, "eyebrow": 18, "point": 24, "support": 26, "cta": 18},
}
CAROUSEL_NEEDS = ["points", "support", "cta"]
NO_LAYOUT_REPEAT = 4  # documented limit (FR-028)

_PRICE = re.compile(r"(?:Rs\.?|PKR)\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:lakh|lac|k)\b)?", re.I)
NUMBER = re.compile(r"\d[\d,.]{0,5}\d%?|\d%?")
_PERCENT = re.compile(r"(\d{1,2})\s?%\s?(?:off|discount)", re.I)


def price_of(facts: list) -> tuple[str, str] | None:
    """(price, how long it holds) from a price fact that states exactly one price."""
    for fact in facts:
        found = _PRICE.findall(fact.statement) if fact.kind == "price" else []
        if len(found) == 1:
            until = f"Until {fact.valid_until:%d %B %Y}" if fact.valid_until else ""
            return found[0], until
    return None


def offer_badge(facts: list) -> str:
    for fact in facts:
        match = _PERCENT.search(fact.statement) if fact.kind == "offer" else None
        if match:
            return f"{match[1]}%"
    return ""


def quote_of(facts: list, limit: int):
    return next((f for f in facts if f.kind == "testimonial" and f.subject and len(f.statement) <= limit), None)


def choose(content_type: str, has_photo: bool, facts: list, recent: list[str], seed: int,
           urdu: bool = False, exclude: set = frozenset(), penalty: dict | None = None) -> tuple[str, dict[str, float]]:
    """`recent` is the layouts used, newest first. Picks among the three best."""
    def can_carry(family: str) -> bool:
        if family in PHOTO_FAMILIES and not has_photo:
            return False
        if family == "price_plate":
            return price_of(facts) is not None
        if family == "quote_card":
            return quote_of(facts, FAMILIES[family]["limitsUr" if urdu else "limits"]["headline"]) is not None
        return True

    able = [f for f in CONTENT_FAMILIES.get(content_type, _ABOUT) if can_carry(f)] or ["type_led"]
    able = [f for f in able if f not in exclude] or able  # a layout that just failed is set aside
    fresh = [f for f in able if f not in recent[:NO_LAYOUT_REPEAT]] or able
    scores = {}
    for family in fresh:
        since = recent.index(family) if family in recent else 10
        photo_fit = 30 if family in PHOTO_FAMILIES else 20
        # Points come off a layout the reviewer keeps rejecting for how it looks.
        scores[family] = 45 + photo_fit + 2 * min(since, 10) - (penalty or {}).get(family, 0)
    best = sorted(scores, key=lambda f: (-scores[f], f))
    rng = random.Random(seed)
    top = rng.sample(best, len(best)) if len(set(scores.values())) == 1 else best
    top = top[:3]
    return rng.choices(top, weights=[scores[f] for f in top])[0], scores


def style(recent_surfaces: list[str], seed: int, urdu: bool = False) -> dict:
    rng = random.Random(seed + 1)
    look = {"surface": rng.choice([s for s in SURFACES if s not in recent_surfaces[:2]])}
    look["heading"] = "bold" if not urdu and rng.random() < 0.3 else "serif"
    look["highlight"] = "box" if rng.random() < 0.3 else "colour"
    return look


def slides(message, look: dict, urdu: bool = False) -> list[tuple[str, dict]]:
    """The carousel's (layout, what it shows), cover first."""
    base = {**look, "emphasis": []}
    if urdu:
        base["language"] = "ur"
    total = len(message.body_points) + 2
    cover = {**base, "headline": message.headline, "emphasis": message.emphasis, "slide": f"1/{total}"}
    if message.eyebrow:
        cover["eyebrow"] = message.eyebrow
    body = [("carousel_body", {**base, "headline": point, "number": str(n), "slide": f"{n + 1}/{total}"})
            for n, point in enumerate(message.body_points, 1)]
    end = {**base, "headline": message.support, "cta": message.cta}
    return [("carousel_cover", cover), *body, ("carousel_end", end)]


def props(family: str, message, facts: list, photo_url: str | None, limits: dict, look: dict,
          urdu: bool = False, source: str = "") -> dict:
    """What the renderer is given. Only the fields this layout has."""
    out = {**look, "headline": message.headline, "emphasis": message.emphasis}
    if urdu:
        out["language"] = "ur"
    written = {"support": message.support, "cta": message.cta, "eyebrow": message.eyebrow,
               "leftTitle": message.left_title, "rightTitle": message.right_title}
    out |= {key: text for key, text in written.items() if key in limits and text}
    if "point" in limits:
        out["points"] = message.body_points
        # An unknown concept means no icon, never a guess.
        out["icons"] = [name if name in ICONS else "" for name in message.point_icons]
    if "row" in limits:
        out["left"], out["right"] = message.left, message.right
    if family in PHOTO_FAMILIES or family in ("checklist", "news_card", "quote_card"):
        if photo_url and family != "quote_card":  # a quote is never shown beside a stock face
            out["imageUrl"] = photo_url
    if "price" in limits and (price := price_of(facts)):
        out["price"], validity = price
        if validity and "validity" in limits:
            out["validity"] = validity
    if "badge" in limits and (badge := offer_badge(facts)):
        out["badge"] = badge
        if "badgeLabel" in limits:
            out["badgeLabel"] = "Save"
    if family == "quote_card" and (quote := quote_of(facts, limits["headline"])):
        # The customer's words exactly, never the writer's version of them.
        out |= {"headline": quote.statement, "emphasis": [], "attribution": quote.subject[:limits["attribution"]]}
    if "source" in limits and source:
        out["source"] = source
    if "number" in limits and (number := NUMBER.search(message.headline)):
        out["number"] = number[0]
    return out
