"""Aturan nama file hasil (PRD Bagian 10). File asli tidak pernah ditimpa."""

from __future__ import annotations

import errno
import os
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


def _candidate(path: Path, n: int, is_dir: bool) -> Path:
    if n == 0:
        return path
    stem, ext = (path.name, "") if is_dir or not path.suffix else (path.stem, path.suffix)
    return path.with_name(f"{stem} ({n}){ext}")


def unique_path(path: Path) -> Path:
    """Jika `path` sudah ada, tambahkan ` (1)`, ` (2)`, dst. Berlaku untuk file maupun folder."""
    is_dir = path.is_dir()
    n = 0
    while _candidate(path, n, is_dir).exists():
        n += 1
    return _candidate(path, n, is_dir)


def _copy_exclusive(src: Path, dst: Path) -> None:
    """Salin tanpa pernah menimpa: gagal (FileExistsError) jika `dst` sudah ada."""
    if src.is_dir():
        dst.mkdir()  # FileExistsError jika sudah ada
        try:
            shutil.copytree(src, dst, dirs_exist_ok=True)
        except BaseException:
            shutil.rmtree(dst, ignore_errors=True)
            raise
        shutil.rmtree(src, ignore_errors=True)
        return
    try:
        with open(src, "rb") as fin, open(dst, "xb") as fout:  # "x" = buat baru saja
            shutil.copyfileobj(fin, fout, 1024 * 1024)
    except FileExistsError:
        raise
    except BaseException:
        dst.unlink(missing_ok=True)  # jangan tinggalkan file setengah jadi
        raise
    src.unlink(missing_ok=True)


def deliver(temp_path: Path, final_path: Path) -> Path:
    """Pindahkan hasil dari folder sementara ke lokasi akhir dengan nama unik.

    Tidak pernah menimpa apa pun, juga saat dua job paralel menghasilkan nama yang sama:
    di Windows `os.rename` gagal jika tujuan sudah ada (atomik), lalu nama berikutnya dicoba.
    Beda drive (mis. %TEMP% di C: dan hasil di D:) disalin dengan mode buat-baru-saja.
    """
    final_path.parent.mkdir(parents=True, exist_ok=True)
    is_dir = temp_path.is_dir()
    n = 0
    while True:
        target = _candidate(final_path, n, is_dir)
        n += 1
        if target.exists():
            continue
        try:
            os.rename(temp_path, target)
            return target
        except FileExistsError:
            continue  # didahului job lain; coba nama berikutnya
        except OSError as exc:
            # 17 = ERROR_NOT_SAME_DEVICE (Windows), EXDEV (POSIX): beda drive.
            if getattr(exc, "winerror", None) != 17 and exc.errno != errno.EXDEV:
                raise
        try:
            _copy_exclusive(temp_path, target)
            return target
        except FileExistsError:
            continue
