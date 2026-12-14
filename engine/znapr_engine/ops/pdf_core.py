"""PDF-02..04: merge, split, rotate (pikepdf). Compress ada di ops/compress.py."""

from __future__ import annotations

from pathlib import Path

import pikepdf

from ..errors import invalid_option
from ..job import Job
from ..naming import fit_child, merged_name, suffix_for
from ..pdfio import open_pikepdf, pages_from_option, parse_ranges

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
