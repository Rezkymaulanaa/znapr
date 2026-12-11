"""Terjemahan English pesan engine (Pengaturan > Bahasa antarmuka)."""

import ast
from pathlib import Path

import pytest

from conftest import make_heavy_pdf, make_pdf
from znapr_engine import i18n
from znapr_engine.cli import run
from znapr_engine.tools import find_ghostscript

SRC = Path(__file__).resolve().parents[1] / "znapr_engine"
MESSAGE_CALLS = {"EngineError", "invalid_option", "progress", "note", "local"}


def _sample(node: ast.AST) -> str | None:
    """Teks contoh dari literal string / f-string; placeholder {..} diganti '3'."""
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value
    if isinstance(node, ast.JoinedStr):
        out = []
        for part in node.values:
            if isinstance(part, ast.Constant):
                out.append(part.value)
            else:
                out.append("3")
        return "".join(out)
    return None


def _source_messages() -> list[tuple[str, str]]:
    found = []
    for path in SRC.rglob("*.py"):
        if path.name == "i18n.py":
            continue
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if not isinstance(node, ast.Call):
                continue
            name = node.func.id if isinstance(node.func, ast.Name) else getattr(node.func, "attr", "")
            if name not in MESSAGE_CALLS:
                continue
            for arg in node.args:
                text = _sample(arg)
                # Kode error (huruf besar) dan teks kosong bukan pesan untuk pengguna.
                if text and not text.isupper() and any(c.isalpha() for c in text):
                    found.append((f"{path.name}:{node.lineno}", text))
        # Fungsi pembuat error di errors.py: `return EngineError(...)` sudah tertangkap di atas.
    return found


@pytest.fixture
def english():
    i18n.set_lang("en")
    yield
    i18n.set_lang("id")


def test_every_source_message_has_translation(english):
    messages = _source_messages()
    assert len(messages) > 60, "pemindaian source terlalu sedikit menemukan pesan"
    missing = [(where, text) for where, text in messages if i18n.translate(text) == text]
    assert not missing, "Pesan tanpa terjemahan English:\n" + "\n".join(f"  {w}: {t!r}" for w, t in missing)


def test_translate_examples(english):
    assert i18n.translate("PDF laporan.pdf terkunci. Masukkan password.") == "PDF laporan.pdf is locked. Enter its password."
    assert i18n.translate("[2/5] Mengompres halaman 3/10") == "[2/5] Compressing page 3/10"
    assert i18n.translate("File sudah optimal. 1 dari 2 berhasil.") == "The file is already optimized. 1 of 2 succeeded."
    assert i18n.translate("Mengubah ukuran foto.jpg") == "Resizing foto.jpg"  # bukan "Converting ukuran …"


def test_indonesian_is_default():
    i18n.set_lang("id")
    assert i18n.translate("Selesai") == "Selesai"


def _run(request):
    events = []
    final = run(request, events.append)
    return final, events


def test_engine_errors_in_english(tmp_path):
    src = make_pdf(tmp_path / "a.pdf")
    locked, _ = _run({"op": "lock_pdf", "inputs": [str(src)], "options": {"new_password": "x"}})
    _, events = _run({"op": "rotate_pdf", "inputs": [locked["outputs"][0]], "lang": "en"})
    assert events[-1]["message"] == "PDF a_locked.pdf is locked. Enter its password."
    _, events = _run({"op": "rotate_pdf", "inputs": [locked["outputs"][0]]})
    assert "terkunci" in events[-1]["message"]  # tanpa lang: tetap Indonesia


def test_progress_and_failures_in_english(tmp_path):
    good = make_pdf(tmp_path / "baik.pdf", pages=2)
    bad = tmp_path / "rusak.pdf"
    bad.write_bytes(b"bukan pdf")
    _, events = _run({"op": "watermark_pdf", "inputs": [str(good), str(bad)], "options": {"text": "X"}, "lang": "en"})
    progress = [e["message"] for e in events if e["type"] == "progress"]
    assert "[1/2] Page 1/2" in progress
    final = events[-1]
    assert final["message"] == "1 of 2 succeeded."
    assert final["failures"][0]["message"] == "File rusak.pdf can't be read; it may be damaged."


@pytest.mark.skipif(find_ghostscript() is None, reason="Ghostscript tidak terpasang")
def test_compress_progress_in_english(tmp_path):
    src = make_heavy_pdf(tmp_path / "foto.pdf")
    _, events = _run({"op": "compress_pdf", "inputs": [str(src)], "lang": "en"})
    msgs = [e.get("message", "") for e in events if e["type"] == "progress"]
    assert any(m.startswith("Compressing page") for m in msgs), msgs
