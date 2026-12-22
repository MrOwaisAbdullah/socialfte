"""The real product, lifted off its photo and stood on a made background (T049).
The product's own pixels are not changed. When the edge would not be clean, nothing
is done and the original photo is used."""
import cv2
import numpy as np

from engine import protect

SIZE = (1088, 1360)       # width, height: what the image models are asked for
FITS = (0.80, 0.52)       # the largest share of the width and height the product takes
BASELINE = 0.84           # where it stands, from the top
SOFT_LIMIT = 0.12         # share of half-sure pixels beyond which the edge looks ragged


def lift(photo: bytes) -> np.ndarray | None:
    """The product with a see-through surround, or None when it cannot be cut cleanly."""
    image = protect._decode(photo)
    mask = protect.subject_mask(image)
    solid = (mask > 0.5).astype(np.uint8)
    share = float(solid.mean())
    if not 0.04 <= share <= 0.75:
        return None
    if ((mask > 0.15) & (mask < 0.85)).sum() > SOFT_LIMIT * solid.sum():
        return None
    count, labels, stats, _ = cv2.connectedComponentsWithStats(solid)
    main = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA])) if count > 1 else 0
    if not main or stats[main, cv2.CC_STAT_AREA] < 0.92 * solid.sum():
        return None
    x, y, w, h = (int(v) for v in stats[main, :4])
    if x <= 1 or y <= 1 or x + w >= image.shape[1] - 1 or y + h >= image.shape[0] - 1:
        return None  # it runs off the photo, so part of it is missing
    keep = cv2.dilate((labels == main).astype(np.uint8), np.ones((5, 5), np.uint8))
    alpha = np.clip((mask - 0.3) / 0.4, 0, 1) * keep
    return np.dstack([image, (alpha * 255).astype(np.uint8)])[y:y + h, x:x + w]


def stand(background: bytes, product: np.ndarray) -> bytes:
    """A JPEG of the product on the background, with a soft shadow under it."""
    scene = protect._decode(background)
    scale = max(SIZE[0] / scene.shape[1], SIZE[1] / scene.shape[0])
    scene = cv2.resize(scene, (round(scene.shape[1] * scale), round(scene.shape[0] * scale)))
    top, left = (scene.shape[0] - SIZE[1]) // 2, (scene.shape[1] - SIZE[0]) // 2
    scene = scene[top:top + SIZE[1], left:left + SIZE[0]].astype(np.float32)

    fit = min(SIZE[0] * FITS[0] / product.shape[1], SIZE[1] * FITS[1] / product.shape[0])
    product = cv2.resize(product, (round(product.shape[1] * fit), round(product.shape[0] * fit)),
                         interpolation=cv2.INTER_AREA if fit < 1 else cv2.INTER_CUBIC)
    height, width = product.shape[:2]
    x, y = (SIZE[0] - width) // 2, round(SIZE[1] * BASELINE) - height

    shadow = np.zeros(SIZE[::-1], np.float32)
    cv2.ellipse(shadow, (x + width // 2, y + height - 4), (int(width * 0.46), max(10, height // 22)), 0, 0, 360, 0.45, -1)
    shadow = cv2.GaussianBlur(shadow, (0, 0), max(6, height // 40))
    scene *= 1 - shadow[..., None]

    alpha = product[..., 3:].astype(np.float32) / 255
    area = scene[y:y + height, x:x + width]
    area[:] = product[..., :3] * alpha + area * (1 - alpha)
    return cv2.imencode(".jpg", scene.astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 92])[1].tobytes()
