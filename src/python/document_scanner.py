"""
Document Scanner - Python Implementation
A Python version of the document scanner using OpenCV and NumPy
Author: Mangesh Raut
Course: CV583 - Computer Vision
"""

import cv2
import numpy as np
from itertools import combinations
from pathlib import Path
from typing import Optional, Tuple
import matplotlib.pyplot as plt
from PIL import Image

LETTER_DPI = 300
LETTER_WIDTH = int(8.5 * LETTER_DPI)
LETTER_HEIGHT = 11 * LETTER_DPI


def _clip_hough_line(
    rho: float, theta: float, width: int, height: int
) -> Optional[Tuple[Tuple[float, float], Tuple[float, float]]]:
    """Return endpoints of x*cos(theta) + y*sin(theta) = rho clipped to image bounds."""
    x_min, x_max = -0.5, width - 0.5
    y_min, y_max = -0.5, height - 0.5
    cos_t = float(np.cos(theta))
    sin_t = float(np.sin(theta))
    eps = 1e-9

    points = []
    if abs(sin_t) > 1e-12:
        for x in (x_min, x_max):
            y = (rho - x * cos_t) / sin_t
            if y_min - eps <= y <= y_max + eps:
                points.append((x, float(np.clip(y, y_min, y_max))))
    if abs(cos_t) > 1e-12:
        for y in (y_min, y_max):
            x = (rho - y * sin_t) / cos_t
            if x_min - eps <= x <= x_max + eps:
                points.append((float(np.clip(x, x_min, x_max)), y))

    if len(points) < 2:
        return None

    best_pair = max(
        (
            (points[i], points[j])
            for i in range(len(points))
            for j in range(i + 1, len(points))
        ),
        key=lambda pair: (pair[0][0] - pair[1][0]) ** 2
        + (pair[0][1] - pair[1][1]) ** 2,
    )
    dx = best_pair[0][0] - best_pair[1][0]
    dy = best_pair[0][1] - best_pair[1][1]
    if dx * dx + dy * dy < 1e-12:
        return None
    return best_pair


def _require_positive_int(value: object, name: str) -> int:
    """Return a positive integer size, or raise a clear ValueError."""
    if isinstance(value, bool) or not isinstance(value, (int, float, np.integer)):
        raise ValueError(f"{name} must be a positive integer, got {value!r}")
    if isinstance(value, float):
        if not value.is_integer():
            raise ValueError(f"{name} must be a positive integer, got {value!r}")
        size = int(value)
    else:
        size = int(value)
    if size < 1:
        raise ValueError(f"{name} must be a positive integer, got {value!r}")
    return size


def _read_page(image_path: str) -> Optional[np.ndarray]:
    """Flatten PNG transparency onto paper before edge detection and warping."""
    # Uploaded scans may have temporary names. Follow the file signature like OpenCV.
    try:
        with open(image_path, "rb") as stream:
            is_png = stream.read(8) == b"\x89PNG\r\n\x1a\n"
    except OSError:
        return None
    if not is_png:
        return cv2.imread(image_path)

    page = cv2.imread(image_path, cv2.IMREAD_UNCHANGED)
    if page is None:
        return None
    from PIL import Image

    # IMREAD_UNCHANGED preserves alpha and bit depth but skips orientation.
    # Transform all channels together so corners use displayed coordinates.
    try:
        with open(image_path, "rb") as stream, Image.open(stream) as source:
            orientation = source.getexif().get(274, 1)
            key = source.info.get("transparency")
            if page.ndim == 2 and source.format == "PNG" and isinstance(key, int):
                # OpenCV drops grayscale tRNS and expands sub-byte samples.
                stream.seek(24)  # IHDR bit depth follows width and height.
                depth = stream.read(1)[0]
                if depth in (1, 2, 4):
                    key = key * 255 // ((1 << depth) - 1)
                page[page == key] = np.iinfo(page.dtype).max
    except Image.DecompressionBombError as error:
        raise ValueError(
            "PNG exceeds the image reader's pixel limit. Use a smaller scan."
        ) from error

    if orientation in (5, 6, 7, 8):
        page = cv2.transpose(page)
    if orientation in (2, 6):
        page = cv2.flip(page, 1)
    elif orientation in (3, 7):
        page = cv2.flip(page, -1)
    elif orientation in (4, 8):
        page = cv2.flip(page, 0)

    if page.ndim == 3 and page.shape[2] == 4:
        # OpenCV expands grayscale + alpha and indexed transparency to BGRA.
        maximum = np.iinfo(page.dtype).max
        alpha = page[:, :, 3:].astype(np.float32) / maximum
        ink = page[:, :, :3].astype(np.float32) / maximum
        return np.rint(255 * (1 - alpha * (1 - ink))).astype(np.uint8)

    if page.dtype == np.uint16:
        page = (page >> 8).astype(np.uint8)
    return cv2.cvtColor(page, cv2.COLOR_GRAY2BGR) if page.ndim == 2 else page


