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
