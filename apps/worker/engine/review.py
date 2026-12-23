"""A second pair of eyes on the finished image (contracts/render-and-review.md, 4).
The measurements decide pass or fail; this only scores and suggests."""
import random

from agents import Agent, ModelSettings, Runner
from pydantic import BaseModel
from typing import Literal

from brain import usage
from brain.base import MODEL_MAP, load_prompt, model

GOOD = 3.5  # below this, one repair is tried
Repair = Literal["shorten_headline", "change_variant", "change_crop", "change_photo", "increase_contrast",
                 "change_surface"]


class Review(BaseModel):
    hierarchy: int
    photo_treatment: int
    balance: int
    brand_fit: int
    message_match: int
    repairs: list[Repair]
    note: str

    @property
    def score(self) -> float:
        parts = [self.hierarchy, self.photo_treatment, self.balance, self.brand_fit, self.message_match]
        return sum(min(5, max(1, p)) for p in parts) / len(parts)


class Verdict(BaseModel):
    options: list[Review]  # one for each option, in the order shown
    best: int  # the option to publish, 1 being the first
    reason: str


SLIDES_SEEN = 4  # the cover and the next three tell enough about a carousel
EDGE = 0.5  # what being chosen side by side is worth: comparing is more reliable than scoring


async def compare(brand_id, options: list[list[str]], brief: dict) -> tuple[int, list[Review]]:
    """`options` are finished designs of one post, each a list of image addresses. Returns
    the index of the better one and a review of each, in the order given. They are shown to
    the model in a random order, because the first one seen has an advantage."""
    order = random.sample(range(len(options)), len(options))
    content = [{"type": "input_text", "text": (
        f"The post was meant to say: {brief.get('topic', '')}. Angle: {brief.get('angle', '')}.\n"
        f"There {'is 1 option' if len(options) == 1 else f'are {len(options)} options'}. Review each one, in order.")}]
    for n, index in enumerate(order, 1):
        pages = options[index][:SLIDES_SEEN]
        content.append({"type": "input_text", "text": f"Option {n}" + (f", a carousel, first {len(pages)} slides:" if len(pages) > 1 else ":")})
        content += [{"type": "input_image", "image_url": url} for url in pages]
    agent = Agent(
        name="VisualReviewer",
        instructions=load_prompt("visual-review.md"),
        model=model("vision"),
        model_settings=ModelSettings(temperature=0.1, max_tokens=3000),
        output_type=Verdict,
    )
    result = await Runner.run(agent, [{"role": "user", "content": content}])
    await usage.record(brand_id, "review", MODEL_MAP["vision"], result)
    verdict = result.final_output
    if len(verdict.options) != len(options):
        raise ValueError(f"Asked for {len(options)} reviews, got {len(verdict.options)}")
    reviews: list[Review] = [None] * len(options)
    for n, index in enumerate(order):
        reviews[index] = verdict.options[n]
    chosen = order[verdict.best - 1] if 1 <= verdict.best <= len(order) else None
    best = max(range(len(options)), key=lambda i: (reviews[i].score + (EDGE if i == chosen else 0), -i))
    return best, reviews
