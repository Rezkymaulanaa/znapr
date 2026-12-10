"""ADV-04/05: watermark teks dan nomor halaman (PyMuPDF)."""

from __future__ import annotations

import math
import re
from pathlib import Path

import pymupdf

from ..errors import invalid_option
from ..job import Job
from ..naming import suffix_for
from ..pdfio import open_pymupdf, save_pymupdf

FONT = "helv"
_HEX = re.compile(r"^#?([0-9a-fA-F]{6})$")


def _color(value, default: str) -> tuple[float, float, float]:
    m = _HEX.match(str(value or default))
    if not m:
        raise invalid_option("Warna harus kode hex, misalnya #C42B1C.")
    h = m.group(1)
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))  # type: ignore[return-value]


def _place(page: pymupdf.Page, point: pymupdf.Point, text: str, size: float, color, opacity: float,
           angle: float = 0) -> None:
    """Tulis teks di `point` (koordinat tampilan), tetap tegak walau halaman diputar (/Rotate)."""
    p = point * page.derotation_matrix
    rotate = page.rotation
    morph = None
    if angle:
        morph = (p, pymupdf.Matrix(angle))  # +sudut = miring kiri-bawah ke kanan-atas
    page.insert_text(
        p, text, fontname=FONT, fontsize=size, color=color, fill_opacity=opacity,
        rotate=rotate, morph=morph, overlay=True,
    )


def watermark_pdf(job: Job) -> None:
    opts = job.options
    text = opts.get("text")
    if not isinstance(text, str) or not text.strip():
        raise invalid_option("Isi teks watermark.")
    opacity = opts.get("opacity", 0.3)
    if not isinstance(opacity, (int, float)) or not 0.1 <= opacity <= 0.6:
        raise invalid_option("Transparansi harus antara 10% dan 60%.")
    position = opts.get("position", "diagonal")
    if position not in ("diagonal", "center", "bottom_right"):
        raise invalid_option("Posisi harus tengah miring, tengah datar, atau pojok kanan bawah.")
    color = _color(opts.get("color"), "#808080")
    size_opt = opts.get("size")
    password = opts.get("password")
    suffix = suffix_for(job.op, opts)

    def one(src: Path, progress) -> None:
        doc = open_pymupdf(src, password)
        try:
            for i, page in enumerate(doc):
                progress(i / doc.page_count * 90, f"Halaman {i + 1}/{doc.page_count}")
                r = page.rect
                if position == "bottom_right":
                    size = size_opt or max(10, min(r.width, r.height) / 30)
                    width = pymupdf.get_text_length(text, fontname=FONT, fontsize=size)
                    margin = 24
                    _place(page, pymupdf.Point(r.x1 - margin - width, r.y1 - margin), text, size, color, opacity)
                    continue
                angle = 45 if position == "diagonal" else 0
                # Ukuran otomatis: teks mengisi ±60% diagonal/lebar halaman.
                span = (r.width**2 + r.height**2) ** 0.5 if angle else r.width
                size = size_opt or min(200, span * 0.6 / max(pymupdf.get_text_length(text, FONT, 1), 1))
                width = pymupdf.get_text_length(text, fontname=FONT, fontsize=size)
                # Titik awal baseline agar pusat teks jatuh di tengah halaman setelah diputar.
                rad = math.radians(angle)
                cx, cy = r.x0 + r.width / 2, r.y0 + r.height / 2
                dx, dy = width / 2, -size * 0.35
                start = pymupdf.Point(
                    cx - (dx * math.cos(rad) + dy * math.sin(rad)),
                    cy + (dx * math.sin(rad) - dy * math.cos(rad)),
                )
                _place(page, start, text, size, color, opacity, angle)
            tmp = job.temp(f"{src.stem}{suffix}.pdf")
            save_pymupdf(doc, tmp)
            count = doc.page_count
        finally:
            doc.close()
        job.deliver(tmp, job.out_dir_for(src) / tmp.name)
        job.add_stats(pages=count)
        progress(100, "Selesai")

    job.each(one)


FORMATS = {
    "n": "{n}",
    "page_n": "Halaman {n}",
    "n_of_total": "{n} dari {total}",
}


def page_numbers(job: Job) -> None:
    opts = job.options
    position = opts.get("position", "bottom_center")
    if position not in ("bottom_center", "bottom_right", "top_right"):
        raise invalid_option("Posisi harus bawah tengah, bawah kanan, atau atas kanan.")
    fmt = FORMATS.get(opts.get("format", "n"))
    if fmt is None:
        raise invalid_option("Format nomor tidak dikenal.")
    start_page = opts.get("start_page", 1)
    start_number = opts.get("start_number", 1)
    if not isinstance(start_page, int) or start_page < 1:
        raise invalid_option("Halaman mulai harus angka 1 atau lebih.")
    if not isinstance(start_number, int) or start_number < 0:
        raise invalid_option("Angka awal harus angka 0 atau lebih.")
    size = opts.get("size", 11)
    color = _color(opts.get("color"), "#000000")
    password = opts.get("password")
    suffix = suffix_for(job.op, opts)

    def one(src: Path, progress) -> None:
        doc = open_pymupdf(src, password)
        try:
            if start_page > doc.page_count:
                raise invalid_option(f"PDF ini hanya punya {doc.page_count} halaman.")
            numbered = doc.page_count - start_page + 1
            total = start_number + numbered - 1
            for idx in range(start_page - 1, doc.page_count):
                page = doc[idx]
                n = start_number + idx - (start_page - 1)
                progress(idx / doc.page_count * 90, f"Halaman {idx + 1}/{doc.page_count}")
                label = fmt.format(n=n, total=total)
                r = page.rect
                width = pymupdf.get_text_length(label, fontname=FONT, fontsize=size)
                margin = 28
                if position == "bottom_center":
                    pt = pymupdf.Point(r.x0 + (r.width - width) / 2, r.y1 - margin)
                elif position == "bottom_right":
                    pt = pymupdf.Point(r.x1 - margin - width, r.y1 - margin)
                else:
                    pt = pymupdf.Point(r.x1 - margin - width, r.y0 + margin + size)
                _place(page, pt, label, size, color, 1)
            tmp = job.temp(f"{src.stem}{suffix}.pdf")
            save_pymupdf(doc, tmp)
        finally:
            doc.close()
        job.deliver(tmp, job.out_dir_for(src) / tmp.name)
        job.add_stats(pages=numbered)
        progress(100, "Selesai")

    job.each(one)
