"""Transparent PNGs must remain readable throughout Python scanning."""

import sys
from pathlib import Path

import cv2
import numpy as np
import pytest
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src" / "python"))

from document_scanner import DocumentScanner


@pytest.mark.parametrize("mode", ["LA", "RGBA", "P"])
@pytest.mark.parametrize("name", ["page.PNG", "upload", "scan.tmp"])
def test_transparent_page_matches_white_paper(tmp_path, mode, name):
    page = Image.new(mode, (80, 100))
    if mode == "P":
        page.putpalette([0, 0, 0] * 256)
        page.info["transparency"] = bytes([0, 128, 255])
    for i, alpha in enumerate((0, 128, 255)):
        pixel = {"P": i, "LA": (0, alpha), "RGBA": (0, 0, 0, alpha)}[mode]
        page.paste(pixel, (0, i * 30, 80, (i + 1) * 30))
    source = tmp_path / name
    page.save(source, format="PNG")
    scanner = DocumentScanner(str(source))
    expected = np.full((100, 80), 255, np.uint8)
    expected[30:60] = 127
    expected[60:90] = 0
    np.testing.assert_array_equal(scanner.gray_image, expected)
    scanner.find_corners([[0, 0], [79, 0], [79, 99], [0, 99]]).rectify_image(80, 100)
    output = tmp_path / "scan.png"
    scanner.save_rectified(str(output))
    np.testing.assert_array_equal(
        cv2.imread(str(output), cv2.IMREAD_GRAYSCALE), expected
    )


@pytest.mark.parametrize("dtype", [np.uint8, np.uint16])
def test_color_order_and_alpha_depth(tmp_path, dtype):
    page = np.zeros((16, 16, 4), dtype)
    page[:, :, 2] = np.iinfo(dtype).max
    page[:, :, 3] = np.iinfo(dtype).max // 2 + 1
    source = tmp_path / "red.png"
    assert cv2.imwrite(str(source), page)
    actual = DocumentScanner(str(source)).input_image
    assert actual.dtype == np.uint8
    assert tuple(actual[0, 0]) == (127, 127, 255)


@pytest.mark.parametrize("mode,key", [("1", 0), ("L", 32), ("RGB", (32, 32, 32))])
def test_transparent_color_key_becomes_paper(tmp_path, mode, key):
    source = tmp_path / "key.png"
    page = Image.new(mode, (32, 24), key)
    page.paste(1 if mode == "1" else 0, (16, 0, 32, 24))
    page.save(source, transparency=key)
    scanner = DocumentScanner(str(source))
    assert np.all(scanner.input_image[:, :16] == 255)
    assert np.all(scanner.input_image[:, 16:] == (255 if mode == "1" else 0))


@pytest.mark.parametrize("orientation", range(1, 9))
@pytest.mark.parametrize("mode", ["RGB", "RGBA", "L", "LA"])
def test_png_display_orientation(tmp_path, orientation, mode):
    from PIL import ImageOps

    page = Image.new("RGBA", (36, 24), (0, 0, 0, 0))
    page.paste((0, 0, 0, 128), (2, 3, 15, 12))
    page.paste((210, 90, 40, 255), (23, 14, 34, 20))
    source = tmp_path / "oriented.png"
    exif = Image.Exif()
    exif[274] = orientation
    page.convert(mode).save(source, exif=exif)
    with Image.open(source) as stored:
        displayed = ImageOps.exif_transpose(stored).convert("RGBA")
    paper = Image.new("RGB", displayed.size, "white")
    paper.paste(displayed, mask=displayed.getchannel("A"))
    np.testing.assert_array_equal(
        DocumentScanner(str(source)).input_image, np.asarray(paper)[:, :, ::-1]
    )


def test_png_reader_reports_image_size_limit(tmp_path, monkeypatch):
    source = tmp_path / "page.png"
    Image.new("RGB", (16, 16), "white").save(source)

    def reject_size(*args, **kwargs):
        raise Image.DecompressionBombError("Image size exceeds limit")

    monkeypatch.setattr(Image, "open", reject_size)
    with pytest.raises(ValueError, match="PNG exceeds.*smaller"):
        DocumentScanner(str(source))


def test_jpeg_with_png_suffix_keeps_opencv_decoding(tmp_path):
    source = tmp_path / "page.png"
    Image.new("RGB", (32, 24), (15, 75, 150)).save(source, format="JPEG")
    scanner = DocumentScanner(str(source))
    np.testing.assert_array_equal(scanner.input_image, cv2.imread(str(source)))
