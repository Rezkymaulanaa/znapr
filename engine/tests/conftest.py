"""Fixture bersama. Semua file contoh dibuat saat tes berjalan (tidak ada file biner di repo)."""

from __future__ import annotations

import random
from pathlib import Path

import pymupdf
import pytest
from PIL import Image

from znapr_engine.cli import run


@pytest.fixture
def engine():
    """`engine(op, inputs, **options)` → (event terakhir, semua event)."""

    def call(op: str, inputs: list[Path], output_dir: Path | None = None, **options):
        events: list[dict] = []
        request = {"op": op, "inputs": [str(p) for p in inputs], "options": options}
        if output_dir:
            request["output_dir"] = str(output_dir)
        final = run(request, events.append)
        return final, events

    return call


def make_pdf(path: Path, pages: int = 3, prefix: str = "Halaman") -> Path:
    doc = pymupdf.open()
    for i in range(1, pages + 1):
        page = doc.new_page(width=595, height=842)  # A4
        page.insert_text((72, 100), f"{prefix} {i}", fontsize=24)
    doc.save(path)
    doc.close()
    return path


def make_image(path: Path, size=(400, 200), orientation: int | None = None, noisy: bool = False,
               fmt: str | None = None, quality: int = 95) -> Path:
    w, h = size
    img = Image.new("RGB", size)
    px = img.load()
    rnd = random.Random(42)
    for x in range(w):
        for y in range(h):
            base = (x * 255 // w, y * 255 // h, 128)
            if noisy:
                base = tuple(max(0, min(255, c + rnd.randint(-40, 40))) for c in base)
            px[x, y] = base
    kwargs = {}
    if orientation:
        exif = Image.Exif()
        exif[0x0112] = orientation
        kwargs["exif"] = exif.tobytes()
    fmt = fmt or {".png": "PNG", ".webp": "WEBP"}.get(path.suffix.lower(), "JPEG")
    if fmt in ("JPEG", "WEBP"):
        kwargs["quality"] = quality
    img.save(path, fmt, **kwargs)
    return path


def make_heavy_pdf(path: Path) -> Path:
    """PDF 2 halaman berisi foto resolusi tinggi, cocok untuk uji kompresi."""
    tmp_img = path.with_suffix(".src.png")
    make_image(tmp_img, size=(1600, 2200), noisy=True)
    doc = pymupdf.open()
    for _ in range(2):
        page = doc.new_page(width=595, height=842)
        page.insert_image(page.rect, filename=str(tmp_img))
    doc.save(path, deflate=True)
    doc.close()
    tmp_img.unlink()
    return path


def page_texts(path: Path) -> list[str]:
    with pymupdf.open(path) as doc:
        return [page.get_text().strip() for page in doc]
