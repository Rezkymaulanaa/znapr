"""DOC-01..03: Office → PDF, PDF → Word, gabung dokumen campuran jadi satu PDF."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import pikepdf

from ..errors import EngineError, invalid_option
from ..job import Job
from ..naming import merged_name
from ..pdfio import open_pikepdf, open_pymupdf
from ..tools import NO_WINDOW, find_soffice, has_ms_office

WORD_EXT = {".doc", ".docx", ".odt", ".rtf"}
EXCEL_EXT = {".xls", ".xlsx", ".ods"}
POWERPOINT_EXT = {".ppt", ".pptx", ".odp"}
OFFICE_EXT = WORD_EXT | EXCEL_EXT | POWERPOINT_EXT
IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tif", ".tiff"}

OFFICE_MISSING = EngineError(
    "OFFICE_MISSING",
    "Butuh Microsoft Office atau LibreOffice untuk mengubah dokumen ini ke PDF.",
)


def _app_for(ext: str) -> str:
    if ext in WORD_EXT:
        return "word"
    if ext in EXCEL_EXT:
        return "excel"
    return "powerpoint"


def _via_ms_office(src: Path, out: Path) -> None:
    import pythoncom
    import win32com.client

    pythoncom.CoInitialize()
    app = None
    try:
        kind = _app_for(src.suffix.lower())
        if kind == "word":
            app = win32com.client.DispatchEx("Word.Application")
            app.Visible = False
            app.DisplayAlerts = 0
            doc = app.Documents.Open(str(src), ReadOnly=True, AddToRecentFiles=False, ConfirmConversions=False)
            try:
                doc.ExportAsFixedFormat(str(out), 17)  # wdExportFormatPDF
            finally:
                doc.Close(False)
        elif kind == "excel":
            app = win32com.client.DispatchEx("Excel.Application")
            app.Visible = False
            app.DisplayAlerts = False
            wb = app.Workbooks.Open(str(src), ReadOnly=True, AddToMru=False)
            try:
                wb.ExportAsFixedFormat(0, str(out))  # xlTypePDF
            finally:
                wb.Close(False)
        else:
            app = win32com.client.DispatchEx("PowerPoint.Application")
            pres = app.Presentations.Open(str(src), ReadOnly=True, Untitled=False, WithWindow=False)
            try:
                pres.SaveAs(str(out), 32)  # ppSaveAsPDF
            finally:
                pres.Close()
    finally:
        if app is not None:
            try:
                app.Quit()
            except Exception:  # noqa: BLE001
                pass
        pythoncom.CoUninitialize()


def _via_libreoffice(soffice: Path, src: Path, out: Path, job: Job) -> None:
    profile = job.temp("lo-profile")
    profile.mkdir(exist_ok=True)
    cmd = [
        str(soffice), f"-env:UserInstallation={profile.as_uri()}", "--headless", "--norestore",
        "--convert-to", "pdf", "--outdir", str(out.parent), str(src),
    ]
    try:
        subprocess.run(cmd, check=True, capture_output=True, timeout=300, creationflags=NO_WINDOW)
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as exc:
        raise EngineError("CONVERSION_FAILED", f"Gagal mengubah {src.name} ke PDF.") from exc
    produced = out.parent / f"{src.stem}.pdf"
    if produced != out and produced.is_file():
        produced.replace(out)


def office_file_to_pdf(src: Path, job: Job) -> Path:
    """Ubah satu dokumen Office ke PDF di folder sementara; kembalikan path-nya."""
    ext = src.suffix.lower()
    if ext not in OFFICE_EXT:
        raise invalid_option(f"{src.name} bukan dokumen Office.")
    engine = job.options.get("office_engine", "auto")
    out = job.temp(f"{src.stem}.pdf")

    use_ms = engine in ("auto", "msoffice") and sys.platform == "win32" and has_ms_office()[_app_for(ext)]
    if engine == "msoffice" and not use_ms:
        raise EngineError("OFFICE_MISSING", "Microsoft Office tidak terdeteksi di perangkat ini.")
    if use_ms:
        try:
            _via_ms_office(src.resolve(), out.resolve())
        except Exception as exc:  # noqa: BLE001 - error COM sangat beragam
            if engine == "msoffice":
                raise EngineError("CONVERSION_FAILED", f"Gagal mengubah {src.name} ke PDF.") from exc
            use_ms = False  # mode otomatis: coba LibreOffice
    if not use_ms:
        soffice = find_soffice() if engine in ("auto", "libreoffice") else None
        if soffice is None:
            raise OFFICE_MISSING
        _via_libreoffice(soffice, src, out, job)
    if not out.is_file():
        raise EngineError("CONVERSION_FAILED", f"Gagal mengubah {src.name} ke PDF.")
    return out


def office_to_pdf(job: Job) -> None:
    def one(src: Path, progress) -> None:
        progress(10, f"Mengubah {src.name}")
        tmp = office_file_to_pdf(src, job)
        job.deliver(tmp, job.out_dir_for(src) / job.name_of(tmp))
        job.add_stats(files=1)
        progress(100, "Selesai")

    job.each(one)


def pdf_to_word(job: Job) -> None:
    from pdf2docx import Converter

    password = job.options.get("password")

    def one(src: Path, progress) -> None:
        open_pymupdf(src, password).close()  # validasi file & password dengan pesan yang jelas
        tmp = job.temp(f"{src.stem}.docx")
        progress(10, f"Mengubah {src.name}")
        cv = Converter(str(src), password=password)
        try:
            cv.convert(str(tmp))
        except Exception as exc:  # noqa: BLE001
            raise EngineError("CONVERSION_FAILED", f"Gagal mengubah {src.name} ke Word.") from exc
        finally:
            cv.close()
        job.deliver(tmp, job.out_dir_for(src) / job.name_of(tmp))
        job.add_stats(files=1)
        progress(100, "Selesai")

    job.each(one)


def combine_to_pdf(job: Job) -> None:
    """DOC-03: campuran Office + PDF + gambar → satu PDF, sesuai urutan `inputs`."""
    from .images import _pdf_ready
    import img2pdf

    passwords = job.options.get("passwords") or {}
    parts: list[Path] = []
    total = len(job.inputs)
    for i, src in enumerate(job.inputs):
        job.progress(i / total * 80, f"Menyiapkan {src.name}")
        ext = src.suffix.lower()
        if ext == ".pdf":
            parts.append(src)
        elif ext in OFFICE_EXT:
            parts.append(office_file_to_pdf(src, job))
        elif ext in IMAGE_EXT:
            tmp = job.temp(f"{src.stem}.pdf")
            tmp.write_bytes(img2pdf.convert([str(_pdf_ready(src, job))], rotation=img2pdf.Rotation.ifvalid))
            parts.append(tmp)
        else:
            raise invalid_option(f"Jenis file {src.name} belum didukung.")

    job.progress(85, "Menggabungkan")
    out_tmp = job.temp(merged_name())
    opened = []
    try:
        out = pikepdf.Pdf.new()
        for part in parts:
            pdf = open_pikepdf(part, passwords.get(str(part)) or job.options.get("password"))
            opened.append(pdf)
            out.pages.extend(pdf.pages)
        pages = len(out.pages)
        out.save(out_tmp)
        out.close()
    finally:
        for pdf in opened:
            pdf.close()
    job.deliver(out_tmp, job.out_dir_for(job.inputs[0]) / job.name_of(out_tmp))
    job.add_stats(pages=pages)
