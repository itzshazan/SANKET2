"""Sentinel-2 L2A images from Earth Search on AWS Open Data (free, no account).

Only the small window that is asked for is downloaded, about 5 seconds for 5 x 5 km.
Needs rasterio (requirements-module2.txt), so it is used by the build step and not by the API.
"""

import json
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from typing import Any, Dict, List, Optional

import numpy as np
import rasterio
from rasterio.enums import Resampling
from rasterio.warp import transform as to_crs
from rasterio.windows import Window

from module1.sources.http import SourceError, post

SEARCH_URL = "https://earth-search.aws.element84.com/v1/search"
SOURCE_LABEL = "Copernicus Sentinel-2 L2A via Earth Search on AWS Open Data"
# B02, B03, B04, B05, B06, B07, B08, B11, B12: the order the model was trained with
BANDS = ["blue", "green", "red", "rededge1", "rededge2", "rededge3", "nir", "swir16", "swir22"]
RED, NIR = 2, 6
NOT_GROUND = [0, 1, 3, 8, 9, 10, 11]        # scene classes: no data, saturated, shadow, clouds, cirrus, snow
_GDAL = dict(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif")


@dataclass
class Scene:
    bands: np.ndarray           # (9, H, W) surface reflectance
    hidden: np.ndarray          # (H, W) True where cloud, shadow or missing data hides the ground
    transform: Any              # pixel -> map coordinates
    crs: Any
    date: str
    id: str

    @property
    def ndvi(self) -> np.ndarray:
        red, nir = self.bands[RED], self.bands[NIR]
        return (nir - red) / np.maximum(nir + red, 0.02)


def search(lat: float, lon: float, start: str, end: str, max_cloud: float = 35) -> List[Dict[str, Any]]:
    body = {"collections": ["sentinel-2-l2a"], "limit": 60,
            "intersects": {"type": "Point", "coordinates": [lon, lat]},
            "datetime": f"{start}T00:00:00Z/{end}T23:59:59Z", "query": {"eo:cloud_cover": {"lt": max_cloud}}}
    found = post(SEARCH_URL, json.dumps(body).encode(), {"Content-Type": "application/json"}, timeout=45)["features"]
    return sorted(found, key=lambda f: f["properties"]["eo:cloud_cover"])


def read(item: Dict[str, Any], lat: float, lon: float, size: int = 512) -> Scene:
    """`size` x `size` pixels of 10 m around the point."""
    assets = item["assets"]
    try:
        with rasterio.Env(**_GDAL), rasterio.open(assets["red"]["href"]) as src:
            x, y = to_crs("EPSG:4326", src.crs, [lon], [lat])
            row, col = src.index(x[0], y[0])
            row, col = int(row) - size // 2, int(col) - size // 2
            transform, crs = src.window_transform(Window(col, row, size, size)), src.crs

        def one(name):
            with rasterio.Env(**_GDAL), rasterio.open(assets[name]["href"]) as src:
                k = src.res[0] / 10
                return src.read(1, window=Window(col / k, row / k, size / k, size / k), out_shape=(size, size),
                                boundless=True, fill_value=0,
                                resampling=Resampling.nearest if name == "scl" else Resampling.bilinear).astype(np.float32)

        with ThreadPoolExecutor(5) as pool:
            *bands, scl = pool.map(one, BANDS + ["scl"])
    except rasterio.errors.RasterioError as exc:
        raise SourceError(f"Sentinel-2 image could not be read: {exc}") from exc
    raw = np.stack(bands)
    # Images processed since 2022 store reflectance + 0.1. The catalogue flag for this is sometimes
    # wrong, so check the values: real ground is never clearly below zero.
    shifted = raw / 1e4 - 0.1
    refl = shifted if np.percentile(shifted[RED], 5) > -0.02 else raw / 1e4
    hidden = np.isin(scl, NOT_GROUND) | (raw.min(0) <= 0)
    return Scene(refl, hidden, transform, crs, item["properties"]["datetime"][:10], item["id"])


def clearest(lat: float, lon: float, start: str, end: str, size: int = 512) -> Optional[Scene]:
    """The image with the least cloud over this exact window, not over the whole 110 km tile."""
    best = None
    for item in search(lat, lon, start, end)[:12]:          # a window at the edge of a satellite pass is often half empty
        scene = read(item, lat, lon, size)
        if best is None or scene.hidden.mean() < best.hidden.mean():
            best = scene
        if best.hidden.mean() < 0.02:
            break
    return best
