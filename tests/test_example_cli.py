"""Exercise the documented Python example on a clean directory layout."""

import os
import shutil
import subprocess
import sys
from pathlib import Path

import cv2


def test_example_creates_its_output_directories(tmp_path: Path) -> None:
    """A fresh checkout has no generated outputs directory."""
    root = Path(__file__).resolve().parents[1]
    python_dir = tmp_path / "src" / "python"
    python_dir.mkdir(parents=True)
    shutil.copy2(root / "src" / "python" / "document_scanner.py", python_dir)
    examples_dir = tmp_path / "examples"
    examples_dir.mkdir()
    shutil.copy2(root / "examples" / "input1.png", examples_dir)

    result = subprocess.run(
        [sys.executable, "document_scanner.py"],
        cwd=python_dir,
        env={
            **os.environ,
            "MPLBACKEND": "Agg",
            "MPLCONFIGDIR": str(tmp_path / "mpl"),
            "XDG_CACHE_HOME": str(tmp_path / "cache"),
        },
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert result.returncode == 0, result.stderr
    for relative in (
        "edges/edges_python.png",
        "hough/hough_python.png",
        "lines/lines_python.png",
        "lines/corners_python.png",
        "rectified/rectified_python.png",
        "rectified/final_output_python.png",
    ):
        image = cv2.imread(str(tmp_path / "outputs" / relative))
        assert image is not None, relative
