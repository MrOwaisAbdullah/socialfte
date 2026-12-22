"""The dashboard and Remotion must offer exactly what the shared registry says."""
import re
from pathlib import Path

from templates import COMPOSITIONS, STILL_TEMPLATES, TEMPLATES

ROOT = Path(__file__).resolve().parents[3]


def test_dashboard_has_a_component_for_every_still_template():
    source = (ROOT / "apps/dashboard/components/templates/registry.ts").read_text(encoding="utf-8")
    block = source[source.index("TEMPLATE_REGISTRY"):]
    block = block[:block.index("\n};")]
    keys = {a or b for a, b in re.findall(r"^  (?:'([a-z-]+)'|([a-z]+)):", block, re.M)}
    assert keys == STILL_TEMPLATES


def test_remotion_has_exactly_the_registered_compositions():
    files = (ROOT / "packages/remotion/src/compositions").glob("*.tsx")
    assert {f.stem for f in files} == COMPOSITIONS


def test_every_template_can_be_made_as_something():
    assert len({t["slug"] for t in TEMPLATES}) == len(TEMPLATES)
    assert all(t["still"] or t["video"] for t in TEMPLATES)
