"""Operasi bantu untuk kartu input (M3). Cepat, tidak menulis file ke folder pengguna.

- inspect    : jenis file, jumlah halaman, status terkunci, dan cek password.
- thumbnails : gambar kecil (data URL) untuk daftar urutan merge/gabung.
- page_thumbnails : thumbnail tiap halaman satu PDF (bertahap) untuk memilih halaman.
- preview    : pratinjau halaman dengan watermark / nomor halaman.
"""

from __future__ import annotations

import base64
import io
from pathlib import Path

import pikepdf
import pymupdf
from PIL import Image, ImageOps, UnidentifiedImageError

from ..errors import EngineError, invalid_option
from ..job import Job
from ..pdfio import open_pymupdf
from .convert import IMAGE_EXT, OFFICE_EXT
from .stamp import parse_numbers, parse_watermark, stamp_number, stamp_watermark


def _kind(path: Path) -> str:
    ext = path.suffix.lower()
    if ext == ".pdf":
        return "pdf"
    if ext in OFFICE_EXT:
        return "office"
    if ext in IMAGE_EXT:
        return "image"
    return "unsupported"


def _password_for(job: Job, path: Path) -> str | None:
    return (job.options.get("passwords") or {}).get(str(path)) or job.options.get("password")


def inspect(job: Job) -> None:
    """Untuk tiap file: {path, kind, pages?, encrypted, password_ok?, readable}."""
    files = []
    for path in job.inputs:
        info: dict = {"path": str(path), "kind": _kind(path), "encrypted": False, "readable": True}
        if info["kind"] == "pdf":
            password = _password_for(job, path)
            try:
                with pikepdf.open(path) as pdf:
                    info["pages"] = len(pdf.pages)
                    info["encrypted"] = pdf.is_encrypted  # bisa terenkripsi tanpa password buka
            except pikepdf.PasswordError:
                info["encrypted"] = True
                info["password_ok"] = False
                if password:
                    try:
                        with pikepdf.open(path, password=password) as pdf:
                            info["pages"] = len(pdf.pages)
                            info["password_ok"] = True
                    except pikepdf.PasswordError:
                        pass
                    except pikepdf.PdfError:
                        info["readable"] = False
            except (pikepdf.PdfError, OSError):
                info["readable"] = False
        files.append(info)
    job.extra["files"] = files


def _data_url(img: Image.Image) -> str:
    buf = io.BytesIO()
    img.convert("RGB").save(buf, "JPEG", quality=80)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def _png_data_url(pix: pymupdf.Pixmap) -> str:
    return "data:image/png;base64," + base64.b64encode(pix.tobytes("png")).decode("ascii")


def thumbnails(job: Job) -> None:
    """Thumbnail halaman pertama PDF / gambar, sisi terpanjang `size` px (default 96)."""
    size = job.options.get("size", 96)
    if not isinstance(size, int) or not 16 <= size <= 512:
        raise invalid_option("Ukuran thumbnail harus 16–512 px.")
    result: dict[str, str | None] = {}
    for path in job.inputs:
        url = None
        kind = _kind(path)
        try:
            if kind == "pdf":
                with open_pymupdf(path, _password_for(job, path)) as doc:
                    page = doc[0]
                    zoom = size / max(page.rect.width, page.rect.height)
                    url = _png_data_url(page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom)))
            elif kind == "image":
                with Image.open(path) as img:
                    img = ImageOps.exif_transpose(img)
                    img.thumbnail((size, size))
                    url = _data_url(img)
        except (EngineError, UnidentifiedImageError, OSError):
            url = None  # thumbnail opsional; kartu menampilkan ikon jenis file
        result[str(path)] = url
    job.extra["thumbnails"] = result


MAX_PAGE_BATCH = 48


def page_thumbnails(job: Job) -> None:
    """Thumbnail halaman `start`..`start+count-1` (1-based) dari satu PDF.

    Hasil: pages = [{n, url}], total = jumlah halaman. Kartu memanggil bertahap agar PDF
    tebal tetap cepat tampil.
    """
    size = job.options.get("size", 120)
    start = job.options.get("start", 1)
    count = job.options.get("count", 24)
    if not isinstance(size, int) or not 32 <= size <= 512:
        raise invalid_option("Ukuran thumbnail harus 32–512 px.")
    if not isinstance(start, int) or start < 1:
        raise invalid_option("Halaman awal harus angka 1 atau lebih.")
    if not isinstance(count, int) or not 1 <= count <= MAX_PAGE_BATCH:
        raise invalid_option("Jumlah halaman per permintaan harus 1–48.")
    src = job.inputs[0]
    with open_pymupdf(src, job.options.get("password")) as doc:
        total = doc.page_count
        pages = []
        for index in range(start - 1, min(start - 1 + count, total)):
            page = doc[index]
            zoom = size / max(page.rect.width, page.rect.height)
            pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
            pages.append({"n": index + 1, "url": _data_url(Image.frombytes("RGB", (pix.width, pix.height), pix.samples))})
    job.extra["pages"] = pages
    job.extra["total"] = total


def preview(job: Job) -> None:
    """Render satu halaman dengan efek yang akan diterapkan. options: of, page?, width?, + opsi aksi."""
    of = job.options.get("of")
    width = job.options.get("width", 280)
    src = job.inputs[0]
    doc = open_pymupdf(src, job.options.get("password"))
    try:
        if of == "watermark_pdf":
            index = 0
            stamp_watermark(doc[index], parse_watermark(job.options))
        elif of == "page_numbers":
            o = parse_numbers(job.options)
            # Tampilkan halaman pertama yang diberi nomor.
            index = min(o.start_page - 1, doc.page_count - 1)
            label = o.label(index, doc.page_count)
            if label:
                stamp_number(doc[index], label, o)
        else:
            raise invalid_option("Pratinjau hanya untuk watermark dan nomor halaman.")
        page = doc[index]
        zoom = width / page.rect.width
        job.extra["preview"] = _png_data_url(page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom)))
        job.extra["page"] = index + 1
    finally:
        doc.close()
