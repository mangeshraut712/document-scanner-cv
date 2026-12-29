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

    def run(output, folder="results"):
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
                str(folder),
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


def test_all_conflicting_flags_are_reported(scan, capsys):
    os.link("page.png", "results/edges.png")
    with pytest.raises(SystemExit):
        scan("results/lines.png")
    message = capsys.readouterr().err
    assert "--input" in message and "--output" in message
    assert not Path("results/lines.png").exists()


def test_unavailable_plot_folder_preserves_scan(scan):
    Path("results").rename("elsewhere")
    Path("results").write_bytes(b"not a directory")
    output = Path("scan.png")
    output.write_bytes(b"previous scan")
    with pytest.raises(SystemExit):
        scan(output)
    assert output.read_bytes() == b"previous scan"


def test_failed_plot_does_not_publish_new_scan(scan, monkeypatch):
    def fail_third_plot(self, step, path):
        if step == "lines":
            raise OSError("plot write failed")

    monkeypatch.setattr("document_scanner.DocumentScanner.visualize", fail_third_plot)
    with pytest.raises(SystemExit):
        scan("scan.png")
    assert not Path("scan.png").exists()


@pytest.mark.parametrize("output", ["missing/scan.png", "scan.unknown", "results"])
def test_invalid_destination_does_not_replace_plots(scan, output):
    plot = Path("results/edges.png")
    plot.write_bytes(b"previous plot")
    with pytest.raises(SystemExit):
        scan(output)
    assert plot.read_bytes() == b"previous plot"


def test_output_symlink_with_missing_target_parent_preserves_plots(scan):
    plot = Path("results/edges.png")
    plot.write_bytes(b"previous plot")
    Path("scan.png").symlink_to("missing/target.png")
    with pytest.raises(SystemExit):
        scan("scan.png")
    assert plot.read_bytes() == b"previous plot"


def test_new_plot_folder_uses_filesystem_case_rules(scan):
    if Path("RESULTS").is_dir():
        scan("plots/scan.png", "Plots")
        assert Path("Plots/scan.png").is_file()
    else:
        with pytest.raises(SystemExit):
            scan("plots/scan.png", "Plots")
        assert not Path("Plots/edges.png").exists()


@pytest.mark.parametrize("alias", ["same", "hardlink", "symlink", "copy"])
def test_scan_only_rejects_output_sharing_the_source_file(
    tmp_path, monkeypatch, capsys, alias
):
    source = tmp_path / "page.png"
    assert cv2.imwrite(str(source), np.zeros((80, 100, 3), dtype=np.uint8))
    original = source.read_bytes()
    output = source
    if alias != "same":
        output = tmp_path / "scan.png"
        if alias == "copy":
            output.write_bytes(original)
        elif alias == "hardlink":
            os.link(source, output)
        else:
            output.symlink_to(source)
    monkeypatch.setattr(
        sys,
        "argv",
        [
            "document_scanner.py",
            "--input",
            str(source),
            "--output",
            str(output),
            "--corners",
            "[[0,0],[99,0],[99,79],[0,79]]",
            "--width",
            "50",
            "--height",
            "40",
        ],
    )
    if alias == "copy":
        run_cli()
        assert source.read_bytes() == original
        assert cv2.imread(str(output)).shape[:2] == (40, 50)
        return

    with pytest.raises(SystemExit) as error:
        run_cli()
    assert error.value.code == 1
    message = capsys.readouterr().err
    assert "--input" in message and "--output" in message
    assert source.read_bytes() == original