class DocumentScanner:
    """
    A class for detecting and rectifying documents in images.
    Implements edge detection, Hough Transform, and homography-based
    rectification.
    """

    def __init__(self, image_path: str):
        """
        Initialize the scanner with an input image.

        Args:
            image_path: Path to the input image file
        """
        self.input_image = _read_page(image_path)
        if self.input_image is None:
            raise ValueError(f"Could not load image from {image_path}")

        self.gray_image = cv2.cvtColor(self.input_image, cv2.COLOR_BGR2GRAY)
        self.edge_image = None
        self.hough_transform = None
        self.detected_lines = None
        self.corner_points = None
        self.rectified_image = None

        # Parameters
        self.sigma = 1.0
        self.edge_threshold = 290
        self.num_peaks = 6
        self.peak_threshold = 0.5

    def detect_edges(self) -> "DocumentScanner":
        """
        Detect edges using Gaussian smoothing and Sobel operator.

        Returns:
            Self for method chaining
        """
        # Gaussian smoothing
        kernel_size = 2 * int(3 * self.sigma) + 1
        smoothed = cv2.GaussianBlur(
            self.gray_image, (kernel_size, kernel_size), self.sigma
        )

        # Sobel edge detection
        grad_x = cv2.Sobel(smoothed, cv2.CV_64F, 1, 0, ksize=3)
        grad_y = cv2.Sobel(smoothed, cv2.CV_64F, 0, 1, ksize=3)

        # Compute magnitude
        grad_mag = np.sqrt(grad_x**2 + grad_y**2)

        # Threshold
        self.edge_image = (grad_mag > self.edge_threshold).astype(np.uint8) * 255
        self.hough_transform = None
        self.detected_lines = None

        return self

    def compute_hough_transform(self) -> "DocumentScanner":
        """
        Compute Hough Transform for line detection.

        Bin edge projections one angle at a time, skipping out-of-range votes.

        Returns:
            Self for method chaining

        Raises:
            ValueError: If detect_edges() has not been run.
        """
        if self.edge_image is None:
            raise ValueError("Run detect_edges() before compute_hough_transform().")

        # Define parameter ranges
        # Half-open [0, 180): theta=180 is theta=0 with rho negated, so including
        # both would vote every vertical line into two separate peaks.
        theta_range = np.arange(0, 180, 1)
        height, width = self.edge_image.shape
        rho_max = int(np.sqrt(height**2 + width**2))
        rho_range = np.arange(-rho_max, rho_max + 1, 1)

        # Initialize accumulator
        H = np.zeros((len(rho_range), len(theta_range)), dtype=np.uint64)

        # Project one angle at a time to avoid a pixels-by-angles temporary.
        y, x = np.nonzero(self.edge_image > 0)
        for theta_idx, theta in enumerate(np.deg2rad(theta_range)):
            # Match int() truncation toward zero, including negative distances.
            rho = (x * np.cos(theta) + y * np.sin(theta)).astype(np.intp)
            valid = (rho >= -rho_max) & (rho <= rho_max)
            H[:, theta_idx] = np.bincount(
                rho[valid] + rho_max, minlength=len(rho_range)
            )

        self.hough_transform = {
            "H": H,
            "theta_range": theta_range,
            "rho_range": rho_range,
            "rho_max": rho_max,
        }
        self.detected_lines = None

        return self

    def detect_lines(self) -> "DocumentScanner":
        """
        Detect lines from Hough Transform peaks.

        Returns:
            Self for method chaining

        Raises:
            ValueError: If compute_hough_transform() has not been run.
        """
        if self.hough_transform is None:
            raise ValueError("Run compute_hough_transform() before detect_lines().")

        H = self.hough_transform["H"].copy()
        theta_range = self.hough_transform["theta_range"]
        rho_range = self.hough_transform["rho_range"]

        # Find peaks
        peaks = []
        thresh = self.peak_threshold * np.max(H)

        for _ in range(self.num_peaks):
            max_val = np.max(H)
            # An empty accumulator (no edge pixels) has no lines, not num_peaks zero bins.
            if max_val == 0 or max_val < thresh:
                break

            max_idx = np.argmax(H)
            rho_idx, theta_idx = np.unravel_index(max_idx, H.shape)
            peaks.append((rho_idx, theta_idx))

            # Suppress neighboring bins
            rho_start = max(0, rho_idx - 10)
            rho_end = min(H.shape[0], rho_idx + 11)
            theta_start = max(0, theta_idx - 10)
            theta_end = min(H.shape[1], theta_idx + 11)
            H[rho_start:rho_end, theta_start:theta_end] = 0

            # theta wraps at 180 with rho negated: a line at theta=1 is the
            # same as theta=179 with -rho. Suppress the mirrored bins too.
            n_theta = H.shape[1]
            m_rho = H.shape[0] - 1 - rho_idx
            m_start = max(0, m_rho - 10)
            m_end = min(H.shape[0], m_rho + 11)
            if theta_idx - 10 < 0:
                H[m_start:m_end, n_theta + theta_idx - 10 :] = 0
            if theta_idx + 11 > n_theta:
                H[m_start:m_end, : theta_idx + 11 - n_theta] = 0

        self.detected_lines = {
            "peaks": peaks,
            "theta_range": theta_range,
            "rho_range": rho_range,
        }

        return self

    def find_corners(
        self, manual_corners: Optional[np.ndarray] = None
    ) -> "DocumentScanner":
        """
        Find corner points (manual or automatic).

        Args:
            manual_corners: Optional array of shape (4, 2) with four distinct,
                          finite corner coordinates, no three collinear

        Returns:
            Self for method chaining
        """
        if manual_corners is not None:
            corners = np.array(manual_corners, dtype=np.float32)
            if (
                corners.shape != (4, 2)
                or not np.isfinite(corners).all()
                or np.unique(corners, axis=0).shape[0] != 4
            ):
                raise ValueError(
                    "Manual corners must be four distinct, finite (x, y) points."
                )
            # Three collinear source points cannot map to rectangle corners.
            # Corners are stored as float32, so each coordinate can be off by up to half an
            # ulp, which grows with its absolute value. Scale the tolerance by the largest
            # coordinate so a collinear triple is still caught far from the origin.
            precision = 4 * np.finfo(corners.dtype).eps
            for a, b, c in combinations(corners.astype(np.float64), 3):
                ab = b - a
                ac = c - a
                cross = ab[0] * ac[1] - ab[1] * ac[0]
                magnitude = max(np.abs(a).max(), np.abs(b).max(), np.abs(c).max(), 1.0)
                tolerance = (
                    precision * magnitude * (np.linalg.norm(ab) + np.linalg.norm(ac))
                )
                if abs(cross) <= tolerance:
                    raise ValueError(
                        "Manual corners must not contain three collinear points."
                    )
            if not cv2.isContourConvex(corners):
                raise ValueError("Select corners in order around the document.")
            # Pixel boundaries extend half a pixel beyond the outer centers.
            # Check the intersection area with the frame. A clipped page can
            # cross it with all corners outside or miss it despite overlapping bounds.
            height, width = self.gray_image.shape
            frame = (
                np.array(
                    [[0, 0], [width, 0], [width, height], [0, height]], dtype=np.float32
                )
                - 0.5
            )
            area, _ = cv2.intersectConvexConvex(corners, frame)
            if area <= 0:
                raise ValueError("Manual corners must overlap the input image.")
            if not np.array_equal(self.corner_points, corners):
                self.rectified_image = None
            self.corner_points = corners
        else:
            raise NotImplementedError("Automatic corner detection not yet implemented")

        return self

    def rectify_image(
        self, output_width: int = None, output_height: int = None
    ) -> "DocumentScanner":
        """
        Rectify the document using homography.

        Args:
            output_width: Width of output image (default: 8.5" at 300 DPI)
            output_height: Height of output image (default: 11" at 300 DPI)

        Returns:
            Self for method chaining
        """
        if output_width is None:
            output_width = LETTER_WIDTH
        if output_height is None:
            output_height = LETTER_HEIGHT

        output_width = _require_positive_int(output_width, "output_width")
        output_height = _require_positive_int(output_height, "output_height")

        # Corner coordinates are pixel centers, not the outer image bounds.
        # Keep the transform non-degenerate for one-pixel-wide/high output.
        right = max(1, output_width - 1)
        bottom = max(1, output_height - 1)
        corners_rect = np.array(
            [
                [0, 0],
                [right, 0],
                [right, bottom],
                [0, bottom],
            ],
            dtype=np.float32,
        )

        if self.corner_points is None:
            raise ValueError("Select corners before rectification")
        # Compute homography
        H = cv2.getPerspectiveTransform(self.corner_points, corners_rect)

        # Warp image
        self.rectified_image = cv2.warpPerspective(
            self.input_image, H, (output_width, output_height)
        )

        return self

    def visualize(self, step: str, save_path: Optional[str] = None):
        """
        Visualize results at different processing steps.

        Args:
            step: Which step to visualize ('edges', 'hough', 'lines',
                  'corners', 'rectified')
            save_path: Optional path to save the visualization

        Raises:
            ValueError: If the step is unknown or its result is unavailable.
        """
        prerequisites = {
            "edges": (self.edge_image, "detect_edges"),
            "hough": (self.hough_transform, "compute_hough_transform"),
            "lines": (self.detected_lines, "detect_lines"),
            "corners": (self.corner_points, "find_corners"),
            "rectified": (self.rectified_image, "rectify_image"),
        }
        if step not in prerequisites:
            raise ValueError(f"Unknown visualization step: {step}")
        result, prerequisite = prerequisites[step]
        if result is None:
            raise ValueError(f"Run {prerequisite}() before visualizing {step}.")

        if step == "edges":
            fig, axes = plt.subplots(1, 2, figsize=(12, 6))
            axes[0].imshow(cv2.cvtColor(self.input_image, cv2.COLOR_BGR2RGB))
            axes[0].set_title("Original Image")
            axes[0].axis("off")
            axes[1].imshow(self.edge_image, cmap="gray")
            axes[1].set_title("Edge Detection")
            axes[1].axis("off")

        elif step == "hough":
            fig, ax = plt.subplots(figsize=(10, 8))
            theta = self.hough_transform["theta_range"]
            rho = self.hough_transform["rho_range"]
            im = ax.imshow(
                self.hough_transform["H"],
                # The accumulator uses unit-spaced bins; extent describes their outer edges.
                extent=[
                    theta[0] - 0.5,
                    theta[-1] + 0.5,
                    rho[0] - 0.5,
                    rho[-1] + 0.5,
                ],
                aspect="auto",
                cmap="hot",
                origin="lower",
            )
            ax.set_xlabel("Theta (degrees)")
            ax.set_ylabel("Rho (pixels)")
            ax.set_title("Hough Transform")
            plt.colorbar(im, ax=ax)

        elif step == "lines":
            fig, ax = plt.subplots(figsize=(10, 8))
            ax.imshow(self.edge_image, cmap="gray")
            self._draw_detected_lines(ax)
            ax.set_title("Detected Lines")
            ax.axis("off")

        elif step == "corners":
            fig, ax = plt.subplots(figsize=(10, 8))
            ax.imshow(cv2.cvtColor(self.input_image, cv2.COLOR_BGR2RGB))

            # Draw corners
            ax.plot(
                self.corner_points[:, 0],
                self.corner_points[:, 1],
                "ro",
                markersize=10,
                linewidth=2,
            )

            # Draw lines between corners
            for i in range(4):
                next_i = (i + 1) % 4
                ax.plot(
                    [self.corner_points[i, 0], self.corner_points[next_i, 0]],
                    [self.corner_points[i, 1], self.corner_points[next_i, 1]],
                    "r-",
                    linewidth=2,
                )

            ax.set_title("Detected Corners")
            ax.axis("off")

        elif step == "rectified":
            fig, axes = plt.subplots(1, 2, figsize=(12, 6))
            axes[0].imshow(cv2.cvtColor(self.input_image, cv2.COLOR_BGR2RGB))
            axes[0].set_title("Original Image")
            axes[0].axis("off")
            axes[1].imshow(cv2.cvtColor(self.rectified_image, cv2.COLOR_BGR2RGB))
            axes[1].set_title("Rectified Image")
            axes[1].axis("off")

        plt.tight_layout()

        if save_path:
            plt.savefig(save_path, dpi=150, bbox_inches="tight")

        plt.show()

    def _draw_detected_lines(self, ax):
        """Helper function to draw detected lines on an axis."""
        peaks = self.detected_lines["peaks"]
        theta_range = self.detected_lines["theta_range"]
        rho_range = self.detected_lines["rho_range"]

        height, width = self.gray_image.shape

        for rho_idx, theta_idx in peaks:
            rho = float(rho_range[rho_idx])
            theta = float(np.deg2rad(theta_range[theta_idx]))
            segment = _clip_hough_line(rho, theta, width, height)
            if segment is not None:
                (x1, y1), (x2, y2) = segment
                ax.plot([x1, x2], [y1, y2], "r-", linewidth=2)

        ax.set_xlim(-0.5, width - 0.5)
        ax.set_ylim(height - 0.5, -0.5)

    def save_rectified(self, output_path: str):
        """
        Save the rectified image to a file.

        Args:
            output_path: Path where to save the image

        Raises:
            ValueError: If the image has not been rectified.
            OSError: If the image could not be written, including unsupported formats.
        """
        if self.rectified_image is None:
            raise ValueError("No rectified image to save. Run rectify_image() first.")

        try:
            suffix = Path(output_path).suffix.lower()
            letter = self.rectified_image.shape[:2] == (LETTER_HEIGHT, LETTER_WIDTH)
            if letter and suffix in {".png", ".jpg", ".jpeg", ".tif", ".tiff"}:
                # OpenCV does not consistently write physical density across codecs.
                options = {}
                if suffix in {".jpg", ".jpeg"}:
                    options["quality"] = 95  # Match OpenCV's default JPEG quality.
                elif suffix in {".tif", ".tiff"}:
                    options["compression"] = "tiff_lzw"
                rgb = cv2.cvtColor(self.rectified_image, cv2.COLOR_BGR2RGB)
                Image.fromarray(rgb).save(
                    output_path, dpi=(LETTER_DPI, LETTER_DPI), **options
                )
                return
            written = cv2.imwrite(output_path, self.rectified_image)
        except (cv2.error, OSError, ValueError) as error:
            raise OSError(
                f"Could not write rectified image to {output_path!r}"
            ) from error
        if not written:
            raise OSError(f"Could not write rectified image to {output_path!r}")


