"""Find landslide scars in a Sentinel-2 window and turn them into map shapes.

The model file and its card come from Module_2_Satellite_Landslide_Detection.ipynb (Google Colab).
`normalise` must stay identical to the function of the same name in that notebook.
"""

import json
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from scipy import ndimage

MODEL_DIR = Path(__file__).resolve().parent / "models"
PATCH, STEP = 128, 64
PIXEL_HA = 0.01                     # one 10 m pixel
MIN_PIXELS = 10                     # 1,000 m2
NEIGHBOURS = np.ones((3, 3))
STEEP_DEG, SURE = 20, 0.3           # `check_first`: set on 30 Dec 2026 after looking at the 22 slopes with new marks


def load_model(folder: Path = MODEL_DIR) -> Tuple[Optional[Any], Optional[Dict[str, Any]]]:
    model, card = folder / "scar_model.onnx", folder / "scar_model.card.json"
    if not (model.is_file() and card.is_file()):
        return None, None
    import onnxruntime as ort
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    return (ort.InferenceSession(str(model), sess_options=options, providers=["CPUExecutionProvider"]),
            json.loads(card.read_text(encoding="utf-8")))


def normalise(x: np.ndarray) -> np.ndarray:
    """(N, 9, 128, 128): remove haze (darkest 1 %) and divide by the average, per patch and band."""
    flat = x.reshape(*x.shape[:2], -1)
    dark = np.quantile(flat, 0.01, axis=2)[..., None, None]
    mean = flat.mean(2)[..., None, None]
    return ((x - dark) / np.maximum(mean - dark, 0.05 * np.abs(mean) + 1e-6)).clip(0, 8).astype(np.float32) - 1


def scan(session, bands: np.ndarray) -> np.ndarray:
    """Landslide probability per pixel, blended from overlapping 1.28 km windows.

    Each window counts most in its middle and fades out towards its edge. A plain average would leave
    straight cuts where one window sees a scar and its neighbour does not.
    """
    h, w = bands.shape[1:]
    fade = np.minimum(np.arange(PATCH) + 0.5, PATCH - 0.5 - np.arange(PATCH)) / (PATCH / 2)
    weight = np.outer(fade, fade)
    total, count = np.zeros((h, w)), np.zeros((h, w))
    corners = [(r, c) for r in range(0, h - PATCH + 1, STEP) for c in range(0, w - PATCH + 1, STEP)]
    for i in range(0, len(corners), 4):
        group = corners[i:i + 4]
        patches = np.stack([bands[:, r:r + PATCH, c:c + PATCH] for r, c in group])
        logits = session.run(None, {"bands": normalise(patches)})[0]
        for (r, c), z in zip(group, logits):
            total[r:r + PATCH, c:c + PATCH] += weight / (1 + np.exp(-z))
            count[r:r + PATCH, c:c + PATCH] += weight
    return total / count


def regions(mask: np.ndarray, min_pixels: int = MIN_PIXELS) -> List[np.ndarray]:
    """Connected areas, largest first."""
    labels, n = ndimage.label(mask, structure=NEIGHBOURS)
    sizes = np.bincount(labels.ravel(), minlength=n + 1)
    order = [i for i in np.argsort(-sizes) if i and sizes[i] >= min_pixels]
    return [labels == i for i in order]


def outline(region: np.ndarray) -> List[List[List[float]]]:
    """Smooth closed rings around a region in pixel coordinates (x, y); the first ring is the outer edge."""
    from contourpy import contour_generator
    padded = np.pad(region.astype(float), 2)
    soft = np.maximum(ndimage.gaussian_filter(padded, 0.8), padded * 0.52)

    def area(r):
        return abs(np.dot(r[:-1, 0], r[1:, 1]) - np.dot(r[1:, 0], r[:-1, 1])) / 2

    def rings_of(z):
        return [r for r in contour_generator(z=z).lines(0.5) if len(r) > 3]

    rings = rings_of(soft)
    if max(map(area, rings), default=0) < region.sum() / 2:         # one pixel wide: smoothing leaves only a hair line
        rings = rings_of(padded)
    rings = sorted(rings, key=area, reverse=True)
    rings = rings[:1] + [r for r in rings[1:] if area(r) >= 4]      # tiny holes go, the outer edge always stays
    return [np.round(_simplify(r - 1.5, 0.35), 1).tolist() for r in rings]      # -2 padding, +0.5 to the pixel centre


def _simplify(points: np.ndarray, tolerance: float) -> np.ndarray:
    """Douglas-Peucker on a closed ring."""
    keep = np.zeros(len(points), bool)
    far = int(np.argmax(((points - points[0]) ** 2).sum(1)))
    keep[[0, far, -1]] = True
    stack = [(0, far), (far, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        line, inner = points[b] - points[a], points[a + 1:b] - points[a]
        length = np.hypot(*line)
        dist = np.abs(line[0] * inner[:, 1] - line[1] * inner[:, 0]) / length if length else np.hypot(*inner.T)
        i = int(dist.argmax())
        if dist[i] > tolerance:
            mid = a + 1 + i
            keep[mid] = True
            stack += [(a, mid), (mid, b)]
    return points[keep]


def lost_plants(before, after) -> np.ndarray:
    """Green ground that turned bare between two images. Measured from the images alone, no model."""
    clear = ~(before.hidden | after.hidden)
    return clear & (before.ndvi >= 0.45) & (before.ndvi - after.ndvi >= 0.25)


def find_scars(before, after, before_prob: np.ndarray, after_prob: np.ndarray, cut: float) -> List[Dict[str, Any]]:
    """Scars in the later image. `new` = the model did not mark it before and the plants there are gone.

    A fresh slide often runs into ground that was already bare (a river bed, a building site). The model
    then marks both as one area, so the fresh part is cut out and reported on its own.
    """
    hit = (after_prob >= cut) & ~after.hidden
    drop = before.ndvi - after.ndvi
    marked = before_prob >= cut
    fresh = hit & ~marked & (drop > 0.1)

    parts = []
    for region in regions(hit):
        if marked[region].mean() < 0.3 and np.median(drop[region]) > 0.1:
            parts.append((region, True))
            continue
        pieces = regions(ndimage.binary_opening(region & fresh, NEIGHBOURS))      # opening drops thin edges
        parts += [(p, True) for p in pieces]
        rest = region & ~np.any(pieces, axis=0) if pieces else region
        parts += [(p, False) for p in regions(rest)]
    return [{"region": r, "area_ha": round(float(r.sum()) * PIXEL_HA, 2),
             "confidence": round(float(after_prob[r].mean()), 3), "new": new}
            for r, new in sorted(parts, key=lambda x: -x[0].sum())]


def check_first(scar: Dict[str, Any]) -> bool:
    """New marks to look at before the others. On gentle ground they were mostly road work, fields and bare soil."""
    return scar["new"] and scar["slope_deg"] >= STEEP_DEG and scar["confidence"] >= SURE


def scar_features(scars: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Four values that sum up a 5 x 5 km window for other parts of SANKET. Module 1 does not use them yet."""
    new = [s for s in scars if s["new"]]
    return {"scar_present": bool(scars),
            "scar_area_ha": round(sum(s["area_ha"] for s in scars), 2),
            "scar_confidence": max((s["confidence"] for s in scars), default=None),
            "new_scar_area_ha": round(sum(s["area_ha"] for s in new), 2),
            "new_scar_count": len(new)}
