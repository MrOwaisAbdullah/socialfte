"""LLM routing foundation — Week 4, Step 1.

Every agent asks for a role ("caption", "judgement", "vision", "embed", "free"),
never a provider or model name directly — swapping DeepSeek for another model later
is a one-line change to the MODEL_* env vars, not a code change.

research.md Decision 1: uses the Agents SDK's `litellm/<provider>/<model>` string
prefix directly on each Agent, not the lower-level LitellmModel class import, and
not a separate LiteLLM Proxy server (no litellm.yaml — that config shape is for a
standalone gateway process, which this single-worker deployment doesn't need).
"""
import logging
import os
from pathlib import Path

from config import settings

# LiteLLM's openrouter/ provider reads these from the process environment directly.
# pydantic-settings only populates the Settings object, not os.environ, so set them
# explicitly here rather than relying on how .env happens to be loaded in a given
# deployment (Docker's env_file does export real env vars; a bare local run might not).
if settings.OPENROUTER_API_KEY:
    os.environ.setdefault("OPENROUTER_API_KEY", settings.OPENROUTER_API_KEY)

logger = logging.getLogger("worker.brain")

# The folder holding SOUL.md, BRAND.md and skills/: the repo root locally, /app in
# the image. Counting parents gave "/" in the image, so no prompt ever loaded there.
REPO = next(
    (p for p in Path(__file__).resolve().parents if (p / "BRAND.md").exists()),
    Path(__file__).resolve().parent.parent,
)

# Names that stood in an earlier .env.example and that OpenRouter refuses. A server set up from
# it would write nothing, so each is replaced by what does the same job today.
WITHDRAWN = {
    "deepseek/deepseek-v4-flash-latest": "~deepseek/deepseek-v4-flash-latest",
    "google/gemini-2.5-flash": "deepseek/deepseek-v4-flash-vision-exp",
    "openai/gpt-oss-20b:free": "recursive/flint-v1.1:free",
}


def usable(role: str, name: str) -> str:
    if name in WITHDRAWN:
        logger.warning("MODEL_%s is %s, which no longer exists. Using %s.", role.upper(), name, WITHDRAWN[name])
    return WITHDRAWN.get(name, name)


MODEL_MAP = {role: usable(role, name) for role, name in {
    "caption": settings.MODEL_CAPTION,
    "judgement": settings.MODEL_JUDGEMENT,
    "vision": settings.MODEL_VISION,
    "embed": settings.MODEL_EMBED,
    "free": settings.MODEL_FREE,
}.items()}


def model(name: str) -> str:
    """Return the litellm/openrouter/<model> string for a given role.

    Raises KeyError with the valid role names if `name` isn't one of them —
    callers should never pass a raw provider/model string.
    """
    if name not in MODEL_MAP:
        raise KeyError(f"Unknown model role {name!r}; valid roles: {sorted(MODEL_MAP)}")
    return f"litellm/openrouter/{MODEL_MAP[name]}"


async def embed(text: str) -> list[float]:
    """Return the embedding vector for `text` using the configured embed model.

    Uses LiteLLM's own `aembedding()` directly rather than the Agents SDK's
    Agent/Runner (which is chat-completion-only, no embeddings support) — so the
    model string here is LiteLLM-native (`openrouter/<model>`), NOT the
    `litellm/openrouter/<model>` prefix `model()` returns for Agents.
    """
    import litellm

    response = await litellm.aembedding(
        model=f"openrouter/{MODEL_MAP['embed']}",
        input=text,
    )
    return response.data[0]["embedding"]


PROMPTS = Path(__file__).resolve().parent.parent / "prompts"


def load_prompt(name: str) -> str:
    """One of the worker's own prompts. A missing file raises, so the worker does
    not start and write content without its instructions."""
    return (PROMPTS / name).read_text(encoding="utf-8").strip()
