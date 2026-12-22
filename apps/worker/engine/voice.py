"""Voiceover through Azure Speech's REST address (no extra package). Off unless
the server has a key and the brand has chosen a voice (FR-036, T080)."""
import io
import logging
import re
import wave
from xml.sax.saxutils import escape, quoteattr

import httpx

from config import settings

logger = logging.getLogger("worker.voice")
_NAME = re.compile(r"^([a-z]{2,3}-[A-Z]{2})-\w+Neural$")


def voice_of(brand) -> str | None:
    """The brand's chosen voice, or None for a silent reel."""
    name = (brand.voice or {}).get("reel_voice") or ""
    if not (settings.AZURE_SPEECH_KEY and settings.AZURE_SPEECH_REGION and _NAME.match(name)):
        return None
    return name


def needs_urdu_script(voice: str | None) -> bool:
    """Urdu voices read Urdu script, not Roman Urdu."""
    return bool(voice) and voice.startswith("ur-")


async def speak(text: str, voice: str, transport=None) -> tuple[bytes, float]:
    """(WAV file, seconds)."""
    language = _NAME.match(voice)[1]
    ssml = (f"<speak version='1.0' xml:lang={quoteattr(language)}><voice name={quoteattr(voice)}>"
            f"{escape(text)}</voice></speak>")
    async with httpx.AsyncClient(timeout=60.0, transport=transport) as client:
        response = await client.post(
            f"https://{settings.AZURE_SPEECH_REGION}.tts.speech.microsoft.com/cognitiveservices/v1",
            content=ssml.encode(),
            headers={"Ocp-Apim-Subscription-Key": settings.AZURE_SPEECH_KEY,
                     "Content-Type": "application/ssml+xml",
                     "X-Microsoft-OutputFormat": "riff-24khz-16bit-mono-pcm", "User-Agent": "SocialFTE"},
        )
        response.raise_for_status()
    with wave.open(io.BytesIO(response.content)) as audio:
        return response.content, audio.getnframes() / audio.getframerate()
