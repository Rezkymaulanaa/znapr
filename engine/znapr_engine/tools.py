"""Menemukan alat eksternal: Ghostscript, Microsoft Office, LibreOffice, data bahasa OCR."""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

# Jangan munculkan jendela konsol saat memanggil alat eksternal dari aplikasi GUI.
NO_WINDOW = subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0


def _program_dirs() -> list[Path]:
    dirs = []
    for var in ("ProgramFiles", "ProgramFiles(x86)", "ProgramW6432"):
        value = os.environ.get(var)
        if value and Path(value) not in dirs:
            dirs.append(Path(value))
    return dirs


def _app_dir() -> Path:
    """Folder program: tempat sidecar dibundel (src-tauri/binaries saat rilis)."""
    if getattr(sys, "frozen", False):
        return Path(sys.executable).parent
    return Path(__file__).resolve().parent


def find_ghostscript() -> Path | None:
    env = os.environ.get("ZNAPR_GS")
    if env and Path(env).is_file():
        return Path(env)
    for candidate in (_app_dir() / "gswin64c.exe", _app_dir().parent / "gswin64c.exe"):
        if candidate.is_file():
            return candidate
    found = shutil.which("gswin64c") or shutil.which("gs")
    if found:
        return Path(found)
    for base in _program_dirs():
        hits = sorted((base / "gs").glob("gs*/bin/gswin64c.exe"), reverse=True)
        if hits:
            return hits[0]
    return None


def find_soffice() -> Path | None:
    env = os.environ.get("ZNAPR_SOFFICE")
    if env and Path(env).is_file():
        return Path(env)
    found = shutil.which("soffice")
    if found:
        return Path(found)
    for base in _program_dirs():
        candidate = base / "LibreOffice" / "program" / "soffice.exe"
        if candidate.is_file():
            return candidate
    return None


def has_ms_office() -> dict[str, bool]:
    """Aplikasi Office yang terdaftar sebagai server COM."""
    result = {"word": False, "excel": False, "powerpoint": False}
    if sys.platform != "win32":
        return result
    import winreg

    for key, prog_id in (("word", "Word.Application"), ("excel", "Excel.Application"),
                         ("powerpoint", "PowerPoint.Application")):
        try:
            winreg.CloseKey(winreg.OpenKey(winreg.HKEY_CLASSES_ROOT, rf"{prog_id}\CLSID"))
            result[key] = True
        except OSError:
            pass
    return result


def find_tessdata(languages: list[str]) -> Path | None:
    """Folder berisi `<lang>.traineddata` untuk semua bahasa yang diminta."""
    candidates = []
    for var in ("ZNAPR_TESSDATA", "TESSDATA_PREFIX"):
        if os.environ.get(var):
            candidates.append(Path(os.environ[var]))
    local = os.environ.get("LOCALAPPDATA")
    if local:
        # Lokasi unduhan Znapr (folder data aplikasi), lalu lokasi lama sebelum M7.
        candidates.append(Path(local) / "com.alif.znapr" / "tessdata")
        candidates.append(Path(local) / "Znapr" / "tessdata")
    candidates.append(_app_dir() / "tessdata")
    for base in _program_dirs():
        candidates.append(base / "Tesseract-OCR" / "tessdata")
    for folder in candidates:
        if all((folder / f"{lang}.traineddata").is_file() for lang in languages):
            return folder
    return None
