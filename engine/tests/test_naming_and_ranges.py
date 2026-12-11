from datetime import datetime

import pytest

from znapr_engine.errors import EngineError
from znapr_engine.naming import _copy_exclusive, deliver, merged_name, suffix_for, unique_path
from znapr_engine.pdfio import pages_from_option, parse_ranges


def test_merged_name_format():
    assert merged_name(datetime(2026, 12, 10, 9, 5)) == "merged_20261210-0905.pdf"


def test_suffix_default_and_custom():
    assert suffix_for("compress_pdf", {}) == "_compressed"
    assert suffix_for("compress_pdf", {"suffix": "_kecil"}) == "_kecil"


def test_unique_path_adds_counter(tmp_path):
    target = tmp_path / "laporan_compressed.pdf"
    assert unique_path(target) == target
    target.write_text("x")
    assert unique_path(target).name == "laporan_compressed (1).pdf"
    (tmp_path / "laporan_compressed (1).pdf").write_text("x")
    assert unique_path(target).name == "laporan_compressed (2).pdf"


def test_unique_path_for_folders(tmp_path):
    folder = tmp_path / "laporan_split"
    folder.mkdir()
    assert unique_path(folder).name == "laporan_split (1)"


def test_parse_ranges_valid():
    assert parse_ranges("1-3, 5, 8-10", 10) == [(1, 3), (5, 5), (8, 10)]
    assert parse_ranges(" 2 ", 3) == [(2, 2)]


@pytest.mark.parametrize("spec", ["0-2", "3-1", "a", "", "1-", "1-3,,x"])
def test_parse_ranges_invalid(spec):
    with pytest.raises(EngineError) as exc:
        parse_ranges(spec, 10)
    assert exc.value.code == "INVALID_OPTION"


def test_parse_ranges_beyond_page_count():
    with pytest.raises(EngineError, match="hanya punya 5 halaman"):
        parse_ranges("4-6", 5)


def test_pages_from_option():
    assert pages_from_option("all", 3) == [0, 1, 2]
    assert pages_from_option(None, 2) == [0, 1]
    assert pages_from_option("2, 1-2", 3) == [0, 1]


def test_deliver_never_overwrites(tmp_path):
    out = tmp_path / "out"
    out.mkdir()
    existing = out / "a_compressed.pdf"
    existing.write_text("ASLI")
    src = tmp_path / "tmp.pdf"
    src.write_text("baru")
    target = deliver(src, existing)  # dipanggil langsung dengan nama yang sudah ada
    assert target.name == "a_compressed (1).pdf"
    assert existing.read_text() == "ASLI" and target.read_text() == "baru"
    assert not src.exists()


def test_deliver_folder(tmp_path):
    (tmp_path / "x_split").mkdir()
    src = tmp_path / "tmp" / "x_split"
    src.mkdir(parents=True)
    (src / "x_1.pdf").write_text("1")
    target = deliver(src, tmp_path / "x_split")
    assert target.name == "x_split (1)" and (target / "x_1.pdf").read_text() == "1"


def test_copy_exclusive_refuses_existing(tmp_path):
    src = tmp_path / "s.txt"
    src.write_text("baru")
    dst = tmp_path / "d.txt"
    dst.write_text("ASLI")
    with pytest.raises(FileExistsError):
        _copy_exclusive(src, dst)
    assert dst.read_text() == "ASLI" and src.exists()
