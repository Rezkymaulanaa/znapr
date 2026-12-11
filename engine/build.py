"""Bangun engine untuk rilis (M7).

1. PyInstaller (build.spec) → dist/znapr-engine/ (znapr-engine.exe + _internal/)
2. Salin Ghostscript (gswin64c.exe + gsdll64.dll) ke folder yang sama
3. Hasil tetap di engine/dist/znapr-engine/ — installer mengambilnya sebagai resource
   (tauri.conf.json > bundle.resources), di luar folder yang dipantau `tauri dev`
4. Uji asap: jalankan `detect` dan satu operasi nyata dengan exe hasil build

Pemakaian (dari folder engine/):
    .venv\\Scripts\\python build.py
"""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ENGINE = Path(__file__).resolve().parent
OUT = ENGINE / "dist" / "znapr-engine"
sys.path.insert(0, str(ENGINE))

from znapr_engine.tools import find_ghostscript  # noqa: E402


def size_mb(path: Path) -> float:
    return sum(f.stat().st_size for f in path.rglob("*") if f.is_file()) / 1024 / 1024


def main() -> int:
    gs = find_ghostscript()
    if gs is None:
        print("Ghostscript tidak ditemukan. Pasang Ghostscript 64-bit dulu.")
        return 1
    gs_dll = gs.parent / "gsdll64.dll"
    if not gs_dll.is_file():
        print(f"gsdll64.dll tidak ada di {gs.parent}")
        return 1

    subprocess.run(
        [sys.executable, "-m", "PyInstaller", "--noconfirm", "--clean", "build.spec"],
        cwd=ENGINE,
        check=True,
    )
    shutil.copy2(gs, OUT / "gswin64c.exe")
    shutil.copy2(gs_dll, OUT / "gsdll64.dll")
    exe = OUT / "znapr-engine.exe"
    print(f"\nEngine: {OUT}  ({size_mb(OUT):.0f} MB)")

    # Uji asap dengan exe hasil build (bukan Python venv).
    detect = subprocess.run([str(exe), json.dumps({"op": "detect"})], capture_output=True, text=True, encoding="utf-8", errors="replace")
    events = [json.loads(line) for line in detect.stdout.splitlines() if line.strip()]
    found = next((e for e in events if e.get("type") == "detect"), None)
    print("detect:", json.dumps(found, ensure_ascii=False))
    if not found or not found.get("ghostscript", "").lower().startswith(str(OUT).lower()):
        print("GAGAL: Ghostscript bawaan tidak terdeteksi oleh engine hasil build.")
        return 1

    with tempfile.TemporaryDirectory() as tmp:
        import zipfile

        import pymupdf
        from PIL import Image

        d = Path(tmp)
        # Nama non-ASCII: exe beku mengabaikan PYTHONUTF8, jadi ini menguji decode stdin UTF-8.
        src = d / "uji – dokumen é.pdf"
        doc = pymupdf.open()
        doc.new_page().insert_text((72, 72), "Znapr dokumen uji", fontsize=28)
        doc.save(src)
        doc.close()
        # Nama sangat panjang: Split membuat folder + file bernama panjang (batas 260 karakter).
        long_src = d / ("Lampiran 16 Standar pelayanan pengembangan sumber daya manusia bagi mahasiswa pada PSDM BBKK Makassar – tahun anggaran 2026.pdf")
        shutil.copy2(src, long_src)
        img = d / "foto – é.jpg"
        Image.new("RGB", (400, 200), (30, 120, 200)).save(img)
        docx = d / "memo.docx"
        with zipfile.ZipFile(docx, "w") as z:
            z.writestr("[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
            z.writestr("_rels/.rels", '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
            z.writestr("word/document.xml", '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Halo</w:t></w:r></w:p></w:body></w:document>')

        cases = [
            ("compress_pdf", [src], {}),
            ("pdf_to_word", [src], {}),
            ("rotate_pdf", [src], {"angle": "right"}),
            ("split_pdf", [long_src], {"mode": "each"}),
            ("pdf_to_images", [src], {"dpi": 72}),
            ("watermark_pdf", [src], {"text": "UJI"}),
            ("lock_pdf", [src], {"new_password": "x"}),
            ("images_to_pdf", [img], {"page_size": "a4"}),
            ("compress_image", [img], {}),
            ("thumbnails", [src, img], {}),
            ("preview", [src], {"of": "page_numbers"}),
        ]
        if found.get("tessdata", {}).get("ind") and found["tessdata"].get("eng"):
            cases.append(("ocr", [src], {}))
        if found.get("ms_office", {}).get("word") or found.get("libreoffice"):
            cases.append(("office_to_pdf", [docx], {}))
        for op, inputs, options in cases:
            # Sama seperti Rust (engine.rs): perintah lewat stdin sebagai UTF-8.
            request = json.dumps({"op": op, "inputs": [str(p) for p in inputs], "options": options}, ensure_ascii=False)
            run = subprocess.run(
                [str(exe), "-"],
                input=request, capture_output=True, text=True, encoding="utf-8", errors="replace",
            )
            lines = run.stdout.strip().splitlines()
            last = json.loads(lines[-1]) if lines else {"type": "error", "message": "tanpa keluaran"}
            ok = last.get("type") == "result"
            print(f"{op}: {'OK' if ok else 'GAGAL'} {'' if ok else last}")
            if not ok:
                print(run.stderr[-2000:])
                return 1

    print("\nSelesai. Jalankan `npm run tauri build` dari folder proyek.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
