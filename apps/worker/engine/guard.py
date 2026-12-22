"""Checks a draft before a person sees it: claims, language, banned phrases and
punctuation. Every price, date, number and promise must come from a confirmed
fact or a stored source (FR-019, FR-020, FR-022)."""
import re
from dataclasses import dataclass
from datetime import datetime, timezone


@dataclass(frozen=True)
class Fact:
    kind: str
    statement: str
    value: dict | None = None
    valid_from: datetime | None = None
    valid_until: datetime | None = None
    confirmed_at: datetime | None = None
    consent_ref: str | None = None


@dataclass(frozen=True)
class Violation:
    field: str
    rule: str
    detail: str


BANNED_PHRASES = [
    "elevate your space", "elevate your home", "transform your home", "transform your space",
    "in today's fast-paced world", "we're thrilled to announce", "we are thrilled to announce",
    "look no further", "step into", "unleash", "unlock the", "game-changer", "game changer",
    "whether you're", "at the end of the day", "nestled", "boasts a", "showcases", "showcasing",
    "exemplifies", "must-have", "must have", "breathtaking", "stands as a testament", "serves as a testament",
    "a testament to", "amazing", "stunning", "luxurious", "commitment to quality", "crafted to perfection",
    "embodies the", "epitomizes", "highlighting its", "underscores its", "underscoring its", "in the heart of",
    "redefines", "reflects the brand's", "timeless elegance",
]

# A word on the left may only be used when a fact says it too.
CLAIM_WORDS = {
    "free": r"\bfree\b", "discount": r"\bdiscount(ed|s)?\b|\bsale\b|% ?off\b",
    "warranty": r"\bwarrant(y|ies)\b", "guarantee": r"\bguarantee(d|s)?\b",
    "certified": r"\b(certified|accredited|approved by|registered with)\b",
}

# Named rules a vertical pack can block. "always" ones apply to every brand.
CLAIM_RULES = {
    "false_urgency": r"\b(hurry|last chance|only today|almost gone|selling out|limited stock)\b",
    "best_in": r"\b(best|no\.? ?1|number one|#1|cheapest|lowest price)\b",
    "guaranteed_outcome": r"\bguaranteed? (rankings?|results?|income|traffic|leads)\b",
    "guaranteed_return": r"\bguaranteed? (returns?|profits?|appreciation)\b|\breturns? guaranteed\b",
    "group_preference": r"\b(no|only for|not for) (muslims?|hindus?|christians?|families|bachelors|women|men|sindhis?|punjabis?|pathans?)\b",
    "guaranteed_job": r"\bguaranteed? (jobs?|placements?|grades?|admission|pass)\b|\b(job|placement) guaranteed\b",
    "medical_cure": r"\b(cures?|cured|miracle|permanent(ly)? (removes?|fix(es)?)|100% (safe|effective))\b",
    "diagnosis": r"\byou (have|are suffering|suffer from)\b",
    "dosage": r"\b\d+ ?(mg|ml|mcg|tablets?|capsules?|drops)\b",
    "skin_lightening": r"\b(whitening|fairness|lighten(s|ing)? (your )?skin|gora)\b",
    "body_shaming": r"\b(ugly|fat|flabby) (skin|body|face|belly)\b",
    "unsourced_study": r"\b(studies show|research (shows|proves)|experts (say|agree)|scientists say)\b",
    # DRAP advertising guideline for medicines: no professional endorsement, no safety promises.
    "professional_endorsement": r"\b(doctor|dentist|dermatologist|pharmacist)s?[- ](recommended|approved)\b|\brecommended by (doctors|dentists|dermatologists|pharmacists)\b",
    "safety_promise": r"\bno side[- ]effects?\b|\b(completely|totally|100%) safe\b|\bsafe and effective\b",
    # An approval may only be named when a fact names it (scheme NOC, programme recognition).
    "approval_claim": r"\b(hec|noc|lda|rda|cda|sbca)[- ](approved|recogni[sz]ed|registered)\b|\bapproved (society|scheme|project|program(me)?|course)\b",
    "unnamed_client": r"\bclients? (say|love|told us)\b",
    "sensational": r"\b(shocking|breaking news|you won'?t believe|goes viral|jaw[- ]dropping)\b",
    "rumour": r"\b(rumou?r(s|ed)?|reportedly|allegedly|sources say)\b",
}
ALWAYS = ("medical_cure", "guaranteed_return", "guaranteed_job", "guaranteed_outcome", "unsourced_study")

