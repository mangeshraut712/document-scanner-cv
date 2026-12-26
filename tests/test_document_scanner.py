"""
Unit tests for Document Scanner
"""

import pytest
import numpy as np
import cv2
import os
import sys
from pathlib import Path

# Add parent directory to path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src", "python"))

from document_scanner import DocumentScanner


class TestDocumentScanner:
    """Test suite for DocumentScanner class"""

    @pytest.fixture
    def sample_image_path(self, tmp_path):
        """Create a sample test image"""
        # Create a simple test image
        img = np.ones((500, 400, 3), dtype=np.uint8) * 255
        # Draw a rectangle (document)
        cv2.rectangle(img, (50, 50), (350, 450), (0, 0, 0), 2)

        img_path = tmp_path / "test_image.png"
        cv2.imwrite(str(img_path), img)
        return str(img_path)

    def test_initialization(self, sample_image_path):
        """Test scanner initialization"""
        scanner = DocumentScanner(sample_image_path)

        assert scanner.input_image is not None
        assert scanner.gray_image is not None
        assert scanner.input_image.shape[2] == 3  # RGB
        assert len(scanner.gray_image.shape) == 2  # Grayscale

    def test_invalid_image_path(self):
        """Test initialization with invalid path"""
        with pytest.raises(ValueError):
            DocumentScanner("nonexistent_image.png")

    def test_edge_detection(self, sample_image_path):
        """Test edge detection"""
        scanner = DocumentScanner(sample_image_path)
        scanner.detect_edges()

        assert scanner.edge_image is not None
        assert scanner.edge_image.dtype == np.uint8
        assert scanner.edge_image.shape == scanner.gray_image.shape
        # Should have some edges detected
        assert np.sum(scanner.edge_image > 0) > 0

    def test_hough_transform(self, sample_image_path):
        """Test Hough Transform computation"""
        scanner = DocumentScanner(sample_image_path)
        scanner.detect_edges()
        scanner.compute_hough_transform()

        assert scanner.hough_transform is not None
        assert "H" in scanner.hough_transform
        assert "theta_range" in scanner.hough_transform
        assert "rho_range" in scanner.hough_transform

        # Accumulator should be 2D
        H = scanner.hough_transform["H"]
        assert len(H.shape) == 2

    def test_new_edges_invalidate_votes_and_lines(self, sample_image_path):
        scanner = DocumentScanner(sample_image_path)
        scanner.detect_edges().compute_hough_transform().detect_lines()
        assert scanner.detected_lines["peaks"]
        scanner.find_corners([[50, 50], [350, 50], [350, 450], [50, 450]])
        scanner.rectify_image(60, 80)
        scan = scanner.rectified_image

        scanner.edge_threshold = 2000
        scanner.detect_edges()

        assert not scanner.edge_image.any()
        with pytest.raises(ValueError, match="compute_hough_transform"):
            scanner.detect_lines()
        with pytest.raises(ValueError, match="compute_hough_transform"):
            scanner.visualize("hough")
        with pytest.raises(ValueError, match="detect_lines"):
            scanner.visualize("lines")
        scanner.compute_hough_transform().detect_lines()
        assert not scanner.detected_lines["peaks"]
        assert scanner.rectified_image is scan

    def test_recomputing_votes_invalidates_line_overlay(self, sample_image_path):
        scanner = DocumentScanner(sample_image_path)
        scanner.detect_edges().compute_hough_transform().detect_lines()
        peaks = scanner.detected_lines["peaks"]
        assert peaks

        scanner.compute_hough_transform()

        with pytest.raises(ValueError, match="detect_lines"):
            scanner.visualize("lines")
        scanner.detect_lines()
        assert scanner.detected_lines["peaks"] == peaks

    def test_line_detection(self, sample_image_path):
        """Test line detection"""
        scanner = DocumentScanner(sample_image_path)
        scanner.detect_edges()
        scanner.compute_hough_transform()
        scanner.detect_lines()

        assert scanner.detected_lines is not None
        assert "peaks" in scanner.detected_lines
        # Should detect some lines
        assert len(scanner.detected_lines["peaks"]) > 0

    def test_corner_detection_manual(self, sample_image_path):
        """Test manual corner detection"""
        scanner = DocumentScanner(sample_image_path)

        corners = np.array(
            [[50, 50], [350, 50], [350, 450], [50, 450]], dtype=np.float32
        )

        scanner.find_corners(corners)

        assert scanner.corner_points is not None
        assert scanner.corner_points.shape == (4, 2)
        np.testing.assert_array_equal(scanner.corner_points, corners)

    @pytest.mark.parametrize(
        "corners",
        [
            pytest.param([[50, 50], [350, 50], [350, 450]], id="three-points"),
            pytest.param([[50, 50], [350, 50], [350, 450], [50, np.nan]], id="nonfinite"),
            pytest.param([[50, 50], [350, 50], [350, 450], [50, 50]], id="repeated"),
        ],
    )
    def test_invalid_manual_corners_preserve_previous_selection(self, sample_image_path, corners):
        scanner = DocumentScanner(sample_image_path)
        previous = [[50, 50], [350, 50], [350, 450], [50, 450]]
        scanner.find_corners(previous)

        with pytest.raises(ValueError, match="four distinct, finite"):
            scanner.find_corners(corners)

        np.testing.assert_array_equal(scanner.corner_points, previous)

    @pytest.mark.parametrize(
        "corners",
        [
            [[0, 0], [80, 80], [0, 200], [40, 40]],
            [[0.1, 0.2], [0.2, 0.3], [0.1, 0.9], [0.3, 0.4]],
            # Collinear before float32 rounding, ~0.0004 px off the line once stored
            [
                [2001.516845703125, 2265.755126953125],
                [2113.54541015625, 2319.479736328125],
                [1869.210205078125, 2202.306396484375],
                [1882.1434326171875, 2514.67822265625],
            ],
        ],
    )
    def test_collinear_manual_corners_preserve_previous_selection(
        self, sample_image_path, corners
    ):
        scanner = DocumentScanner(sample_image_path)
        previous = [[50, 50], [350, 50], [350, 450], [50, 450]]
        scanner.find_corners(previous)

        with pytest.raises(ValueError, match="collinear"):
            scanner.find_corners(corners)

        np.testing.assert_array_equal(scanner.corner_points, previous)

    def test_corner_detection_automatic_not_implemented(self, sample_image_path):
        """Test that automatic corner detection raises NotImplementedError"""
        scanner = DocumentScanner(sample_image_path)

        with pytest.raises(NotImplementedError):
            scanner.find_corners()

    def test_rectification(self, sample_image_path):
        """Test image rectification"""
        scanner = DocumentScanner(sample_image_path)

        corners = np.array(
            [[50, 50], [350, 50], [350, 450], [50, 450]], dtype=np.float32
        )

        scanner.find_corners(corners)
        scanner.rectify_image(400, 500)

        assert scanner.rectified_image is not None
        assert scanner.rectified_image.shape == (500, 400, 3)

    def test_rectification_is_a_correct_homography(self, tmp_path):
        """Rectifying an interior quad must yield the cropped, upright region.

        test_rectification only checks the output shape, so a flipped dst
        corner order, an inverted/rotated warp, or a BGR/RGB channel swap
        inside rectify_image would still pass. Compare pixels against the
        equivalent crop of the input to pin the geometry and channel order.
        """
        img = np.ones((500, 400, 3), dtype=np.uint8) * 255
        # Asymmetric, coloured marker: only the top-left holds content, so
        # any rotation/mirror moves it, and any channel swap changes colour.
        cv2.rectangle(img, (50, 50), (150, 150), (0, 0, 255), -1)
        img_path = tmp_path / "asymmetric.png"
        cv2.imwrite(str(img_path), img)

        scanner = DocumentScanner(str(img_path))
        corners = np.array(
            [[50, 50], [349, 50], [349, 449], [50, 449]], dtype=np.float32
        )
        scanner.find_corners(corners)
        scanner.rectify_image(300, 400)

        expected = scanner.input_image[50:450, 50:350]
        assert scanner.rectified_image.shape == expected.shape
        diff = np.abs(
            scanner.rectified_image.astype(np.int16) - expected.astype(np.int16)
        ).max(axis=2)
        # Allow a ~1px interpolation band along marker edges (<1% of pixels);
        # a displaced 100x100 block alone is ~8% of this 300x400 output.
        assert np.mean(diff > 40) < 0.03

    def test_rectification_rejects_non_positive_sizes(self, sample_image_path):
        """Zero, negative, boolean, float, and non-numeric output sizes should not reach OpenCV."""
        scanner = DocumentScanner(sample_image_path)
        corners = np.array(
            [[50, 50], [350, 50], [350, 450], [50, 450]], dtype=np.float32
        )
        scanner.find_corners(corners)

        invalid_sizes = [0, -1, True, False, 400.5, "400"]
        for bad in invalid_sizes:
            with pytest.raises(ValueError, match="output_width"):
                scanner.rectify_image(bad, 500)
            with pytest.raises(ValueError, match="output_height"):
                scanner.rectify_image(400, bad)

        # Valid integer and integer-valued float should succeed
        scanner.rectify_image(400.0, 500)
        assert scanner.rectified_image.shape == (500, 400, 3)

        scanner.rectify_image()
        assert scanner.rectified_image.shape[0] == int(11 * 300)
        assert scanner.rectified_image.shape[1] == int(8.5 * 300)

    def test_method_chaining(self, sample_image_path):
        """Test that methods can be chained"""
        scanner = DocumentScanner(sample_image_path)

        result = scanner.detect_edges().compute_hough_transform().detect_lines()

        assert result is scanner
        assert scanner.edge_image is not None
        assert scanner.hough_transform is not None
        assert scanner.detected_lines is not None

    @pytest.mark.parametrize(
        ("step", "prerequisite"),
        [
            ("compute_hough_transform", "detect_edges"),
            ("detect_lines", "compute_hough_transform"),
        ],
    )
    def test_hough_steps_report_missing_prerequisite(
        self, sample_image_path, step, prerequisite
    ):
        scanner = DocumentScanner(sample_image_path)

        with pytest.raises(ValueError, match=prerequisite):
            getattr(scanner, step)()

    def test_save_rectified(self, sample_image_path, tmp_path):
        """Test saving rectified image"""
        scanner = DocumentScanner(sample_image_path)

        corners = np.array(
            [[50, 50], [350, 50], [350, 450], [50, 450]], dtype=np.float32
        )

        scanner.find_corners(corners)
        scanner.rectify_image(400, 500)

        output_path = tmp_path / "rectified.png"
        scanner.save_rectified(str(output_path))

        assert output_path.exists()

        # Verify saved image
        saved_img = cv2.imread(str(output_path))
        assert saved_img is not None
        assert saved_img.shape == (500, 400, 3)

    def test_save_rectified_reports_missing_output_directory(
        self, sample_image_path, tmp_path
    ):
        scanner = DocumentScanner(sample_image_path)
        corners = np.array(
            [[50, 50], [350, 50], [350, 450], [50, 450]], dtype=np.float32
        )
        scanner.find_corners(corners).rectify_image(400, 500)

        output_path = tmp_path / "does-not-exist" / "scan.png"
        with pytest.raises(OSError) as failure:
            scanner.save_rectified(str(output_path))

        assert str(output_path) in str(failure.value)
        assert not output_path.exists()

    def test_save_rectified_reports_unsupported_format(
        self, sample_image_path, tmp_path
    ):
        scanner = DocumentScanner(sample_image_path)
        corners = np.array(
            [[50, 50], [350, 50], [350, 450], [50, 450]], dtype=np.float32
        )
        scanner.find_corners(corners).rectify_image(400, 500)

        output_path = tmp_path / "scan.unsupported"
        with pytest.raises(OSError) as failure:
            scanner.save_rectified(str(output_path))

        assert str(output_path) in str(failure.value)
        assert isinstance(failure.value.__cause__, cv2.error)
        assert not output_path.exists()

    def test_save_without_rectification(self, sample_image_path):
        """Test that saving without rectification raises error"""
        scanner = DocumentScanner(sample_image_path)

        with pytest.raises(ValueError):
            scanner.save_rectified("output.png")

    def test_parameter_modification(self, sample_image_path):
        """Test modifying scanner parameters"""
        scanner = DocumentScanner(sample_image_path)

        # Modify parameters
        scanner.sigma = 2.0
        scanner.edge_threshold = 150
        scanner.num_peaks = 8
        scanner.peak_threshold = 0.3

        # Run with modified parameters
        scanner.detect_edges()
        scanner.compute_hough_transform()
        scanner.detect_lines()

        assert scanner.edge_image is not None
        assert scanner.detected_lines is not None


