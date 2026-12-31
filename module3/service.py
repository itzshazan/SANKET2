"""SANKET Module 3: how much of the visible road is blocked, from one drone photo (see road_model.py).

torch is imported on the first request so the rest of the API starts fast and light.
"""

import io
import json
from pathlib import Path

from . import road_model

VALIDATION_PATH = Path(__file__).resolve().parent / "validation" / "results.json"
MAX_BYTES = 10 * 1024 * 1024
MAX_PIXELS = 40_000_000


def _validation():
    try:
        return json.loads(VALIDATION_PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def _missing():
    if not road_model.libraries_present():
        return "road-photo model not installed on this server: pip install -r requirements-road.txt"
    if not road_model.weights_present():
        return "model weights missing: run python -m module3.download_weights"
    return None


def model_info():
    error = _missing()
    return {
        "available": error is None,
        "error": error,
        "model": {
            "name": road_model.NAME,
            "type": "CNN: U-Net with a ConvNeXt-Tiny encoder that started from ImageNet weights",
            "trained_on": "RescueNet: 2,353 real drone photos taken after Hurricane Michael (USA, 2018)",
            "author": "Aakansha (github.com/Aakansha29122006/Sanket-module-3)",
            "made_for": "drone photos taken from above",
            "measure": "blocked share of the visible road area",
        },
        "validation": _validation(),
    }


def _crop_white_frame(img):
    """Strip a rectangular white frame before it is mistaken for road or debris."""
    import numpy as np

    width, height = img.size
    scale = min(1.0, 384 / max(width, height))
    w, h = max(1, round(width * scale)), max(1, round(height * scale))
    sample = img.resize((w, h))
    white = (np.asarray(sample) >= 240).all(axis=2)
    inner_rows = np.flatnonzero(white.mean(axis=1) < 0.98)
    inner_cols = np.flatnonzero(white.mean(axis=0) < 0.98)
    if not inner_rows.size or not inner_cols.size:
        return img
    top, bottom = int(inner_rows[0]), int(inner_rows[-1]) + 1
    left, right = int(inner_cols[0]), int(inner_cols[-1]) + 1
    # An actual frame surrounds all four sides. Leave bright photo content alone.
    if min(top, h - bottom, left, w - right) < 3 or (bottom - top) * (right - left) < 0.6 * h * w:
        return img
    return img.crop((round(left * width / w), round(top * height / h),
                     round(right * width / w), round(bottom * height / h)))


def analyze(data: bytes):
    """Run the model on an uploaded image. Raises ValueError for bad input."""
    if not data:
        raise ValueError("empty file")
    if len(data) > MAX_BYTES:
        raise ValueError(f"image larger than {MAX_BYTES // (1024 * 1024)} MB")
    from PIL import Image, ImageOps, UnidentifiedImageError

    Image.MAX_IMAGE_PIXELS = MAX_PIXELS
    try:
        with Image.open(io.BytesIO(data)) as source:
            if source.width * source.height > MAX_PIXELS:
                raise ValueError("image larger than 40 megapixels")
            original_size = source.size[::-1] if source.getexif().get(274) in (5, 6, 7, 8) else source.size
            source.draft("RGB", (1024, 1024))       # large JPEGs decode at a smaller size
            source.thumbnail((1024, 1024), Image.Resampling.BILINEAR)
            img = ImageOps.exif_transpose(source).convert("RGB")
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise ValueError(f"not a readable image ({type(exc).__name__})") from exc

    if error := _missing():
        return {"status": "unavailable", "reason": error}
    result = road_model.analyze(_crop_white_frame(img))
    result["image_size"] = list(original_size)
    return result


def analyze_upload(file):
    return analyze(file.read(MAX_BYTES + 1))
