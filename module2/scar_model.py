"""Finds landslide scars in Sentinel-2 images with the trained U-Net++ (model/scar_model.onnx).

Input: 9 bands at 10 m (see BANDS). The model scores every pixel; a scar is a group of pixels over the
card's threshold. A NEW scar was not there in the "before" image and has also lost its plants (NDVI):
river sand and bare fields look like scars, but had no plants to lose.
"""

import json
from functools import lru_cache
from pathlib import Path

import numpy as np
from scipy import ndimage

MODEL_DIR = Path(__file__).resolve().parent / "model"
MODEL_PATH = MODEL_DIR / "scar_model.onnx"
CARD = json.loads((MODEL_DIR / "scar_model.card.json").read_text(encoding="utf-8"))
BANDS = CARD["bands"]                       # B02 B03 B04 B05 B06 B07 B08 B11 B12
RED, NIR = BANDS.index("B04"), BANDS.index("B08")
PATCH = CARD["patch"]
MIN_PIXELS = CARD["min_scar_m2"] // 100     # one pixel is 10 m x 10 m
MIN_NDVI_BEFORE = 0.3                       # the ground had plants before the event ...
MIN_NDVI_DROP = 0.15                        # ... and clearly fewer after it
_EIGHT = np.ones((3, 3))


@lru_cache(maxsize=1)
def _session():
    import onnxruntime as ort
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 4
    return ort.InferenceSession(str(MODEL_PATH), opts, providers=["CPUExecutionProvider"])


def normalise(patch: np.ndarray) -> np.ndarray:
    """Per patch and band, exactly as in training (see the model card)."""
    low = np.percentile(patch, 1, axis=(1, 2), keepdims=True)
    mean = patch.mean(axis=(1, 2), keepdims=True)
    return np.clip((patch - low) / np.maximum(mean - low, 1e-6), 0, 8) - 1


def score(image: np.ndarray, step: int = PATCH // 2) -> np.ndarray:
    """Scar score (0..1) of every pixel; overlapping patches are averaged."""
    _, h, w = image.shape
    if h < PATCH or w < PATCH:
        raise ValueError(f"image must be at least {PATCH} x {PATCH} pixels")
    starts = [sorted({*range(0, n - PATCH + 1, step), n - PATCH}) for n in (h, w)]
    total, seen = np.zeros((h, w)), np.zeros((h, w))
    for r in starts[0]:
        for c in starts[1]:
            x = normalise(image[:, r:r + PATCH, c:c + PATCH]).astype("float32")[None]
            logits = _session().run(None, {"bands": x})[0][0]
            total[r:r + PATCH, c:c + PATCH] += 1 / (1 + np.exp(-logits))
            seen[r:r + PATCH, c:c + PATCH] += 1
    return total / seen


def drop_small(mask: np.ndarray) -> np.ndarray:
    labels, n = ndimage.label(mask, _EIGHT)
    if not n:
        return mask.astype(bool)
    keep = ndimage.sum(mask, labels, range(1, n + 1)) >= MIN_PIXELS
    return np.concatenate([[False], keep])[labels]


def ndvi(image: np.ndarray) -> np.ndarray:
    return (image[NIR] - image[RED]) / np.maximum(image[NIR] + image[RED], 1)


def new_scars(before: np.ndarray, after: np.ndarray, before_score=None) -> tuple:
    """(mask of new scars, score of the after image)."""
    before_score = score(before) if before_score is None else before_score
    after_score = score(after)
    old = ndimage.binary_dilation(drop_small(before_score > CARD["threshold"]), iterations=2)
    plants = ndvi(before)
    lost = ndimage.uniform_filter(plants - ndvi(after), 3) > MIN_NDVI_DROP
    return drop_small(drop_small(after_score > CARD["threshold"]) & ~old & lost & (plants > MIN_NDVI_BEFORE)), after_score


def regions(mask: np.ndarray, scores: np.ndarray) -> list:
    """Each scar: pixel mask, area, average score and centre (row, col), largest first."""
    labels, n = ndimage.label(mask, _EIGHT)
    out = []
    for i in range(1, n + 1):
        m = labels == i
        row, col = ndimage.center_of_mass(m)
        out.append({"mask": m, "area_ha": round(float(m.sum()) / 100, 2), "score": round(float(scores[m].mean()), 3),
                    "row": row, "col": col})
    return sorted(out, key=lambda s: -s["area_ha"])


def outline(mask: np.ndarray) -> str:
    """SVG path along the pixel edges of a mask (holes included, use fill-rule evenodd)."""
    m = np.pad(mask.astype(bool), 1)
    nxt = {}
    for r, c in zip(*np.nonzero(m)):
        x, y = int(c) - 1, int(r) - 1
        for free, a, b in ((not m[r - 1, c], (x, y), (x + 1, y)), (not m[r, c + 1], (x + 1, y), (x + 1, y + 1)),
                           (not m[r + 1, c], (x + 1, y + 1), (x, y + 1)), (not m[r, c - 1], (x, y + 1), (x, y))):
            if free:
                nxt.setdefault(a, []).append(b)
    path = []
    while nxt:
        start = point = next(iter(nxt))
        loop = [start]
        while True:
            ends = nxt[point]
            step = ends.pop()
            if not ends:
                del nxt[point]
            point = step
            if point == start:
                break
            loop.append(point)
        n = len(loop)
        corners = [p for i, p in enumerate(loop)
                   if not (loop[i - 1][0] == p[0] == loop[(i + 1) % n][0] or loop[i - 1][1] == p[1] == loop[(i + 1) % n][1])]
        path.append("M" + "L".join(f"{x} {y}" for x, y in corners) + "Z")
    return "".join(path)