def test_integration_full_pipeline(tmp_path):
    """Integration test for complete pipeline"""
    # Create test image
    img = np.ones((600, 500, 3), dtype=np.uint8) * 255
    cv2.rectangle(img, (100, 100), (400, 500), (0, 0, 0), 3)

    img_path = tmp_path / "test.png"
    cv2.imwrite(str(img_path), img)

    # Run complete pipeline
    scanner = DocumentScanner(str(img_path))

    corners = np.array(
        [[100, 100], [400, 100], [400, 500], [100, 500]], dtype=np.float32
    )

    scanner.detect_edges().compute_hough_transform().detect_lines().find_corners(
        corners
    ).rectify_image(300, 400)

    output_path = tmp_path / "output.png"
    scanner.save_rectified(str(output_path))

    assert output_path.exists()
    result = cv2.imread(str(output_path))
    assert result.shape == (400, 300, 3)


if __name__ == "__main__":
    pytest.main([__file__, "-v"])


def _write(tmp_path, img):
    path = str(tmp_path / "img.png")
    cv2.imwrite(path, img)
    return path


def test_vertical_edge_is_one_peak_not_two(tmp_path):
    """theta=0 and theta=180 are the same line; it must not be counted twice."""
    img = np.zeros((120, 120, 3), dtype=np.uint8)
    img[:, 60:] = 255
    scanner = DocumentScanner(_write(tmp_path, img))
    scanner.num_peaks = 2
    scanner.detect_edges().compute_hough_transform().detect_lines()
    theta = scanner.hough_transform["theta_range"]
    assert theta.max() < 180
    rho = scanner.hough_transform["rho_range"]
    lines = [(int(rho[r]), int(theta[t])) for r, t in scanner.detected_lines["peaks"]]
    # Normalise near-vertical lines across the 0/180 wrap: (rho, 179) == (-rho, -1).
    normal = [(-r, t - 180) if t > 90 else (r, t) for r, t in lines]
    for i, (r1, t1) in enumerate(normal):
        for r2, t2 in normal[i + 1:]:
            assert not (abs(r1 - r2) <= 10 and abs(t1 - t2) <= 10), lines