def run_example():
    # Example usage
    print("Document Scanner - Python Implementation")
    print("=" * 50)

    # Initialize scanner
    scanner = DocumentScanner("../../examples/input1.png")

    # Process image
    scanner.detect_edges()
    scanner.compute_hough_transform()
    scanner.detect_lines()

    # Manual corners for image 1
    corners = np.array([[140, 81], [410, 93], [400, 473], [24, 411]], dtype=np.float32)
    scanner.find_corners(corners)

    # Rectify
    scanner.rectify_image()

    # A fresh checkout does not contain the generated output directories.
    for folder in ("edges", "hough", "lines", "rectified"):
        Path("../../outputs", folder).mkdir(parents=True, exist_ok=True)

    # Visualize results
    scanner.visualize("edges", "../../outputs/edges/edges_python.png")
    scanner.visualize("hough", "../../outputs/hough/hough_python.png")
    scanner.visualize("lines", "../../outputs/lines/lines_python.png")
    scanner.visualize("corners", "../../outputs/lines/corners_python.png")
    scanner.visualize("rectified", "../../outputs/rectified/rectified_python.png")

    # Save final output
    scanner.save_rectified("../../outputs/rectified/final_output_python.png")

    print("\nProcessing complete!")


def _conflicts_with_plot(path: Path, plot: Path) -> bool:
    """Check aliases of existing files and reserved names for new scans."""
    if path.exists() and plot.exists() and path.samefile(plot):
        return True
    path, plot = path.resolve(), plot.resolve()
    if path.name.casefold() != plot.name.casefold():
        return False
    return path.parent == plot.parent or (
        path.parent.exists()
        and plot.parent.exists()
        and path.parent.samefile(plot.parent)
    )


