"""The real product on a made background (T049)."""
from types import SimpleNamespace
from unittest.mock import AsyncMock

import cv2
import numpy as np
import pytest

from engine import cutout, protect, scenes


def photo(rectangle):
    image = np.full((900, 1200, 3), 230, np.uint8)
    cv2.rectangle(image, rectangle[:2], rectangle[2:], (30, 40, 110), -1)
    return cv2.imencode(".jpg", image)[1].tobytes()


def test_a_whole_item_is_lifted_and_stands_low_in_the_new_picture():
    product = cutout.lift(photo((350, 250, 850, 700)))
    assert product is not None and product.shape[2] == 4
    background = cv2.imencode(".jpg", np.full((1360, 1088, 3), 180, np.uint8))[1].tobytes()
    result = protect.find(cutout.stand(background, product))
    x, y, w, h = result["subject"]
    assert result["size"] == [1088, 1360] and y + h == pytest.approx(cutout.BASELINE, abs=0.04) and w <= 0.82


def test_an_item_cut_off_by_the_photo_or_a_bare_picture_is_left_alone():
    assert cutout.lift(photo((0, 250, 500, 700))) is None
    assert cutout.lift(photo((0, 0, 0, 0))) is None


@pytest.mark.asyncio
async def test_without_an_image_service_the_real_photo_is_used(monkeypatch):
    monkeypatch.setattr(scenes, "routes", AsyncMock(return_value=[]))
    assert await scenes.place_product(SimpleNamespace(id=1), "sofa", SimpleNamespace(has_people=False)) is None
