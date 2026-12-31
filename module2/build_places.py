"""Build the data behind the Satellite Scars page (web/public/module2/).

For each recorded landslide: the clearest Sentinel-2 image before and after it, ground height, places
where plants disappeared and, once module2/models/ holds the trained model, the scars it finds.
Without the model `scars` is null and the page says so. Nothing is filled in.

Run:  python -m module2.build_places [--models DIR] [--out DIR] [place ...]
"""

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from PIL import Image
from rasterio.warp import transform as to_crs

from module1.sources.copernicus_dem import SOURCE_LABEL as HEIGHT_SOURCE, read_window

from . import detect, imagery

ROOT = Path(__file__).resolve().parent
OUT = ROOT.parent / "web" / "public" / "module2"
EVENTS = ROOT.parent / "module1" / "config" / "events.json"
SIZE = 512                  # pixels of 10 m
HEIGHT_STEP = 4             # one height point every 4 pixels (40 m)
# event id in module1/config/events.json, short name, window centre, dates to search before and after
PLACES = [
    ("tupul-2022", "Tupul", 24.807, 93.672, ("2022-01-10", "2022-04-30"), ("2022-10-10", "2022-12-31")),
    ("wayanad-2024", "Chooralmala", 11.482, 76.146, ("2023-12-01", "2024-04-30"), ("2024-10-01", "2025-01-15")),
    ("pettimudi-2020", "Pettimudi", 10.1655, 77.0113, ("2020-01-05", "2020-04-30"), ("2020-11-15", "2021-03-10")),
    ("kotropi-2017", "Kotropi", 31.9113, 76.886, ("2016-09-20", "2017-06-15"), ("2017-09-25", "2017-10-28")),
]
# Every recorded landslide the model was tried on, compared with the two photos by eye on 30 and 31 Dec 2026.
# Update a line only after running the current model there again. Malin (2014) is older than Sentinel-2.
CHECKED = [
    ("wayanad-2024", "Chooralmala", "found", "Almost the whole debris flow, in two pieces."),
    ("kotropi-2017", "Kotropi", "found", "The full slide above the highway, and debris along the stream below."),
    ("pettimudi-2020", "Pettimudi", "found", "The narrow flow from its top to the valley, in two pieces."),
    ("tupul-2022", "Tupul", "found", "The slide and the ground it buried. Bare railway ground next to it is marked too."),
    ("irshalwadi-2023", "Irshalwadi", "partly", "The upper part of the slide, with low confidence. Bare red soil nearby is wrongly marked."),
    ("aizawl-2024", "Aizawl", "unsure", "A few small marks. We could not match them to the reported slides."),
    ("kavalappara-2019", "Kavalappara", "missed", "A large slide, about 14 hectares. The model marked river banks instead."),
    ("shimla-2023", "Summer Hill, Shimla", "missed", "A narrow slide between trees and houses."),
    ("taliye-2021", "Taliye", "missed", "Nothing was marked on the slope above the village."),
]
NOT_IN_EVENTS = {"kavalappara-2019": {"state": "Kerala", "date": "2019-08-08"}}       # tried, but not in events.json


def picture(scene, path, zoom=2.0, quality=84):
    rgb = np.clip(scene.bands[[2, 1, 0]].transpose(1, 2, 0) / 0.18, 0, 1) ** 0.8
    img = Image.fromarray((rgb * 255).round().astype(np.uint8))
    side = round(img.width * zoom)
    img.resize((side, side), Image.Resampling.LANCZOS).save(path, "WEBP", quality=quality, method=6)


def lonlat(scene, x, y):
    e, n = scene.transform * (np.asarray(x, float), np.asarray(y, float))
    lon, lat = to_crs(scene.crs, "EPSG:4326", np.ravel(e).tolist(), np.ravel(n).tolist())
    return np.array(lon), np.array(lat)


def ground_height(scene, lat, lon):
    """Heights in metres over the image window, every 40 m, row 0 in the north."""
    size = scene.bands.shape[1]
    grid = size // HEIGHT_STEP + 1
    axis = np.linspace(0, size, grid)
    x, y = np.meshgrid(axis, axis)
    lons, lats = lonlat(scene, x, y)
    dem, lat0, lon0, res = read_window(lat, lon, 0.029)
    r, c = (lat0 - lats) / res, (lons - lon0) / res
    r0, c0 = np.floor(r).astype(int), np.floor(c).astype(int)
    fr, fc = r - r0, c - c0
    z = (dem[r0, c0] * (1 - fr) * (1 - fc) + dem[r0, c0 + 1] * (1 - fr) * fc +
         dem[r0 + 1, c0] * fr * (1 - fc) + dem[r0 + 1, c0 + 1] * fr * fc)
    if not np.isfinite(z).all():
        raise SystemExit("Ground height is missing for part of this window")
    return z.reshape(grid, grid)


def slope_under(region, height):
    """Mean steepness in degrees of the ground under a region."""
    down, across = np.gradient(height, HEIGHT_STEP * 10.0)
    steep = np.degrees(np.arctan(np.hypot(down, across)))
    ys, xs = np.nonzero(region)
    return int(round(float(steep[np.rint(ys / HEIGHT_STEP).astype(int), np.rint(xs / HEIGHT_STEP).astype(int)].mean())))


