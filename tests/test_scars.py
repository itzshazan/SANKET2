"""Module 2: satellite landslide scars. The analysis itself, the saved results and the officers' decisions."""
import importlib.util
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from module1.api import auth
from module1.api.main import app
from module2 import satellite, scar_model, service

API = "/api/v1/module1"
client = TestClient(app)
IMAGES = Path(__file__).resolve().parent.parent / "web" / "public" / "module2-scars"


def _bands(red, nir, size=128):
    img = np.full((len(scar_model.BANDS), size, size), 1000.0)
    img[scar_model.RED], img[scar_model.NIR] = red, nir
    return img


def test_utm_matches_a_known_point_and_inverts():
    # central meridian of zone 43 on the equator, and a round trip at Wayanad
    assert satellite.to_utm(0, 75, 43) == pytest.approx((500000, 0), abs=0.01)
    east, north = satellite.to_utm(11.48, 76.15, 43)
    assert satellite.from_utm(east + 2000, north - 2000, 43, (11.48, 76.15)) == pytest.approx((11.4618, 76.1682), abs=5e-4)
    lat, lon = satellite.from_utm(east + 2000, north - 2000, 43, (11.48, 76.15))
    assert satellite.to_utm(lat, lon, 43) == pytest.approx((east + 2000, north - 2000), abs=0.1)


def test_small_marks_are_dropped_and_regions_are_sorted():
    m = np.zeros((40, 40), bool)
    m[0:3, 0:3] = True          # 9 pixels: below 1,000 m2
    m[10:14, 10:14] = True      # 16 pixels
    m[20:30, 20:30] = True      # 100 pixels = 1 ha
    kept = scar_model.drop_small(m)
    assert not kept[0:3, 0:3].any() and kept.sum() == 116
    r = scar_model.regions(kept, np.full(m.shape, 0.7))
    assert [s["area_ha"] for s in r] == [1.0, 0.16] and r[0]["score"] == 0.7 and (r[0]["row"], r[0]["col"]) == (24.5, 24.5)


def test_outline_follows_pixel_edges_and_keeps_holes():
    m = np.zeros((6, 6), bool)
    m[1:5, 1:5] = True
    assert scar_model.outline(m).count("M") == 1 and scar_model.outline(m).count("L") == 3
    m[2:4, 2:4] = False
    assert scar_model.outline(m).count("M") == 2


def test_a_new_scar_must_be_new_and_must_have_lost_its_plants(monkeypatch):
    mark = np.zeros((128, 128))
    mark[40:60, 40:60] = 0.9
    green, bare = _bands(400, 3000), _bands(2000, 2200)
    monkeypatch.setattr(scar_model, "score", lambda image: mark)
    clear = np.zeros((128, 128))
    assert scar_model.new_scars(green, bare, clear)[0].sum() == 400
    assert scar_model.new_scars(bare, bare, clear)[0].sum() == 0      # river sand: never had plants
    assert scar_model.new_scars(green, green, clear)[0].sum() == 0    # still green: not a scar
    assert scar_model.new_scars(green, bare, mark)[0].sum() == 0      # already there before the event


@pytest.mark.skipif(importlib.util.find_spec("onnxruntime") is None, reason="pip install -r requirements-scars.txt")
def test_the_model_runs_and_gives_a_score_for_every_pixel():
    image = np.random.default_rng(1).uniform(200, 3000, (9, 150, 200))
    s = scar_model.score(image)
    assert s.shape == (150, 200) and 0 <= s.min() and s.max() <= 1


def test_saved_results_are_complete_and_honest():
    places = service.results()["places"]
    assert len(places) == 8
    assert {p["outcome"] for p in places} >= {"found", "missed"}      # failures stay visible
    for p in places:
        assert p["before"]["date"] < p["event_date"] < p["after"]["date"]
        assert (p["outcome"] == "nothing") == (not p["scars"])
        assert p["new_ha"] == pytest.approx(sum(s["area_ha"] for s in p["scars"]), abs=0.1)
        assert all((IMAGES / f"{p['id']}_{k}.jpg").is_file() for k in ("before", "after"))
    assert len(service.scar_ids()) == sum(len(p["scars"]) for p in places)


def test_an_officer_confirms_rejects_and_undoes():
    place = next(p for p in client.get(f"{API}/scars").json()["places"] if p["id"] == "tupul-2022")
    scar = place["scars"][0]
    assert scar["decision"] is None
    near = lambda: service.confirmed_near(scar["lat"], scar["lon"], __import__("module1.api.scars", fromlist=["x"]).decisions())
    put = lambda d, i=scar["id"]: client.put(f"{API}/scars/decision", json={"scar_id": i, "decision": d})
    assert near()["count"] == 0
    assert put("confirmed").json()["decision"] == "confirmed"
    assert near()["count"] == 1 and near()["area_ha"] == pytest.approx(scar["area_ha"], abs=0.06)
    assert client.get(f"{API}/data-sources").json()["satellite_scars"]["confirmed"] == 1
    assert put("rejected").json()["decision"] == "rejected" and near()["count"] == 0
    assert put(None).json()["decision"] is None
    assert put("maybe").status_code == 422 and put("confirmed", "nowhere@1,2").status_code == 404


def test_confirmed_scars_reach_the_district_but_never_its_hazard(monkeypatch):
    from module1.api import scars as api
    from module1.monitoring import service as monitoring
    scar = next(p for p in service.results()["places"] if p["id"] == "tupul-2022")["scars"][0]
    detail = lambda *a, **k: {"level": "normal", "ratio": 0.2, "confidence": 0.1,
                              "hotspots": [{"id": "h1", "lat": scar["lat"], "lon": scar["lon"], "landslide_history": {"count": 7}}]}
    monkeypatch.setattr(monitoring, "assess_district", detail)
    monkeypatch.setattr(api, "decisions", lambda: {scar["id"]: {"decision": "confirmed"}})
    got = client.get(f"{API}/districts/noney").json()
    assert got["hotspots"][0].pop("satellite_scars")["count"] == 1
    assert got == detail()                                            # everything else is unchanged


def test_only_district_officers_decide():
    scar_id = next(iter(service.scar_ids()))
    app.dependency_overrides[auth.session_user] = lambda: auth.User(id="f", email="f@test.local", role="field_officer", status="active")
    assert client.put(f"{API}/scars/decision", json={"scar_id": scar_id, "decision": "confirmed"}).status_code == 403


@pytest.mark.real_auth
def test_scars_need_a_signed_in_user():
    assert client.get(f"{API}/scars").status_code in (401, 503)