def test_blank_image_has_no_lines(tmp_path):
    scanner = DocumentScanner(_write(tmp_path, np.zeros((50, 50, 3), dtype=np.uint8)))
    scanner.detect_edges().compute_hough_transform().detect_lines()
    assert scanner.detected_lines["peaks"] == []


def test_hough_plot_centers_match_accumulator_coordinates(tmp_path, monkeypatch):
    """Every plotted bin center matches its theta and rho accumulator coordinates."""
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    img = np.zeros((120, 120, 3), dtype=np.uint8)
    img[:, 60:] = 255
    scanner = DocumentScanner(_write(tmp_path, img))
    scanner.detect_edges().compute_hough_transform()
    monkeypatch.setattr(plt, "show", lambda: None)
    scanner.visualize("hough")
    image = plt.gcf().axes[0].images[0]
    left, right, bottom, top = image.get_extent()
    rows, columns = image.get_array().shape
    assert image.origin == "lower"
    theta_centers = left + (np.arange(columns) + 0.5) * (right - left) / columns
    rho_centers = bottom + (np.arange(rows) + 0.5) * (top - bottom) / rows
    np.testing.assert_allclose(theta_centers, scanner.hough_transform["theta_range"])
    np.testing.assert_allclose(rho_centers, scanner.hough_transform["rho_range"])
    plt.close("all")


