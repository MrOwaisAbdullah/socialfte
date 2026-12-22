"""Faces and subjects are found where they are (T064)."""
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import cv2
import numpy as np
import pytest

from engine import protect


def picture(*rectangles):
    image = np.full((900, 1200, 3), 225, np.uint8)
    for left, top, right, bottom in rectangles:
        cv2.rectangle(image, (left, top), (right, bottom), (40, 60, 120), -1)
    return cv2.imencode(".jpg", image)[1].tobytes()


def test_the_subject_is_boxed_where_it_stands():
    found = protect.find(picture((700, 300, 1050, 750)))
    x, y, w, h = found["subject"]
    assert x == pytest.approx(700 / 1200, abs=0.03) and y == pytest.approx(300 / 900, abs=0.03)
    assert w == pytest.approx(350 / 1200, abs=0.05) and h == pytest.approx(450 / 900, abs=0.05)
    assert found["faces"] == []


def test_a_plain_picture_has_nothing_to_keep():
    assert protect.find(picture()) == {"size": [1200, 900], "faces": [], "subject": None}


def test_a_file_that_is_no_picture_is_refused():
    with pytest.raises(ValueError):
        protect.find(b"not a picture")


@pytest.mark.asyncio
async def test_the_job_fills_old_photos_and_does_not_retry_a_bad_one(monkeypatch):
    from jobs import protect_photos

    good, bad = SimpleNamespace(id=1, protect=None), SimpleNamespace(id=2, protect=None)
    rows = MagicMock()
    rows.scalars.return_value = [good, bad]
    session = AsyncMock()
    session.execute = AsyncMock(return_value=rows)
    factory = MagicMock()
    factory.return_value.__aenter__ = AsyncMock(return_value=session)
    factory.return_value.__aexit__ = AsyncMock(return_value=False)
    monkeypatch.setattr(protect_photos, "SessionLocal", factory)
    monkeypatch.setattr(protect, "for_asset",
                        AsyncMock(side_effect=[{"faces": [], "subject": None}, ValueError("broken")]))

    await protect_photos.protect_photos()

    assert good.protect == {"faces": [], "subject": None} and bad.protect == {"error": "broken"}
