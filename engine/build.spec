# PyInstaller spec untuk znapr-engine.exe (PRD 8.4: --onedir agar startup cepat).
# Jalankan lewat `python build.py`, bukan langsung, agar Ghostscript ikut disalin.
# -*- mode: python ; coding: utf-8 -*-

from PyInstaller.utils.hooks import collect_submodules

# Modul yang ikut terpasang sebagai dependensi tetapi tidak pernah dimuat engine
# (diperiksa: pdf2docx & pymupdf 2.x menariknya, tapi operasi Znapr tidak memakainya).
EXCLUDES = [
    "onnxruntime",
    "pymupdf4llm",
    "pymupdf_layout",
    "fire",
    "tkinter",
    "pytest",
    "_pytest",
    "IPython",
    "matplotlib",
    "pandas",
    "scipy",
]

# File besar yang tidak dibutuhkan:
# - decoder video OpenCV (cv2 hanya dipakai pdf2docx untuk gambar)
# - model AI tata letak PyMuPDF 2.x (pymupdf/layout, ±50 MB ONNX) — tidak dipakai operasi Znapr
# - dukungan AVIF Pillow (bukan format PRD)
DROP = ("opencv_videoio_ffmpeg", r"pymupdf\layout", "pymupdf/layout", "_avif")

a = Analysis(
    ["entry.py"],
    pathex=["."],
    binaries=[],
    datas=[],
    # Office → PDF lewat COM di-import di dalam fungsi; pastikan ikut terbawa.
    hiddenimports=collect_submodules("znapr_engine") + ["pythoncom", "pywintypes", "win32com.client"],
    excludes=EXCLUDES,
    noarchive=False,
)
a.binaries = [b for b in a.binaries if not any(name in b[0] for name in DROP)]
a.datas = [d for d in a.datas if not any(name in d[0] for name in DROP)]
a.pure = [m for m in a.pure if not m[0].startswith("pymupdf.layout")]

pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="znapr-engine",
    console=True,  # stdout dipakai untuk protokol JSON Lines; jendela konsol disembunyikan oleh Rust
    upx=False,
)

coll = COLLECT(exe, a.binaries, a.datas, strip=False, upx=False, name="znapr-engine")
