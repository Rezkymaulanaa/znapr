"""PDF-01: kompres PDF dengan mengecilkan foto di dalamnya.

Berbeda dengan Ghostscript (yang menulis ulang seluruh isi halaman), di sini hanya stream gambar
yang diganti: resolusi foto diturunkan ke DPI target sesuai ukuran tampilnya di halaman, lalu
di-encode ulang sebagai JPEG. Teks, vektor, font, dan transparansi (soft mask) tidak disentuh,
jadi tampilan tetap sama, dan prosesnya jauh lebih cepat.

Kekuatan kompresi `strength` 0–100 → (DPI target, kualitas JPEG). Preset: rendah 25, sedang 50,
tinggi 75. Operasi bantu `compress_estimate` menjalankan proses yang sama ke folder sementara
untuk menampilkan perkiraan ukuran hasil di kartu input.
"""

from __future__ import annotations

import io
import shutil
import zlib
from dataclasses import dataclass
from pathlib import Path

import pikepdf
from PIL import Image
from pikepdf import Name

from ..errors import invalid_option
from ..job import Job
from ..naming import suffix_for
from ..pdfio import open_pikepdf

PRESETS = {"low": 25, "medium": 50, "high": 75}
MIN_IMAGE_BYTES = 20_000  # gambar kecil (ikon, logo) tidak sepadan untuk diproses
MIN_GAIN = 0.9  # ganti gambar hanya bila hasilnya ≤ 90% ukuran lama


@dataclass(frozen=True)
class Setting:
    dpi: float
    quality: int


def setting_for(strength: int) -> Setting:
    """0 → 300 DPI / kualitas 92 … 100 → 72 DPI / kualitas 35 (DPI turun geometris)."""
    s = max(0, min(100, strength)) / 100
    return Setting(dpi=300 * (72 / 300) ** s, quality=round(92 - 57 * s))


def strength_of(options: dict) -> int:
    strength = options.get("strength")
    if strength is None:
        level = options.get("level", "medium")
        if level not in PRESETS:
            raise invalid_option("Level kompresi harus rendah, sedang, atau tinggi.")
        return PRESETS[level]
    if not isinstance(strength, int) or not 0 <= strength <= 100:
        raise invalid_option("Kekuatan kompresi harus 0–100.")
    return strength


# ---------- Analisis ----------

Matrix = tuple[float, float, float, float, float, float]
_IDENTITY: Matrix = (1, 0, 0, 1, 0, 0)
_MAX_FORM_DEPTH = 8


def _mul(m: Matrix, n: Matrix) -> Matrix:
    """m × n dalam konvensi PDF (m diterapkan lebih dulu)."""
    a, b, c, d, e, f = m
    A, B, C, D, E, F = n
    return (a * A + b * C, a * B + b * D, c * A + d * C, c * B + d * D, e * A + f * C + E, e * B + f * D + F)


def _placed_dpi(pdf: pikepdf.Pdf) -> dict[tuple[int, int], float]:
    """objgen gambar → DPI efektif terbesar di antara semua tempat gambar itu digambar.

    Menelusuri content stream tiap halaman (q/Q/cm/Do), termasuk ke dalam Form XObject.
    Gambar yang tidak ditemukan (mis. di pattern) tidak masuk daftar dan dibiarkan apa adanya.
    """
    dpi: dict[tuple[int, int], float] = {}

    def walk(owner, resources, ctm: Matrix, depth: int) -> None:
        xobjects = resources.get("/XObject") if resources is not None else None
        stack: list[Matrix] = []
        try:
            ops = pikepdf.parse_content_stream(owner, "q Q cm Do")
        except pikepdf.PdfError:
            return
        for operands, op in ops:
            name = str(op)
            if name == "q":
                stack.append(ctm)
            elif name == "Q":
                ctm = stack.pop() if stack else ctm
            elif name == "cm" and len(operands) == 6:
                ctm = _mul(tuple(float(x) for x in operands), ctm)  # type: ignore[arg-type]
            elif name == "Do" and xobjects is not None and operands:
                xo = xobjects.get(operands[0])
                if not isinstance(xo, pikepdf.Stream):
                    continue
                sub = xo.get("/Subtype")
                if sub == Name.Image:
                    a, b, c, d, _e, _f = ctm
                    w_pt, h_pt = (a * a + b * b) ** 0.5, (c * c + d * d) ** 0.5
                    if w_pt < 0.5 or h_pt < 0.5:
                        continue
                    value = max(int(xo.Width) / (w_pt / 72), int(xo.Height) / (h_pt / 72))
                    dpi[xo.objgen] = max(dpi.get(xo.objgen, 0), value)
                elif sub == Name.Form and depth < _MAX_FORM_DEPTH:
                    m = xo.get("/Matrix")
                    form_ctm = _mul(tuple(float(x) for x in m), ctm) if m is not None else ctm  # type: ignore[arg-type]
                    walk(xo, xo.get("/Resources", resources), form_ctm, depth + 1)

    for page in pdf.pages:
        walk(page, page.obj.get("/Resources"), _IDENTITY, 0)
    return dpi


