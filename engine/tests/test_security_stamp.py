from pathlib import Path

import pikepdf
import pytest

from conftest import make_pdf, page_texts


def _lock(engine, src, pw="rahasia123"):
    final, _ = engine("lock_pdf", [src], new_password=pw, confirm_password=pw)
    assert final["type"] == "result", final
    return Path(final["outputs"][0])


def test_lock_requires_password_aes256(tmp_path, engine):
    locked = _lock(engine, make_pdf(tmp_path / "ktp.pdf"))
    assert locked.name == "ktp_locked.pdf"
    with pytest.raises(pikepdf.PasswordError):
        pikepdf.open(locked)
    with pikepdf.open(locked, password="rahasia123") as pdf:
        assert pdf.is_encrypted
        assert pdf.encryption.bits == 256


def test_lock_confirmation_mismatch(tmp_path, engine):
    final, _ = engine("lock_pdf", [make_pdf(tmp_path / "a.pdf")], new_password="a", confirm_password="b")
    assert final["code"] == "INVALID_OPTION"


def test_unlock_with_correct_password(tmp_path, engine):
    locked = _lock(engine, make_pdf(tmp_path / "slip.pdf"))
    final, _ = engine("unlock_pdf", [locked], password="rahasia123")
    assert final["type"] == "result", final
    out = Path(final["outputs"][0])
    assert out.name == "slip_locked_unlocked.pdf"
    with pikepdf.open(out) as pdf:
        assert not pdf.is_encrypted


def test_unlock_errors(tmp_path, engine):
    plain = make_pdf(tmp_path / "biasa.pdf")
    locked = _lock(engine, plain)
    assert engine("unlock_pdf", [locked])[0]["code"] == "PDF_ENCRYPTED"
    assert engine("unlock_pdf", [locked], password="salah")[0]["code"] == "WRONG_PASSWORD"
    assert engine("unlock_pdf", [plain])[0]["code"] == "NOT_ENCRYPTED"


def test_other_ops_ask_password_for_locked_pdf(tmp_path, engine):
    locked = _lock(engine, make_pdf(tmp_path / "a.pdf"))
    assert engine("rotate_pdf", [locked])[0]["code"] == "PDF_ENCRYPTED"
    assert engine("watermark_pdf", [locked], text="X")[0]["code"] == "PDF_ENCRYPTED"
    final, _ = engine("rotate_pdf", [locked], password="rahasia123")
    assert final["type"] == "result"


@pytest.mark.parametrize("position", ["diagonal", "center", "bottom_right"])
def test_watermark_on_every_page(tmp_path, engine, position):
    src = make_pdf(tmp_path / "draft.pdf", pages=3)
    final, _ = engine("watermark_pdf", [src], text="RAHASIA", opacity=0.3, position=position)
    assert final["type"] == "result", final
    out = Path(final["outputs"][0])
    assert out.name == "draft_watermark.pdf"
    assert all("RAHASIA" in t for t in page_texts(out))


def test_watermark_rotated_page(tmp_path, engine):
    src = make_pdf(tmp_path / "putar.pdf", pages=1)
    with pikepdf.open(src, allow_overwriting_input=True) as pdf:
        pdf.pages[0].rotate(90, relative=True)
        pdf.save(src)
    final, _ = engine("watermark_pdf", [src], text="DRAFT")
    assert "DRAFT" in page_texts(Path(final["outputs"][0]))[0]


def test_watermark_opacity_range(tmp_path, engine):
    final, _ = engine("watermark_pdf", [make_pdf(tmp_path / "a.pdf")], text="X", opacity=0.9)
    assert final["code"] == "INVALID_OPTION"


def test_page_numbers_start_from_page_three(tmp_path, engine):
    src = make_pdf(tmp_path / "bab.pdf", pages=5)
    final, _ = engine("page_numbers", [src], format="n_of_total", start_page=3)
    assert final["type"] == "result", final
    out = Path(final["outputs"][0])
    assert out.name == "bab_numbered.pdf"
    texts = page_texts(out)
    assert texts[0] == "Halaman 1" and texts[1] == "Halaman 2"  # tanpa nomor
    assert "1 dari 3" in texts[2]
    assert "3 dari 3" in texts[4]


def test_page_numbers_formats(tmp_path, engine):
    src = make_pdf(tmp_path / "a.pdf", pages=2)
    final, _ = engine("page_numbers", [src], format="page_n", start_number=5, position="top_right")
    texts = page_texts(Path(final["outputs"][0]))
    assert "Halaman 5" in texts[0] and "Halaman 6" in texts[1]
