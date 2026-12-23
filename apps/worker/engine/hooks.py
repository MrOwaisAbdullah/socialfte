"""Several headlines for one topic, and which is strongest. The rules throw out what may
not be said or was said lately, then a model puts the rest in order. The draft still works
without any of this: the writer then finds its own headline."""
import logging
from typing import Literal

from agents import Agent, ModelSettings, Runner
from pydantic import BaseModel

from brain import usage
from brain.base import MODEL_MAP, load_prompt, model
from brain.profile import brand_profile
from engine.alike import closest
from engine.guard import check
from engine.packs import Pack

logger = logging.getLogger("worker.hooks")

LONGEST = {False: 40, True: 28}  # short enough for nearly every layout; keyed by "is it Urdu"
TOO_ALIKE = 0.7
# Types whose headline is not free: a myth is stated as people say it, a quote is the
# customer's, news is reported plainly, and a statistic starts with its number.
HOOK_TYPES = {"product", "offer", "listing", "service", "feature", "announcement", "event", "behind_the_scenes",
              "how_to", "checklist", "faq", "comparison", "case_study", "before_after"}

Kind = Literal["question", "mistake", "plain_fact", "command", "contrast", "number", "moment", "outcome"]


class Hook(BaseModel):
    text: str
    kind: Kind


class Hooks(BaseModel):
    hooks: list[Hook]


class Order(BaseModel):
    order: list[int]


hook_agent = Agent(name="Headlines", instructions=load_prompt("hooks.md"), model=model("caption"), output_type=Hooks,
                   model_settings=ModelSettings(max_tokens=3000))
judge_agent = Agent(name="Headline judge", instructions=load_prompt("hooks-judge.md"), model=model("judgement"),
                    output_type=Order, model_settings=ModelSettings(max_tokens=2000))


def _start(text: str) -> str:
    return " ".join(text.lower().split()[:2])


def fit_to_use(hooks: list[Hook], facts: list, pack: Pack, *, limit: int, recent: list[str] = (),
               language: str | None = None, banned: list = (), contact: list = ()) -> list[Hook]:
    """Drops what breaks a rule, is too long, repeats another, or opens like a recent post."""
    good: list[Hook] = []
    openings = {_start(r) for r in recent if r}
    for hook in hooks:
        text = hook.text.strip().strip("\"'").rstrip(".").strip()
        if not text or len(text) > limit or len(text.split()) < 2 or _start(text) in openings:
            continue
        if closest(text, [*recent, *(g.text for g in good)]) >= TOO_ALIKE:
            continue
        if check({"headline": text}, facts, language=language, block=list(pack.block), banned=list(banned), contact=list(contact)):
            continue
        good.append(Hook(text=text, kind=hook.kind))
    return good


def in_order(hooks: list[Hook], order: list[int]) -> list[Hook]:
    """The judge's order, 1 being the first. Numbers it made up are ignored and any it left out go last."""
    ranked = [n for n in dict.fromkeys(order) if 1 <= n <= len(hooks)]
    return [hooks[n - 1] for n in [*ranked, *(n for n in range(1, len(hooks) + 1) if n not in ranked)]]


async def propose(brand, brief: dict, facts: list, pack: Pack, recent: list[str] = (), notes: str = "") -> list[Hook]:
    """Strongest first. Empty when none can be used."""
    if brief["content_type"] not in HOOK_TYPES:
        return []
    urdu = (brand.caption_language or "").lower() in ("ur", "urdu")
    about = f"Topic: {brief.get('topic')}\nAngle: {brief.get('angle')}\nAudience: {brief.get('audience')}"
    result = await Runner.run(hook_agent, (
        f"{brand_profile(brand)}\nLanguage: {brand.caption_language or 'Roman Urdu and English'}\n"
        f"Tone: {', '.join(pack.tone)}\n\nPost type: {brief['content_type']}\n{about}\n\n"
        "Facts you may use, and nothing else:\n" + ("\n".join(f"- {f.statement}" for f in facts) or "- none")
        + f"\n\nLongest headline: {LONGEST[urdu]} characters.\n\nRecent headlines:\n"
        + ("\n".join(f"- {r}" for r in recent[:12]) or "- none")
        + (f"\n\nWhat this reviewer has asked for before:\n{notes}" if notes else "")
    ))
    await usage.record(brand.id, "hooks", MODEL_MAP["caption"], result)
    voice = brand.voice or {}
    good = fit_to_use(result.final_output.hooks, facts, pack, limit=LONGEST[urdu], recent=recent,
                      language=brand.caption_language, banned=voice.get("banned") or [], contact=[brand.phone, brand.website])
    if len(good) < 2:
        return good
    try:
        judged = await Runner.run(judge_agent, f"Business: {brand.name}\n{about}\n\n" + "\n".join(
            f"{n}. {hook.text}" for n, hook in enumerate(good, 1)))
        await usage.record(brand.id, "hooks", MODEL_MAP["judgement"], judged)
        return in_order(good, judged.final_output.order)
    except Exception as e:  # the headlines are all allowed, so any of them will do
        logger.warning("Headlines were not put in order: %s", e)
        return good


def pick(hooks: list[Hook], number: int, question: bool = False) -> str:
    """The headline for candidate `number`, so two designs of one post also try two headlines.
    A layout built on a question gets the best question, or none."""
    able = [h for h in hooks if h.kind == "question" or h.text.endswith("?")] if question else hooks
    return able[number % len(able)].text if able else ""
