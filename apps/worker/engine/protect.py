"""Where the things a picture must not lose are: faces and the main subject.

Boxes are [x, y, width, height] as shares of the picture. The renderer keeps them
visible (apps/dashboard/lib/render/measure.mjs).
"""
import asyncio
from pathlib import Path

import cv2
import httpx
import numpy as np

from storage.r2 import get_public_url

MODELS = Path(__file__).resolve().parent.parent / "models"
LONGEST = 640       # faces are looked for on a picture no larger than this
SUBJECT_SIZE = 320  # what u2netp was trained on
FILLS_FRAME = 0.9   # a "subject" this large says nothing about where to crop


def _decode(data: bytes) -> np.ndarray:
    image = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)  # applies the camera's rotation
    if image is None:
        raise ValueError("Not a picture that can be read")
    return image


def _faces(image: np.ndarray) -> list[list[float]]:
    height, width = image.shape[:2]
    scale = min(1.0, LONGEST / max(height, width))
    small = cv2.resize(image, (round(width * scale), round(height * scale))) if scale < 1 else image
    detector = cv2.FaceDetectorYN.create(str(MODELS / "yunet.onnx"), "", (small.shape[1], small.shape[0]), 0.8)
    _, found = detector.detect(small)
    boxes = []
    for row in found if found is not None else []:
        x, y, w, h = (float(v) / scale for v in row[:4])
        # Hair and chin belong to a face too.
        boxes.append(_clip((x - w * 0.15) / width, (y - h * 0.3) / height, w * 1.3 / width, h * 1.45 / height))
    return boxes


def subject_mask(image: np.ndarray) -> np.ndarray:
    """How much each pixel belongs to the main subject, 0 to 1, at the picture's size."""
    rgb = cv2.cvtColor(cv2.resize(image, (SUBJECT_SIZE, SUBJECT_SIZE)), cv2.COLOR_BGR2RGB).astype(np.float32)
    rgb /= max(float(rgb.max()), 1e-6)
    rgb = (rgb - np.float32([0.485, 0.456, 0.406])) / np.float32([0.229, 0.224, 0.225])
    net = cv2.dnn.readNetFromONNX(str(MODELS / "u2netp.onnx"))
    net.setInput(rgb.transpose(2, 0, 1)[None].copy())
    mask = np.squeeze(net.forward(net.getUnconnectedOutLayersNames()[0]))
    low, high = float(mask.min()), float(mask.max())
    # A flat answer means nothing stands out.
    mask = (mask - low) / (high - low) if high - low > 0.2 else np.zeros_like(mask)
    return cv2.resize(mask, (image.shape[1], image.shape[0]))


def _subject(image: np.ndarray) -> list[float] | None:
    solid = (subject_mask(image) > 0.5).astype(np.uint8)
    count, _, stats, _ = cv2.connectedComponentsWithStats(solid)
    if count < 2:
        return None
    parts = stats[1:]
    largest = parts[:, cv2.CC_STAT_AREA].max()
    if largest < solid.size * 0.01:
        return None
    # A pair of chairs is two parts. Specks are left out.
    parts = parts[parts[:, cv2.CC_STAT_AREA] >= largest * 0.2]
    height, width = solid.shape
    left, top = parts[:, 0].min(), parts[:, 1].min()
    right, bottom = (parts[:, 0] + parts[:, 2]).max(), (parts[:, 1] + parts[:, 3]).max()
    box = _clip(left / width, top / height, (right - left) / width, (bottom - top) / height)
    return None if box[2] * box[3] > FILLS_FRAME else box


def _clip(x: float, y: float, w: float, h: float) -> list[float]:
    left, top = min(max(x, 0.0), 1.0), min(max(y, 0.0), 1.0)
    right, bottom = min(max(x + w, 0.0), 1.0), min(max(y + h, 0.0), 1.0)
    return [round(float(v), 4) for v in (left, top, right - left, bottom - top)]


def find(data: bytes) -> dict:
    image = _decode(data)
    return {"size": [image.shape[1], image.shape[0]], "faces": _faces(image), "subject": _subject(image)}


async def for_asset(asset) -> dict:
    url = asset.r2_key if asset.r2_key.startswith("http") else get_public_url(asset.r2_key)
    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.get(url)
        response.raise_for_status()
    return await asyncio.to_thread(find, response.content)
