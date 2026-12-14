# PRD — Znapr: Alat File di Ujung Drag

> **Nama aplikasi:** Znapr (dibaca "znep-er")
> **Tagline:** *drag, spin, done.*
> **Versi dokumen:** 1.0 — 10 Desember 2026
> **Pemilik produk:** Alif
> **Platform:** Windows 10 (22H2) & Windows 11
> **Teknologi:** Tauri v2 (Rust) + React + TypeScript + Vite + Framer Motion, dengan *engine* pemrosesan Python sebagai sidecar

---

## 1. Ringkasan

Znapr adalah aplikasi desktop yang menghadirkan fitur-fitur ala iLovePDF (kompres, gabung, pisah, konversi, OCR, password, watermark, nomor halaman, dan lainnya) **langsung dari File Explorer**. Pengguna cukup men-drag file sambil menahan tombol pemicu (default **Ctrl**). Sebuah **roda radial berefek kaca ala Windows 11** muncul di dekat kursor, lalu file dilepas ke irisan aksi yang diinginkan. File diproses **secara lokal dan offline**, dan hasilnya disimpan di folder yang sama tanpa menimpa file asli.

## 2. Masalah

- Layanan web seperti iLovePDF mengharuskan file **diunggah ke internet**. Ini berisiko untuk dokumen pribadi (KTP, slip gaji, dokumen kantor) dan tidak bisa dipakai tanpa koneksi.
- Alurnya panjang: buka browser → buka situs → pilih tools → upload → tunggu → download → pindahkan file.
- Aplikasi PDF desktop umumnya berat, berbayar, atau antarmukanya rumit.

## 3. Tujuan

1. Aksi file umum selesai dalam **satu gerakan drag** dari Explorer.
2. **100% offline**. Tidak ada file yang dikirim keluar perangkat.
3. Tampilan **cantik dan animatif** yang terasa menyatu dengan Windows 11.
4. File asli **tidak pernah diubah atau ditimpa**.

### Bukan tujuan (di luar cakupan rilis 1.0)
- Dukungan macOS/Linux.
- Edit isi PDF (mengubah teks, menggambar, tanda tangan).
- Sinkronisasi cloud, akun pengguna, atau pembayaran.
- Integrasi menu klik kanan Explorer (kandidat versi berikutnya).

## 4. Target pengguna

| Persona | Kebutuhan |
|---|---|
| Mahasiswa | Gabung bab skripsi, kompres PDF agar muat di batas upload, beri nomor halaman |
| Staf kantor / admin | Konversi Word/Excel ke PDF, kunci dokumen sebelum dikirim, watermark "DRAFT" |
| Pencari kerja | Kompres CV & ijazah, scan KTP jadi PDF, watermark "Untuk lamaran PT X" |
| Admin online shop | Kompres & ubah ukuran foto produk secara massal |

## 5. Daftar fitur (semua masuk rilis 1.0)

### 5.1 Inti PDF
| ID | Fitur | Deskripsi | Butuh input? |
|---|---|---|---|
| PDF-01 | **Compress** | Perkecil ukuran PDF. Level: Rendah (kualitas tinggi), Sedang (default), Tinggi (ukuran terkecil), atau Atur sendiri (slider 0–100); kartu menampilkan perkiraan ukuran hasil sebelum diproses | Ya (level, bisa dilewati dengan Enter = default) |
| PDF-02 | **Merge** | Gabungkan 2+ PDF menjadi satu. Urutan default = urutan nama file; bisa diubah dengan drag di kartu | Ya (urutan) |
| PDF-03 | **Split** | Pisah PDF: per rentang (mis. `1-3, 5, 8-10`), setiap halaman, atau setiap N halaman | Ya |
| PDF-04 | **Rotate** | Putar 90° kanan / 90° kiri / 180°; semua halaman atau halaman tertentu | Ya |

### 5.2 Konversi dokumen
| ID | Fitur | Deskripsi | Butuh input? |
|---|---|---|---|
| DOC-01 | **Office → PDF** | Word (`.doc/.docx`), Excel (`.xls/.xlsx`), PowerPoint (`.ppt/.pptx`), juga `.odt/.ods/.odp`, ke PDF | Tidak |
| DOC-02 | **PDF → Word** | Ubah PDF ke `.docx` yang bisa diedit | Tidak |
| DOC-03 | **Gabung jadi satu PDF** | Banyak dokumen Office (atau campuran Office + PDF + gambar) → satu PDF | Ya (urutan) |

