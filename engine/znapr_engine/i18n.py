"""Terjemahan pesan engine ke English (Pengaturan > Bahasa antarmuka).

Teks sumber di seluruh engine tetap bahasa Indonesia. Saat perintah membawa `"lang": "en"`,
setiap pesan yang keluar (progres, catatan hasil, error, daftar file gagal) diterjemahkan di
satu tempat ini, sehingga logika operasi tidak perlu diubah. `tests/test_i18n.py` memastikan
setiap pesan Indonesia di source punya pola terjemahan.
"""

from __future__ import annotations

import re

_N = r"(\d+)"
_ANY = r"(.+)"

# (pola Indonesia yang cocok penuh, template English dengan {0}, {1}, ...)
_CATALOG: list[tuple[str, str]] = [
    # ---------- error umum ----------
    (rf"File {_ANY} tidak ditemukan\.", "File {0} was not found."),
    (rf"File {_ANY} tidak bisa dibaca, mungkin rusak\.", "File {0} can't be read; it may be damaged."),
    (rf"PDF {_ANY} terkunci\. Masukkan password\.", "PDF {0} is locked. Enter its password."),
    (rf"Password untuk {_ANY} salah\.", "The password for {0} is incorrect."),
    (rf"PDF {_ANY} tidak terkunci\.", "PDF {0} is not locked."),
    (rf"Tidak bisa menyimpan hasil ke {_ANY}\. Folder mungkin penuh atau tidak bisa ditulisi\.",
     "Can't save the result to {0}. The drive may be full or the folder isn't writable."),
    (r"Perintah bukan JSON yang valid\.", "The command is not valid JSON."),
    (r"Perintah harus berupa objek JSON\.", "The command must be a JSON object."),
    (r"'options' harus berupa objek\.", "'options' must be an object."),
    (rf"Aksi '{_ANY}' tidak dikenal\.", "Unknown action '{0}'."),
    (r"Tidak ada file yang dipilih\.", "No files were selected."),
    (r"Terjadi kesalahan tak terduga saat memproses file\.", "Something unexpected went wrong while processing the file."),
    # ---------- komponen ----------
    (r"Komponen kompresi PDF tidak ditemukan\. Coba pasang ulang Znapr\.",
     "The PDF compression component is missing. Try reinstalling Znapr."),
    (r"Butuh Microsoft Office atau LibreOffice untuk mengubah dokumen ini ke PDF\.",
     "Microsoft Office or LibreOffice is needed to convert this document to PDF."),
    (r"Microsoft Office tidak terdeteksi di perangkat ini\.", "Microsoft Office was not found on this device."),
    (r"Paket OCR belum terpasang\.", "The OCR pack is not installed yet."),
    # ---------- gagal proses ----------
    (rf"Gagal mengompres {_ANY}\.", "Couldn't compress {0}."),
    (rf"Gagal mengubah {_ANY} ke PDF\.", "Couldn't convert {0} to PDF."),
    (rf"Gagal mengubah {_ANY} ke Word\.", "Couldn't convert {0} to Word."),
    (rf"Gagal menyimpan {_ANY} sebagai {_ANY}\.", "Couldn't save {0} as {1}."),
    (rf"Gagal membaca teks di {_ANY}\.", "Couldn't read the text in {0}."),
    (rf"Jenis file {_ANY} belum didukung untuk OCR\.", "OCR doesn't support the file type of {0} yet."),
    (rf"Jenis file {_ANY} belum didukung\.", "The file type of {0} isn't supported yet."),
    (rf"{_ANY} bukan dokumen Office\.", "{0} is not an Office document."),
    # ---------- opsi tidak valid ----------
    (rf"PDF ini hanya punya {_N} halaman\.", "This PDF only has {0} pages."),
    (r"Isi rentang halaman, misalnya 1-3, 5\.", "Enter a page range, for example 1-3, 5."),
    (rf"'{_ANY}' bukan rentang yang valid\. Contoh: 1-3, 5\.", "'{0}' is not a valid range. Example: 1-3, 5."),
    (rf"Rentang '{_ANY}' tidak valid\.", "Range '{0}' is not valid."),
    (r"Level kompresi harus rendah, sedang, atau tinggi\.", "Compression level must be low, medium, or high."),
    (r"Pilih minimal 2 PDF untuk digabung\.", "Choose at least 2 PDFs to merge."),
    (r"Jumlah halaman per bagian harus angka 1 atau lebih\.", "Pages per part must be 1 or more."),
    (r"Mode pisah harus: rentang, setiap halaman, atau setiap N halaman\.",
     "Split mode must be: ranges, every page, or every N pages."),
    (r"Arah putar harus 90° kanan, 90° kiri, atau 180°\.", "Rotation must be 90° right, 90° left, or 180°."),
    (r"Ukuran halaman harus Sesuai gambar, A4, F4, atau Letter\.", "Page size must be Fit image, A4, F4, or Letter."),
    (r"Resolusi harus 72, 150, atau 300 DPI\.", "Resolution must be 72, 150, or 300 DPI."),
    (r"Format gambar harus JPG atau PNG\.", "Image format must be JPG or PNG."),
    (r"Kualitas harus tinggi, sedang, atau rendah\.", "Quality must be high, medium, or low."),
    (r"Isi lebar \(px\) atau persentase\.", "Enter a width (px) or a percentage."),
    (r"Lebar harus angka bulat lebih dari 0\.", "Width must be a whole number above 0."),
    (r"Persentase harus antara 1 dan 1000\.", "Percentage must be between 1 and 1000."),
    (r"Format harus JPG, PNG, atau WEBP\.", "Format must be JPG, PNG, or WEBP."),
    (r"Isi password baru\.", "Enter a new password."),
    (r"Konfirmasi password tidak sama\.", "The passwords don't match."),
    (r"Isi teks watermark\.", "Enter the watermark text."),
    (r"Transparansi harus antara 10% dan 60%\.", "Opacity must be between 10% and 60%."),
    (r"Posisi harus tengah miring, tengah datar, atau pojok kanan bawah\.",
     "Position must be diagonal, center, or bottom right."),
    (r"Ukuran teks harus antara 6 dan 300\.", "Text size must be between 6 and 300."),
    (r"Warna harus kode hex, misalnya #C42B1C\.", "Color must be a hex code, for example #C42B1C."),
    (r"Posisi harus bawah tengah, bawah kanan, atau atas kanan\.",
     "Position must be bottom center, bottom right, or top right."),
    (r"Format nomor tidak dikenal\.", "Unknown number format."),
    (r"Halaman mulai harus angka 1 atau lebih\.", "Start page must be 1 or more."),
    (r"Angka awal harus angka 0 atau lebih\.", "Starting number must be 0 or more."),
    (r"Ukuran nomor harus antara 6 dan 72\.", "Number size must be between 6 and 72."),
    (r"Bahasa OCR harus Indonesia, Inggris, atau keduanya\.", "OCR language must be Indonesian, English, or both."),
    (r"Ukuran thumbnail harus 16–512 px\.", "Thumbnail size must be 16–512 px."),
    (r"Ukuran thumbnail harus 32–512 px\.", "Thumbnail size must be 32–512 px."),
    (r"Halaman awal harus angka 1 atau lebih\.", "Start page must be 1 or more."),
    (r"Jumlah halaman per permintaan harus 1–48\.", "Pages per request must be 1–48."),
    (r"Pratinjau hanya untuk watermark dan nomor halaman\.", "Preview is only available for watermark and page numbers."),
    # ---------- catatan hasil ----------
    (r"File sudah optimal\.", "The file is already optimized."),
    (rf"{_N} dari {_N} berhasil\.", "{0} of {1} succeeded."),
    # ---------- progres ----------
    (r"Selesai", "Done"),
    (r"Menyimpan", "Saving"),
    (r"Mengunci", "Locking"),
    (r"Membuka kunci", "Unlocking"),
    (r"Menggabungkan", "Merging"),
    (r"Menyusun PDF", "Building PDF"),
    (rf"Mengompres halaman {_N}/{_N}", "Compressing page {0}/{1}"),
    (rf"Mengompres gambar {_N}/{_N}", "Compressing image {0}/{1}"),
    (r"Kekuatan kompresi harus 0–100\.", "Compression strength must be 0–100."),
    (rf"Membaca teks halaman {_N}/{_N}", "Reading text on page {0}/{1}"),
    (rf"Halaman {_N}/{_N}", "Page {0}/{1}"),
    (rf"Menggabungkan {_ANY}", "Merging {0}"),
    (rf"Membuat bagian {_ANY}", "Creating part {0}"),
    (rf"Menyiapkan {_ANY}", "Preparing {0}"),
    (rf"Mengompres {_ANY}", "Compressing {0}"),
    (rf"Mengubah ukuran {_ANY}", "Resizing {0}"),
    (rf"Mengubah {_ANY}", "Converting {0}"),
]

