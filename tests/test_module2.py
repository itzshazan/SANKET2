"""Module 2: the parts of scar detection that do not need the network or the trained model."""

import json
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest

from module2 import detect

ROOT = Path(__file__).resolve().parent.parent


def ring_area(ring):
    p = np.array(ring)
    return abs(np.dot(p[:-1, 0], p[1:, 1]) - np.dot(p[1:, 0], p[:-1, 1])) / 2


def scene(ndvi, hidden=None):
    return SimpleNamespace(ndvi=ndvi, hidden=np.zeros(ndvi.shape, bool) if hidden is None else hidden)


def test_normalise_ignores_haze_and_brightness():
    x = np.random.default_rng(0).gamma(4, 0.05, (2, 9, 128, 128))
    hazy = x * 1.7 + 0.08
    assert np.allclose(detect.normalise(x), detect.normalise(hazy), atol=2e-3)


def test_normalise_matches_the_training_notebook():
    torch = pytest.importorskip("torch")
    cells = json.loads((ROOT / "module2" / "Module_2_Satellite_Landslide_Detection.ipynb").read_text(encoding="utf-8"))["cells"]
    source = next("".join(c["source"]) for c in cells if "def normalise(" in "".join(c["source"]))
    scope = {"torch": torch}
    exec(source.split("def rgb(")[0], scope)
    x = np.random.default_rng(1).gamma(3, 0.4, (3, 9, 128, 128)).astype(np.float32)
    assert np.allclose(scope["normalise"](torch.from_numpy(x)).numpy(), detect.normalise(x), atol=1e-3)


def test_a_thin_strip_at_the_edge_keeps_its_outline():
    region = np.zeros((60, 60), bool)
    region[10:23, 59] = True                  # one pixel wide, cut off by the edge of the image
    rings = detect.outline(region)
    assert len(rings) == 1
    assert ring_area(rings[0]) == pytest.approx(13, abs=1.5)


def test_outline_follows_the_region():
    region = np.zeros((64, 64), bool)
    region[20:40, 10:50] = True
    region[27:33, 25:35] = False                      # a hole
    outer, hole = detect.outline(region)
    assert outer[0] == outer[-1]
    assert ring_area(outer) == pytest.approx(800, rel=0.06)
    assert ring_area(hole) == pytest.approx(60, rel=0.25)
    xs, ys = np.array(outer).T
    assert (xs.min(), xs.max(), ys.min(), ys.max()) == pytest.approx((10, 50, 20, 40), abs=0.6)


def test_small_specks_are_dropped_and_largest_comes_first():
    mask = np.zeros((40, 40), bool)
    mask[0:3, 0:3] = True                             # 9 pixels: too small
    mask[10:14, 10:14] = True
    mask[20:30, 20:30] = True
    assert [int(r.sum()) for r in detect.regions(mask)] == [100, 16]


def test_new_scar_needs_fresh_detection_and_lost_plants():
    before, after = np.full((60, 60), 0.8), np.full((60, 60), 0.8)
    p0, p1 = np.zeros((60, 60)), np.zeros((60, 60))
    p1[5:15, 5:15] = 0.9; after[5:15, 5:15] = 0.1                      # new slide
    p0[30:40, 5:15] = p1[30:40, 5:15] = 0.8; before[30:40, 5:15] = after[30:40, 5:15] = 0.1    # old scar
    p1[30:40, 40:50] = 0.7                                             # marked, but the plants are still there
    p1[5:15, 40:50] = 0.95                                             # under cloud
    hidden = np.zeros((60, 60), bool); hidden[0:20, 35:60] = True
    scars = detect.find_scars(scene(before), scene(after, hidden), p0, p1, 0.5)
    assert sorted((s["confidence"], s["new"]) for s in scars) == [(0.7, False), (0.8, False), (0.9, True)]
    assert all(s["area_ha"] == 1.0 for s in scars)
    f = detect.scar_features(scars)
    assert (f["scar_present"], f["scar_area_ha"], f["new_scar_area_ha"], f["new_scar_count"]) == (True, 3.0, 1.0, 1)
    assert detect.scar_features([]) == {"scar_present": False, "scar_area_ha": 0, "scar_confidence": None,
                                        "new_scar_area_ha": 0, "new_scar_count": 0}


