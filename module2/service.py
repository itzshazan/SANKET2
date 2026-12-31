"""Saved satellite-scar results for the API. The model itself is not loaded here (see analyze.py)."""

import json
import math
from pathlib import Path
from typing import Any, Dict, List

ROOT = Path(__file__).resolve().parent
PLACES_PATH = ROOT / "places.json"
RESULTS_PATH = ROOT / "results.json"
CARD_PATH = ROOT / "model" / "scar_model.card.json"
RADIUS_KM = 10.0

_cache: Dict[str, Any] = {}


def results() -> Dict[str, Any]:
    if not _cache:
        _cache.update(json.loads(RESULTS_PATH.read_text(encoding="utf-8")))
    return _cache


def model_info() -> Dict[str, Any]:
    card = json.loads(CARD_PATH.read_text(encoding="utf-8"))
    keys = ("name", "trained_at", "algorithm", "training_data", "test", "test_scars", "confidence_check",
            "published_reference", "limitations", "min_scar_m2")
    return {k: card[k] for k in keys}


def scar_ids() -> set:
    return {s["id"] for p in results()["places"] for s in p["scars"]}


def confirmed_near(lat: float, lon: float, decisions: Dict[str, Any], radius_km: float = RADIUS_KM) -> Dict[str, Any]:
    """Scars an officer confirmed within a radius. Kept apart from the landslide catalogues, which may list the same event."""
    near: List[tuple] = []
    for p in results()["places"]:
        for s in p["scars"]:
            if decisions.get(s["id"], {}).get("decision") != "confirmed":
                continue
            d = math.hypot((s["lat"] - lat) * 110.574, (s["lon"] - lon) * 111.32 * math.cos(math.radians(lat)))
            if d <= radius_km:
                near.append((s["area_ha"], p["name"]))
    return {"count": len(near), "area_ha": round(sum(a for a, _ in near), 1), "radius_km": radius_km,
            "events": sorted({n for _, n in near})}