_COMPILED = [(re.compile(rf"^{pattern}$", re.DOTALL), english) for pattern, english in _CATALOG]
_BATCH_PREFIX = re.compile(r"^(\[\d+/\d+\] )(.*)$", re.DOTALL)

_lang = "id"


def set_lang(lang: object) -> None:
    global _lang
    _lang = "en" if lang == "en" else "id"


def translate(message: str) -> str:
    """Terjemahkan satu pesan jika bahasa English aktif; pesan tanpa pola dikembalikan apa adanya."""
    if _lang != "en" or not message:
        return message
    prefix = ""
    m = _BATCH_PREFIX.match(message)
    if m:  # "[2/5] Mengompres halaman 3/10" → pertahankan penanda batch
        prefix, message = m.groups()
    whole = _translate_one(message)
    if whole is not None:
        return prefix + whole
    # Catatan hasil bisa berisi beberapa kalimat yang digabung ("File sudah optimal. 1 dari 2 berhasil.").
    parts = re.split(r"(?<=\.) (?=\S)", message)
    return prefix + " ".join(_translate_one(p) or p for p in parts)


def _translate_one(message: str) -> str | None:
    for pattern, english in _COMPILED:
        m = pattern.match(message)
        if m:
            return english.format(*m.groups())
    return None


def translate_event(event: dict) -> dict:
    """Terjemahkan semua teks di satu event JSON Lines (message & failures[].message)."""
    if _lang != "en":
        return event
    out = dict(event)
    if isinstance(out.get("message"), str):
        out["message"] = translate(out["message"])
    if isinstance(out.get("failures"), list):
        out["failures"] = [{**f, "message": translate(f.get("message", ""))} for f in out["failures"]]
    return out