def run_cli():
    import argparse
    import json

    def select_clockwise_corners(scanner, points):
        scanner.find_corners(points)
        # Image coordinates increase downward, so clockwise area is positive.
        if cv2.contourArea(scanner.corner_points, oriented=True) < 0:
            raise ValueError("Select corners clockwise from the document's top left.")
        return scanner

    parser = argparse.ArgumentParser(
        description="Rectify a document with manual corners"
    )
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument(
        "--corners",
        required=True,
        help="Four JSON [x,y] points clockwise from the document's top left",
    )
    parser.add_argument("--width", type=int, default=LETTER_WIDTH)
    parser.add_argument("--height", type=int, default=LETTER_HEIGHT)
    parser.add_argument(
        "--visualizations", help="Optional directory for all five processing plots"
    )
    args = parser.parse_args()
    try:
        output = Path(args.output)
        if output.exists() and output.samefile(args.input):
            raise ValueError("--input and --output must refer to different files")
        plots = {}
        if args.visualizations:
            folder = Path(args.visualizations)
            plot_dir = folder.resolve()
            if output.resolve() in (plot_dir, *plot_dir.parents):
                raise ValueError("--output must be separate from the plot directory")
            # Let the filesystem decide whether differently cased paths alias
            # the directory being created. Follow a final output symlink too.
            folder.mkdir(parents=True, exist_ok=True)
            target = output.resolve()
            if target.is_dir() or not target.parent.is_dir():
                raise ValueError(f"Invalid scan destination: {output}")
            if not cv2.haveImageWriter(args.output):
                raise ValueError(f"Unsupported scan format: {args.output}")

            conflicts = []
            paths = {"--input": Path(args.input), "--output": output}
            for step in ("edges", "hough", "lines", "corners", "rectified"):
                plot = folder / f"{step}.png"
                for flag, path in paths.items():
                    if _conflicts_with_plot(path, plot):
                        conflicts.append(f"{flag} conflicts with visualization {plot}")
                plots[step] = plot
            if conflicts:
                raise ValueError("; ".join(conflicts))
        scanner = DocumentScanner(args.input)
        scanner.detect_edges().compute_hough_transform().detect_lines()
        select_clockwise_corners(scanner, json.loads(args.corners)).rectify_image(
            args.width, args.height
        )
        if plots:
            for step, plot in plots.items():
                try:
                    scanner.visualize(step, str(plot))
                finally:
                    plt.close("all")
        scanner.save_rectified(args.output)
        print(
            json.dumps(
                {
                    "output": args.output,
                    "width": args.width,
                    "height": args.height,
                    "edges": int(np.count_nonzero(scanner.edge_image)),
                    "lines": len(scanner.detected_lines["peaks"]),
                }
            )
        )
    except (ValueError, TypeError, OSError, cv2.error) as error:
        parser.exit(1, f"Scanning failed: {error}\n")


if __name__ == "__main__":
    import sys

    if len(sys.argv) == 1:
        run_example()
    else:
        run_cli()
