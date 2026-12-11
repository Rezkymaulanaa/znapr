"""IMG-01..04: gambar → PDF, PDF → gambar, kompres gambar, ubah ukuran/format."""

from __future__ import annotations

import shutil
from pathlib import Path

import img2pdf
from PIL import Image, ImageOps, UnidentifiedImageError

from ..errors import EngineError, file_unreadable, invalid_option
from ..job import Job
from ..naming import fit_child, suffix_for
from ..pdfio import open_pymupdf

# Ukuran halaman (lebar, tinggi) dalam mm; None = sesuai ukuran gambar.
PAGE_SIZES_MM = {"fit": None, "a4": (210, 297), "f4": (215, 330), "letter": (215.9, 279.4)}
DPI_CHOICES = (72, 150, 300)
IMAGE_FORMATS = {"jpg": "JPEG", "jpeg": "JPEG", "png": "PNG", "webp": "WEBP"}
QUALITY = {"high": 85, "medium": 70, "low": 50}


def _open_image(path: Path) -> Image.Image:
    try:
        img = Image.open(path)
        img.load()
        return img
    except (UnidentifiedImageError, OSError):
        raise file_unreadable(path.name) from None


def _flatten(img: Image.Image) -> Image.Image:
    """Hilangkan transparansi (latar putih) agar bisa disimpan sebagai JPG/PDF."""
    if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
        rgba = img.convert("RGBA")
        bg = Image.new("RGB", rgba.size, (255, 255, 255))
        bg.paste(rgba, mask=rgba.getchannel("A"))
        return bg
    if img.mode not in ("RGB", "L"):
        return img.convert("RGB")
    return img


def _pdf_ready(path: Path, job: Job) -> Path:
    """Siapkan gambar untuk img2pdf.

    JPEG tanpa rotasi EXIF diteruskan apa adanya (lossless). Lainnya dinormalisasi dengan
    Pillow: orientasi EXIF diterapkan, transparansi diratakan, format diubah ke JPEG/PNG.
    """
    img = _open_image(path)
    orientation = img.getexif().get(0x0112, 1)
    if img.format == "JPEG" and orientation == 1 and img.mode in ("RGB", "L"):
        return path
    img = _flatten(ImageOps.exif_transpose(img))
    if path.suffix.lower() in (".jpg", ".jpeg"):
        out = job.temp(path.stem + ".jpg")
        img.save(out, "JPEG", quality=95)
    else:
        out = job.temp(path.stem + ".png")
        img.save(out, "PNG")
    return out


def images_to_pdf(job: Job) -> None:
    """Banyak gambar → satu PDF, satu gambar per halaman, orientasi halaman otomatis."""
    size_key = str(job.options.get("page_size", "fit")).lower()
    if size_key not in PAGE_SIZES_MM:
        raise invalid_option("Ukuran halaman harus Sesuai gambar, A4, F4, atau Letter.")
    prepared = []
    for i, src in enumerate(job.inputs):
        job.progress(i / len(job.inputs) * 80, f"Menyiapkan {src.name}")
        prepared.append(str(_pdf_ready(src, job)))

    size = PAGE_SIZES_MM[size_key]
    layout = None
    if size:
        layout = img2pdf.get_layout_fun(
            (img2pdf.mm_to_pt(size[0]), img2pdf.mm_to_pt(size[1])),
            fit=img2pdf.FitMode.into,
            auto_orient=True,
        )
    first = job.inputs[0]
    tmp = job.temp(f"{first.stem}.pdf")
    job.progress(85, "Menyusun PDF")
    try:
        kwargs = {"layout_fun": layout} if layout else {}
        tmp.write_bytes(img2pdf.convert(prepared, rotation=img2pdf.Rotation.ifvalid, **kwargs))
    except img2pdf.ImageOpenError:
        raise file_unreadable(first.name) from None
    job.deliver(tmp, job.out_dir_for(first) / job.name_of(tmp))
    job.add_stats(pages=len(prepared))


def pdf_to_images(job: Job) -> None:
    dpi = job.options.get("dpi", 150)
    if dpi not in DPI_CHOICES:
        raise invalid_option("Resolusi harus 72, 150, atau 300 DPI.")
    fmt = str(job.options.get("format", "jpg")).lower()
    if fmt not in ("jpg", "png"):
        raise invalid_option("Format gambar harus JPG atau PNG.")
    password = job.options.get("password")
    suffix = suffix_for(job.op, job.options)

    def one(src: Path, progress) -> None:
        doc = open_pymupdf(src, password)
        try:
            folder = job.temp(f"{src.stem}{suffix}")
            folder.mkdir()
            width = max(2, len(str(doc.page_count)))
            for i, page in enumerate(doc):
                progress(i / doc.page_count * 95, f"Halaman {i + 1}/{doc.page_count}")
                pix = page.get_pixmap(dpi=dpi)
                target = folder / fit_child(folder, f"{src.stem}_hal-{i + 1:0{width}d}.{fmt}")
                if fmt == "jpg":
                    pix.save(target, jpg_quality=90)
                else:
                    pix.save(target)
            count = doc.page_count
        finally:
            doc.close()
        job.deliver(folder, job.out_dir_for(src) / job.name_of(folder))
        job.add_stats(files=count)
        progress(100, "Selesai")

    job.each(one)