def test_lines_visualization_clips_to_image_and_preserves_near_vertical_slope(
    tmp_path, monkeypatch
):
    """Detected lines stay inside the image bounds and keep near-vertical slopes."""
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    width, height = 100, 120
    scanner = DocumentScanner(_write(tmp_path, np.zeros((height, width, 3), dtype=np.uint8)))
    scanner.detect_edges()
    theta_range = np.arange(0, 180, 1)
    rho_range = np.arange(-160, 161, 1)
    peaks = [
        (int(np.searchsorted(rho_range, 50)), 4),    # near-vertical (|sin| <= 0.1)
        (int(np.searchsorted(rho_range, 60)), 15),   # steep diagonal
        (int(np.searchsorted(rho_range, 40)), 90),   # horizontal
        (int(np.searchsorted(rho_range, -30)), 176), # near-vertical wrapping side
    ]
    scanner.detected_lines = {
        "peaks": peaks,
        "theta_range": theta_range,
        "rho_range": rho_range,
    }

    monkeypatch.setattr(plt, "show", lambda: None)
    try:
        scanner.visualize("lines")
        ax = plt.gcf().axes[0]
        assert ax.get_xlim() == (-0.5, width - 0.5)
        assert ax.get_ylim() == (height - 0.5, -0.5)
        assert len(ax.lines) == len(peaks)

        for line, (rho_idx, theta_idx) in zip(ax.lines, peaks):
            xdata = np.asarray(line.get_xdata(), dtype=float)
            ydata = np.asarray(line.get_ydata(), dtype=float)
            assert np.all((xdata >= -0.5 - 1e-9) & (xdata <= width - 0.5 + 1e-9))
            assert np.all((ydata >= -0.5 - 1e-9) & (ydata <= height - 0.5 + 1e-9))

            rho = float(rho_range[rho_idx])
            theta = float(np.deg2rad(theta_range[theta_idx]))
            np.testing.assert_allclose(
                xdata * np.cos(theta) + ydata * np.sin(theta), rho, atol=1e-6
            )
    finally:
        plt.close("all")
