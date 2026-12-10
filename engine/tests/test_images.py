from pathlib import Path

import pymupdf
from PIL import Image

from conftest import make_image, make_pdf


def test_images_to_pdf_a4_with_orientation(tmp_path, engine):
    photos = [make_image(tmp_path / f"foto{i}.jpg") for i in range(1, 4)]  # lanskap 400x200
    # Disimpan 400x200 tapi EXIF orientasi 6 = tampil potret 200x400.
    photos.append(make_image(tmp_path / "foto4.jpg", orientation=6))
    photos.append(make_image(tmp_path / "foto5.png", size=(200, 300)))
    final, _ = engine("images_to_pdf", photos, page_size="a4")
    assert final["type"] == "result", final
    out = Path(final["outputs"][0])
    assert out.name == "foto1.pdf"
    with pymupdf.open(out) as doc:
        assert doc.page_count == 5
        shapes = [(round(p.rect.width), round(p.rect.height)) for p in doc]
    a4_land, a4_port = (842, 595), (595, 842)
    assert shapes == [a4_land, a4_land, a4_land, a4_port, a4_port]


def test_images_to_pdf_fit_size(tmp_path, engine):
    img = make_image(tmp_path / "a.webp", size=(300, 150))
    final, _ = engine("images_to_pdf", [img], page_size="fit")
    with pymupdf.open(final["outputs"][0]) as doc:
        r = doc[0].rect
    assert round(r.width / r.height, 2) == 2.0


def test_pdf_to_images_150dpi(tmp_path, engine):
    src = make_pdf(tmp_path / "brosur.pdf", pages=3)
    final, _ = engine("pdf_to_images", [src], dpi=150)
    assert final["type"] == "result", final
    folder = Path(final["outputs"][0])
    assert folder.name == "brosur_images"
    names = sorted(p.name for p in folder.iterdir())
    assert names == ["brosur_hal-01.jpg", "brosur_hal-02.jpg", "brosur_hal-03.jpg"]
    with Image.open(folder / names[0]) as img:
        assert img.size == (1240, 1755)  # A4 595x842 pt @ 150 DPI (dibulatkan ke atas)


def test_pdf_to_images_rejects_bad_dpi(tmp_path, engine):
    final, _ = engine("pdf_to_images", [make_pdf(tmp_path / "a.pdf")], dpi=96)
    assert final["code"] == "INVALID_OPTION"


def test_compress_image_smaller_same_ratio(tmp_path, engine):
    src = make_image(tmp_path / "produk.jpg", size=(800, 600), noisy=True, quality=98)
    final, _ = engine("compress_image", [src], quality="low")
    assert final["type"] == "result", final
    out = Path(final["outputs"][0])
    assert out.name == "produk_compressed.jpg"
    assert out.stat().st_size < src.stat().st_size
    with Image.open(out) as img:
        assert img.size == (800, 600)


def test_compress_png(tmp_path, engine):
    src = make_image(tmp_path / "logo.png", size=(300, 300), noisy=True)
    final, _ = engine("compress_image", [src], quality="medium")
    out = Path(final["outputs"][0])
    assert out.suffix == ".png"
    assert out.stat().st_size <= src.stat().st_size


def test_resize_keeps_ratio_and_names_by_width(tmp_path, engine):
    src = make_image(tmp_path / "foto.jpg", size=(400, 200))
    final, _ = engine("resize_image", [src], width=100, format="webp")
    out = Path(final["outputs"][0])
    assert out.name == "foto_100px.webp"
    with Image.open(out) as img:
        assert img.size == (100, 50)
        assert img.format == "WEBP"


def test_resize_applies_exif_orientation(tmp_path, engine):
    src = make_image(tmp_path / "hp.jpg", size=(400, 200), orientation=6)
    final, _ = engine("resize_image", [src], percent=50)
    with Image.open(final["outputs"][0]) as img:
        assert img.size == (100, 200)  # tampil potret


def test_resize_requires_size(tmp_path, engine):
    final, _ = engine("resize_image", [make_image(tmp_path / "a.png")])
    assert final["code"] == "INVALID_OPTION"


def test_unreadable_image(tmp_path, engine):
    bad = tmp_path / "rusak.jpg"
    bad.write_bytes(b"bukan gambar")
    final, _ = engine("compress_image", [bad])
    assert final["code"] == "FILE_UNREADABLE"