### 5.3 Gambar
| ID | Fitur | Deskripsi | Butuh input? |
|---|---|---|---|
| IMG-01 | **Gambar → PDF** | JPG/PNG/WEBP/BMP/TIFF ke PDF. Banyak gambar → satu PDF (satu gambar per halaman). Ukuran halaman: Sesuai gambar / A4 / F4 / Letter; orientasi otomatis | Ya (ukuran halaman & urutan) |
| IMG-02 | **PDF → Gambar** | Setiap halaman PDF jadi JPG/PNG. Resolusi: 72 / 150 (default) / 300 DPI | Ya |
| IMG-03 | **Kompres gambar** | Perkecil ukuran file gambar. Kualitas: Rendah / Sedang / Tinggi | Ya |
| IMG-04 | **Ubah ukuran / format** | Ubah lebar (px) atau persentase, dengan rasio terkunci; ubah format ke JPG/PNG/WEBP | Ya |

### 5.4 Lanjutan
| ID | Fitur | Deskripsi | Butuh input? |
|---|---|---|---|
| ADV-01 | **OCR** | PDF hasil scan atau gambar → PDF yang teksnya bisa dicari dan disalin. Bahasa: Indonesia + Inggris | Tidak (bahasa diatur di Pengaturan) |
| ADV-02 | **Kunci (password)** | Lindungi PDF dengan kata sandi (AES-256). Input sandi 2x untuk konfirmasi | Ya |
| ADV-03 | **Buka kunci** | Hapus password dari PDF (pengguna harus tahu sandinya) | Ya |
| ADV-04 | **Watermark** | Teks transparan di setiap halaman. Opsi: teks, transparansi (10–60%), posisi (tengah miring / tengah datar / pojok kanan bawah), ukuran, warna | Ya |
| ADV-05 | **Nomor halaman** | Opsi: posisi (bawah tengah default / bawah kanan / atas kanan), format (`1` / `Halaman 1` / `1 dari 20`), mulai menomori dari halaman ke-N, angka awal | Ya |

## 6. Roda kontekstual (isi roda menyesuaikan jenis file)

Roda utama berisi **maksimal 6 irisan**. Irisan bertanda ▸ membuka **cincin kedua** (sub-roda).

| File yang di-drag | Irisan roda utama |
|---|---|
| **1 PDF** | Compress · Split · Rotate · Convert ▸ (Word, Gambar) · Keamanan ▸ (Kunci, Buka kunci, Watermark) · Lainnya ▸ (OCR, Nomor halaman) |
| **2+ PDF** | Merge · Compress (semua) · Rotate (semua) · Convert ▸ (Word, Gambar) · Keamanan ▸ (Kunci, Buka kunci, Watermark) · Lainnya ▸ (OCR, Nomor halaman) |
| **1+ dokumen Office** | Ke PDF · Gabung jadi satu PDF (jika 2+) |
| **1+ gambar** | Ke PDF · Kompres · Ubah ukuran/format · OCR |
| **Campuran** (PDF/Office/gambar) | Gabung jadi satu PDF · Ke PDF (masing-masing) |
| **Tidak didukung** | Roda tetap muncul dengan pesan "Jenis file ini belum didukung" dan semua irisan nonaktif |

Aturan:
- Aksi yang tidak berlaku ditampilkan **abu-abu** (nonaktif) atau tidak ditampilkan sama sekali.
- **Batch:** aksi satu-file (Compress, Rotate, Kunci, dll.) yang menerima banyak file dijalankan untuk masing-masing file.
- **PDF terkunci** yang di-drag: aksi apa pun selain *Buka kunci* akan meminta sandi lebih dulu.

## 7. Alur interaksi

### 7.1 Alur utama
1. Pengguna menekan mouse di atas file di File Explorer (atau Desktop) dan mulai men-drag.
2. Saat drag berlangsung, pengguna **menahan tombol pemicu** (default **Ctrl**, bisa diubah di Pengaturan).
3. **Roda muncul** berpusat di posisi kursor (animasi buka ≤ 200 ms).
4. Kursor diarahkan ke irisan. Irisan menyala (highlight). Jika irisan punya ▸, diam **350 ms** untuk membuka cincin kedua.
5. File dilepas di irisan:
   - Aksi **tanpa input** → langsung diproses.
   - Aksi **dengan input** → muncul **kartu kaca** di dekat kursor. Isi opsi lalu tekan **Enter** atau tombol *Proses*. **Esc** untuk batal.
