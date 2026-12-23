"""Chooses the layout and its look for one draft, and fills in what comes from
facts rather than from the writer. The scores and seed are kept (B15)."""
import random
import re

from templates import FAMILIES, ICONS

# content type -> layouts that can carry it
_PRODUCT = ["photo_hero", "strips", "framed_product", "shape_window", "circle_window", "split_panel", "magazine",
            "tiles", "photo_trio", "price_plate", "spec_grid"]
_ABOUT = ["photo_hero", "strips", "framed_product", "split_panel", "magazine", "tiles", "poster", "type_led"]
_STEPS = ["carousel", "checklist", "bands"]
CONTENT_FAMILIES = {
    "product": _PRODUCT,
    "offer": ["ticket", "photo_hero", "strips", "framed_product", "shape_window", "circle_window", "magazine",
              "price_plate", "poster"],
    "listing": ["photo_hero", "strips", "spec_grid", "magazine", "tiles", "photo_trio", "price_plate"],
    "service": _ABOUT, "announcement": _ABOUT, "event": _ABOUT, "behind_the_scenes": [*_ABOUT, "photo_trio"],
    "case_study": _ABOUT, "feature": [*_ABOUT, "screen_frame"],
    "how_to": _STEPS, "checklist": _STEPS,
    "faq": ["chat", "poster", "checklist", "type_led"],
    "myth_fact": ["myth_fact", "myth_strike"], "comparison": ["comparison", "versus"],
    "before_after": ["versus", "comparison"],
    "testimonial": ["quote_card", "speech"], "quote": ["quote_card", "speech"],
    "news": ["news_card", "front_page", "poster"], "statistic": ["big_number", "number_poster"],
}
NO_PHOTO = ["poster", "type_led"]  # when nothing else can carry the post
PHOTO_FAMILIES = {"photo_hero", "strips", "framed_product", "shape_window", "circle_window", "split_panel", "magazine",
                  "tiles", "photo_trio", "price_plate", "spec_grid", "screen_frame"}
OVER_PHOTO = {"photo_hero", "strips"}  # words lie on the photo, so its subject has to be known
QUOTE_FAMILIES = {"quote_card", "speech"}
# Layouts that show a photo when there is one and stand without it.
MAY_SHOW_PHOTO = {"checklist", "news_card", "front_page", "carousel"}

# What each layout is built on. Two posts in a row should not share it, even as different layouts.
SKELETON = {
    "photo_hero": "full photo", "strips": "full photo", "framed_product": "window", "shape_window": "window",
    "circle_window": "window", "screen_frame": "window", "split_panel": "side by side", "magazine": "photo on top",
    "price_plate": "photo on top", "spec_grid": "photo on top", "tiles": "tiles", "photo_trio": "tiles",
    "type_led": "large words", "poster": "large words", "quote_card": "large words", "front_page": "paper",
    "news_card": "large words", "big_number": "number", "number_poster": "number", "myth_fact": "halves",
    "myth_strike": "halves", "comparison": "columns", "versus": "columns", "checklist": "list", "bands": "list",
    "chat": "bubble", "speech": "bubble", "ticket": "ticket", "carousel": "carousel",
}

# What the writer has to know about where its words will stand.
_LIST = "body_points are the steps or checks in order, each starting with a verb. The headline says what they lead to."
_COLUMNS = ("left and right set two things side by side. Row 1 on the left answers the same question as row 1 on the "
            "right, and so on. Titles are one short word each.")
_MYTH = ("headline is the myth itself, stated the way people say it, without the word myth. It is shown under the label "
         "Myth and crossed out. support is the fact that corrects it, shown under the label Fact.")
_NUMBER = ("start the headline with the number, then say what it counts, for example '15 days from order to your "
           "room'. The number is printed very large above the rest.")
