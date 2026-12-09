"""Check that the Python warp maps sampled corner pixels to output pixels."""

import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src" / "python"))

from document_scanner import DocumentScanner


@pytest.mark.parametrize("width,height", [(11, 9), (1, 9), (11, 1), (1, 1)])
def test_full_frame_keeps_pixel_coordinates(tmp_path, width, height):
    source = np.arange(9 * 11 * 3).astype(np.uint8).reshape(9, 11, 3)
    image_path = tmp_path / "generated.png"
    assert cv2.imwrite(str(image_path), source)

    scanner = DocumentScanner(str(image_path))
    scanner.find_corners([[0, 0], [10, 0], [10, 8], [0, 8]])
    scanner.rectify_image(width, height)

    np.testing.assert_array_equal(scanner.rectified_image, source[:height, :width])