6. Roda mengecil menjadi **pil progres** kecil di pojok kanan bawah (di atas taskbar) yang menampilkan nama aksi, persentase, dan tombol batal.
7. Selesai → **notifikasi Windows**: "Selesai — laporan_compressed.pdf (dari 12,4 MB jadi 2,1 MB)" dengan tombol **Buka file** dan **Buka folder**.

### 7.2 Membatalkan
- Melepas file di **pusat roda** (hub) atau di luar roda = batal; tidak ada yang diproses dan file tetap di tempatnya.
- Menekan **Esc** selama roda tampil = roda tertutup.
- Melepas tombol pemicu sebelum menyentuh roda → roda tetap tampil selama drag masih berlangsung (agar pengguna tidak perlu terus menahan tombol).

### 7.3 Jendela cadangan (untuk pengujian & aksesibilitas)
- Klik ikon tray → buka **jendela Znapr** berisi area drop besar. File yang di-drag ke sini menampilkan roda yang sama tanpa perlu tombol pemicu.
- Menu tray: Buka Znapr · Riwayat · Pengaturan · Jeda/Lanjutkan pemicu · Keluar.

### 7.4 State machine pemicu global
```
IDLE
  └─(mouse down di jendela explorer.exe / desktop)→ ARMED
ARMED
  ├─(mouse up)→ IDLE
  └─(gerak > 8 px sambil tombol mouse tertahan)→ DRAGGING
DRAGGING
  ├─(mouse up)→ IDLE
  └─(tombol pemicu ditekan)→ WHEEL_VISIBLE   [tampilkan overlay]
WHEEL_VISIBLE
  ├─(drop di irisan aktif)→ INPUT_CARD atau PROCESSING
  ├─(drop di hub / luar roda / Esc)→ IDLE    [sembunyikan overlay]
INPUT_CARD
  ├─(Enter / Proses)→ PROCESSING
  └─(Esc / Batal)→ IDLE
PROCESSING → DONE / ERROR → IDLE
```

## 8. Arsitektur teknis

### 8.1 Gambaran umum
```
┌───────────────────────────── Tauri App (Rust) ─────────────────────────────┐
│  Tray icon & menu │ Global mouse/keyboard hook │ Window manager │ Job queue │
│                   │ (WH_MOUSE_LL, WH_KEYBOARD_LL)│ (overlay, card)│ Notifikasi│
└───────────┬─────────────────────────────────────────────┬──────────────────┘
            │ Tauri events/commands                       │ spawn + stdin/stdout JSON
┌───────────▼──────────────┐                 ┌────────────▼─────────────────────┐
│ Frontend (React + TS)    │                 │ Engine sidecar (Python → .exe)   │
│ Roda, kartu input, pil   │                 │ pikepdf, PyMuPDF, Pillow,        │
│ progres, pengaturan,     │                 │ pdf2docx, img2pdf                │
│ riwayat (Framer Motion)  │                 │ + Tesseract (via PyMuPDF),       │
└──────────────────────────┘                 │   MS Office (COM) / LibreOffice  │
                                             └──────────────────────────────────┘
```

### 8.2 Komponen Rust (src-tauri)
- **Hook global** dengan crate `windows` (windows-rs): `SetWindowsHookExW(WH_MOUSE_LL)` dan `WH_KEYBOARD_LL` di thread khusus dengan message loop sendiri. Periksa proses jendela di bawah kursor saat mouse down (`WindowFromPoint` → `GetWindowThreadProcessId` → nama proses `explorer.exe`) agar hanya drag dari Explorer/Desktop yang memicu.
- **Overlay window**: jendela Tauri `transparent: true`, `decorations: false`, `alwaysOnTop: true`, `skipTaskbar: true`, `focus: false`, seukuran monitor tempat kursor berada (dukung multi-monitor dan DPI scaling). Disembunyikan saat idle dan **tidak di-destroy** (agar cepat muncul).
  - ⚠️ Area yang benar-benar transparan (alpha 0) bisa meneruskan klik/drop ke jendela di belakangnya. Beri latar overlay **alpha sangat kecil** (mis. `rgba(0,0,0,0.01)`) agar drop tertangkap.
- **Penerimaan drop**: gunakan event drag-drop bawaan Tauri v2 (`onDragDropEvent`: `enter` membawa daftar path, `over` membawa posisi, `drop` membawa path + posisi). Posisi dikirim ke frontend untuk *hit-testing* irisan.
- **Job queue**: antrean FIFO, maksimal 2 job paralel; setiap job memanggil engine sidecar, membaca progres baris per baris (JSON Lines), dan bisa dibatalkan (kill proses + hapus file sementara).
- **Notifikasi**: `tauri-plugin-notification` dengan aksi Buka file / Buka folder (`explorer.exe /select,"path"`).
- **Autostart**: `tauri-plugin-autostart`.
- **Single instance**: `tauri-plugin-single-instance`.

