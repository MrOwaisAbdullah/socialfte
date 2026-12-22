"""A second pair of eyes on the finished image (contracts/render-and-review.md, 4).
The measurements decide pass or fail; this only scores and suggests."""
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


async def look_at(brand_id, image_url: str, brief: dict) -> Review:
    agent = Agent(
        name="VisualReviewer",
        instructions=load_prompt("visual-review.md"),
        model=model("vision"),
        model_settings=ModelSettings(temperature=0.1, max_tokens=800),
        output_type=Review,
    )
    text = f"The post was meant to say: {brief.get('topic', '')}. Angle: {brief.get('angle', '')}."
    result = await Runner.run(agent, [{"role": "user", "content": [
        {"type": "input_text", "text": text},
        {"type": "input_image", "image_url": image_url},
    ]}])
    await usage.record(brand_id, "review", MODEL_MAP["vision"], result)
    return result.final_output
