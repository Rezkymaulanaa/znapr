# Komponen pihak ketiga

Znapr dirilis di bawah [GNU AGPL-3.0](LICENSE). Installer Znapr menyertakan komponen berikut,
masing-masing dengan lisensinya sendiri. Kode sumber Znapr tersedia di repositori proyek ini.

## Dibundel di installer

| Komponen | Dipakai untuk | Lisensi |
|---|---|---|
| [Ghostscript](https://www.ghostscript.com/) | Compress PDF | AGPL-3.0 |
| [PyMuPDF](https://pymupdf.readthedocs.io/) / MuPDF (termasuk mesin Tesseract bawaannya) | PDF → gambar, watermark, nomor halaman, OCR, pratinjau | AGPL-3.0 |
| [pikepdf](https://github.com/pikepdf/pikepdf) / qpdf | Merge, split, rotate, kunci & buka kunci | MPL-2.0 / Apache-2.0 |
| [pdf2docx](https://github.com/ArtifexSoftware/pdf2docx) | PDF → Word | Apache-2.0 |
| [python-docx](https://github.com/python-openxml/python-docx) | PDF → Word | MIT |
| [OpenCV](https://opencv.org/) (opencv-python-headless) | Dipakai pdf2docx | Apache-2.0 |
| [NumPy](https://numpy.org/) | Dipakai pdf2docx & OpenCV | BSD-3-Clause |
| [Pillow](https://python-pillow.org/) | Kompres & ubah ukuran gambar | MIT-CMU (HPND) |
| [img2pdf](https://gitlab.mister-muffin.de/josch/img2pdf) | Gambar → PDF | LGPL-3.0 |
| [lxml](https://lxml.de/) | Dipakai python-docx | BSD-3-Clause |
| [fontTools](https://github.com/fonttools/fonttools) | Dipakai pdf2docx | MIT |
| [pywin32](https://github.com/mhammond/pywin32) | Office → PDF lewat Microsoft Office (COM) | PSF |
| [Python](https://www.python.org/) | Runtime engine | PSF-2.0 |
| [Tauri](https://tauri.app/) | Kerangka aplikasi | MIT / Apache-2.0 |
| [React](https://react.dev/) | Antarmuka | MIT |
| [Framer Motion](https://motion.dev/) | Animasi | MIT |
| [Zustand](https://github.com/pmndrs/zustand) | State antarmuka | MIT |
| [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons) | Ikon | MIT |

## Diunduh hanya setelah pengguna setuju

| Komponen | Sumber | Lisensi |
|---|---|---|
| Data bahasa OCR `ind` & `eng` (tessdata_fast 4.1.0) | github.com/tesseract-ocr/tessdata_fast | Apache-2.0 |
| LibreOffice (bila Microsoft Office tidak ada) | download.documentfoundation.org | MPL-2.0 |

## Komponen sistem

- **Microsoft Edge WebView2 Runtime**: bawaan Windows 11; installer memasangnya di Windows 10 bila belum ada.
- **Microsoft Office**: tidak dibundel. Dipakai bila sudah terpasang di perangkat.
