"""Free Sentinel-2 L2A images (10 m) from AWS Open Data, found through the Earth Search catalogue. No key needed.

Only the blocks that cover the place are downloaded.
"""

import io
import json
import math
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from scipy.ndimage import zoom

from module1.sources.http import USER_AGENT, SourceError, get_bytes, post

SEARCH_URL = "https://earth-search.aws.element84.com/v1/search"
SOURCE = "Copernicus Sentinel-2 L2A (AWS Open Data, Earth Search)"
ASSETS = {"B02": "blue", "B03": "green", "B04": "red", "B05": "rededge1", "B06": "rededge2", "B07": "rededge3",
          "B08": "nir", "B11": "swir16", "B12": "swir22"}
PIXEL_M = 10


def to_utm(lat: float, lon: float, zone: int) -> tuple:
    """WGS84 latitude/longitude to UTM north (metres)."""
    a, f, k = 6378137.0, 1 / 298.257223563, 0.9996
    e = f * (2 - f)
    e2 = e / (1 - e)
    p, dl = math.radians(lat), math.radians(lon - (zone * 6 - 183))
    n = a / math.sqrt(1 - e * math.sin(p) ** 2)
    t, c, aa = math.tan(p) ** 2, e2 * math.cos(p) ** 2, math.cos(p) * dl
    m = a * ((1 - e / 4 - 3 * e ** 2 / 64 - 5 * e ** 3 / 256) * p
             - (3 * e / 8 + 3 * e ** 2 / 32 + 45 * e ** 3 / 1024) * math.sin(2 * p)
             + (15 * e ** 2 / 256 + 45 * e ** 3 / 1024) * math.sin(4 * p) - 35 * e ** 3 / 3072 * math.sin(6 * p))
    east = k * n * (aa + (1 - t + c) * aa ** 3 / 6) + 500000
    north = k * (m + n * math.tan(p) * (aa ** 2 / 2 + (5 - t + 9 * c + 4 * c * c) * aa ** 4 / 24))
    return east, north


def from_utm(east: float, north: float, zone: int, near: tuple) -> tuple:
    """Inverse of to_utm by a few correction steps from a nearby point (accurate well below one pixel)."""
    lat, lon = near
    for _ in range(4):
        e, n = to_utm(lat, lon, zone)
        lat += (north - n) / 110574
        lon += (east - e) / (111320 * math.cos(math.radians(lat)))
    return lat, lon


class _Remote(io.RawIOBase):
    """Read-only file over HTTP range requests, so only the TIFF header and the needed blocks are fetched."""
    CHUNK = 65536

    def __init__(self, url):
        self.url, self.pos, self.chunks = url, 0, {}
        ask = urllib.request.Request(url, method="HEAD", headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(ask, timeout=20) as resp:
                self.size = int(resp.headers["Content-Length"])
        except OSError as exc:
            raise SourceError(f"{type(exc).__name__} contacting {url}: {exc}") from exc

    def readable(self): return True
    def seekable(self): return True
    def tell(self): return self.pos

    def seek(self, offset, whence=0):
        self.pos = offset + {0: 0, 1: self.pos, 2: self.size}[whence]
        return self.pos

    def part(self, start, size):
        return get_bytes(self.url, timeout=40, byte_range=(start, start + size - 1))

    def read(self, size=-1):
        if size < 0:
            raise OSError("whole-file reads are not supported")
        out = b""
        while len(out) < size and self.pos < self.size:
            i = self.pos // self.CHUNK
            if i not in self.chunks:
                self.chunks[i] = self.part(i * self.CHUNK, self.CHUNK)
            piece = self.chunks[i][self.pos % self.CHUNK:][:size - len(out)]
            out += piece
            self.pos += len(piece)
        return out


def _band(url: str, east: float, north: float, half: int) -> np.ndarray:
    """Square window centred on a UTM point, at the band's own resolution. 0 = no data."""
    import tifffile
    remote = _Remote(url)
    page = tifffile.TiffFile(remote).pages[0]
    res = page.tags["ModelPixelScaleTag"].value[0]
    tie = page.tags["ModelTiepointTag"].value
    col, row, n = round((east - half - tie[3]) / res), round((tie[4] - north - half) / res), round(2 * half / res)
    out = np.zeros((n, n), "float32")
    bw, bh = page.tilewidth, page.tilelength
    across, down = math.ceil(page.imagewidth / bw), math.ceil(page.imagelength / bh)
    for by in range(max(row // bh, 0), min((row + n - 1) // bh + 1, down)):
        for bx in range(max(col // bw, 0), min((col + n - 1) // bw + 1, across)):
            i = by * across + bx
            if not page.databytecounts[i]:
                continue
            block = np.squeeze(page.decode(remote.part(page.dataoffsets[i], page.databytecounts[i]), i)[0])
            y0, x0 = max(row, by * bh), max(col, bx * bw)
            y1, x1 = min(row + n, by * bh + block.shape[0]), min(col + n, bx * bw + block.shape[1])
            if y1 > y0 and x1 > x0:
                out[y0 - row:y1 - row, x0 - col:x1 - col] = block[y0 - by * bh:y1 - by * bh, x0 - bx * bw:x1 - bx * bw]
    return out


def _retry(fn, *args):
    for attempt in range(3):
        try:
            return fn(*args)
        except SourceError:
            if attempt == 2:
                raise


def clearest(lat: float, lon: float, dates: str, max_cloud: float = 15, size: int = 512) -> dict:
    """The clearest image in a date range "YYYY-MM-DD/YYYY-MM-DD": {bands, date, scene, cloud, east, north, zone}."""
    first, last = dates.split("/")
    query = {"collections": ["sentinel-2-l2a"], "intersects": {"type": "Point", "coordinates": [lon, lat]}, "limit": 100,
             "datetime": f"{first}T00:00:00Z/{last}T23:59:59Z", "query": {"eo:cloud_cover": {"lt": max_cloud}}}
    found = _retry(lambda: post(SEARCH_URL, json.dumps(query).encode(), {"Content-Type": "application/json"}))["features"]
    found.sort(key=lambda f: (round(f["properties"]["eo:cloud_cover"]), f["properties"].get("s2:nodata_pixel_percentage", 0)))
    half = size * PIXEL_M // 2
    for item in found[:4]:
        zone = int(item["id"].split("_")[1][:2])
        east, north = (round(v / 20) * 20 for v in to_utm(lat, lon, zone))      # shared by the 10 m and 20 m grids
        with ThreadPoolExecutor(len(ASSETS)) as pool:
            bands = list(pool.map(lambda a: _retry(_band, item["assets"][a]["href"], east, north, half), ASSETS.values()))
        if (bands[2] == 0).mean() < 0.01:                                       # the place is inside this image
            bands = [b if b.shape[0] == size else zoom(b, size / b.shape[0], order=1, mode="nearest", grid_mode=True) for b in bands]
            return {"bands": np.stack(bands), "date": item["properties"]["datetime"][:10], "scene": item["id"],
                    "cloud": round(item["properties"]["eo:cloud_cover"], 1), "east": east, "north": north, "zone": zone}
    raise SourceError(f"no clear Sentinel-2 image for {lat}, {lon} in {dates}")
