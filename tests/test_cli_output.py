"""The CLI must keep the requested scan separate from diagnostic plots."""

import json
import os
import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src" / "python"))
from document_scanner import run_cli


@pytest.fixture
def scan(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr("document_scanner.plt.show", lambda: None)
    image = np.zeros((80, 100, 3), dtype=np.uint8)
    image[10:70, 10:90] = 255
    assert cv2.imwrite("page.png", image)
    Path("results").mkdir()

    def run(output):
        monkeypatch.setattr(
            sys,
            "argv",
            [
                "document_scanner.py",
                "--input",
                "page.png",
                "--corners",
                "[[0,0],[99,0],[99,79],[0,79]]",
                "--width",
                "100",
                "--height",
                "80",
                "--output",
                str(output),
                "--visualizations",
                "results",
            ],
        )
        run_cli()
        return image

    return run


@pytest.mark.parametrize("step", ["edges", "hough", "lines", "corners", "rectified"])
def test_collision_leaves_existing_file_untouched(scan, capsys, step):
    output = Path("results") / f"{step}.png"
    output.write_bytes(b"previous scan")
    with pytest.raises(SystemExit) as error:
        scan(output.absolute())
    assert error.value.code != 0
    assert output.name in capsys.readouterr().err
    assert output.read_bytes() == b"previous scan"
    assert list(output.parent.iterdir()) == [output]


def test_new_scan_name_cannot_match_a_plot_ignoring_case(scan):
    with pytest.raises(SystemExit):
        scan("results/Rectified.PNG")
    assert not list(Path("results").iterdir())


def test_plot_cannot_overwrite_the_source(scan):
    source = Path("page.png")
    original = source.read_bytes()
    os.link(source, "results/edges.png")
    with pytest.raises(SystemExit):
        scan("scan.png")
    assert source.read_bytes() == original
    assert not Path("scan.png").exists()


def test_existing_alias_cannot_overwrite_scan(scan):
    output = Path("scan.png")
    output.write_bytes(b"previous scan")
    os.link(output, "results/lines.png")
    with pytest.raises(SystemExit):
        scan(output)
    assert output.read_bytes() == b"previous scan"


def test_distinct_output_matches_report_and_pixels(scan, capsys):
    output = Path("results/scan.png")
    original = scan(output)
    report = json.loads(capsys.readouterr().out)
    saved = cv2.imread(str(output))
    assert saved.shape[:2] == (report["height"], report["width"])
    np.testing.assert_array_equal(saved, original)
    assert len(list(output.parent.glob("*.png"))) == 6
