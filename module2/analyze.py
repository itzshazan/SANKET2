"""Analyse the places in places.json and save the results the website shows.

    pip install -r requirements-scars.txt
    python -m module2.analyze                  # every place
    python -m module2.analyze tupul-2022       # only these places

To check a new landslide, add it to places.json: its position, a date range before it and one after it
(same season if possible). Writes results.json and the before/after pictures in web/public/module2-scars/.
"""

import json
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

import numpy as np
from PIL import Image

from . import satellite, scar_model
from .service import PLACES_PATH, RESULTS_PATH, ROOT

IMAGES = ROOT.parent / "web" / "public" / "module2-scars"


def picture(bands: np.ndarray) -> Image.Image:
    rgb = bands[[2, 1, 0]]
    low, high = np.percentile(rgb, 1), np.percentile(rgb, 99)
    return Image.fromarray((np.clip((rgb - low) / (high - low), 0, 1) ** 0.8 * 255).astype("uint8").transpose(1, 2, 0))


def download(place: dict) -> dict:
    spans = {k: place[k] for k in ("before", "after", "quiet") if k in place}
    return {k: satellite.clearest(place["lat"], place["lon"], dates) for k, dates in spans.items()}


def analyze(place: dict, images: dict) -> dict:
    before, after = images["before"], images["after"]
    before_score = scar_model.score(before["bands"])
    mask, scores = scar_model.new_scars(before["bands"], after["bands"], before_score)
    size = mask.shape[0]
    scars = []
    for s in scar_model.regions(mask, scores):
        lat, lon = satellite.from_utm(after["east"] + (s["col"] + 0.5 - size / 2) * satellite.PIXEL_M,
                                      after["north"] - (s["row"] + 0.5 - size / 2) * satellite.PIXEL_M,
                                      after["zone"], (place["lat"], place["lon"]))
        scars.append({"id": f"{place['id']}@{lat:.4f},{lon:.4f}", "lat": round(lat, 5), "lon": round(lon, 5),
                      "area_ha": s["area_ha"], "score": s["score"], "path": scar_model.outline(s["mask"])})
    out = {k: place[k] for k in ("id", "name", "event_date", "location", "state", "lat", "lon", "outcome", "note")}
    out.update({k: {f: images[k][f] for f in ("date", "scene", "cloud")} for k in ("before", "after")})
    out.update({"size_px": size, "pixel_m": satellite.PIXEL_M, "new_ha": round(float(mask.sum()) / 100, 1), "scars": scars})
    if "quiet" in images:       # two images with no known landslide between them: everything marked is a false alarm
        quiet, _ = scar_model.new_scars(images["quiet"]["bands"], before["bands"])
        if images["quiet"]["date"] > before["date"]:
            quiet, _ = scar_model.new_scars(before["bands"], images["quiet"]["bands"], before_score)
        first, last = sorted((images["quiet"]["date"], before["date"]))
        out["quiet_check"] = {"from": first, "to": last, "new_ha": round(float(quiet.sum()) / 100, 1)}
    IMAGES.mkdir(parents=True, exist_ok=True)
    for k in ("before", "after"):
        picture(images[k]["bands"]).save(IMAGES / f"{place['id']}_{k}.jpg", quality=88)
    return out


def main(only: list) -> None:
    config = json.loads(PLACES_PATH.read_text(encoding="utf-8"))
    unknown = set(only) - {p["id"] for p in config}
    if unknown:
        sys.exit(f"not in places.json: {', '.join(sorted(unknown))}")
    old = json.loads(RESULTS_PATH.read_text(encoding="utf-8"))["places"] if RESULTS_PATH.is_file() else []
    done = {p["id"]: p for p in old}
    todo = [p for p in config if not only or p["id"] in only]
    with ThreadPoolExecutor(3) as pool:
        for place, images in zip(todo, pool.map(download, todo)):
            done[place["id"]] = r = analyze(place, images)
            print(f"{r['id']:18s} {r['before']['date']} -> {r['after']['date']}  {r['new_ha']:5.1f} ha in {len(r['scars'])} scars"
                  + (f"  quiet check {r['quiet_check']['new_ha']} ha" if "quiet_check" in r else ""), flush=True)
            RESULTS_PATH.write_text(json.dumps({
                "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "images": satellite.SOURCE,
                "places": [done[p["id"]] for p in config if p["id"] in done]}, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main(sys.argv[1:])
