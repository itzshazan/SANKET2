"""Road obstruction model by Aakansha: a ConvNeXt-Tiny U-Net trained on drone photos taken after a hurricane.

Adapted from https://github.com/Aakansha29122006/Sanket-module-3 (train/road_model.py, train/predict_road.py).
Three outputs: road (per pixel), blocked (per road pixel) and "any blockage?" (whole photo).
"""

import base64
import importlib.util
import io
import threading
import time
from pathlib import Path

import numpy as np
from PIL import Image

NAME = "ConvNeXt-Tiny U-Net (RescueNet)"
MODEL_PATH = Path(__file__).resolve().parent / "saved_models" / "road_model.pt"
SEVERITY_LEVELS = ["Clear", "Minor", "Moderate", "Severe", "Critical"]

_lock = threading.Lock()
_loaded = None      # (network, checkpoint settings)


def pct_to_severity(pct):
    """Blocked % of the visible road -> severity index (Clear 0, Minor <=25, Moderate <=60, Severe <=85, Critical)."""
    return next((i for i, top in enumerate((0.5, 25.0, 60.0, 85.0)) if pct <= top), 4)


def libraries_present():
    return all(importlib.util.find_spec(m) is not None for m in ("torch", "timm", "segmentation_models_pytorch"))


def weights_present():
    return MODEL_PATH.is_file()


def _network():
    import segmentation_models_pytorch as smp
    import torch
    from torch import nn

    class RoadNet(nn.Module):
        def __init__(self):
            super().__init__()
            self.net = smp.Unet("tu-convnext_tiny", encoder_weights=None, classes=2,
                                aux_params=dict(classes=1, pooling="avg", dropout=0.3))
            # The checkpoint carries its own colour normalisation.
            self.register_buffer("mean", torch.zeros(1, 3, 1, 1))
            self.register_buffer("std", torch.ones(1, 3, 1, 1))

        def forward(self, x):
            seg, photo = self.net((x - self.mean) / self.std)
            return seg[:, 0], seg[:, 1], photo[:, 0]

    return RoadNet()


def _load():
    global _loaded
    if _loaded is None:
        import torch

        saved = torch.load(MODEL_PATH, map_location="cpu", weights_only=True)
        net = _network()
        net.load_state_dict(saved.pop("state_dict"))
        _loaded = net.eval(), saved
    return _loaded


def _predict(img):
    """RGB photo -> road and blocked probability maps, "any blockage?" score, and the decision rule."""
    import torch

    net, saved = _load()
    size = saved["size"]
    px = np.array(img.resize((size, size), Image.Resampling.BILINEAR))
    if not saved.get("natural", False):     # an older checkpoint learned red and blue swapped
        px = px[..., ::-1].copy()
    x = torch.from_numpy(px).permute(2, 0, 1)[None].float() / 255
    road = blocked = photo = 0
    with torch.inference_mode():
        for dims in ([], [2], [3], [2, 3]):         # average over the four flips
            r, b, p = net(torch.flip(x, dims))
            back = [d - 1 for d in dims]
            road = road + torch.flip(r.sigmoid(), back) / 4
            blocked = blocked + torch.flip(b.sigmoid(), back) / 4
            photo = photo + p.sigmoid() / 4
    return road[0].numpy(), blocked[0].numpy(), float(photo[0]), saved["rule"]


def decide(road, blocked, photo_score, rule):
    """Blocked % of the visible road area, or None when almost no road is found."""
    is_road = road > 0.5
    if is_road.mean() < rule["min_road"]:
        return None
    pct = 100 * float(((blocked > 0.5) if rule["hard"] else blocked)[is_road].mean())
    return 0.0 if photo_score < rule["image_thr"] or pct < rule["min_pct"] else pct


def _overlay(img, road, blocked):
    base = np.asarray(img, dtype=np.float32).copy()

    def full_size(mask):
        return np.asarray(Image.fromarray(mask).resize(img.size, Image.Resampling.NEAREST))

    for mask, colour in ((road & ~blocked, (40, 200, 90)), (road & blocked, (235, 50, 40))):
        where = full_size(mask)
        base[where] = base[where] * 0.5 + np.array(colour, np.float32) * 0.5
    buf = io.BytesIO()
    Image.fromarray(base.clip(0, 255).astype(np.uint8)).save(buf, format="JPEG", quality=82)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


def analyze(img):
    """img: RGB PIL image. Returns a JSON-serialisable result."""
    start = time.perf_counter()
    with _lock:
        road_p, blocked_p, photo_score, rule = _predict(img)
    pct = decide(road_p, blocked_p, photo_score, rule)
    road = road_p > 0.5
    out = {"model": NAME, "road_share_of_image": round(float(road.mean()), 3),
           "any_blockage_score": round(photo_score, 3),
           "inference_time_ms": round((time.perf_counter() - start) * 1000, 1)}
    if pct is None:
        return {**out, "status": "no_road",
                "reason": "The model found almost no road. It was trained on drone photos taken from above."}
    pct = round(pct, 1)
    return {**out, "status": "ok", "blockage_percentage": pct, "is_blocked": pct > 0,
            "severity": SEVERITY_LEVELS[pct_to_severity(pct)],
            "summary": "The model sees blocked road" if pct > 0 else "The model found no blockage",
            "overlay": _overlay(img, road, (blocked_p > 0.5) & (pct > 0))}
