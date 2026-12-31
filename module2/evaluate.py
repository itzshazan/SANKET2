"""Test the scar model on the 800 public Landslide4Sense test images and draw the graphs for the Data & Model page.

    pip install -r requirements-dev.txt -r requirements-scars.txt
    python -m module2.evaluate path/to/folder

The folder receives the test images (about 1.5 GB, downloaded once, no key) and the scores of every pixel.
Writes the pictures and manifest.json to web/public/module2-figures/.

This tests the model alone, on single images. The before/after and plant checks that SANKET adds for a real
event cannot be tested here, because the test set has no "before" images.
"""

import json
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from scipy import ndimage

from module1.ml.figures import BLUE, CLASSES, GREEN, ORANGE, RED, TEAL_CMAP, plt
from module1.sources.http import SourceError, get_bytes

from . import scar_model
from .service import ROOT

OUT = ROOT.parent / "web" / "public" / "module2-figures"
BASE = "https://huggingface.co/datasets/ibm-nasa-geospatial/Landslide4sense/resolve/main/"
COUNT = scar_model.CARD["training_data"]["test"]
BANDS = [1, 2, 3, 4, 5, 6, 7, 10, 11]           # our 9 bands inside the 14 layers of the data set
CUT = scar_model.CARD["threshold"]
EIGHT = np.ones((3, 3))
REAL_SHARE = 0.25
BINS = [0.05, 0.6, 0.7, 0.8, 0.9, 1.0]          # the same groups as confidence_check in the model card
SIZES = [(10, 30), (30, 100), (100, 300), (300, 10 ** 6)]       # pixels; 100 pixels = 1 ha
SIZE_LABELS = ["0.1–0.3 ha", "0.3–1 ha", "1–3 ha", "over 3 ha"]


def fetch(folder: Path, i: int) -> None:
    for kind, name in (("images", "image"), ("annotations", "mask")):
        path = folder / f"{kind}_test_{name}_{i}.h5"
        for attempt in range(4):
            if path.is_file():
                break
            try:
                part = path.with_suffix(".part")
                part.write_bytes(get_bytes(f"{BASE}{kind}/test/{name}_{i}.h5", timeout=60))
                part.replace(path)
            except SourceError:
                if attempt == 3:
                    raise


def read(folder: Path, i: int) -> tuple:
    """(9 bands, landslide mask) of one test image."""
    import h5py
    with h5py.File(folder / f"images_test_image_{i}.h5") as f, h5py.File(folder / f"annotations_test_mask_{i}.h5") as g:
        return f["img"][:].transpose(2, 0, 1)[BANDS], g["mask"][:] > 0


def load(folder: Path) -> tuple:
    """Scores and true masks of all test images. The scores are saved, so the graphs can be redrawn quickly."""
    saved = folder / "scores.npz"
    if not saved.is_file():
        folder.mkdir(parents=True, exist_ok=True)
        with ThreadPoolExecutor(8) as pool:
            list(pool.map(lambda i: fetch(folder, i), range(1, COUNT + 1)))
        scores, truth = [], []
        for i in range(1, COUNT + 1):
            bands, mask = read(folder, i)
            scores.append(scar_model.score(bands).astype("float32"))
            truth.append(mask)
            if i % 100 == 0:
                print(f"scored {i} of {COUNT}", flush=True)
        np.savez_compressed(saved, scores=scores, truth=truth)
    with np.load(saved) as data:
        return data["scores"], data["truth"]


def counts(marked: np.ndarray, truth: np.ndarray) -> dict:
    return {"tp": int((marked & truth).sum()), "fp": int((marked & ~truth).sum()),
            "fn": int((~marked & truth).sum()), "tn": int((~marked & ~truth).sum())}


