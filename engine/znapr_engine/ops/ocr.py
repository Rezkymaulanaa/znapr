"""ADV-01: OCR → PDF yang teksnya bisa dicari.

Memakai mesin Tesseract yang sudah tertanam di PyMuPDF (MuPDF), jadi yang perlu diunduh
hanya data bahasa `ind.traineddata` dan `eng.traineddata` (PRD 8.5).
"""

from __future__ import annotations

from pathlib import Path

import pymupdf

from ..errors import EngineError, file_unreadable, invalid_option
from ..job import Job
from ..naming import suffix_for
from ..pdfio import open_pymupdf, save_pymupdf
from ..tools import find_tessdata
from .images import IMAGE_FORMATS

OCR_DPI = 300
SUPPORTED_LANGS = ("ind", "eng")


def ocr(job: Job) -> None:
    languages = job.options.get("languages") or list(SUPPORTED_LANGS)
    if not isinstance(languages, list) or not languages or any(l not in SUPPORTED_LANGS for l in languages):
        raise invalid_option("Bahasa OCR harus Indonesia, Inggris, atau keduanya.")
    tessdata = job.options.get("tessdata") or find_tessdata(languages)
    if tessdata is None:
        raise EngineError("OCR_DATA_MISSING", "Paket OCR belum terpasang.")
    lang = "+".join(languages)
    password = job.options.get("password")
    suffix = suffix_for(job.op, job.options)

    def one(src: Path, progress) -> None:
        ext = src.suffix.lower().lstrip(".")
        if ext == "pdf":
            source = open_pymupdf(src, password)
        elif ext in IMAGE_FORMATS or ext in ("bmp", "tif", "tiff"):
            try:
                source = pymupdf.open(src)
            except Exception:  # noqa: BLE001
                raise file_unreadable(src.name) from None
        else:
            raise invalid_option(f"Jenis file {src.name} belum didukung untuk OCR.")

        out = pymupdf.open()
        try:
            count = source.page_count
            for i, page in enumerate(source):
                progress(i / count * 95, f"Membaca teks halaman {i + 1}/{count}")
                pix = page.get_pixmap(dpi=OCR_DPI)
                if pix.alpha:
                    pix = pymupdf.Pixmap(pix, 0)
                try:
                    one_page = pix.pdfocr_tobytes(compress=True, language=lang, tessdata=str(tessdata))
                except RuntimeError as exc:
                    raise EngineError("OCR_FAILED", f"Gagal membaca teks di {src.name}.") from exc
                with pymupdf.open("pdf", one_page) as ocr_doc:
                    out.insert_pdf(ocr_doc)
            tmp = job.temp(f"{src.stem}{suffix}.pdf")
            save_pymupdf(out, tmp)
        finally:
            out.close()
            source.close()
        job.deliver(tmp, job.out_dir_for(src) / job.name_of(tmp))
        job.add_stats(pages=count)
        progress(100, "Selesai")

    job.each(one)