### 8.3 Frontend (src)
- React 18 + TypeScript + Vite.
- Animasi: **Framer Motion** (spring physics).
- Ikon: **Fluent UI System Icons** (lisensi MIT) agar senada dengan Windows 11.
- State: Zustand.
- Halaman/jendela: `Overlay` (roda + kartu input), `ProgressPill`, `MainWindow` (area drop cadangan + riwayat), `Settings`.
- Roda digambar dengan **SVG** (path arc per irisan) agar hit-testing presisi dan animasi tajam di semua DPI.

### 8.4 Engine sidecar (engine/)
- Python 3.14, dikemas menjadi `znapr-engine.exe` dengan **PyInstaller** (`--onedir` untuk startup cepat), didaftarkan sebagai `externalBin` di Tauri.
- **Protokol**: satu perintah JSON lewat argumen/stdin, progres dan hasil lewat stdout sebagai JSON Lines.

Contoh perintah:
```json
{"op": "compress_pdf", "inputs": ["C:\\Users\\Alif\\Documents\\laporan.pdf"], "options": {"level": "medium"}, "output_dir": "C:\\Users\\Alif\\Documents"}
```
Contoh keluaran:
```json
{"type": "progress", "percent": 40, "message": "Mengompres gambar halaman 4/10"}
{"type": "result", "outputs": ["C:\\Users\\Alif\\Documents\\laporan_compressed.pdf"], "stats": {"before_bytes": 13002342, "after_bytes": 2201554}}
{"type": "error", "code": "PDF_ENCRYPTED", "message": "PDF ini terkunci. Masukkan password."}
```

**Pemetaan operasi → pustaka**
| Operasi | Pustaka / alat |
|---|---|
| `compress_pdf` | pikepdf + Pillow: hanya foto yang diperkecil ke DPI target (dihitung dari ukuran tampil di halaman) dan di-encode ulang ke JPEG; teks, vektor, font, dan transparansi tidak disentuh. Kekuatan 0–100 (preset 25/50/75) → 300→72 DPI, kualitas 92→35. `compress_estimate` menjalankan proses yang sama untuk perkiraan ukuran. Jika hasil lebih besar dari asli, kembalikan file asli + pesan "Sudah optimal". (Direvisi 14 Des 2026: Ghostscript diganti karena merusak soft mask transparansi dan lambat.) |
| `merge_pdf`, `split_pdf`, `rotate_pdf` | pikepdf |
| `office_to_pdf` | Microsoft Office via COM (PowerShell / `pywin32`) bila terpasang; jika tidak, LibreOffice `soffice --headless --convert-to pdf` |
| `pdf_to_word` | pdf2docx |
| `images_to_pdf` | img2pdf + Pillow (koreksi orientasi EXIF) |
| `pdf_to_images` | PyMuPDF (`get_pixmap(dpi=...)`) |
| `compress_image`, `resize_image` | Pillow (pertahankan metadata orientasi; WEBP/JPG quality) |
| `ocr` | Tesseract (`ind` + `eng`) + PyMuPDF untuk menyusun PDF bertext-layer |
| `lock_pdf`, `unlock_pdf` | pikepdf (AES-256) |
| `watermark_pdf`, `page_numbers` | PyMuPDF (`insert_text` / `insert_textbox` dengan opacity & rotasi) |

### 8.5 Dependensi berat (diunduh sesuai kebutuhan)
| Dependensi | Dipakai untuk | Strategi |
|---|---|---|
| Microsoft Office | Office → PDF | Dideteksi otomatis (registry/COM). Prioritas utama |
| LibreOffice | Office → PDF (cadangan) | Jika Office tidak ada: tampilkan dialog "Butuh LibreOffice (± 350 MB). Unduh sekarang?" → unduh dari situs resmi **hanya setelah pengguna setuju** |
| Tesseract + data bahasa `ind`, `eng` | OCR | Diunduh pertama kali OCR dipakai, dengan persetujuan pengguna |

Satu-satunya akses internet aplikasi adalah unduhan dependensi di atas dan hanya setelah pengguna setuju. Pemrosesan file selalu lokal.

## 9. Desain visual — "Kaca ala Windows 11"