_RGB_SPACES = {"/DeviceRGB", "/DeviceGray"}


def _plain_colorspace(obj: pikepdf.Stream) -> bool:
    """Hanya RGB/Gray (termasuk ICCBased 1 atau 3 kanal) yang aman di-encode ulang ke JPEG."""
    cs = obj.get("/ColorSpace")
    if cs is None:
        return False
    if isinstance(cs, Name):
        return str(cs) in _RGB_SPACES
    if isinstance(cs, pikepdf.Array) and len(cs) == 2 and cs[0] == Name.ICCBased:
        return int(cs[1].get("/N", 0)) in (1, 3)
    return False


def _filters(obj: pikepdf.Stream) -> list:
    f = obj.get("/Filter")
    return [f] if isinstance(f, Name) else list(f or [])


def _eligible(obj: pikepdf.Object) -> bool:
    if not isinstance(obj, pikepdf.Stream) or obj.get("/Subtype") != Name.Image:
        return False
    if obj.get("/ImageMask") or obj.get("/BitsPerComponent") != 8 or "/Decode" in obj:
        return False
    if isinstance(obj.get("/Mask"), pikepdf.Array):
        return False  # color-key mask rusak oleh JPEG
    smask = obj.get("/SMask")
    if smask is not None and "/Matte" in smask:
        return False  # Matte mewajibkan ukuran gambar & mask tetap sama
    if any(f not in (Name.DCTDecode, Name.FlateDecode) for f in _filters(obj)):
        return False
    return _plain_colorspace(obj)


# ---------- Encode ulang ----------

def _is_photo(img: Image.Image) -> bool:
    """Gambar tanpa banyak warna (logo, grafik, tangkapan layar) tetap lossless."""
    probe = img.copy()
    probe.thumbnail((64, 64))
    return len(probe.getcolors(64 * 64) or range(4097)) > 1024


def _decode(obj: pikepdf.Stream, target: tuple[int, int] | None) -> Image.Image:
    if _filters(obj) == [Name.DCTDecode]:
        img = Image.open(io.BytesIO(obj.read_raw_bytes()))
        if target:
            img.draft(img.mode, target)  # decode JPEG langsung di skala kecil: jauh lebih cepat
        img.load()
        return img
    return pikepdf.PdfImage(obj).as_pil_image()


def _recompress(obj: pikepdf.Stream, dpi: float, setting: Setting) -> bool:
    """Ganti isi stream gambar bila hasilnya cukup lebih kecil. True jika diganti."""
    old_size = len(obj.read_raw_bytes())
    if old_size < MIN_IMAGE_BYTES:
        return False
    width, height = int(obj.Width), int(obj.Height)
    scale = min(1.0, setting.dpi / dpi) if dpi > 0 else 1.0
    resize = scale < 0.9  # selisih kecil tidak sepadan dengan resampling
    size = (max(1, round(width * scale)), max(1, round(height * scale))) if resize else (width, height)

    img = _decode(obj, size if resize else None)
    if img.mode not in ("RGB", "L"):
        return False
    if img.size != size:
        img = img.resize(size, Image.LANCZOS, reducing_gap=2.0)
    is_jpeg = _filters(obj) == [Name.DCTDecode]
    if not is_jpeg and not _is_photo(img):
        if not resize:
            return False
        data, filt = zlib.compress(img.tobytes(), 6), Name.FlateDecode
    else:
        buf = io.BytesIO()
        img.save(buf, "JPEG", quality=setting.quality, optimize=True)
        data, filt = buf.getvalue(), Name.DCTDecode
    if len(data) > old_size * MIN_GAIN:
        return False

    obj.write(data, filter=filt)
    obj.Width, obj.Height = size
    obj.BitsPerComponent = 8
    if "/DecodeParms" in obj:
        del obj["/DecodeParms"]
    smask = obj.get("/SMask")
    if resize and smask is not None:
        _resize_smask(smask, size)
    return True


