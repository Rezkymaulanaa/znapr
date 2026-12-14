# Znapr

*drag, spin, done.*

Alat file ala iLovePDF yang muncul langsung dari File Explorer: drag file sambil menahan **Ctrl**, pilih aksi di roda radial, selesai. Semua diproses **lokal dan offline**, dan file asli tidak pernah ditimpa. Spesifikasi lengkap ada di [PRD.md](PRD.md).

## Stack

- Tauri v2 (Rust) untuk tray, hook global, dan antrean job
- React + TypeScript + Vite, Framer Motion, Zustand, Fluent UI System Icons
- Engine Python 3.14 sebagai sidecar: pikepdf, PyMuPDF, Pillow, pdf2docx, dan img2pdf

## Kebutuhan pengembangan (Windows 10/11)

| Alat | Versi yang dipakai |
|---|---|
| Node.js | 24 LTS |
| Rust (toolchain MSVC) | stable |
| Visual Studio Build Tools | workload "Desktop development with C++" |
| Python | 3.14 |
| WebView2 Runtime | sudah bawaan Windows 11 |

## Menjalankan

```powershell
npm install
npm run tauri dev
```

Engine Python (sekali saja untuk menyiapkan):

```powershell
py -3.14 -m venv engine\.venv
engine\.venv\Scripts\python -m pip install -r engine\requirements.txt
cd engine; .venv\Scripts\python -m pytest
```

Contoh memanggil engine langsung:

```powershell
cd engine
.venv\Scripts\python -m znapr_engine '{"op": "detect"}'
```

Aplikasi berjalan di tray. Menutup jendela hanya menyembunyikannya; pakai menu tray → **Keluar** untuk berhenti.

## Membangun installer

```powershell
# 1. Engine beku (PyInstaller), lalu uji asap semua jenis operasi
cd engine; .venv\Scripts\python build.py; cd ..

# 2. Installer NSIS (per-user, tanpa admin) di src-tauri\target\release\bundle\nsis\ 
npm run tauri build
```

Installer menyertakan engine; data OCR dan LibreOffice diunduh hanya setelah
pengguna setuju. Daftar komponen pihak ketiga: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Struktur

```
src/            Frontend React (windows/, components/, lib/, styles/)
src-tauri/      Backend Rust (tray, hook, overlay, job queue)
engine/         Engine pemrosesan Python (sidecar)
```

## Status

- [x] M0: Fondasi (scaffold, token desain, tray & menu)
- [x] M1: Engine Python + pytest
- [x] M2: Roda di jendela cadangan
- [x] M3: Kartu input & job
- [x] M4: Pemicu global dari Explorer
- [x] M5: Dependensi (Office, LibreOffice, paket OCR)
- [x] M6: Pengaturan & poles
- [x] M7: Rilis 0.1.0 (installer NSIS per-user, 63,6 MB)

### Belum diuji

- Monitor kedua (termasuk monitor dengan scaling berbeda).
- Instalasi bersih di PC lain dan di Windows 10.
- Installer belum ditandatangani, jadi Windows SmartScreen menampilkan peringatan
  "Windows protected your PC" saat instalasi pertama (pilih **More info → Run anyway**).

## Lisensi

Znapr dirilis di bawah [GNU AGPL-3.0](LICENSE). Lisensi ini dipilih karena Znapr memakai
PyMuPDF yang juga berlisensi AGPL-3.0: siapa pun boleh memakai, mengubah,
dan menyebarkan Znapr, asalkan kode sumber turunannya juga dibuka dengan lisensi yang sama.
Rincian lisensi pustaka pihak ketiga ada di PRD Bagian 18.
