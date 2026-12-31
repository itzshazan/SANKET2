# SANKET Module 3: road blockage from a drone photo

Upload a photo taken from above and get the blocked share of the visible road.

## The model

- ConvNeXt-Tiny U-Net by Aakansha: <https://github.com/Aakansha29122006/Sanket-module-3>.
  The encoder started from ImageNet weights. The whole network was then trained on RescueNet:
  2,353 labelled drone photos taken after Hurricane Michael (USA, 2018).
- Three outputs: road, blocked road, and "any blockage?" for the whole photo. When the last score is
  below the threshold tuned on the validation photos, the answer is 0%.
- Input is 512 x 512 px. Predictions are averaged over four flips.
- `road_model.py` is adapted from the author's prediction code.

## Limits

- **Drone photos only.** It was not trained on photos taken from the ground. On SANKET's ground photos
  it misses the blocked roads (see `validation/results.json`).
- **0% does not prove a road is clear.** It misses blocked roads in drone photos too.
- It learned from one hurricane in one country. It has not been tested on Indian roads or on landslides.
- It does not say what is blocking the road.

## Setup

```bash
pip install -r requirements.txt -r requirements-road.txt   # CPU-only PyTorch
python -m module3.download_weights                         # 128 MB, saved in module3/saved_models/ (git-ignored)
python -m module3.validate                                 # checks the sample photos, writes validation/results.json
```

Checking one photo uses about 680 MB of memory.

`validation/drone-test.json` holds the score on all 305 RescueNet test photos.
The RescueNet dataset is CC0: <https://doi.org/10.6084/m9.figshare.22826459.v1>.
