"""Look for landslide scars on every slope that SANKET watches (module1/data/hotspots.json).

For each of the 105 points: a clear image from after this year's monsoon and one from the same months a
year earlier. A scar that is only in the later image is new. The points are steep slopes picked from the
height map, not known landslides, so most have nothing new. Module 1 only lends its list of points.

Run:  python -m module2.scan_hotspots [--year 2026] [--workers 4] [--models DIR] [point ...]
It keeps what is done: run it again to continue, or add --again to redo everything.
"""

import argparse
import json
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image

from . import detect
from .build_places import OUT, ROOT, window

POINTS = ROOT.parent / "module1" / "data" / "hotspots.json"
DISTRICTS = ROOT.parent / "module1" / "config" / "districts.json"
SIZE = 384                  # 3.84 km around the point
SEASON = ("10-05", "12-31")                 # clear months after the monsoon
SHORT = {"Pune (Ghat section)": "Pune Ghats"}
# What the two photos show at the marks to check first, seen by eye on 30 Dec 2026: point -> (date of the later photo, text).
# A note is dropped as soon as a newer photo is used.
SEEN = {
    "tehri-h5": ("2026-11-24", "A whole slope went bare down to the water. A track leads to it, so it can be a slide or digging."),
    "rudraprayag-h2": ("2026-10-27", "Fresh bare ground on the outside of a river bend. It looks like a slide."),
    "east-sikkim-h5": ("2026-11-19", "Bare ground next to the road now reaches further up the slope."),
    "chamoli-h2": ("2026-11-18", "The edge of an old slide above the river may have grown a little."),
    "rudraprayag-h1": ("2026-10-27", "A cut along the river road. Probably road work. The same place as Rudraprayag 4."),
    "rudraprayag-h4": ("2026-10-27", "A cut along the river road. Probably road work. The same place as Rudraprayag 1."),
    "tehri-h4": ("2026-11-24", "A very small bare patch near the reservoir. Not clear."),
}
CLOSE = 90                  # pixels around a mark in the close-up photos


def points():
    names = {d["id"]: d for d in json.loads(DISTRICTS.read_text(encoding="utf-8"))["districts"]}
    for did, d in json.loads(POINTS.read_text(encoding="utf-8"))["districts"].items():
        for i, p in enumerate(d["points"], 1):
            name = SHORT.get(names[did]["name"], names[did]["name"])
            yield {"id": p["id"], "name": f"{name} {i}", "district_id": did, "district": name, "state": names[did]["state"],
                   "location": f"Watched slope {i}, {name}, {names[did]['state']}", "lat": p["lat"], "lon": p["lon"]}


def scan(point, year, session, card, folder):
    start = time.time()
    dates = [(f"{y}-{SEASON[0]}", f"{y}-{SEASON[1]}") for y in (year - 1, year)]
    for attempt in (1, 2, 3):
        try:
            data = window(point["id"], point["lat"], point["lon"], *dates, session, card, folder, SIZE, zoom=1.5, quality=74)
            break
        except Exception as exc:                          # the image server drops a request now and then
            if attempt == 3:
                print(f"{point['id']}: FAILED {type(exc).__name__}: {str(exc)[:120]}", flush=True)
                return
            time.sleep(5 * attempt)
    if data is None:
        print(f"{point['id']}: no clear image", flush=True)
        return
    with Image.open(folder / "after.webp") as img:
        img.resize((192, 192), Image.Resampling.LANCZOS).save(folder / "small.webp", "WEBP", quality=72, method=6)
    (folder / "data.json").write_text(json.dumps({**point, "event": None, "event_date": None, **data}, separators=(",", ":")), encoding="utf-8")
    f = data["features"]
    print(f"{point['id']}: {data['before']['date']} -> {data['after']['date']}, new {f['new_scar_count']} ({f['new_scar_area_ha']} ha), "
          f"all {f['scar_area_ha']} ha, hidden {data['hidden_share']:.0%}, {time.time() - start:.0f} s", flush=True)


def close_up(folder, row):
    """Before and after photos around the clearest mark to check first."""
    marks = [s for s in row["scars"] if detect.check_first(s)]
    if not marks:
        return None
    top = max(marks, key=lambda s: s["area_ha"] * s["confidence"])
    half = max(CLOSE / 2, 0.9 * max(max(a) - min(a) for a in zip(*top["rings"][0])))
    for kind in ("before", "after"):
        with Image.open(folder / f"{kind}.webp") as img:
            k = img.width / row["size_px"]
            side = min(2 * half * k, img.width)
            x, y = (min(max(0, c * k - side / 2), img.width - side) for c in top["centre"])
            img.crop((round(x), round(y), round(x + side), round(y + side))).resize((360, 360), Image.Resampling.LANCZOS) \
               .save(folder / f"close-{kind}.webp", "WEBP", quality=78, method=6)
    seen = SEEN.get(row["id"])
    return {**{k: top[k] for k in ("area_ha", "confidence", "slope_deg", "fall_m", "lat", "lon")},
            "seen": seen[1] if seen and seen[0] == row["after"]["date"] else None}


def summary(row):
    """One line of the overview: small enough to load all points at once."""
    new = sorted((s for s in row["scars"] if s["new"]), key=lambda s: -s["area_ha"])
    keep = ("id", "name", "district_id", "district", "state", "lat", "lon", "size_px", "before", "after", "hidden_share")
    return {**{k: row[k] for k in keep}, **row["features"],
            "new_confidence": max((s["confidence"] for s in new), default=None),
            "outlines": [s["rings"][0] for s in new[:12]]}


def write_index(out, card):
    everywhere = list(points())
    rows = [json.loads(f.read_text(encoding="utf-8")) for f in (out / p["id"] / "data.json" for p in everywhere) if f.exists()]
    (out / "index.json").write_text(json.dumps({
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "model": card["name"], "trained_at": card["trained_at"],
        "points": len(everywhere), "steep_deg": detect.STEEP_DEG, "sure": detect.SURE,
        "slopes": [{**summary(r), "check": close_up(out / r["id"], r)} for r in rows]}, separators=(",", ":")), encoding="utf-8")
    print(f"{len(rows)} of {len(everywhere)} points in {out / 'index.json'}")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("points", nargs="*")
    p.add_argument("--year", type=int, default=datetime.now().year)
    p.add_argument("--workers", type=int, default=4)
    p.add_argument("--models", type=Path, default=detect.MODEL_DIR)
    p.add_argument("--out", type=Path, default=OUT / "slopes")
    p.add_argument("--again", action="store_true")
    args = p.parse_args()
    session, card = detect.load_model(args.models)
    if not session or card.get("quick_test"):
        raise SystemExit("This needs the trained model in module2/models/")
    todo = [q for q in points() if (not args.points or q["id"] in args.points)
            and (args.again or not (args.out / q["id"] / "data.json").exists())]
    print(f"{len(todo)} points to do", flush=True)
    with ThreadPoolExecutor(args.workers) as pool:
        list(pool.map(lambda q: scan(q, args.year, session, card, args.out / q["id"]), todo))
    write_index(args.out, card)


if __name__ == "__main__":
    main()
