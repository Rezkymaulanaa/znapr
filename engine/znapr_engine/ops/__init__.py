"""Daftar operasi engine: nama op → (handler, butuh input?)."""

from __future__ import annotations

from typing import Callable

from ..job import Job
from ..tools import find_ghostscript, find_soffice, find_tessdata, has_ms_office
from .convert import combine_to_pdf, office_to_pdf, pdf_to_word
from .helpers import inspect, page_thumbnails, preview, thumbnails
from .images import compress_image, images_to_pdf, pdf_to_images, resize_image
from .ocr import ocr
from .pdf_core import compress_pdf, merge_pdf, rotate_pdf, split_pdf
from .security import lock_pdf, unlock_pdf
from .stamp import page_numbers, watermark_pdf


def detect(job: Job) -> None:
    """Status dependensi untuk Pengaturan & dialog unduh (PRD 8.5, M5)."""
    gs = find_ghostscript()
    soffice = find_soffice()
    tess = {lang: find_tessdata([lang]) for lang in ("ind", "eng")}
    job.emit({
        "type": "detect",
        "ghostscript": str(gs) if gs else None,
        "ms_office": has_ms_office(),
        "libreoffice": str(soffice) if soffice else None,
        "tessdata": {lang: str(p) if p else None for lang, p in tess.items()},
    })


OPS: dict[str, tuple[Callable[[Job], None], bool]] = {
    "compress_pdf": (compress_pdf, True),
    "merge_pdf": (merge_pdf, True),
    "split_pdf": (split_pdf, True),
    "rotate_pdf": (rotate_pdf, True),
    "office_to_pdf": (office_to_pdf, True),
    "pdf_to_word": (pdf_to_word, True),
    "combine_to_pdf": (combine_to_pdf, True),
    "images_to_pdf": (images_to_pdf, True),
    "pdf_to_images": (pdf_to_images, True),
    "compress_image": (compress_image, True),
    "resize_image": (resize_image, True),
    "ocr": (ocr, True),
    "lock_pdf": (lock_pdf, True),
    "unlock_pdf": (unlock_pdf, True),
    "watermark_pdf": (watermark_pdf, True),
    "page_numbers": (page_numbers, True),
    "detect": (detect, False),
    # Operasi bantu kartu input (M3).
    "inspect": (inspect, True),
    "thumbnails": (thumbnails, True),
    "preview": (preview, True),
    "page_thumbnails": (page_thumbnails, True),
}
