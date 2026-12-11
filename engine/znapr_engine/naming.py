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


# Batas panjang path Windows tanpa dukungan long path (MAX_PATH = 260, termasuk NUL).
MAX_PATH = 259
# Cadangan untuk penanda " (99)" saat nama sudah dipakai.
_COUNTER_ROOM = 5
# Karakter terakhir nama (sebelum ekstensi) yang dipertahankan saat dipendekkan: akhiran
# seperti "_compressed", "_1-3", "_hal-01" berada di sini.
_KEEP_TAIL = 12


def shorten(name: str, max_len: int, is_dir: bool = False) -> str:
    """Pendekkan nama agar panjangnya <= max_len: awal nama + "…" + akhir nama (+ ekstensi).

    Nama yang sudah cukup pendek dikembalikan apa adanya.
    """
    if len(name) <= max_len:
        return name
    p = Path(name)
    stem, ext = (name, "") if is_dir or not p.suffix else (p.stem, p.suffix)
    tail = stem[-_KEEP_TAIL:] if len(stem) > _KEEP_TAIL else ""
    head_len = max_len - len(ext) - len(tail) - 1  # 1 = "…"
    if head_len < 8:
        raise OSError(f"Folder tujuan terlalu panjang untuk menyimpan {name!r}.")
    return f"{stem[:head_len].rstrip()}…{tail}{ext}"


def fit_child(folder: Path, name: str, reserve: int = 0) -> str:
    """Nama file di dalam `folder` yang muat dalam batas path Windows."""
    return shorten(name, MAX_PATH - len(str(folder)) - 1 - reserve)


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

    Nama yang akan membuat path melewati batas 260 karakter Windows dipendekkan (juga nama
    file di dalam folder hasil). Jika folder tujuan sendiri terlalu panjang → OSError.
    """
    final_path.parent.mkdir(parents=True, exist_ok=True)
    is_dir = temp_path.is_dir()
    parent = final_path.parent
    if is_dir:
        # Sisakan ruang untuk nama file di dalam folder (minimal ±40 karakter).
        longest_child = max((len(c.name) for c in temp_path.iterdir()), default=0)
        room = min(longest_child, 40) + 1
        name = shorten(final_path.name, MAX_PATH - len(str(parent)) - 1 - _COUNTER_ROOM - room, is_dir=True)
    else:
        name = shorten(final_path.name, MAX_PATH - len(str(parent)) - 1 - _COUNTER_ROOM)
    final_path = parent / name

    n = 0
    while True:
        target = _candidate(final_path, n, is_dir)
        n += 1
        if target.exists():
            continue
        if is_dir:
            # Pendekkan nama file di dalam folder agar muat di lokasi akhir.
            for child in list(temp_path.iterdir()):
                fitted = fit_child(target, child.name)
                if fitted != child.name:
                    child.rename(child.with_name(fitted))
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
