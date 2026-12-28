"""Recover print dimensions from the exported file, independent of the scanner."""

import sys
from pathlib import Path

import cv2
import numpy as np
import pytest
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src" / "python"))

from document_scanner import DocumentScanner


@pytest.fixture
def page(tmp_path):
    image = np.full((24, 24, 3), (14, 86, 219), dtype=np.uint8)
    source = tmp_path / "source.png"
    assert cv2.imwrite(str(source), image)
    scanner = DocumentScanner(str(source))
    return scanner.find_corners([[3, 1], [22, 3], [20, 22], [1, 20]])


@pytest.mark.parametrize("suffix", [".PNG", ".jpg", ".tiff"])
def test_letter_print_size_and_color(page, tmp_path, suffix):
    target = tmp_path / ("page" + suffix)
    page.rectify_image().save_rectified(str(target))
    with Image.open(target) as saved:
        assert saved.size == (2550, 3300)
        if suffix == ".tiff":
            assert saved.tag_v2.get(296) == 2  # ResolutionUnit: inch
            assert saved.tag_v2[282] == saved.tag_v2[283] == 300
        x, y = saved.info["dpi"]
        assert (saved.width / x, saved.height / y) == pytest.approx(
            (8.5, 11), abs=0.001
        )
        assert saved.getpixel((100, 100)) == pytest.approx((219, 86, 14), abs=2)


def test_custom_size_does_not_claim_letter_density(page, tmp_path):
    target = tmp_path / "custom.png"
    page.rectify_image(250, 310).save_rectified(str(target))
    with Image.open(target) as saved:
        assert saved.size == (250, 310)
        assert "dpi" not in saved.info