def shape(region, height):
    ys, xs = np.nonzero(region)
    z = height[np.rint(ys / HEIGHT_STEP).astype(int), np.rint(xs / HEIGHT_STEP).astype(int)]
    return {"rings": detect.outline(region), "slope_deg": slope_under(region, height), "centre": [round(float(xs.mean()) + .5, 1), round(float(ys.mean()) + .5, 1)],
            "fall_m": int(round(float(z.max() - z.min())))}


def window(pid, lat, lon, before_dates, after_dates, session, card, folder, size=SIZE, zoom=2.0, quality=84):
    """Images, height, lost plants and scars of one window. Writes the files and returns its data."""
    before, after = (imagery.clearest(lat, lon, *d, size=size) for d in (before_dates, after_dates))
    if before is None or after is None:
        return None
    folder.mkdir(parents=True, exist_ok=True)
    picture(before, folder / "before.webp", zoom, quality)
    picture(after, folder / "after.webp", zoom, quality)
    height = ground_height(after, lat, lon)
    low, high = float(height.min()), float(height.max())
    ((height - low) / (high - low) * 65535).round().astype("<u2").tofile(folder / "height.bin")

    lost_mask = detect.lost_plants(before, after)
    lost = [{"area_ha": round(float(r.sum()) * detect.PIXEL_HA, 2), **shape(r, height)} for r in detect.regions(lost_mask)]
    row = {
        "id": pid, "lat": lat, "lon": lon, "size_px": size, "size_m": size * 10,
        "before": {"date": before.date, "image": before.id}, "after": {"date": after.date, "image": after.id},
        "height": {"grid": len(height), "min_m": round(low), "max_m": round(high)},
        "hidden_share": round(float((before.hidden | after.hidden).mean()), 3),
        "lost_plants": {"area_ha": round(sum(s["area_ha"] for s in lost), 1), "shapes": lost},
        "scars": None, "features": None,
    }
    if session:
        cut = card["threshold"]
        found = detect.find_scars(before, after, detect.scan(session, before.bands), detect.scan(session, after.bands), cut)
        scars, geo = [], []
        for i, s in enumerate(found, 1):
            region = s.pop("region")
            item = {"id": f"{pid}-s{i}", **s, **shape(region, height)}
            lo, la = lonlat(after, *item["centre"])
            item.update(lat=round(float(la[0]), 5), lon=round(float(lo[0]), 5))
            scars.append(item)
            rings = [np.column_stack(lonlat(after, *np.array(r).T)).round(6).tolist() for r in item["rings"]]
            geo.append({"type": "Feature", "id": item["id"], "geometry": {"type": "Polygon", "coordinates": rings},
                        "properties": {"area_ha": item["area_ha"], "confidence": item["confidence"], "new": item["new"],
                                       "fall_m": item["fall_m"], "slope_deg": item["slope_deg"], "image_date": after.date, "model": card["name"]}})
        row["scars"], row["features"] = scars, detect.scar_features(scars)
        (folder / "scars.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": geo}), encoding="utf-8")
    elif (folder / "scars.geojson").exists():
        (folder / "scars.geojson").unlink()
    return row


def build(place, events, session, card, out):
    pid, name, lat, lon, before_dates, after_dates = place
    event = events[pid]
    data = window(pid, lat, lon, before_dates, after_dates, session, card, out / pid)
    if data is None:
        raise SystemExit(f"{pid}: no clear image found")
    row = {"id": pid, "name": name, "location": event["location"], "state": event["state"], "event": event["name"],
           "event_date": event["date"], **data}
    print(f"{pid}: {row['before']['date']} -> {row['after']['date']}, height {row['height']['min_m']} to {row['height']['max_m']} m, "
          f"plants lost {row['lost_plants']['area_ha']} ha in {len(row['lost_plants']['shapes'])} places, "
          f"scars {'not checked (no model)' if row['scars'] is None else len(row['scars'])}", flush=True)
    return row


def write_index(path, rows, card, events):
    real = card and not card.get("quick_test")
    events = {**NOT_IN_EVENTS, **events}
    path.write_text(json.dumps({
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "sources": {"images": imagery.SOURCE_LABEL, "height": HEIGHT_SOURCE},
        "model": card,
        "checked": [{"id": i, "name": n, "state": events[i]["state"], "date": events[i]["date"], "result": r, "note": t}
                    for i, n, r, t in CHECKED] if real else [],
        "places": rows}, separators=(",", ":")), encoding="utf-8")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("places", nargs="*")
    p.add_argument("--models", type=Path, default=detect.MODEL_DIR)
    p.add_argument("--out", type=Path, default=OUT)
    args = p.parse_args()
    events = {e["id"]: e for e in json.loads(EVENTS.read_text(encoding="utf-8"))["events"]}
    session, card = detect.load_model(args.models)
    if card and card.get("quick_test"):
        print("WARNING: this model comes from a quick test. Do not publish its results.")
    args.out.mkdir(parents=True, exist_ok=True)
    index = args.out / "places.json"
    old = {r["id"]: r for r in json.loads(index.read_text(encoding="utf-8"))["places"]} if index.exists() else {}
    for place in PLACES:
        if not args.places or place[0] in args.places:
            old[place[0]] = build(place, events, session, card, args.out)
    write_index(index, [old[p[0]] for p in PLACES if p[0] in old], card, events)


if __name__ == "__main__":
    main()
