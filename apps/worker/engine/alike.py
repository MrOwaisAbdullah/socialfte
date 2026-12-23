"""Whether two short texts say the same thing, by the words they share. No model needed."""
import re

_COMMON = {
    "the", "and", "for", "you", "your", "with", "this", "that", "from", "what", "when", "how", "why", "are", "can",
    "our", "not", "before", "after", "into", "ka", "ki", "ke", "se", "ko", "hai", "hain", "mein", "aur", "apne", "aap",
}


def words(text: str) -> set[str]:
    """The words that carry meaning, without plural endings."""
    found = re.findall(r"[^\W_]+", (text or "").lower())
    return {w[:-1] if len(w) > 4 and w.endswith("s") else w for w in found if len(w) > 2 and w not in _COMMON}


def likeness(a: str, b: str) -> float:
    """0 when nothing is shared, 1 when one says all that the other does."""
    x, y = words(a), words(b)
    return len(x & y) / min(len(x), len(y)) if x and y else 0.0


def closest(text: str, others: list[str]) -> float:
    return max((likeness(text, other) for other in others), default=0.0)
