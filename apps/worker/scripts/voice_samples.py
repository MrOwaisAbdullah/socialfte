"""Writes one sample of each voice, so the owner can pick (T080).

    uv run python -m scripts.voice_samples "Assalam o alaikum" ur-PK-UzmaNeural ur-PK-AsadNeural
"""
import asyncio
import sys
from pathlib import Path

from engine.voice import speak


async def main(text: str, voices: list[str]) -> None:
    out = Path("voice-samples")
    out.mkdir(exist_ok=True)
    for name in voices:
        audio, seconds = await speak(text, name)
        (out / f"{name}.wav").write_bytes(audio)
        print(f"{out / name}.wav ({seconds:.1f} s)")


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    asyncio.run(main(sys.argv[1], sys.argv[2:]))
