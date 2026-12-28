"""The command line takes clockwise corners starting at the document's top left."""

import json
import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src" / "python"))

from document_scanner import run_cli


def test_rotated_page_and_reversed_winding(tmp_path, monkeypatch, capsys):
    sheet = np.full((80, 80), 255, dtype=np.uint8)
    cv2.putText(sheet, "F", (8, 52), cv2.FONT_HERSHEY_SIMPLEX, 1.5, 0, 3)
    source = tmp_path / "photo.png"
    output = tmp_path / "scan.png"
    assert cv2.imwrite(str(source), np.rot90(sheet))
    points = [[0, 79], [0, 0], [79, 0], [79, 79]]

    def scan(corners):
        args = ["scanner", "--input", str(source), "--output", str(output)]
        args += ["--width", "80", "--height", "80", "--corners", json.dumps(corners)]
        monkeypatch.setattr(sys, "argv", args)
        run_cli()

    scan(points)
    np.testing.assert_array_equal(cv2.imread(str(output), cv2.IMREAD_GRAYSCALE), sheet)
    original = output.read_bytes()
    with pytest.raises(SystemExit) as error:
        scan([points[0], *points[:0:-1]])
    assert error.value.code == 1
    assert "clockwise" in capsys.readouterr().err
    assert output.read_bytes() == original