### 9.1 Prinsip
Tenang, ringan, dan menyatu dengan Windows 11. Kesan "mewah" datang dari **blur kaca, cahaya lembut, dan gerak berbasis pegas (spring)**, bukan dari warna yang ramai.

### 9.2 Token desain
| Token | Terang | Gelap |
|---|---|---|
| Permukaan kaca | `rgba(255,255,255,0.62)` + `backdrop-filter: blur(28px) saturate(160%)` | `rgba(32,32,32,0.58)` + blur sama |
| Garis tepi | `1px rgba(255,255,255,0.55)` (inner) | `1px rgba(255,255,255,0.10)` |
| Bayangan | `0 16px 48px rgba(0,0,0,0.18)` | `0 16px 48px rgba(0,0,0,0.45)` |
| Teks utama | `#1B1B1B` | `#FFFFFF` |
| Teks sekunder | `rgba(0,0,0,0.6)` | `rgba(255,255,255,0.7)` |
| Aksen | Warna aksen Windows pengguna (dibaca dari registry `AccentColor`), cadangan `#0067C0` | cadangan `#4CC2FF` |
| Nonaktif | opacity 0.35 | opacity 0.35 |
| Font | **Segoe UI Variable** (Display untuk label, Text untuk isi) | sama |
| Radius kartu | 12 px | 12 px |

- Tema mengikuti Windows (terang/gelap) secara otomatis, bisa dikunci di Pengaturan.
- Pada perangkat yang `backdrop-filter`-nya berat, gunakan cadangan permukaan solid dengan opacity 0.92.

### 9.3 Anatomi roda
- **Hub tengah** (Ø 88 px): ikon jenis file + jumlah file ("3 PDF"), berfungsi juga sebagai zona batal (ikon ✕ muncul saat di-hover).
- **Cincin utama** (Ø dalam 96 px, Ø luar 300 px): 2–6 irisan dengan celah 4 px antar irisan. Setiap irisan berisi ikon Fluent 28 px + label 12 px.
- **Cincin kedua** (Ø luar 440 px): hanya muncul di busur irisan induk, berisi 2–4 sub-aksi.
- **Tooltip deskripsi** di bawah roda: menjelaskan aksi yang sedang di-hover (mis. "Perkecil ukuran PDF tanpa mengubah isi").

### 9.4 Spesifikasi animasi
| Momen | Animasi | Durasi / parameter |
|---|---|---|
| Roda muncul | Scale 0.6 → 1 + opacity 0 → 1 + blur 8px → 0; irisan muncul berurutan searah jarum jam | Spring `stiffness 420, damping 30`; stagger 25 ms per irisan; total ≤ 200 ms |
| Hover irisan | Irisan terangkat (scale 1.06, bergeser 4 px keluar dari pusat), isian aksen 18%, glow halus di tepi luar, ikon sedikit membesar | 120 ms |
| Membuka cincin kedua | Busur mengembang dari tepi irisan induk (clip-path / stroke-dashoffset), sub-irisan fade + slide keluar | 220 ms, stagger 30 ms |
| Indikator tunggu ▸ | Garis progres tipis melingkar di tepi irisan selama 350 ms sebelum cincin kedua terbuka | linear 350 ms |
| Drop berhasil | Irisan berdenyut (scale 1.1 → 1), riak (ripple) aksen menyebar dari titik drop, lalu roda "tersedot" mengecil ke arah pil progres | 180 ms + 260 ms |
| Kartu input muncul | Muncul dari irisan yang dipilih (shared layout animation) lalu membesar menjadi kartu | Spring 300 ms |
| Pil progres | Cincin progres melingkar + persentase; saat selesai, cincin berubah menjadi centang (path morph) | 400 ms |
| Error | Pil bergetar horizontal ±4 px 3 kali, warna kritis `#C42B1C` | 300 ms |
| Batal | Roda mengecil + fade ke hub | 150 ms |

- Target **60 fps**; gunakan hanya `transform` dan `opacity` untuk animasi utama.
- Hormati pengaturan Windows "Efek animasi" mati / `prefers-reduced-motion`: ganti semua animasi gerak dengan fade 100 ms.

### 9.5 Kartu input
- Lebar 320 px, kaca yang sama dengan roda, judul aksi + ikon di kiri atas.
- Kontrol bergaya Fluent: *segmented control* (level kompresi, posisi), *slider* (transparansi watermark), *text field* (password, rentang halaman), *list* yang bisa diurutkan dengan drag (urutan merge, dengan thumbnail halaman pertama).
- Fokus otomatis ke kontrol pertama; **Enter = Proses**, **Esc = Batal**, Tab berpindah kontrol.
- Validasi langsung (mis. rentang "1-3, 5" valid; "0-2" tidak valid → pesan merah di bawah field).
- Pratinjau kecil jika relevan (watermark & nomor halaman menampilkan halaman pertama dengan efek yang diterapkan).

