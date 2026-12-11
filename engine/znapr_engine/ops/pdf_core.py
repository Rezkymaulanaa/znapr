"""PDF-01..04: compress (Ghostscript), merge, split, rotate (pikepdf)."""

from __future__ import annotations

import re
import shutil
import subprocess
from pathlib import Path

import pikepdf

from ..errors import EngineError, invalid_option
from ..job import Job
from ..naming import fit_child, merged_name, suffix_for
from ..pdfio import open_pikepdf, pages_from_option, parse_ranges
from ..tools import NO_WINDOW, find_ghostscript

GS_SETTINGS = {"low": "/printer", "medium": "/ebook", "high": "/screen"}
_GS_PAGE = re.compile(r"^Page (\d+)")


def _page_count(path: Path, password: str | None) -> int:
    with open_pikepdf(path, password) as pdf:
        return len(pdf.pages)


def compress_pdf(job: Job) -> None:
    level = job.options.get("level", "medium")
    if level not in GS_SETTINGS:
        raise invalid_option("Level kompresi harus rendah, sedang, atau tinggi.")
    gs = find_ghostscript()
    if gs is None:
        raise EngineError("GHOSTSCRIPT_MISSING", "Komponen kompresi PDF tidak ditemukan. Coba pasang ulang Znapr.")
    password = job.options.get("password")
    suffix = suffix_for(job.op, job.options)

    def one(src: Path, progress) -> None:
        total = _page_count(src, password)  # juga memvalidasi file & password
        tmp = job.temp(f"{src.stem}{suffix}.pdf")
        cmd = [
            str(gs), "-sDEVICE=pdfwrite", "-dCompatibilityLevel=1.5",
            f"-dPDFSETTINGS={GS_SETTINGS[level]}", "-dNOPAUSE", "-dBATCH", "-dSAFER",
            f"-sOutputFile={tmp}",
        ]
        if password:
            if '"' in password or "\\" in password:
                cmd.append(f"-sPDFPassword={password}")  # karakter khusus: tidak aman untuk file argumen
            else:
                # Lewat file argumen (@file) agar password tidak terlihat di daftar proses.
                argfile = job.temp("gs-args.txt")
                # Ghostscript butuh newline di akhir file argumen agar kutipan ditutup dengan benar.
                argfile.write_text(f'"-sPDFPassword={password}"\n', encoding="utf-8")
                cmd.append(f"@{argfile}")
        cmd.append(str(src))
        proc = subprocess.Popen(
            cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
            encoding="utf-8", errors="replace", creationflags=NO_WINDOW,
        )
        tail: list[str] = []
        assert proc.stdout is not None
        for line in proc.stdout:
            m = _GS_PAGE.match(line)
            if m:
                page = int(m.group(1))
                progress(page / max(total, 1) * 95, f"Mengompres halaman {page}/{total}")
            else:
                tail = (tail + [line.rstrip()])[-10:]
        if proc.wait() != 0 or not tmp.is_file():
            raise EngineError("CONVERSION_FAILED", f"Gagal mengompres {src.name}.")

        before, after = src.stat().st_size, tmp.stat().st_size
        if after >= before:
            # PRD 12: simpan salinan asli dengan nama _compressed dan beri tahu.
            shutil.copyfile(src, tmp)
            after = before
            job.note("File sudah optimal.")
        job.deliver(tmp, job.out_dir_for(src) / job.name_of(tmp))
        job.add_stats(before_bytes=before, after_bytes=after)
        progress(100, "Selesai")

    job.each(one)


def merge_pdf(job: Job) -> None:
    """Urutan = urutan `inputs` (kartu input sudah mengurutkan; default urut nama di frontend)."""
    if len(job.inputs) < 2:
        raise invalid_option("Pilih minimal 2 PDF untuk digabung.")
    passwords = job.options.get("passwords") or {}
    tmp = job.temp(merged_name())
    opened = []
    try:
        out = pikepdf.Pdf.new()
        for i, src in enumerate(job.inputs):
            job.progress(i / len(job.inputs) * 90, f"Menggabungkan {src.name}")
            pdf = open_pikepdf(src, passwords.get(str(src)) or job.options.get("password"))
            opened.append(pdf)
            out.pages.extend(pdf.pages)
        job.progress(92, "Menyimpan")
        pages = len(out.pages)
        out.save(tmp)
        out.close()
    finally:
        for pdf in opened:
            pdf.close()
    job.deliver(tmp, job.out_dir_for(job.inputs[0]) / job.name_of(tmp))
    job.add_stats(pages=pages)


def _split_plan(options: dict, count: int) -> list[tuple[int, int]]:
    mode = options.get("mode", "ranges")
    if mode == "ranges":
        return parse_ranges(options.get("ranges", ""), count)
    if mode == "each":
        return [(p, p) for p in range(1, count + 1)]
    if mode == "every_n":
        n = options.get("n")
        if not isinstance(n, int) or n < 1:
            raise invalid_option("Jumlah halaman per bagian harus angka 1 atau lebih.")
        return [(s, min(s + n - 1, count)) for s in range(1, count + 1, n)]
    raise invalid_option("Mode pisah harus: rentang, setiap halaman, atau setiap N halaman.")


def split_pdf(job: Job) -> None:
    password = job.options.get("password")
    suffix = suffix_for(job.op, job.options)

    def one(src: Path, progress) -> None:
        with open_pikepdf(src, password) as pdf:
            plan = _split_plan(job.options, len(pdf.pages))
            folder = job.temp(f"{src.stem}{suffix}")
            folder.mkdir()
            for i, (start, end) in enumerate(plan):
                label = f"{start}" if start == end else f"{start}-{end}"
                progress(i / len(plan) * 95, f"Membuat bagian {label}")
                part = pikepdf.Pdf.new()
                part.pages.extend(pdf.pages[start - 1:end])
                part.save(folder / fit_child(folder, f"{src.stem}_{label}.pdf"))
        job.deliver(folder, job.out_dir_for(src) / job.name_of(folder))
        job.add_stats(files=len(plan))
        progress(100, "Selesai")

    job.each(one)


ANGLES = {"right": 90, "left": -90, "180": 180, 90: 90, -90: -90, 270: -90, 180: 180}


def rotate_pdf(job: Job) -> None:
    angle = ANGLES.get(job.options.get("angle", "right"))
    if angle is None:
        raise invalid_option("Arah putar harus 90° kanan, 90° kiri, atau 180°.")
    password = job.options.get("password")
    suffix = suffix_for(job.op, job.options)

    def one(src: Path, progress) -> None:
        with open_pikepdf(src, password) as pdf:
            pages = pages_from_option(job.options.get("pages"), len(pdf.pages))
            for i in pages:
                pdf.pages[i].rotate(angle, relative=True)
            tmp = job.temp(f"{src.stem}{suffix}.pdf")
            progress(80, "Menyimpan")
            pdf.save(tmp)
        job.deliver(tmp, job.out_dir_for(src) / job.name_of(tmp))
        job.add_stats(pages=len(pages))
        progress(100, "Selesai")

    job.each(one)
