"""Download the road obstruction model (128 MB in three parts) from the author's repository.

Run:  python -m module3.download_weights
"""

import hashlib
import urllib.request

from .road_model import MODEL_PATH

COMMIT = "e3b992e5375c9d1e4c8bf8b1466154a25e219598"
BASE = f"https://raw.githubusercontent.com/Aakansha29122006/Sanket-module-3/{COMMIT}/train/runs/road_model.pt.part-"
SHA256 = "108c6e2b5768cc318d16c7d68671c364083a2558fdb4010ad4e2e2b418b9ab91"


def main():
    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp = MODEL_PATH.with_suffix(".tmp")
    digest = hashlib.sha256()
    with tmp.open("wb") as out:
        for part in ("00", "01", "02"):
            with urllib.request.urlopen(BASE + part, timeout=60) as src:
                while chunk := src.read(1 << 20):
                    digest.update(chunk)
                    out.write(chunk)
    if digest.hexdigest() != SHA256:
        tmp.unlink()
        raise SystemExit("The downloaded model does not match the expected file. Nothing was installed.")
    tmp.replace(MODEL_PATH)
    print("model in", MODEL_PATH)


if __name__ == "__main__":
    main()