## 10. Penamaan & penyimpanan hasil

| Aksi | Nama file hasil |
|---|---|
| Compress PDF | `nama_compressed.pdf` |
| Merge / Gabung | `merged_YYYYMMDD-HHmm.pdf` (di folder file pertama) |
| Split | Folder `nama_split/` berisi `nama_1-3.pdf`, `nama_5.pdf`, … |
| Rotate | `nama_rotated.pdf` |
| Office → PDF / Gambar → PDF | `nama.pdf` |
| PDF → Word | `nama.docx` |
| PDF → Gambar | Folder `nama_images/` berisi `nama_hal-01.jpg`, … |
| Kompres gambar | `nama_compressed.jpg` |
| Ubah ukuran/format | `nama_1080px.webp` |
| OCR | `nama_ocr.pdf` |
| Kunci / Buka kunci | `nama_locked.pdf` / `nama_unlocked.pdf` |
| Watermark | `nama_watermark.pdf` |
| Nomor halaman | `nama_numbered.pdf` |

- Jika nama sudah ada → tambahkan ` (1)`, ` (2)`, dst. **File asli tidak pernah ditimpa.**
- Proses ditulis ke file sementara (`%TEMP%\znapr\`) lalu dipindahkan setelah sukses, sehingga tidak ada file setengah jadi.
- Lokasi hasil default = folder yang sama; bisa diubah di Pengaturan ke folder tetap (mis. `Documents\Znapr`).

## 11. Pengaturan
- **Tombol pemicu:** Ctrl (default) / Alt / Shift / Ctrl+Shift / Tombol mouse samping (XButton1).
- Jalankan saat Windows menyala (default: aktif).
- Tema: Ikuti Windows / Terang / Gelap.
- Lokasi hasil: Folder yang sama / Folder tetap.
- Akhiran nama file (bisa diedit per aksi).
- Level kompresi PDF default & kualitas gambar default.
- Bahasa OCR (Indonesia, Inggris, keduanya).
- Mesin Office: Otomatis / Microsoft Office / LibreOffice, dengan status terdeteksi atau tidak.
- Animasi: Penuh / Dikurangi / Ikuti Windows.
- Bahasa antarmuka: Indonesia (default), English.
- Riwayat: simpan 50 aksi terakhir (nama file, aksi, waktu, hasil) dengan tombol Buka folder; bisa dihapus.

## 12. Penanganan error
| Situasi | Perilaku |
|---|---|
| PDF terkunci (aksi selain Buka kunci) | Kartu meminta password; salah 3x → batal dengan pesan |
| File rusak / tidak bisa dibaca | Notifikasi error: "File X tidak bisa dibaca, mungkin rusak." |
| Office & LibreOffice tidak ada | Dialog tawaran unduh LibreOffice |
| Tesseract belum ada | Dialog tawaran unduh paket OCR |
| Batch, sebagian gagal | Notifikasi: "8 dari 10 berhasil" + tombol "Lihat detail" (membuka Riwayat) |
| Disk penuh / folder tanpa izin tulis | Tawarkan simpan ke `Documents\Znapr` |
| Hasil kompres lebih besar dari asli | Simpan salinan asli dengan nama `_compressed` dan beri tahu "File sudah optimal" |
| Engine crash | Job ditandai gagal, file sementara dibersihkan, aplikasi utama tetap berjalan |

Semua pesan error ditulis dalam bahasa Indonesia yang sederhana, tanpa istilah teknis.

## 13. Kebutuhan non-fungsional
| Aspek | Target |
|---|---|
| Waktu roda muncul setelah tombol pemicu ditekan | ≤ 150 ms |
| Animasi | 60 fps di laptop kelas menengah (i3 gen 10 / Ryzen 3, RAM 8 GB) |
| RAM saat idle (tray) | ≤ 200 MB (direvisi 11 Des 2026 dari ≤ 80 MB: biaya dasar WebView2 ±165 MB selama overlay dibiarkan hidup agar roda muncul ≤ 150 ms; terukur 191 MB) |
| CPU saat idle | ≈ 0% (hook ringan, tanpa polling) |
| Compress PDF 10 MB / 20 halaman | ≤ 5 detik |
| Merge 10 PDF @ 1 MB | ≤ 2 detik |
| Ukuran installer (tanpa LibreOffice/Tesseract) | ≤ 150 MB |
| Privasi | Tidak ada telemetri; tidak ada unggahan file |
| Keandalan | File asli tidak pernah dimodifikasi; drag-drop biasa di Explorer tidak terganggu saat tombol pemicu tidak ditekan |
| Aksesibilitas | Semua kartu bisa dioperasikan dengan keyboard; kontras teks ≥ 4.5:1; jendela cadangan untuk pengguna yang sulit drag sambil menahan tombol |

## 14. Struktur repositori
```
znapr/
├─ PRD.md
├─ package.json
├─ src/                      # Frontend React
│  ├─ windows/
│  │  ├─ Overlay.tsx         # Roda + kartu input
│  │  ├─ ProgressPill.tsx
│  │  ├─ MainWindow.tsx      # Area drop cadangan + Riwayat
│  │  └─ Settings.tsx
│  ├─ components/wheel/      # Wheel.tsx, Slice.tsx, SubRing.tsx, Hub.tsx, geometry.ts
│  ├─ components/cards/      # CompressCard.tsx, MergeCard.tsx, ... satu per aksi
│  ├─ lib/actions.ts         # Definisi aksi & aturan roda kontekstual (Bagian 6)
│  ├─ lib/fileTypes.ts
│  └─ styles/tokens.css      # Token desain (Bagian 9.2)
├─ src-tauri/
│  ├─ src/
│  │  ├─ main.rs
│  │  ├─ hook.rs             # Hook mouse/keyboard global + state machine (7.4)
│  │  ├─ overlay.rs          # Manajemen jendela overlay & multi-monitor
│  │  ├─ jobs.rs             # Antrean job & komunikasi sidecar
│  │  ├─ deps.rs             # Deteksi/unduh Office, LibreOffice, Tesseract
│  │  └─ tray.rs
│  ├─ binaries/              # znapr-engine.exe (sidecar)
│  └─ tauri.conf.json
└─ engine/                   # Python
   ├─ znapr_engine/
   │  ├─ cli.py              # Parsing perintah JSON & keluaran JSON Lines
   │  ├─ ops/                # pdf_core.py, convert.py, images.py, ocr.py, security.py, stamp.py
   │  └─ naming.py           # Aturan nama file hasil (Bagian 10)
   ├─ tests/                 # pytest + file contoh di tests/fixtures/
   └─ build.spec             # PyInstaller
```

## 15. Urutan pengerjaan (milestone)

Semua fitur masuk rilis 1.0. Urutan ini untuk pengembangan bertahap agar setiap tahap bisa diuji.

| Milestone | Isi | Selesai bila |
|---|---|---|
| **M0 — Fondasi** | Scaffold Tauri v2 + React + TS; struktur folder; token desain; ikon tray & menu | Aplikasi jalan, ikon tray muncul |
| **M1 — Engine** | Semua operasi di Bagian 8.4 sebagai CLI Python + pytest untuk tiap operasi + aturan penamaan | `pytest` lulus untuk semua operasi dengan file contoh |
| **M2 — Roda di jendela cadangan** | Komponen roda SVG lengkap dengan animasi, roda kontekstual, cincin kedua, hit-testing; drop di MainWindow → panggil engine | Semua aksi bisa dijalankan dari jendela cadangan |
| **M3 — Kartu input & job** | Semua kartu input, antrean job, pil progres, notifikasi, riwayat, batal | Alur 7.1 langkah 5–7 berjalan lengkap |
| **M4 — Pemicu global** | Hook mouse/keyboard, deteksi drag dari Explorer, overlay transparan multi-monitor & DPI | Drag dari Explorer + Ctrl → roda muncul ≤ 150 ms; drag biasa tanpa Ctrl tidak terganggu |
| **M5 — Dependensi** | Deteksi MS Office (COM), alur unduh LibreOffice & Tesseract dengan persetujuan | Konversi Office & OCR berhasil di laptop dengan dan tanpa MS Office |
| **M6 — Pengaturan & poles** | Halaman Pengaturan, autostart, tema, reduced motion, bahasa, penanganan error Bagian 12 | Semua kriteria penerimaan Bagian 16 lulus |
| **M7 — Rilis** | Bundel PyInstaller, installer NSIS/MSI, uji di Windows 10 & 11 bersih | Installer terpasang dan semua fitur jalan di mesin yang baru di-install |

## 16. Kriteria penerimaan (ringkas)
Status per 14 Des 2026 (versi 0.1.0, diuji di Windows 11 Home, satu monitor):

- [x] Drag 1 PDF dari Explorer + tahan Ctrl → roda PDF tampil dengan 6 irisan sesuai Bagian 6.
- [x] Drag tanpa Ctrl → perilaku drag-drop Windows normal, roda tidak muncul.
- [x] Drop di hub atau tekan Esc → tidak ada yang diproses.
- [x] Compress PDF 10 MB menghasilkan file lebih kecil dalam ≤ 5 detik; file asli utuh.
- [x] Merge 3 PDF dengan urutan yang diubah di kartu → hasil sesuai urutan.
- [x] Split `1-3, 5` → menghasilkan 2 file yang benar.
- [x] Rotate 90° kanan pada halaman 2 saja → hanya halaman 2 yang berputar.
- [x] `.docx`, `.xlsx`, `.pptx` → PDF berhasil, baik dengan MS Office maupun LibreOffice.
- [x] PDF → Word menghasilkan `.docx` yang bisa dibuka di Word.
- [x] 5 foto JPG → 1 PDF A4 dengan orientasi foto yang benar.
- [x] PDF 3 halaman → 3 file JPG 150 DPI di folder `nama_images/`.
- [x] Kompres & ubah ukuran gambar menghasilkan file lebih kecil dengan rasio terjaga.
- [x] OCR pada PDF hasil scan → teks bisa dicari (Ctrl+F) di pembaca PDF.
- [x] Kunci PDF → membuka file meminta password; Buka kunci dengan sandi benar → file terbuka tanpa password.
- [x] Watermark "RAHASIA" 30% tengah miring tampil di semua halaman.
- [x] Nomor halaman "1 dari N", mulai dari halaman 3 → halaman 1–2 tanpa nomor.
- [x] Nama hasil sesuai Bagian 10; tidak ada file yang tertimpa.
- [x] Tema gelap/terang mengikuti Windows; animasi berkurang saat efek animasi Windows dimatikan.
- [x] Roda tampil benar pada scaling 125%/150%.
- [ ] Roda tampil benar di monitor kedua. *(belum diuji: tidak ada monitor kedua)*
- [ ] Installer diuji di mesin bersih (Windows 10 dan Windows 11 lain), termasuk SmartScreen dan antivirus. *(belum diuji)*

## 17. Risiko & mitigasi
| Risiko | Mitigasi |
|---|---|
| Overlay transparan tidak menerima drop | Latar alpha 0.01 (Bagian 8.2); uji sejak awal M4 |
| Hook global dianggap mencurigakan oleh antivirus | Hook hanya membaca event (tidak menyuntik ke proses lain); tanda tangani installer bila memungkinkan; dokumentasikan di README |
| Tombol Ctrl mengubah drag Explorer menjadi "copy" | Tidak berdampak karena drop terjadi di roda; bila drop di luar roda, perilaku Explorer tetap normal |
| `backdrop-filter` berat di GPU lemah | Mode cadangan permukaan solid (Bagian 9.2) |
| Kualitas PDF → Word bervariasi pada PDF yang rumit | Beri tahu di tooltip: "Hasil terbaik untuk PDF berbasis teks" |
| Ukuran installer membengkak | LibreOffice & Tesseract diunduh sesuai kebutuhan; PyInstaller `--onedir` + exclude modul tak terpakai |

## 18. Catatan lisensi
- Znapr dirilis di bawah **AGPL-3.0** (file `LICENSE`).
- **PyMuPDF** berlisensi **AGPL-3.0**: aman untuk penggunaan pribadi dan portofolio dengan kode sumber terbuka. Jika kelak dijual sebagai aplikasi tertutup, perlu lisensi komersial atau penggantian pustaka (mis. pypdfium2 + pikepdf).
- pikepdf (MPL-2.0), Pillow (HPND), pdf2docx (Apache-2.0 dengan dependensi PyMuPDF), img2pdf (LGPL-3.0), Tesseract (Apache-2.0), Fluent UI System Icons (MIT), Tauri (MIT/Apache-2.0).

## 19. Pertanyaan terbuka
1. Desain logo & ikon Znapr (lingkaran dengan titik mengorbit?).
2. Apakah perlu suara efek halus saat drop dan saat selesai (default mati)?
3. Apakah watermark juga mendukung **gambar/logo** (bukan hanya teks)?
4. Apakah kelak ditambah integrasi menu klik kanan Explorer sebagai alternatif roda?
