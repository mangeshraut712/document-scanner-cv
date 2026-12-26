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


def test_changed_corners_require_fresh_warp(tmp_path):
    source = np.arange(9 * 11 * 3).astype(np.uint8).reshape(9, 11, 3)
    image_path = tmp_path / "generated.png"
    assert cv2.imwrite(str(image_path), source)
    scanner = DocumentScanner(str(image_path))
    corners = [[0, 0], [10, 0], [10, 8], [0, 8]]
    scanner.find_corners(corners).rectify_image(11, 9)
    original = scanner.rectified_image

    with pytest.raises(ValueError):
        scanner.find_corners([corners[0]] * 4)
    scanner.find_corners(corners)
    assert scanner.rectified_image is original

    scanner.find_corners(corners[1:] + corners[:1])
    output = tmp_path / "scan.png"
    with pytest.raises(ValueError, match="rectify_image"):
        scanner.save_rectified(str(output))
    assert not output.exists()
    with pytest.raises(ValueError, match="rectify_image"):
        scanner.visualize("rectified", str(output))

    scanner.rectify_image(9, 11).save_rectified(str(output))
    np.testing.assert_array_equal(cv2.imread(str(output)), np.rot90(source))


@pytest.mark.parametrize(
    "outside",
    [
        [[12, 0], [22, 0], [22, 8], [12, 8]],
        # The bounding boxes overlap, but the diamond misses the top left.
        [[-3, -7], [1, -3], [-3, 1], [-7, -3]],
        [[-2, 1], [-0.5, 1], [-0.5, 5], [-2, 5]],
    ],
)
def test_disjoint_selection_preserves_previous_scan(tmp_path, outside):
    path = tmp_path / "blank.png"
    assert cv2.imwrite(str(path), np.full((9, 11, 3), 255, np.uint8))
    scanner = DocumentScanner(str(path))
    original = [[0, 0], [10, 0], [10, 8], [0, 8]]
    scanner.find_corners(original).rectify_image(11, 9)
    previous = scanner.rectified_image
    with pytest.raises(ValueError, match="overlap"):
        scanner.find_corners(outside)
    np.testing.assert_array_equal(scanner.corner_points, original)
    assert scanner.rectified_image is previous


@pytest.mark.parametrize(
    "corners",
    [
        [[-2, 1], [5, 1], [5, 6], [-2, 6]],
        [[-2, 3], [-2, 5], [12, 5], [12, 3]],
        [[-2, -2], [12, -2], [12, 10], [-2, 10]],
    ],
)
def test_partial_and_enclosing_selections_remain_valid(tmp_path, corners):
    path = tmp_path / "blank.png"
    assert cv2.imwrite(str(path), np.full((9, 11, 3), 255, np.uint8))
    scanner = DocumentScanner(str(path))
    scanner.find_corners(corners).rectify_image(11, 9)
    assert scanner.rectified_image.max() == 255
