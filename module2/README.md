# SANKET Module 2: landslide scars in satellite images

Compares a Sentinel-2 image from before a landslide with one from after it, marks the scars and passes
four summary values for other parts of SANKET. Shown on the **Satellite Scars** page.

## Status

| Part | State |
|---|---|
| Real images, ground height, areas that lost their plants, 3D page | Working |
| Trained scar model (`module2/models/`) | Working. F1 0.59 on 800 test images (precision 0.56, recall 0.62). It touched 60% of the landslides |
| Scar outlines, confidence, new or already there, GeoJSON | Working |
| Tried on 9 recorded landslides | Found 4, found 1 partly, missed 3, 1 not confirmed (`CHECKED` in `build_places.py`) |
| All 105 watched slopes, after the 2026 monsoon against after the 2025 monsoon | Working. New marks on 22 slopes, 6 places to check first |
| Module 1 using the four summary values | Not connected |

The F1 score is level with the published starter model for this dataset (0.60) and below the competition winner (0.75).

## Rebuild the page data

```bash
pip install -r requirements-module2.txt
python -m module2.build_places            # the recorded landslides, about 5 minutes
python -m module2.scan_hotspots           # the 105 watched slopes, about an hour; continues where it stopped
```

To train again: run `Module_2_Satellite_Landslide_Detection.ipynb` in Google Colab (T4 GPU, Run all) and unzip the
`sanket_module2.zip` it gives you into `module2/models/`. Then rebuild with `--again`, look at every place in `CHECKED`
and update its line.

## How it works

1. **Train:** U-Net++ (ResNet-34 encoder) on Landslide4Sense: 3,799 patches for training, 245 to pick the
   cut-off, 800 from other places for the final score.
2. **Read:** the clearest Sentinel-2 L2A image before and after the event, from Earth Search on AWS. No account needed.
3. **Match the scale:** per patch and band, remove haze and divide by the average (`detect.normalise`). Training
   data and live images then have nearly the same range. The notebook uses the same function; keep both in step.
4. **Detect:** overlapping 1.28 km windows that fade into each other. Areas under 1,000 m² are dropped.
5. **New or already there:** a scar is new if the model did not mark it before and the plants there are gone. A fresh
   slide that touches ground which was already bare is cut out and counted on its own.
6. **Map:** outlines in longitude and latitude, area, confidence and height drop.

"Plants gone" (`detect.lost_plants`) is measured from the two images alone: NDVI was at least 0.45 and fell by at
least 0.25. Cut fields, burnt slopes and building work also show up there.

## Files

| Path | Purpose |
|---|---|
| `imagery.py` | finds and reads Sentinel-2 windows |
| `detect.py` | model, outlines, scar list, four summary values |
| `build_places.py` | the recorded landslides: builds `web/public/module2/` for the page |
| `scan_hotspots.py` | the 105 watched slopes: builds `web/public/module2/slopes/` |
| `satellite_model.py` | builds `web/public/module2/satellite.glb` with sculta: a simplified Sentinel-2, not to scale |
| `web/src/views/SatelliteScars.jsx`, `web/src/views/satellite/` | the page: a scroll story on the real 3D hill (timing in `film.js`), then the map to explore |

## The watched slopes

`scan_hotspots.py` reads the 105 points of Module 1 and changes nothing there. New marks are **not** confirmed landslides.
Seen by eye, most were road work, fields or bare soil on gentle ground. So `detect.check_first` lists only new marks on
ground steeper than 20° where the model is at least 30 % sure. We set these two numbers after looking at these results, so
they are a sorting rule, not a measured accuracy. `SEEN` in `scan_hotspots.py` says what the photos show at each of them.

## Limits

- Clouds hide the ground. A clear image may only come weeks or months after the event.
- River beds, quarries, roads and bare soil can look like scars. This is worst on red laterite ground (Irshalwadi).
- One pixel is 10 m, so small slides are missed (Shimla, Taliye).
- Large ones can be missed too. At Kavalappara (2019) the model left out about 14 hectares of orange soil and marked river banks.
- The model card first said that 1,122 of 1,691 test landslides were found (66%). That count included marks under 1,000 m²,
  which the page drops. Counted the way the page works, on the same ONNX file, it is 1,023 (60%).
- The test score comes from the Landslide4Sense sites (Japan, Nepal, Taiwan, Kodagu), not from North-East India.