DIRECTIONS = {
    "poster": "the headline is the whole design, set as large as the page allows. 3 to 7 words. support carries the detail.",
    "type_led": "the headline is the design. 3 to 8 words. support carries the detail.",
    "chat": "headline is the question a customer asks, in their words, ending with a question mark. support is the "
            "answer: say yes, no or the fact first.",
    "myth_fact": _MYTH, "myth_strike": _MYTH, "comparison": _COLUMNS, "versus": _COLUMNS,
    "checklist": _LIST, "bands": _LIST, "big_number": _NUMBER, "number_poster": _NUMBER,
    "carousel": "headline is the cover and promises what the slides give. Each body_point fills a slide of its own, so it "
                "must make sense alone. support is the closing line on the last slide, beside the button.",
    "ticket": "the saving or the price is printed very large by us. headline says what it is for. Do not repeat the amount.",
    "price_plate": "the price is printed large by us. headline names the item. Do not repeat the price.",
    "spec_grid": "body_points are what is included or its details, two to four words each.",
    "photo_trio": "several photos of the same thing are shown. headline names what they have in common.",
    "front_page": "headline is a newspaper's: what happened, in plain words. support adds the one detail readers need.",
    "news_card": "headline says what happened. support adds the one detail readers need.",
}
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
NO_SURFACE_REPEAT = 3
DEEP = {"brand", "deep", "dark", "bold"}  # the rest are light backgrounds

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


def offer_of(facts: list) -> tuple[str, str] | None:
    """(saving, how long it holds) from an offer fact."""
    for fact in facts:
        match = _PERCENT.search(fact.statement) if fact.kind == "offer" else None
        if match:
            return f"{match[1]}%", f"Until {fact.valid_until:%d %B %Y}" if fact.valid_until else ""
    return None


def quote_of(facts: list, limit: int):
    return next((f for f in facts if f.kind == "testimonial" and f.subject and len(f.statement) <= limit), None)


def choose(content_type: str, has_photo: bool, facts: list, recent: list[str], seed: int, urdu: bool = False,
           exclude: set = frozenset(), penalty: dict | None = None, photos: int = 1,
           related: bool = True) -> tuple[str, dict[str, float]]:
    """`recent` is the layouts used, newest first. `photos` is how many show the subject,
    `related` is whether the photo shows what the post is about.
    Picks among the three best, the better one more often."""
    price, offer = price_of(facts), offer_of(facts)

    def can_carry(family: str) -> bool:
        if family in PHOTO_FAMILIES and not has_photo:
            return False
        if family == "photo_trio":
            return photos >= 2
        if family == "price_plate":
            return price is not None
        if family == "ticket":
            return price is not None or offer is not None
        if family in QUOTE_FAMILIES:
            return quote_of(facts, FAMILIES[family]["limitsUr" if urdu else "limits"]["headline"]) is not None
        return True

    able = [f for f in CONTENT_FAMILIES.get(content_type, _ABOUT) if can_carry(f)] or NO_PHOTO
    able = [f for f in able if f not in exclude] or able  # a layout that just failed is set aside
    fresh = [f for f in able if f not in recent[:NO_LAYOUT_REPEAT]] or able
    last = [SKELETON.get(f) for f in recent[:2]]
    scores = {}
    for family in fresh:
        since = recent.index(family) if family in recent else 10
        score = 45 + ((30 if related else 15) if family in PHOTO_FAMILIES else 20) + 2 * min(since, 10)
        if SKELETON.get(family) in last:
            score -= 20 if SKELETON.get(family) == last[0] else 10
        if family in ("ticket", "price_plate"):  # an amount on record deserves to be the picture
            score += 12
        elif offer and "badge" in FAMILIES.get(family, {}).get("limits", {}):
            score += 6
        # What this brand's reviewer and readers thought of the layout before.
        scores[family] = score - (penalty or {}).get(family, 0)
    rng = random.Random(seed)
    top = sorted(rng.sample(list(scores), len(scores)), key=lambda f: -scores[f])[:3]
    return rng.choices(top, weights=[2 ** ((scores[f] - scores[top[0]]) / 8) for f in top])[0], scores


