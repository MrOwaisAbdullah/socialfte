"""The template list shared with the dashboard and Remotion:
packages/templates/registry.json. tests/test_template_registry.py holds all three
to it."""
import json
from pathlib import Path

_PATH = next(
    p / "packages" / "templates" / "registry.json"
    for p in Path(__file__).resolve().parents
    if (p / "packages" / "templates" / "registry.json").exists()
)
_REGISTRY = json.loads(_PATH.read_text(encoding="utf-8"))

TEMPLATES: list[dict] = _REGISTRY["templates"]
FAMILIES: dict[str, dict] = _REGISTRY["families"]  # the new engine's layouts
ICONS: list[str] = _REGISTRY["icons"]  # concepts the writer may pick an icon by
STILL_TEMPLATES = {t["slug"] for t in TEMPLATES if t["still"]}
VIDEO_COMPOSITION_MAP = {t["slug"]: t["video"] for t in TEMPLATES if t["video"]}
COMPOSITIONS = set(VIDEO_COMPOSITION_MAP.values()) | set(_REGISTRY["otherCompositions"])
