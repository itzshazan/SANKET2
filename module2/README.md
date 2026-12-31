# Module 2: satellite landslide scars

Finds the bare scar a landslide leaves, by comparing free Sentinel-2 images from before and after the event.
An officer then confirms or rejects each mark on the **Satellite Scars** page.

It is for **after** a landslide. It never changes a hazard level, an alert or the confidence model.

## How it works

1. `satellite.py` picks the clearest image in each date range (AWS Open Data, no key) and downloads a 5 x 5 km window.
2. `scar_model.py` scores every 10 m pixel with the trained U-Net++ (`model/scar_model.onnx`, 9 bands).
3. A mark is kept if it was not there before, is at least 1,000 m2, and the ground also lost its plants (NDVI).
4. `analyze.py` saves `results.json` and the pictures in `web/public/module2-scars/`.

The API and website only read these saved files, so the server needs no extra memory or libraries.

## Check a new landslide

Add it to `places.json` (position, a date range before, a date range after, same season if possible), then:

```bash
pip install -r requirements-scars.txt
python -m module2.analyze my-place-id
```

Look at the pictures, set `outcome` (`found`, `partly`, `missed`, `unclear` or `nothing`) and `note`, run it again, and commit the files.

## How good is it

| Test | Result |
|---|---|
| 800 Landslide4Sense test images, by pixel | precision 0.56, recall 0.62, F1 0.59, IoU 0.42, ROC-AUC 0.97 |
| The same images, by whole scar | 60% of real scars found, 60% of marks real |
| 8 past Indian landslides, judged by eye | 2 found, 1 partly found, 1 missed, 1 unclear, 3 with nothing marked |

We ran this test ourselves and got the same pixel scores as the model card. Do not judge by accuracy (98.4%): only 1.9% of the
ground is landslide, so always saying "no landslide" scores 98.1%. To repeat the test and redraw the graphs on the
Data & Model page: `python -m module2.evaluate path/to/folder` (downloads about 1.5 GB once).

The project target in the main README was F1 0.72, so this model is a first version.

**Score:** the average pixel score inside a mark. The page shows how many marks with a similar score were real
landslides in the model's own test (`confidence_check` in the card). That test did not include the before/after and plant checks.

**Limits:** clouds can delay a clear image by weeks; river banks, quarries and bare fields can look like scars. The
dataset covers Hokkaido (Japan), Kodagu (Karnataka), Nepal and Taiwan, so the model was not tested on labelled images from
North-East India.

## Officers' decisions

Saved in the same local database as field reports (`scar_decisions` in `sanket.db`). Confirmed scars show in Live Monitor
and Reports for hotspots within 10 km. They are not added to the training data automatically.
