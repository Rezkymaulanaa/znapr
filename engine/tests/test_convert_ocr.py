import json
import subprocess
import sys
import zipfile
from pathlib import Path

import pymupdf
import pytest

from conftest import make_image, make_pdf, page_texts
from znapr_engine.tools import find_soffice, find_tessdata, has_ms_office

ENGINE_DIR = Path(__file__).resolve().parents[1]
has_word = has_ms_office()["word"] or find_soffice() is not None


def test_pdf_to_word(tmp_path, engine):
    src = make_pdf(tmp_path / "surat.pdf", pages=2)
    final, _ = engine("pdf_to_word", [src])
    assert final["type"] == "result", final
    out = Path(final["outputs"][0])
    assert out.name == "surat.docx"
    with zipfile.ZipFile(out) as z:
        assert "Halaman" in z.read("word/document.xml").decode("utf-8")


def _make_docx(path: Path) -> Path:
    """.docx minimal yang valid (tanpa python-docx agar tes tidak butuh dependensi tambahan)."""
    files = {
        "[Content_Types].xml": (
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/word/document.xml" '
            'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
            "</Types>"
        ),
        "_rels/.rels": (
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/'
            'relationships/officeDocument" Target="word/document.xml"/></Relationships>'
        ),
        "word/document.xml": (
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
            "<w:body><w:p><w:r><w:t>Halo Znapr</w:t></w:r></w:p></w:body></w:document>"
        ),
    }
    with zipfile.ZipFile(path, "w") as z:
        for name, data in files.items():
            z.writestr(name, data)
    return path


@pytest.mark.skipif(not has_word, reason="Microsoft Word / LibreOffice tidak terpasang")
def test_office_to_pdf(tmp_path, engine):
    src = _make_docx(tmp_path / "memo.docx")
    final, _ = engine("office_to_pdf", [src])
    assert final["type"] == "result", final
    out = Path(final["outputs"][0])
    assert out.name == "memo.pdf"
    assert "Halo Znapr" in page_texts(out)[0]


@pytest.mark.skipif(find_soffice() is None, reason="LibreOffice tidak terpasang")
def test_office_to_pdf_via_libreoffice(tmp_path, engine):
    """Jalur cadangan untuk laptop tanpa Microsoft Office (PRD M5)."""
    src = _make_docx(tmp_path / "memo.docx")
    final, _ = engine("office_to_pdf", [src], office_engine="libreoffice")
    assert final["type"] == "result", final
    assert "Halo Znapr" in page_texts(Path(final["outputs"][0]))[0]


def test_office_to_pdf_without_any_engine(tmp_path, engine, monkeypatch):
    import znapr_engine.ops.convert as convert

    monkeypatch.setattr(convert, "has_ms_office", lambda: {"word": False, "excel": False, "powerpoint": False})
    monkeypatch.setattr(convert, "find_soffice", lambda: None)
    final, _ = engine("office_to_pdf", [_make_docx(tmp_path / "a.docx")])
    assert final["code"] == "OFFICE_MISSING"


def test_combine_pdf_and_image(tmp_path, engine):
    pdf = make_pdf(tmp_path / "bab1.pdf", pages=2)
    img = make_image(tmp_path / "lampiran.png")
    final, _ = engine("combine_to_pdf", [pdf, img])
    assert final["type"] == "result", final
    with pymupdf.open(final["outputs"][0]) as doc:
        assert doc.page_count == 3


needs_tess = pytest.mark.skipif(find_tessdata(["ind", "eng"]) is None, reason="Data OCR (ind+eng) belum ada")


