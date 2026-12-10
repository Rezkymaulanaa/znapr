"""Aturan nama file hasil (PRD Bagian 10). File asli tidak pernah ditimpa."""

from __future__ import annotations

import shutil
from datetime import datetime
from pathlib import Path

# Akhiran default per aksi; bisa diganti lewat options["suffix"] (Pengaturan, PRD 11).
SUFFIX = {
    "compress_pdf": "_compressed",
    "rotate_pdf": "_rotated",
    "split_pdf": "_split",
    "pdf_to_images": "_images",
    "compress_image": "_compressed",
    "ocr": "_ocr",
    "lock_pdf": "_locked",
    "unlock_pdf": "_unlocked",
    "watermark_pdf": "_watermark",
    "page_numbers": "_numbered",
}


def suffix_for(op: str, options: dict) -> str:
    custom = options.get("suffix")
    if isinstance(custom, str):
        return custom
    return SUFFIX.get(op, "")


def merged_name(now: datetime | None = None) -> str:
    """`merged_YYYYMMDD-HHmm.pdf`."""
    now = now or datetime.now()
    return f"merged_{now:%Y%m%d-%H%M}.pdf"


def unique_path(path: Path) -> Path:
    """Jika `path` sudah ada, tambahkan ` (1)`, ` (2)`, dst. Berlaku untuk file maupun folder."""
    if not path.exists():
        return path
    stem, ext = (path.stem, path.suffix) if path.suffix and not path.is_dir() else (path.name, "")
    n = 1
    while True:
        candidate = path.with_name(f"{stem} ({n}){ext}")
        if not candidate.exists():
            return candidate
        n += 1


def deliver(temp_path: Path, final_path: Path) -> Path:
    """Pindahkan hasil dari folder sementara ke lokasi akhir dengan nama unik.

    Hasil ditulis lengkap di %TEMP% dulu, jadi tidak ada file setengah jadi di folder pengguna.
    """
    final_path.parent.mkdir(parents=True, exist_ok=True)
    target = unique_path(final_path)
    shutil.move(str(temp_path), str(target))
    return target