def style(recent: list[dict], seed: int, urdu: bool = False) -> dict:
    """`recent` is the looks used, newest first. Each part has a memory of its own."""
    rng = random.Random(seed + 1)
    surfaces = [r.get("surface") for r in recent]
    able = [s for s in SURFACES if s not in surfaces[:NO_SURFACE_REPEAT]]

    def weight(surface: str) -> float:
        unused = surfaces.index(surface) if surface in surfaces else len(SURFACES)
        # A dark post after a light one gives the feed its rhythm.
        turn = 2 if surfaces and surfaces[0] and (surface in DEEP) != (surfaces[0] in DEEP) else 1
        return turn * (1 + min(unused, len(SURFACES)))

    def other(key: str, usual: str, rare: str) -> str:
        """The usual one most of the time, and never the same a third time."""
        before = [r.get(key) for r in recent[:2]]
        if len(before) == 2 and before[0] == before[1] and before[0] in (usual, rare):
            return rare if before[0] == usual else usual
        return rare if rng.random() < 0.35 else usual

    look = {"surface": rng.choices(able, weights=[weight(s) for s in able])[0]}
    look["heading"] = "serif" if urdu else other("heading", "serif", "bold")
    look["highlight"] = other("highlight", "colour", "box")
    return look


def slides(message, look: dict, urdu: bool = False, photo: dict | None = None) -> list[tuple[str, dict]]:
    """The carousel's (layout, what it shows), cover first. `photo` is what the cover shows of one."""
    base = {**look, "emphasis": []}
    if urdu:
        base["language"] = "ur"
    total = len(message.body_points) + 2
    cover = {**base, "headline": message.headline, "emphasis": message.emphasis, "slide": f"1/{total}", **(photo or {})}
    if message.eyebrow:
        cover["eyebrow"] = message.eyebrow
    body = [("carousel_body", {**base, "headline": point, "number": str(n), "slide": f"{n + 1}/{total}"})
            for n, point in enumerate(message.body_points, 1)]
    end = {**base, "headline": message.support, "cta": message.cta}
    return [("carousel_cover", cover), *body, ("carousel_end", end)]


def without_number(headline: str, number: str) -> str:
    """The number is printed large above the headline, so the headline goes on from it."""
    rest = headline[len(number):].strip(" ,:") if headline.startswith(number) else ""
    return rest if len(rest) >= 8 else headline


def props(family: str, message, facts: list, photo_url: str | None, limits: dict, look: dict,
          urdu: bool = False, source: str = "", gallery: list[dict] = ()) -> dict:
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
    # A quote is never shown beside a stock face.
    if photo_url and (family in PHOTO_FAMILIES or family in MAY_SHOW_PHOTO):
        out["imageUrl"] = photo_url
    if family == "photo_trio":
        out["gallery"] = list(gallery)
    if "price" in limits and (price := price_of(facts)):
        out["price"], validity = price
        if validity and "validity" in limits:
            out["validity"] = validity
    if "badge" in limits and (offer := offer_of(facts)):
        out["badge"], until = offer
        if until and "validity" in limits:  # the saving is what stands out, so its date is the one that counts
            out["validity"] = until
        if "badgeLabel" in limits:
            out["badgeLabel"] = "Save"
    if family in QUOTE_FAMILIES and (quote := quote_of(facts, limits["headline"])):
        # The customer's words exactly, never the writer's version of them.
        out |= {"headline": quote.statement, "emphasis": [], "attribution": quote.subject[:limits["attribution"]]}
    if "source" in limits and source:
        out["source"] = source
    if "number" in limits and (number := NUMBER.search(message.headline)):
        out["number"] = number[0]
        out["headline"] = without_number(message.headline, number[0])
        out["emphasis"] = [e for e in message.emphasis if e in out["headline"]]
    return out
