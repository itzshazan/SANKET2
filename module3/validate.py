"""Check the road model on the sample photos in web/public/module3-samples/.

Two kinds of photo (credits in module3/validation/photos.json):
  * drone photos from the RescueNet test set, with the true blocked share from the dataset's labels;
  * photos taken from the ground, labelled only "blocked" or "clear".
A photo passes when the model's blocked / clear answer matches. The score on all 305 RescueNet test
photos is stored in validation/drone-test.json and copied into the report.

Writes validation/results.json, which the Road Blockage tab shows.
Run:  python -m module3.validate
"""

import json
from datetime import datetime, timezone
from pathlib import Path

from . import service

ROOT = Path(__file__).resolve().parent
PHOTOS = ROOT.parent / "web" / "public" / "module3-samples"


def _read(name):
    return json.loads((ROOT / "validation" / name).read_text(encoding="utf-8"))


def main():
    rows = []
    for p in _read("photos.json"):
        r = service.analyze((PHOTOS / p["file"]).read_bytes())
        if r["status"] == "unavailable":
            raise SystemExit(r["reason"])
        pct = r.get("blockage_percentage")
        outcome = "no_road" if pct is None else "pass" if (pct > 0) == (p["expected"] == "blocked") else "fail"
        rows.append({**{k: p.get(k) for k in ("file", "label", "view", "expected", "true_percentage", "author",
                                              "license", "source_url")},
                     "outcome": outcome, "blockage_percentage": pct})
        print(f"{p['file']:24s} expected {p['expected']:8s} -> {str(pct):>6} {outcome}")

    def count(expected, *outcomes):
        return sum(1 for r in rows if r["view"] == "ground" and r["expected"] == expected
                   and (not outcomes or r["outcome"] in outcomes))

    ground = {"blocked_total": count("blocked"), "blocked_detected": count("blocked", "pass"),
              "blocked_no_road": count("blocked", "no_road"), "clear_total": count("clear"),
              "clear_correct": count("clear", "pass"), "clear_no_road": count("clear", "no_road")}
    out = {"generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
           "rule": "blocked if the model reports more than 0 %",
           "summary": _read("drone-test.json"), "ground": ground, "photos": rows}
    service.VALIDATION_PATH.write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print("ground photos:", ground)


if __name__ == "__main__":
    main()