def _resize_smask(smask: pikepdf.Stream, size: tuple[int, int]) -> None:
    """Soft mask ikut diperkecil (lossless) agar tepi transparansinya tetap rapi."""
    if int(smask.Width) <= size[0] and int(smask.Height) <= size[1]:
        return
    try:
        alpha = pikepdf.PdfImage(smask).as_pil_image()
    except Exception:  # noqa: BLE001 - format mask tak biasa: biarkan apa adanya
        return
    if alpha.mode != "L":
        return
    alpha = alpha.resize(size, Image.LANCZOS, reducing_gap=2.0)
    smask.write(zlib.compress(alpha.tobytes(), 6), filter=Name.FlateDecode)
    smask.Width, smask.Height = size
    smask.BitsPerComponent = 8
    if "/DecodeParms" in smask:
        del smask["/DecodeParms"]


def compress_file(src: Path, out: Path, password: str | None, strength: int, progress=None) -> tuple[int, int]:
    """Kompres `src` ke `out`; kembalikan (ukuran awal, ukuran akhir). Tidak pernah lebih besar."""
    setting = setting_for(strength)
    with open_pikepdf(src, password) as pdf:
        dpi = _placed_dpi(pdf)
        smasks = {o.SMask.objgen for o in pdf.objects if isinstance(o, pikepdf.Stream) and "/SMask" in o}
        targets = []
        for objgen, d in dpi.items():
            obj = pdf.get_object(objgen)
            if objgen not in smasks and _eligible(obj):
                targets.append((obj, d))
        for i, (obj, d) in enumerate(targets):
            if progress:
                progress(i / max(len(targets), 1) * 85, f"Mengompres gambar {i + 1}/{len(targets)}")
            try:
                _recompress(obj, d, setting)
            except (OSError, ValueError, pikepdf.PdfError, NotImplementedError):
                continue  # satu gambar aneh tidak boleh menggagalkan seluruh file
        if progress:
            progress(90, "Menyimpan")
        pdf.remove_unreferenced_resources()
        # encryption=True: PDF yang terkunci tetap terkunci dengan password yang sama.
        pdf.save(
            out, compress_streams=True, object_stream_mode=pikepdf.ObjectStreamMode.generate,
            encryption=pdf.is_encrypted,
        )
    before, after = src.stat().st_size, out.stat().st_size
    if after >= before:
        shutil.copyfile(src, out)
        after = before
    return before, after


# ---------- Operasi ----------

def compress_pdf(job: Job) -> None:
    strength = strength_of(job.options)
    password = job.options.get("password")
    suffix = suffix_for(job.op, job.options)

    def one(src: Path, progress) -> None:
        tmp = job.temp(f"{src.stem}{suffix}.pdf")
        before, after = compress_file(src, tmp, password, strength, progress)
        if after >= before:
            job.note("File sudah optimal.")  # PRD 12: tetap simpan salinan dengan nama _compressed
        job.deliver(tmp, job.out_dir_for(src) / job.name_of(tmp))
        job.add_stats(before_bytes=before, after_bytes=after)
        progress(100, "Selesai")

    job.each(one)


def compress_estimate(job: Job) -> None:
    """Operasi bantu: perkiraan ukuran hasil untuk `strength`. extra: before, after (total byte)."""
    strength = strength_of(job.options)
    passwords = job.options.get("passwords") or {}
    before = after = 0
    for i, src in enumerate(job.inputs):
        out = job.temp(f"est{i}.pdf")
        b, a = compress_file(src, out, passwords.get(str(src)) or job.options.get("password"), strength)
        out.unlink(missing_ok=True)
        before += b
        after += a
    job.extra["before"] = before
    job.extra["after"] = after