def _save_kwargs(fmt: str, quality: int, img: Image.Image) -> dict:
    kwargs: dict = {}
    exif = img.info.get("exif")
    if exif and fmt in ("JPEG", "WEBP", "PNG"):
        kwargs["exif"] = exif  # termasuk tag orientasi (PRD 8.4)
    if fmt == "JPEG":
        kwargs.update(quality=quality, optimize=True, progressive=True)
    elif fmt == "WEBP":
        kwargs.update(quality=quality, method=6)
    elif fmt == "PNG":
        kwargs.update(optimize=True)
    return kwargs


def compress_image(job: Job) -> None:
    quality_key = job.options.get("quality", "medium")
    if quality_key not in QUALITY:
        raise invalid_option("Kualitas harus tinggi, sedang, atau rendah.")
    quality = QUALITY[quality_key]
    suffix = suffix_for(job.op, job.options)

    def one(src: Path, progress) -> None:
        img = _open_image(src)
        fmt = img.format if img.format in ("JPEG", "PNG", "WEBP") else "JPEG"
        ext = {"JPEG": ".jpg", "PNG": ".png", "WEBP": ".webp"}[fmt]
        if src.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp"):
            ext = src.suffix  # pertahankan ekstensi asli (.jpeg tetap .jpeg)
        tmp = job.temp(f"{src.stem}{suffix}{ext}")
        progress(30, f"Mengompres {src.name}")
        out = img
        if fmt == "JPEG":
            out = _flatten(img)
        elif fmt == "PNG" and quality_key != "high":
            # PNG tidak punya "quality"; kurangi warna jadi palet 256 untuk menghemat ukuran.
            method = Image.Quantize.FASTOCTREE if img.mode == "RGBA" else Image.Quantize.MEDIANCUT
            out = img.convert("RGBA" if img.mode in ("RGBA", "LA", "P") else "RGB").quantize(256, method=method)
        out.save(tmp, fmt, **_save_kwargs(fmt, quality, img))

        before, after = src.stat().st_size, tmp.stat().st_size
        if after >= before:
            shutil.copyfile(src, tmp)
            after = before
            job.note("File sudah optimal.")
        job.deliver(tmp, job.out_dir_for(src) / job.name_of(tmp))
        job.add_stats(before_bytes=before, after_bytes=after)
        progress(100, "Selesai")

    job.each(one)


def resize_image(job: Job) -> None:
    width_opt = job.options.get("width")
    percent = job.options.get("percent")
    if width_opt is None and percent is None:
        raise invalid_option("Isi lebar (px) atau persentase.")
    if width_opt is not None and (not isinstance(width_opt, int) or width_opt < 1):
        raise invalid_option("Lebar harus angka bulat lebih dari 0.")
    if percent is not None and (not isinstance(percent, (int, float)) or not 0 < percent <= 1000):
        raise invalid_option("Persentase harus antara 1 dan 1000.")
    fmt_opt = job.options.get("format")
    if fmt_opt is not None and str(fmt_opt).lower() not in IMAGE_FORMATS:
        raise invalid_option("Format harus JPG, PNG, atau WEBP.")
    quality = QUALITY.get(job.options.get("quality", "high"), 85)

    def one(src: Path, progress) -> None:
        img = _open_image(src)
        # Terapkan orientasi EXIF dulu supaya "lebar" sesuai yang dilihat pengguna.
        img = ImageOps.exif_transpose(img)
        w, h = img.size
        new_w = width_opt if width_opt is not None else max(1, round(w * percent / 100))
        new_h = max(1, round(h * new_w / w))  # rasio terkunci
        progress(30, f"Mengubah ukuran {src.name}")
        resized = img.resize((new_w, new_h), Image.Resampling.LANCZOS)

        if fmt_opt:
            ext = str(fmt_opt).lower()
        else:
            ext = src.suffix.lower().lstrip(".")
            if ext not in IMAGE_FORMATS:
                ext = "png"  # BMP/TIFF → PNG agar tetap lossless
        fmt = IMAGE_FORMATS[ext]
        if fmt == "JPEG":
            resized = _flatten(resized)
        tmp = job.temp(f"{src.stem}_{new_w}px.{ext}")
        kwargs = _save_kwargs(fmt, quality, resized)
        kwargs.pop("exif", None)  # orientasi sudah diterapkan ke piksel
        try:
            resized.save(tmp, fmt, **kwargs)
        except OSError as exc:
            raise EngineError("CONVERSION_FAILED", f"Gagal menyimpan {src.name} sebagai {ext.upper()}.") from exc
        job.deliver(tmp, job.out_dir_for(src) / job.name_of(tmp))
        job.add_stats(files=1)
        progress(100, "Selesai")

    job.each(one)