@pytest.mark.parametrize(
    ("step", "prerequisite"),
    [
        ("edges", "detect_edges"),
        ("hough", "compute_hough_transform"),
        ("lines", "detect_lines"),
        ("corners", "find_corners"),
        ("rectified", "rectify_image"),
    ],
)
def test_visualization_reports_missing_stage_before_opening_figure(
    tmp_path, step, prerequisite
):
    import matplotlib.pyplot as plt

    image_path = tmp_path / "input.png"
    assert cv2.imwrite(str(image_path), np.zeros((8, 8, 3), dtype=np.uint8))
    scanner = DocumentScanner(str(image_path))
    existing_figures = set(plt.get_fignums())
    try:
        with pytest.raises(ValueError, match=prerequisite):
            scanner.visualize(step)
        assert set(plt.get_fignums()) == existing_figures
    finally:
        for figure in set(plt.get_fignums()) - existing_figures:
            plt.close(figure)


@pytest.mark.parametrize(
    "height,width", [(7, 13), (1, 1), (1, 1025), (1025, 1), (97, 97)]
)
def test_hough_votes_match_scalar_projection(
    tmp_path: Path, height: int, width: int
) -> None:
    """Check corner projections and repeated votes, including single-pixel axes."""
    image_path = tmp_path / "edges.png"
    assert cv2.imwrite(str(image_path), np.zeros((height, width), dtype=np.uint8))
    scanner = DocumentScanner(str(image_path))
    # Shared rows and columns create repeated votes. Obtuse angles give negative rho.
    points = {
        (0, 0), (0, width - 1), (min(1, height - 1), width - 1),
        (height // 2, width // 3), (height - 1, 0), (height - 1, width - 1),
    }
    scanner.edge_image = np.zeros((height, width), dtype=np.uint8)
    for y, x in points:
        scanner.edge_image[y, x] = 255

    scanner.compute_hough_transform()
    result = scanner.hough_transform
    expected = np.zeros_like(result["H"])
    for angle in range(180):
        theta = np.deg2rad(angle)
        for y, x in points:
            rho = int(x * np.cos(theta) + y * np.sin(theta))
            assert -result["rho_max"] <= rho <= result["rho_max"]
            expected[rho + result["rho_max"], angle] += 1

    assert result["H"].dtype == np.uint64
    np.testing.assert_array_equal(result["H"].sum(axis=0), np.full(180, len(points)))
    np.testing.assert_array_equal(result["H"], expected)
