"""Reel scripts, voice, lengths and renders that never report back."""
import io
import wave
from types import SimpleNamespace

import httpx
import pytest

from config import settings
from engine import reels, voice, writer
from engine.packs import PACKS


def script(**changes):
    values = dict(
        scenes=[reels.Scene(on_screen="Why do tables get white marks", spoken="Why do tables get white marks?"),
                reels.Scene(on_screen="Heat gets under the polish", spoken="Heat gets under the polish."),
                reels.Scene(on_screen="Use a coaster", spoken="Use a coaster.")],
        cta="Message us", caption="Care for wood", hashtags=[], claims=[])
    return reels.Script(**{**values, **changes})


def found(s, urdu_voice=False):
    return reels.problems(s, [], PACKS["retail"], language="english", urdu_voice=urdu_voice)


def test_a_plain_script_passes_and_bad_ones_do_not():
    assert found(script()) == []
    assert found(script(scenes=script().scenes[:2]))
    assert any("unsupported" in p for p in found(script(caption="Flat 30% off")))
    assert any("unsupported" in p for p in found(script(
        scenes=[*script().scenes[:2], reels.Scene(on_screen="Use a coaster", spoken="Free delivery today.")])))


def test_urdu_script_is_allowed_only_in_what_an_urdu_voice_says():
    said = script(scenes=[*script().scenes[:2], reels.Scene(on_screen="Use a coaster", spoken="کوسٹر استعمال کریں")])
    assert found(said, urdu_voice=True) == []
    assert any("language" in p for p in found(said))


def test_a_scene_lasts_as_long_as_the_voice_or_the_reading():
    assert reels.seconds_for("Hi") == 1.5
    assert reels.seconds_for("one two three four five six seven eight nine") == 3
    assert reels.seconds_for("Hi", 4.0) == 4.3


@pytest.mark.asyncio
async def test_the_voice_is_off_without_a_key_and_its_length_is_measured(monkeypatch):
    brand = SimpleNamespace(voice={"reel_voice": "ur-PK-UzmaNeural"})
    monkeypatch.setattr(settings, "AZURE_SPEECH_KEY", "")
    assert voice.voice_of(brand) is None
    monkeypatch.setattr(settings, "AZURE_SPEECH_KEY", "k")
    monkeypatch.setattr(settings, "AZURE_SPEECH_REGION", "eastus")
    assert voice.voice_of(brand) == "ur-PK-UzmaNeural" and voice.needs_urdu_script(voice.voice_of(brand))
    assert voice.voice_of(SimpleNamespace(voice={"reel_voice": "x'/><break"})) is None

    file = io.BytesIO()
    with wave.open(file, "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(24000)
        audio.writeframes(b"\x00\x00" * 48000)
    seen = {}

    def answer(request):
        seen["body"] = request.content.decode()
        return httpx.Response(200, content=file.getvalue())

    _, seconds = await voice.speak("Tea & <cups>", "ur-PK-UzmaNeural", httpx.MockTransport(answer))
    assert seconds == 2.0 and "Tea &amp; &lt;cups&gt;" in seen["body"]


@pytest.mark.asyncio
async def test_a_reel_is_saved_whole_and_sent_to_render(monkeypatch):
    """The rows are built from the real models, so a column a model lacks fails here."""
    import uuid
    from unittest.mock import AsyncMock, MagicMock

    from db.models import Post, Rendition

    brief = SimpleNamespace(id=uuid.uuid4(), content_type="faq", payload={"topic": "Care"}, status="proposed")
    brand = SimpleNamespace(id=uuid.uuid4(), voice=None, vertical="furniture", caption_language="english")
    saved = []
    session = AsyncMock()
    session.get = AsyncMock(return_value=brief)
    empty = MagicMock()
    empty.scalars.return_value = []
    session.execute = AsyncMock(return_value=empty)
    session.add = saved.append
    factory = MagicMock()
    factory.return_value.__aenter__ = AsyncMock(return_value=session)
    factory.return_value.__aexit__ = AsyncMock(return_value=False)
    for name, value in (("SessionLocal", factory), ("write_audit", AsyncMock()),
                        ("write_script", AsyncMock(return_value=script())),
                        ("_build_brand_tokens", AsyncMock(return_value={"colors": {}})),
                        ("render", AsyncMock(return_value={"url": "https://r.example/cover.jpg"})),
                        ("dispatch_video_render", AsyncMock())):
        monkeypatch.setattr(reels, name, value)

    post_id = await reels.draft_reel(brand, brief.id)

    post = next(row for row in saved if isinstance(row, Post))
    assert (post.id, post.state, post.format, post.is_test) == (post_id, "render", "reel", True)
    cover, video = [row for row in saved if isinstance(row, Rendition)]
    assert cover.role == "cover" and (video.role, video.status, video.attempt) == ("reel", "queued", 1)
    sent = reels.dispatch_video_render.await_args.args
    assert sent[1] == "SceneReel" and sum(s["seconds"] for s in sent[2]["scenes"]) >= reels.MIN_SECONDS
    assert sent[2]["motion"] in reels.MOTIONS


@pytest.mark.asyncio
async def test_a_scene_carries_how_long_it_is_said_and_what_to_keep(monkeypatch):
    from unittest.mock import AsyncMock

    monkeypatch.setattr(reels.voice, "speak", AsyncMock(return_value=(b"wav", 2.5)))
    monkeypatch.setattr(reels, "upload_buffer", lambda *a: None)
    monkeypatch.setattr(reels, "get_public_url", lambda path: path)
    keep = {"size": [1200, 900], "faces": [], "subject": [0.1, 0.1, 0.5, 0.5]}
    scenes = await reels._scenes(SimpleNamespace(id=1), script(), "https://r.example/p.jpg", "en-US-AvaNeural", "k", keep)
    assert scenes[0]["protect"] == keep and all(s["spoken"] == 2.5 for s in scenes if "audioUrl" in s)


def test_a_brand_sees_every_way_of_moving_before_one_returns():
    seen = []
    for _ in range(24):
        seen.insert(0, reels.pick_motion(seen))
    assert set(seen[:8]) == set(seen[8:16]) == set(reels.MOTIONS)
    assert reels.pick_motion([*reels.MOTIONS]) == reels.MOTIONS[-1]  # the one used longest ago


def test_the_worker_and_the_video_know_the_same_ways_of_moving():
    import re
    from pathlib import Path

    source = (Path(__file__).resolve().parents[3] / "packages/remotion/src/camera.ts").read_text(encoding="utf-8")
    block = source[source.index("export const MOTIONS"):]
    assert tuple(re.findall(r"^  (\w+): \{", block[:block.index("\n};")], re.M)) == reels.MOTIONS


def test_more_photos_show_the_same_thing_and_are_fit_to_use():
    def photo(n, **changes):
        return SimpleNamespace(**{**dict(id=n, kind="photo", processed=True, reject_reason=None, consent=False, has_people=False,
                                         has_text=False, piece="Bed", description="", times_used=0, quality_score=1), **changes})

    first = photo(1)
    others = [first, photo(2), photo(3, piece="Sofa"), photo(4, reject_reason="dark"), photo(5, piece="bed"), photo(6)]
    assert [p.id for p in reels.ground.more_photos(others, first, "a bed")] == [2, 5]
    assert reels.ground.more_photos(others, None, "a bed") == [] == reels.ground.more_photos(others, photo(1, piece=None), "a bed")