@needs_tess
def test_ocr_makes_scanned_pdf_searchable(tmp_path, engine):
    # "Scan": render PDF teks jadi gambar, lalu jadikan PDF tanpa lapisan teks.
    text_pdf = make_pdf(tmp_path / "asli.pdf", pages=1, prefix="Dokumen rahasia")
    with pymupdf.open(text_pdf) as doc:
        pix = doc[0].get_pixmap(dpi=200)
    scan = pymupdf.open()
    page = scan.new_page(width=595, height=842)
    page.insert_image(page.rect, pixmap=pix)
    scan_path = tmp_path / "scan.pdf"
    scan.save(scan_path)
    scan.close()
    assert page_texts(scan_path) == [""]

    final, _ = engine("ocr", [scan_path])
    assert final["type"] == "result", final
    out = Path(final["outputs"][0])
    assert out.name == "scan_ocr.pdf"
    assert "rahasia" in page_texts(out)[0].lower()


def test_ocr_without_language_data(tmp_path, engine, monkeypatch):
    # `znapr_engine.ops.ocr` tertutup oleh fungsi bernama sama di ops/__init__.py.
    ocr_mod = sys.modules["znapr_engine.ops.ocr"]
    monkeypatch.setattr(ocr_mod, "find_tessdata", lambda langs: None)
    final, _ = engine("ocr", [make_pdf(tmp_path / "a.pdf")])
    assert final["code"] == "OCR_DATA_MISSING"


# ---------- protokol CLI ----------

def _cli(payload: str) -> tuple[int, list[dict]]:
    proc = subprocess.run(
        [sys.executable, "-m", "znapr_engine", payload],
        cwd=ENGINE_DIR, capture_output=True, text=True, encoding="utf-8",
    )
    events = [json.loads(line) for line in proc.stdout.splitlines() if line.strip()]
    return proc.returncode, events


def test_cli_json_lines_and_temp_cleanup(tmp_path):
    src = make_pdf(tmp_path / "a.pdf")
    code, events = _cli(json.dumps({"op": "rotate_pdf", "inputs": [str(src)], "options": {"angle": "right"}}))
    assert code == 0
    assert events[0]["type"] == "started"
    assert events[-1]["type"] == "result"
    assert not Path(events[0]["temp_dir"]).exists()


def test_cli_errors():
    code, events = _cli("{bukan json")
    assert code == 1 and events[-1]["code"] == "INVALID_REQUEST"
    code, events = _cli(json.dumps({"op": "terbang", "inputs": []}))
    assert code == 1 and events[-1]["code"] == "UNKNOWN_OP"
    code, events = _cli(json.dumps({"op": "rotate_pdf", "inputs": ["Z:/tidak/ada.pdf"]}))
    assert code == 1 and events[-1]["code"] == "FILE_NOT_FOUND"


def test_cli_detect():
    code, events = _cli(json.dumps({"op": "detect"}))
    assert code == 0
    detect = next(e for e in events if e["type"] == "detect")
    assert set(detect) >= {"ghostscript", "ms_office", "libreoffice", "tessdata"}


def test_cli_stdin_unicode_filename_without_utf8_mode(tmp_path):
    """Exe PyInstaller mengabaikan PYTHONUTF8; stdin harus tetap dibaca sebagai UTF-8.

    Regresi M7: "Kalender 00 – Sampul.pdf" terbaca "00 â€“ Sampul.pdf" → FILE_NOT_FOUND.
    """
    import os

    src = make_pdf(tmp_path / "Kalender 00 – Sampul é.pdf")
    env = {k: v for k, v in os.environ.items() if not k.startswith("PYTHON")}
    env["PYTHONUTF8"] = "0"  # paksa mode non-UTF-8 seperti exe beku
    request = json.dumps({"op": "rotate_pdf", "inputs": [str(src)], "options": {"angle": "right"}}, ensure_ascii=False)
    proc = subprocess.run(
        [sys.executable, "-m", "znapr_engine", "-"],
        cwd=ENGINE_DIR, input=request.encode("utf-8"), capture_output=True, env=env,
    )
    last = json.loads(proc.stdout.decode("utf-8").strip().splitlines()[-1])
    assert last["type"] == "result", last
    assert Path(last["outputs"][0]).name == "Kalender 00 – Sampul é_rotated.pdf"
