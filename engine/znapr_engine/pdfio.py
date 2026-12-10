"""Membuka PDF (termasuk yang terkunci) dan mem-parse rentang halaman."""

from __future__ import annotations

import re
from pathlib import Path

import pikepdf
import pymupdf

from .errors import file_unreadable, invalid_option, pdf_encrypted, wrong_password


def open_pikepdf(path: Path, password: str | None = None) -> pikepdf.Pdf:
    try:
        return pikepdf.open(path, password=password or "")
    except pikepdf.PasswordError:
        raise (wrong_password(path.name) if password else pdf_encrypted(path.name)) from None
    except (pikepdf.PdfError, OSError, ValueError):
        raise file_unreadable(path.name) from None


def open_pymupdf(path: Path, password: str | None = None) -> pymupdf.Document:
    try:
        doc = pymupdf.open(path)
    except Exception:  # noqa: BLE001 - pymupdf melempar berbagai jenis error untuk file rusak
        raise file_unreadable(path.name) from None
    if not doc.is_pdf:
        doc.close()
        raise file_unreadable(path.name)
    if doc.needs_pass:
        if not password:
            doc.close()
            raise pdf_encrypted(path.name)
        if not doc.authenticate(password):
            doc.close()
            raise wrong_password(path.name)
    return doc


def save_pymupdf(doc: pymupdf.Document, path: Path) -> None:
    doc.save(path, garbage=3, deflate=True, encryption=pymupdf.PDF_ENCRYPT_NONE)


_RANGE_PART = re.compile(r"^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$")


def parse_ranges(spec: str, page_count: int) -> list[tuple[int, int]]:
    """Parse `"1-3, 5, 8-10"` menjadi [(1, 3), (5, 5), (8, 10)] (1-based, inklusif).

    Melempar INVALID_OPTION dengan pesan yang bisa langsung ditampilkan di kartu input.
    """
    if not isinstance(spec, str) or not spec.strip():
        raise invalid_option("Isi rentang halaman, misalnya 1-3, 5.")
    ranges = []
    for part in spec.split(","):
        if not part.strip():
            continue
        m = _RANGE_PART.match(part)
        if not m:
            raise invalid_option(f"'{part.strip()}' bukan rentang yang valid. Contoh: 1-3, 5.")
        start = int(m.group(1))
        end = int(m.group(2) or start)
        if start < 1 or end < start:
            raise invalid_option(f"Rentang '{part.strip()}' tidak valid.")
        if end > page_count:
            raise invalid_option(f"PDF ini hanya punya {page_count} halaman.")
        ranges.append((start, end))
    if not ranges:
        raise invalid_option("Isi rentang halaman, misalnya 1-3, 5.")
    return ranges


def pages_from_option(value, page_count: int) -> list[int]:
    """Opsi `pages`: "all"/kosong = semua halaman, atau string rentang. Hasil 0-based, urut, unik."""
    if value in (None, "", "all"):
        return list(range(page_count))
    pages = set()
    for start, end in parse_ranges(value, page_count):
        pages.update(range(start - 1, end))
    return sorted(pages)