def rates(tp: int, fp: int, fn: int, tn: int) -> dict:
    return {"accuracy": (tp + tn) / (tp + fp + fn + tn), "precision": tp / max(tp + fp, 1), "recall": tp / max(tp + fn, 1),
            "f1": 2 * tp / max(2 * tp + fp + fn, 1), "iou": tp / max(tp + fp + fn, 1)}


def curve(scores: np.ndarray, truth: np.ndarray, steps: int = 4000) -> dict:
    """Caught landslide pixels and false marks for every cut-off, from high to low."""
    p = np.clip(scores.astype("float64"), 1e-9, 1 - 1e-7)
    slot = ((np.log(p / (1 - p)) + 21) / 42 * steps).astype(int).clip(0, steps)
    tp, fp = (np.bincount(slot[m], minlength=steps + 1)[::-1].cumsum() for m in (truth, ~truth))
    cut = 1 / (1 + np.exp(-(np.arange(steps, -1, -1) / steps * 42 - 21)))
    return {"cut": cut, "tpr": np.r_[0, tp / tp[-1]], "fpr": np.r_[0, fp / fp[-1]], "recall": tp / tp[-1],
            "precision": tp / np.maximum(tp + fp, 1), "f1": 2 * tp / np.maximum(tp + fp + tp[-1], 1)}


def scars(scores: np.ndarray, truth: np.ndarray) -> tuple:
    """Whole scars instead of pixels: (score, is real) of every mark, (pixels, was found) of every real scar.

    A mark is real when at least a quarter of it is labelled landslide. This rule gives almost the same shares as
    confidence_check in the model card. Real scars below the smallest size the model reports are left out.
    """
    marks, real = [], []
    for s, t in zip(scores, truth):
        marked = scar_model.drop_small(s > CUT)
        labels, n = ndimage.label(marked, EIGHT)
        marks += [(s[labels == k].mean(), t[labels == k].mean() >= REAL_SHARE) for k in range(1, n + 1)]
        labels, n = ndimage.label(scar_model.drop_small(t), EIGHT)
        real += [((labels == k).sum(), marked[labels == k].any()) for k in range(1, n + 1)]
    return np.array(marks, float), np.array(real, float)


def picks(scores: np.ndarray, truth: np.ndarray) -> list:
    """Good, middle and weak example, chosen by rule: images with at least 1 ha of landslide, ranked by F1."""
    ranked = sorted((rates(**counts(s > CUT, t))["f1"], i) for i, (s, t) in enumerate(zip(scores, truth)) if t.sum() >= 100)
    return [(name, *ranked[round(q * (len(ranked) - 1))]) for name, q in (("Good", 0.9), ("Middle", 0.5), ("Weak", 0.1))]


def bars(ax, values, labels, notes, color) -> None:
    drawn = ax.bar(range(len(values)), values, 0.6, color=color)
    ax.bar_label(drawn, notes, fontsize=8, padding=2)
    ax.set_xticks(range(len(values)), labels)
    ax.set_ylim(0, 1.12)
    ax.grid(axis="x", visible=False)
    ax.set_axisbelow(True)
    ax.yaxis.set_major_formatter(lambda v, _: f"{v:.0%}")


