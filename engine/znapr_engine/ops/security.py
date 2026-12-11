"""ADV-02/03: kunci PDF dengan password (AES-256) dan buka kunci."""

from __future__ import annotations

from pathlib import Path

import pikepdf

from ..errors import EngineError, invalid_option, pdf_encrypted
from ..job import Job
from ..naming import suffix_for
from ..pdfio import open_pikepdf


def lock_pdf(job: Job) -> None:
    new_password = job.options.get("new_password")
    if not isinstance(new_password, str) or not new_password:
        raise invalid_option("Isi password baru.")
    confirm = job.options.get("confirm_password")
    if confirm is not None and confirm != new_password:
        raise invalid_option("Konfirmasi password tidak sama.")
    password = job.options.get("password")  # jika file sumber sudah terkunci
    suffix = suffix_for(job.op, job.options)

    def one(src: Path, progress) -> None:
        with open_pikepdf(src, password) as pdf:
            tmp = job.temp(f"{src.stem}{suffix}.pdf")
            progress(50, "Mengunci")
            # R=6 = AES-256 (PDF 2.0 / Acrobat X+).
            pdf.save(tmp, encryption=pikepdf.Encryption(user=new_password, owner=new_password, R=6))
        job.deliver(tmp, job.out_dir_for(src) / job.name_of(tmp))
        job.add_stats(files=1)
        progress(100, "Selesai")

    job.each(one)


def unlock_pdf(job: Job) -> None:
    password = job.options.get("password")
    suffix = suffix_for(job.op, job.options)

    def one(src: Path, progress) -> None:
        # Cek dulu tanpa password supaya pesannya tepat.
        try:
            with pikepdf.open(src) as probe:
                if not probe.is_encrypted:
                    raise EngineError("NOT_ENCRYPTED", f"PDF {src.name} tidak terkunci.")
        except pikepdf.PasswordError:
            if not password:
                raise pdf_encrypted(src.name) from None
        except pikepdf.PdfError:
            pass  # biarkan open_pikepdf memberi pesan "rusak"

        with open_pikepdf(src, password) as pdf:
            tmp = job.temp(f"{src.stem}{suffix}.pdf")
            progress(50, "Membuka kunci")
            pdf.save(tmp, encryption=False)
        job.deliver(tmp, job.out_dir_for(src) / job.name_of(tmp))
        job.add_stats(files=1)
        progress(100, "Selesai")

    job.each(one)
