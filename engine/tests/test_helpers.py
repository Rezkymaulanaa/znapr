from pathlib import Path

from conftest import make_image, make_pdf


def _lock(engine, src, pw="kunci"):
    final, _ = engine("lock_pdf", [src], new_password=pw)
    return Path(final["outputs"][0])


def test_inspect_reports_pages_and_lock_state(tmp_path, engine):
    plain = make_pdf(tmp_path / "a.pdf", pages=4)
    locked = _lock(engine, make_pdf(tmp_path / "b.pdf", pages=2))
    img = make_image(tmp_path / "c.png")
    final, _ = engine("inspect", [plain, locked, img])
    assert final["type"] == "result", final
    files = {Path(f["path"]).name: f for f in final["files"]}
    assert files["a.pdf"]["pages"] == 4 and not files["a.pdf"]["encrypted"]
    assert files["b_locked.pdf"]["encrypted"] and files["b_locked.pdf"]["password_ok"] is False
    assert "pages" not in files["b_locked.pdf"]
    assert files["c.png"]["kind"] == "image"
    assert final["outputs"] == []


def test_inspect_checks_password(tmp_path, engine):
    locked = _lock(engine, make_pdf(tmp_path / "b.pdf", pages=2))
    ok, _ = engine("inspect", [locked], password="kunci")
    assert ok["files"][0]["password_ok"] is True and ok["files"][0]["pages"] == 2
    bad, _ = engine("inspect", [locked], passwords={str(locked): "salah"})
    assert bad["files"][0]["password_ok"] is False


def test_inspect_unreadable(tmp_path, engine):
    bad = tmp_path / "rusak.pdf"
    bad.write_bytes(b"bukan pdf")
    final, _ = engine("inspect", [bad])
    assert final["files"][0]["readable"] is False


def test_thumbnails(tmp_path, engine):
    pdf = make_pdf(tmp_path / "a.pdf")
    img = make_image(tmp_path / "b.jpg", size=(400, 200))
    locked = _lock(engine, make_pdf(tmp_path / "c.pdf"))
    final, _ = engine("thumbnails", [pdf, img, locked], size=64)
    thumbs = final["thumbnails"]
    assert thumbs[str(pdf)].startswith("data:image/png;base64,")
    assert thumbs[str(img)].startswith("data:image/jpeg;base64,")
    assert thumbs[str(locked)] is None


def test_preview_watermark_and_numbers(tmp_path, engine):
    src = make_pdf(tmp_path / "a.pdf", pages=5)
    final, _ = engine("preview", [src], of="watermark_pdf", text="RAHASIA", opacity=0.3)
    assert final["preview"].startswith("data:image/png;base64,") and final["page"] == 1
    final, _ = engine("preview", [src], of="page_numbers", format="n_of_total", start_page=3)
    assert final["page"] == 3
    # Pratinjau tidak membuat file apa pun di folder pengguna.
    assert sorted(p.name for p in tmp_path.iterdir()) == ["a.pdf"]


def test_preview_validates_options(tmp_path, engine):
    src = make_pdf(tmp_path / "a.pdf")
    final, _ = engine("preview", [src], of="watermark_pdf", text="")
    assert final["code"] == "INVALID_OPTION"


def test_page_thumbnails_in_batches(tmp_path, engine):
    src = make_pdf(tmp_path / "a.pdf", pages=5)
    final, _ = engine("page_thumbnails", [src], start=4, count=10, size=64)
    assert final["type"] == "result", final
    assert final["total"] == 5
    assert [p["n"] for p in final["pages"]] == [4, 5]
    assert all(p["url"].startswith("data:image/jpeg;base64,") for p in final["pages"])
    assert final["outputs"] == []


def test_page_thumbnails_needs_password(tmp_path, engine):
    locked = _lock(engine, make_pdf(tmp_path / "b.pdf", pages=2))
    bad, _ = engine("page_thumbnails", [locked])
    assert bad["type"] == "error" and bad["code"] == "PDF_ENCRYPTED"
    ok, _ = engine("page_thumbnails", [locked], password="kunci")
    assert len(ok["pages"]) == 2