def draw(scores: np.ndarray, truth: np.ndarray, folder: Path) -> dict:
    OUT.mkdir(parents=True, exist_ok=True)
    figures = []

    def add(name, title, text, fig=None, kind="png"):
        if fig is not None:
            fig.tight_layout()
            fig.savefig(OUT / f"{name}.{kind}", bbox_inches="tight", facecolor="white")
            plt.close(fig)
        figures.append({"file": f"{name}.{kind}", "title": title, "text": text})

    c = counts(scores > CUT, truth)
    m, share, line = rates(**c), float(truth.mean()), curve(scores, truth)
    auc = float(np.trapezoid(line["tpr"], line["fpr"]))
    marks, real = scars(scores, truth)

    add("01_training", "Training curve",
        "Made during training. The loss keeps falling, but the validation F1 jumps up and down and is best at epoch 25 of 40. "
        "The model card reports that best value (0.594).")

    table = np.array([[c["tn"], c["fp"]], [c["fn"], c["tp"]]])
    part = table / table.sum(1, keepdims=True)
    fig, ax = plt.subplots(figsize=(4.8, 4.2))
    ax.imshow(part, cmap=TEAL_CMAP, vmin=0, vmax=1)
    ax.grid(False)
    for i in range(2):
        for j in range(2):
            ax.text(j, i, f"{table[i, j]:,}\n{part[i, j]:.1%}", ha="center", va="center", fontweight="bold",
                    color="white" if part[i, j] > 0.6 else BLUE)
    ax.set_xticks([0, 1], ["Not marked", "Marked"])
    ax.set_yticks([0, 1], CLASSES)
    ax.set(title="Confusion matrix (pixels, test set)", xlabel="Model", ylabel="Actual")
    add("02_confusion_matrix", "Confusion matrix",
        f"One pixel is 10 x 10 m. The model marks {m['recall']:.0%} of the real landslide ground, and {m['precision']:.0%} of what it "
        f"marks is real. Only {share:.1%} of the ground is landslide, so always saying 'no landslide' would score {1 - share:.1%} "
        f"accuracy. That is why F1 matters more than accuracy here.", fig)

    fig, ax = plt.subplots(figsize=(4.8, 4.2))
    ax.plot(line["fpr"], line["tpr"], color=GREEN, lw=2, label=f"Model (AUC {auc:.3f})")
    ax.plot([0, 1], [0, 1], ls="--", color=BLUE, lw=0.8, label="Random guess (AUC 0.5)")
    ax.plot(c["fp"] / (c["fp"] + c["tn"]), m["recall"], "o", color=RED, ms=8, mec="white", label=f"Cut-off used ({CUT})")
    ax.set(title="ROC curve (pixels, test set)", xlabel="False alarm rate", ylabel="Landslide ground found (recall)",
           xlim=(-0.01, 1), ylim=(0, 1.01))
    ax.legend(loc="lower right", fontsize=8)
    add("03_roc_curve", "ROC curve",
        "A line close to the top left corner is good. It looks very strong partly because most ground is easy to call "
        "'no landslide'. The precision-recall graph is the stricter test.", fig)

    fig, ax = plt.subplots(figsize=(4.8, 4.2))
    ax.plot(line["recall"], line["precision"], color=GREEN, lw=2, label="Model")
    ax.axhline(share, ls="--", color=BLUE, lw=0.8, label=f"Random guess ({share:.1%})")
    ax.plot(m["recall"], m["precision"], "o", color=RED, ms=8, mec="white", label=f"Cut-off used ({CUT})")
    ax.set(title="Precision and recall (pixels, test set)", xlabel="Landslide ground found (recall)",
           ylabel="Marks that are real (precision)", xlim=(0, 1), ylim=(0, 1.01))
    ax.legend(loc="lower left", bbox_to_anchor=(0, 0.06), fontsize=8)
    add("04_precision_recall", "Precision and recall",
        "Finding more landslide ground means more false marks. The dot shows the balance the model uses now.", fig)

    fig, ax = plt.subplots(figsize=(4.8, 4.2))
    for key, color, name in (("precision", ORANGE, "Precision"), ("recall", GREEN, "Recall"), ("f1", "#2372b6", "F1 score")):
        ax.plot(line["cut"], line[key], color=color, lw=2, label=name)
    ax.axvline(CUT, color=RED, ls=":", lw=1.4, label=f"Cut-off used ({CUT})")
    ax.set_xscale("logit")
    ax.set_xticks([0.001, 0.01, 0.05, 0.5, 0.9, 0.99], ["0.001", "0.01", "0.05", "0.5", "0.9", "0.99"])
    ax.minorticks_off()
    ax.set(title="Scores at every cut-off (test set)", xlabel="Cut-off (score needed to mark a pixel)", ylabel="Score",
           xlim=(0.001, 0.99), ylim=(0, 1.01))
    ax.legend(fontsize=8, loc="lower left", bbox_to_anchor=(0.36, 0))
    best = int(line["f1"].argmax())
    add("05_cut_off", "Choice of cut-off",
        f"F1 is {m['f1']:.3f} at the cut-off used. The best possible on this test set is {line['f1'][best]:.3f}, "
        f"at {line['cut'][best]:.2f}. The cut-off comes from the model card and was not changed after seeing this test.", fig)

    slot = np.digitize(marks[:, 0], BINS[1:-1])
    n = np.bincount(slot, minlength=5)
    right = np.array([marks[slot == k, 1].mean() if n[k] else 0 for k in range(5)])
    fig, ax = plt.subplots(figsize=(4.8, 4.2))
    bars(ax, right, [f"{a:.0%}–{b:.0%}" for a, b in zip(BINS, BINS[1:])], [f"{v:.0%}\n({k} marks)" for v, k in zip(right, n)], GREEN)
    ax.set(title="Is a high score more often right?", xlabel="Average score of the mark", ylabel="Marks that are real landslides")
    add("06_score_check", "How far to trust a score",
        "Each bar groups marks with a similar score. A mark counts as real when at least a quarter of it is labelled landslide. "
        "Higher scores are right more often.", fig)

    found, total = zip(*[(real[(real[:, 0] >= a) & (real[:, 0] < b), 1].mean(), ((real[:, 0] >= a) & (real[:, 0] < b)).sum())
                         for a, b in SIZES])
    fig, ax = plt.subplots(figsize=(4.8, 4.2))
    bars(ax, found, SIZE_LABELS, [f"{v:.0%}\n({k} scars)" for v, k in zip(found, total)], GREEN)
    ax.set(title="Which scars does it find?", xlabel="Size of the real scar", ylabel="Scars found")
    add("07_scar_size", "Scars found by size",
        "A scar counts as found when a mark touches it. Scars smaller than 1,000 m² are left out, because the model does not report them.", fig)

    fig, axes = plt.subplots(3, 3, figsize=(7.2, 7.6))
    for row, (name, f1, i) in zip(axes, picks(scores, truth)):
        rgb = read(folder, i + 1)[0][[2, 1, 0]]
        low, high = np.percentile(rgb, (1, 99))
        rgb = np.clip((rgb - low) / (high - low), 0, 1).transpose(1, 2, 0)
        for ax, title, mask in zip(row, ("Satellite image", "Real landslide", "Model"), (None, truth[i], scores[i] > CUT)):
            ax.imshow(rgb)
            if mask is not None:
                ax.contourf(mask, levels=[0.5, 1.5], colors=["#ffd21f"], alpha=0.75)
            ax.set_xticks([]), ax.set_yticks([]), ax.grid(False)
            if name == "Good":
                ax.set_title(title)
        row[0].set_ylabel(f"{name} (F1 {f1:.2f})", fontweight="bold")
    add("08_examples", "Good, middle and weak example",
        "Chosen by rule, not by hand: test images with at least 1 ha of landslide, at the 90th, 50th and 10th percentile of F1.", fig, "jpg")

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "test_images": len(scores), "cut_off": CUT,
        "landslide_share": round(share, 4), "always_no_accuracy": round(1 - share, 4), "pixels": c,
        "metrics": {k: round(v, 4) for k, v in {**m, "roc_auc": auc}.items()},
        "scars": {"real": len(real), "found": int(real[:, 1].sum()), "reported": len(marks), "reported_real": int(marks[:, 1].sum())},
        "figures": figures,
    }


def main(folder: Path) -> None:
    manifest = draw(*load(folder), folder)
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=1, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({k: v for k, v in manifest.items() if k != "figures"}, indent=1))
    print("model card:", scar_model.CARD["test"], scar_model.CARD["test_scars"])


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(Path(sys.argv[1]))
