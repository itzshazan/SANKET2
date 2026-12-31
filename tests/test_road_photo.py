import numpy as np
import pytest
from PIL import Image, ImageOps

from module3.road_model import decide
from module3.service import _crop_white_frame

RULE = {"image_thr": 0.95, "min_pct": 0.0, "hard": True, "min_road": 0.0005}


def _maps():
    road, blocked = np.zeros((40, 40)), np.zeros((40, 40))
    road[:, 10:20] = 0.9
    blocked[:10] = 0.9          # a quarter of the road; blocked pixels off the road do not count
    return road, blocked


def test_blocked_share_counts_road_pixels_only():
    assert decide(*_maps(), 0.99, RULE) == pytest.approx(25.0)


def test_low_photo_score_means_no_blockage():
    assert decide(*_maps(), 0.5, RULE) == 0


def test_photo_without_road_has_no_percentage():
    assert decide(np.zeros((40, 40)), np.ones((40, 40)), 0.99, RULE) is None


def test_only_a_complete_white_frame_is_removed():
    photo = Image.new("RGB", (170, 120), (40, 60, 70))
    horizon = ImageOps.expand(photo, (0, 20, 0, 0), "white")
    framed = ImageOps.expand(photo, 10, "white")

    assert _crop_white_frame(framed).size == photo.size
    assert _crop_white_frame(horizon).size == horizon.size
