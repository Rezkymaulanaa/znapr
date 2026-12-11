import hashlib
from pathlib import Path

import pikepdf
import pytest

from conftest import make_heavy_pdf, make_pdf, page_texts
from znapr_engine.tools import find_ghostscript


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


needs_gs = pytest.mark.skipif(find_ghostscript() is None, reason="Ghostscript tidak terpasang")


@needs_gs
def test_compress_makes_file_smaller_and_keeps_original(tmp_path, engine):
    src = make_heavy_pdf(tmp_path / "laporan.pdf")
    before = sha(src)
    final, events = engine("compress_pdf", [src], level="medium")
    assert final["type"] == "result", final
    out = Path(final["outputs"][0])
    assert out.name == "laporan_compressed.pdf"
    assert out.stat().st_size < src.stat().st_size
    assert final["stats"]["after_bytes"] < final["stats"]["before_bytes"]
    assert sha(src) == before
    assert any(e["type"] == "progress" for e in events)


@needs_gs
def test_compress_already_optimal_keeps_copy(tmp_path, engine):
    src = make_pdf(tmp_path / "kecil.pdf", pages=1)
    final, _ = engine("compress_pdf", [src], level="low")
    assert final["type"] == "result", final
    out = Path(final["outputs"][0])
    assert out.stat().st_size <= src.stat().st_size
    if final["stats"]["after_bytes"] == final["stats"]["before_bytes"]:
        assert "sudah optimal" in final["message"]


def test_compress_rejects_unknown_level(tmp_path, engine):
    src = make_pdf(tmp_path / "a.pdf")
    final, _ = engine("compress_pdf", [src], level="ekstrem")
    assert final["code"] == "INVALID_OPTION"


def test_merge_follows_given_order(tmp_path, engine):
    a = make_pdf(tmp_path / "a.pdf", pages=1, prefix="A")
    b = make_pdf(tmp_path / "b.pdf", pages=2, prefix="B")
    c = make_pdf(tmp_path / "c.pdf", pages=1, prefix="C")
    final, _ = engine("merge_pdf", [c, a, b])
    assert final["type"] == "result", final
    out = Path(final["outputs"][0])
    assert out.name.startswith("merged_") and out.parent == tmp_path
    assert page_texts(out) == ["C 1", "A 1", "B 1", "B 2"]


def test_merge_needs_two_files(tmp_path, engine):
    final, _ = engine("merge_pdf", [make_pdf(tmp_path / "a.pdf")])
    assert final["code"] == "INVALID_OPTION"


def test_split_ranges_creates_two_files(tmp_path, engine):
    src = make_pdf(tmp_path / "skripsi.pdf", pages=6)
    final, _ = engine("split_pdf", [src], mode="ranges", ranges="1-3, 5")
    assert final["type"] == "result", final
    folder = Path(final["outputs"][0])
    assert folder.name == "skripsi_split"
    files = sorted(p.name for p in folder.iterdir())
    assert files == ["skripsi_1-3.pdf", "skripsi_5.pdf"]
    assert page_texts(folder / "skripsi_1-3.pdf") == ["Halaman 1", "Halaman 2", "Halaman 3"]
    assert page_texts(folder / "skripsi_5.pdf") == ["Halaman 5"]


def test_split_each_and_every_n(tmp_path, engine):
    src = make_pdf(tmp_path / "doc.pdf", pages=5)
    final, _ = engine("split_pdf", [src], mode="each")
    assert len(list(Path(final["outputs"][0]).iterdir())) == 5
    final, _ = engine("split_pdf", [src], mode="every_n", n=2)
    folder = Path(final["outputs"][0])
    assert folder.name == "doc_split (1)"  # folder pertama tidak ditimpa
    assert sorted(p.name for p in folder.iterdir()) == ["doc_1-2.pdf", "doc_3-4.pdf", "doc_5.pdf"]


def test_split_invalid_range_message(tmp_path, engine):
    src = make_pdf(tmp_path / "doc.pdf", pages=3)
    final, _ = engine("split_pdf", [src], ranges="0-2")
    assert final["code"] == "INVALID_OPTION"


def test_rotate_only_page_two(tmp_path, engine):
    src = make_pdf(tmp_path / "scan.pdf", pages=3)
    final, _ = engine("rotate_pdf", [src], angle="right", pages="2")
    assert final["type"] == "result", final
    out = Path(final["outputs"][0])
    assert out.name == "scan_rotated.pdf"
    with pikepdf.open(out) as pdf:
        rotations = [int(p.obj.get("/Rotate", 0)) for p in pdf.pages]
    assert rotations == [0, 90, 0]


def test_rotate_twice_does_not_overwrite(tmp_path, engine):
    src = make_pdf(tmp_path / "scan.pdf", pages=1)
    first, _ = engine("rotate_pdf", [src], angle=180)
    second, _ = engine("rotate_pdf", [src], angle=180)
    assert Path(first["outputs"][0]).name == "scan_rotated.pdf"
    assert Path(second["outputs"][0]).name == "scan_rotated (1).pdf"


def test_batch_partial_failure(tmp_path, engine):
    good = make_pdf(tmp_path / "baik.pdf")
    bad = tmp_path / "rusak.pdf"
    bad.write_bytes(b"bukan pdf")
    final, _ = engine("rotate_pdf", [good, bad], angle="left")
    assert final["type"] == "result"
    assert len(final["outputs"]) == 1
    assert final["failures"][0]["code"] == "FILE_UNREADABLE"
    assert "1 dari 2 berhasil" in final["message"]


def test_output_dir_option(tmp_path, engine):
    src = make_pdf(tmp_path / "a.pdf")
    target = tmp_path / "Znapr"
    final, _ = engine("rotate_pdf", [src], output_dir=target, angle="right")
    assert Path(final["outputs"][0]).parent == target


@needs_gs
def test_compress_locked_pdf_with_password(tmp_path, engine):
    src = make_heavy_pdf(tmp_path / "rahasia.pdf")
    locked, _ = engine("lock_pdf", [src], new_password="kata sandi")
    locked = Path(locked["outputs"][0])
    assert engine("compress_pdf", [locked])[0]["code"] == "PDF_ENCRYPTED"
    final, _ = engine("compress_pdf", [locked], password="kata sandi")
    assert final["type"] == "result", final
    assert Path(final["outputs"][0]).stat().st_size > 0


def test_unwritable_output_dir_reports_write_failed(tmp_path, engine):
    """PRD 12: folder tujuan tidak bisa ditulisi → WRITE_FAILED (UI menawarkan Documents\Znapr)."""
    src = make_pdf(tmp_path / "a.pdf")
    blocker = tmp_path / "bukan-folder"
    blocker.write_text("ini file, bukan folder")
    final, _ = engine("rotate_pdf", [src], output_dir=blocker / "hasil", angle="right")
    assert final["code"] == "WRITE_FAILED", final
    assert not list(tmp_path.glob("**/a_rotated*.pdf"))