def test_a_fresh_slide_is_cut_out_of_ground_that_was_already_bare():
    before, after, p0, p1 = np.full((60, 60), 0.7), np.full((60, 60), 0.7), np.zeros((60, 60)), np.zeros((60, 60))
    before[20:40, 10:40] = 0.1; p0[20:40, 10:40] = 0.8            # a building site, marked in both images
    after[20:40, 10:52] = 0.1; p1[20:40, 10:52] = 0.9             # the slide next to it reaches the site
    scars = detect.find_scars(scene(before), scene(after), p0, p1, 0.5)
    assert [(s["area_ha"], s["new"]) for s in scars] == [(6.0, False), (2.4, True)]


def test_scan_leaves_no_straight_cuts_between_windows():
    class OneWindowSeesIt:                                        # only the first window reports a scar
        calls = 0

        def run(self, _, inputs):
            z = np.full((len(inputs["bands"]), 128, 128), -20.0)
            if not self.calls:
                z[0] = 20
            self.calls += 1
            return [z]

    p = detect.scan(OneWindowSeesIt(), np.random.default_rng(0).random((9, 256, 256)))
    assert p[20, 20] > 0.99 and p[200, 200] < 0.01
    assert np.abs(np.diff(p, axis=1)).max() < 0.03                # fades out instead of stopping


def test_lost_plants_ignores_cloud():
    before, after = np.full((20, 20), 0.7), np.full((20, 20), 0.7)
    after[:, :10] = 0.1
    hidden = np.zeros((20, 20), bool); hidden[:10] = True
    lost = detect.lost_plants(scene(before), scene(after, hidden))
    assert lost.sum() == 100 and lost[10:, :10].all()


def test_check_first_wants_a_new_mark_on_steep_ground():
    mark = {"new": True, "slope_deg": 34, "confidence": 0.85}
    assert detect.check_first(mark)
    assert not any(detect.check_first({**mark, **change}) for change in ({"new": False}, {"slope_deg": 6}, {"confidence": 0.1}))


def test_every_watched_slope_is_on_the_page():
    folder = ROOT / "web" / "public" / "module2" / "slopes"
    index = json.loads((folder / "index.json").read_text(encoding="utf-8"))
    assert len(index["slopes"]) == index["points"] == 105
    for s in index["slopes"]:
        row = json.loads((folder / s["id"] / "data.json").read_text(encoding="utf-8"))
        assert all((folder / s["id"] / f).is_file() for f in ("before.webp", "after.webp", "small.webp", "height.bin", "scars.geojson"))
        assert s["before"]["date"][:4] < s["after"]["date"][:4]
        assert all(m["rings"] and 0 <= m["slope_deg"] < 90 for m in row["scars"])
        assert bool(s["check"]) == any(detect.check_first(m) for m in row["scars"])


def test_page_data_has_no_results_without_a_real_model():
    data = json.loads((ROOT / "web" / "public" / "module2" / "places.json").read_text(encoding="utf-8"))
    assert data["places"]
    for p in data["places"]:
        folder = ROOT / "web" / "public" / "module2" / p["id"]
        assert all((folder / f).is_file() for f in ("before.webp", "after.webp"))
        assert (folder / "height.bin").stat().st_size == p["height"]["grid"] ** 2 * 2
        assert p["before"]["date"] < p["event_date"] < p["after"]["date"]
        assert (p["scars"] is None) == (data["model"] is None)
    assert not (data["model"] or {}).get("quick_test"), "results of the quick test must not be published"


def test_page_shows_the_numbers_of_this_model_and_its_misses():
    data = json.loads((ROOT / "web" / "public" / "module2" / "places.json").read_text(encoding="utf-8"))
    card = json.loads((ROOT / "module2" / "models" / "scar_model.card.json").read_text(encoding="utf-8"))
    assert data["model"] == card
    assert card["test_scars"]["found"] <= card["test_scars"]["real"]
    assert {"found", "missed"} <= {c["result"] for c in data["checked"]}