_EASTERN = r"؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿"
_UNITS = {"k": 1_000, "lakh": 100_000, "lac": 100_000, "crore": 10_000_000, "million": 1_000_000}
_NUMBER = re.compile(r"(\d[\d,]*(?:\.\d+)?)\s*(k|lakh|lac|crore|million)?(?![a-z\d])|(\d[\d,]*(?:\.\d+)?)", re.I)
# "3 tips" and "Step 2" count the post's own items, they claim nothing about the brand.
_LISTING = re.compile(r"\b(step|tip|part|no\.)\s*\d{1,2}\b|\b\d{1,2}\s+(tips|ways|steps|things|reasons|mistakes|questions|signs)\b", re.I)


def numbers_in(text: str) -> set[float]:
    found = set()
    for match in _NUMBER.finditer(text):
        raw, unit, plain = match.groups()
        value = float((raw or plain).replace(",", ""))
        found.add(value * _UNITS.get((unit or "").lower(), 1))
    return found


def usable(fact: Fact, now: datetime) -> bool:
    """Unconfirmed, expired, not-yet-valid and consent-less facts support nothing."""
    if fact.confirmed_at is None:
        return False
    if fact.valid_from and fact.valid_from > now:
        return False
    if fact.valid_until and fact.valid_until < now:
        return False
    return not (fact.kind in ("testimonial", "result") and not fact.consent_ref)


def check(texts: dict[str, str], facts: list[Fact] = (), *, language: str | None = None,
          block: list[str] = (), banned: list[str] = (), contact: list[str] = (),
          sources: list[str] = (), now: datetime | None = None) -> list[Violation]:
    """`texts` is every field a reader will see, visuals included. `block` names a
    pack's extra CLAIM_RULES, `contact` is the brand's own phone and addresses.
    A web source supports numbers only: a page saying "free" or "guaranteed"
    must not let the brand say it."""
    now = now or datetime.now(timezone.utc)
    support = [f"{f.statement} {' '.join(map(str, (f.value or {}).values()))}" for f in facts if usable(f, now)]
    supported_text = " ".join(support).lower()
    supported_numbers = numbers_in(" ".join([supported_text, *sources]))
    found: list[Violation] = []

    for field, text in texts.items():
        if not text:
            continue
        low = text.lower()

        def add(rule: str, detail: str):
            found.append(Violation(field, rule, detail))

        if re.search("[—–]", text):
            add("punctuation", "has a long dash")
        if "!" in text:
            add("punctuation", "has an exclamation mark")
        if re.search("[ऀ-ॿ]", text):
            add("language", "has Devanagari script")
        if (language or "") not in ("ur", "urdu") and re.search(f"[{_EASTERN}]", text):
            add("language", "has Urdu script, this brand writes in Latin letters")
        for phrase in [*BANNED_PHRASES, *(b.lower() for b in banned)]:
            if phrase in low:
                add("banned_phrase", phrase)

        claims = low
        for item in contact:
            if item:
                claims = claims.replace(item.lower(), " ")
        for name in [*ALWAYS, *block]:
            match = re.search(CLAIM_RULES[name], claims)
            # A blocked word is allowed only when a fact uses the very same words.
            if match and match[0] not in supported_text:
                add(name, match[0])
        for name, pattern in CLAIM_WORDS.items():
            if re.search(pattern, claims) and not re.search(pattern, supported_text):
                add("unsupported_claim", name)
        for number in sorted(numbers_in(_LISTING.sub(" ", claims)) - supported_numbers):
            add("unsupported_number", f"{number:g}")

    return found
