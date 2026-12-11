"""Titik masuk engine: satu perintah JSON masuk, JSON Lines keluar (PRD 8.4).

Pemakaian:
    znapr-engine '{"op": "compress_pdf", "inputs": [...], "options": {...}}'
    echo {...} | znapr-engine

Keluaran di stdout, satu objek JSON per baris:
    {"type": "started", "temp_dir": "..."}      # untuk dibersihkan Rust jika job dibatalkan
    {"type": "progress", "percent": 40, "message": "..."}
    {"type": "result", "outputs": [...], "stats": {...}, "message"?: "...", "failures"?: [...]}
    {"type": "error", "code": "...", "message": "..."}
Exit code 0 untuk result, 1 untuk error.
"""

from __future__ import annotations

import contextlib
import json
import sys
import traceback
from pathlib import Path
from typing import Callable, TextIO

from . import i18n
from .errors import EngineError
from .job import Job, resolve_inputs
from .ops import OPS


def _writer(stream: TextIO) -> Callable[[dict], None]:
    def emit(event: dict) -> None:
        stream.write(json.dumps(event, ensure_ascii=False) + "\n")
        stream.flush()

    return emit


def run(request: dict, emit: Callable[[dict], None]) -> dict:
    """Jalankan satu perintah dan kembalikan event terakhir (result/error). Dipakai juga oleh tes.

    `request["lang"] == "en"` → semua pesan diterjemahkan ke English (lihat i18n.py).
    """
    i18n.set_lang(request.get("lang") if isinstance(request, dict) else None)
    raw_emit = emit
    emit = lambda event: raw_emit(i18n.translate_event(event))  # noqa: E731
    job: Job | None = None
    try:
        if not isinstance(request, dict):
            raise EngineError("INVALID_REQUEST", "Perintah harus berupa objek JSON.")
        op = request.get("op")
        if op not in OPS:
            raise EngineError("UNKNOWN_OP", f"Aksi '{op}' tidak dikenal.")
        options = request.get("options") or {}
        if not isinstance(options, dict):
            raise EngineError("INVALID_REQUEST", "'options' harus berupa objek.")
        handler, needs_inputs = OPS[op]
        raw_inputs = request.get("inputs") or []
        if needs_inputs and not raw_inputs:
            raise EngineError("INVALID_REQUEST", "Tidak ada file yang dipilih.")
        output_dir = request.get("output_dir")

        job = Job(
            op=op,
            inputs=resolve_inputs(raw_inputs),
            options=options,
            output_dir=Path(output_dir) if output_dir else None,
            emit=emit,
        )
        emit({"type": "started", "temp_dir": str(job.temp_root)})
        handler(job)
        final = job.result()
    except EngineError as err:
        final = {"type": "error", "code": err.code, "message": err.message}
    except Exception:  # noqa: BLE001 - engine tidak boleh crash tanpa laporan
        traceback.print_exc(file=sys.stderr)
        final = {
            "type": "error",
            "code": "INTERNAL",
            "message": "Terjadi kesalahan tak terduga saat memproses file.",
        }
    finally:
        if job is not None:
            job.cleanup()
    emit(final)
    return final


def main(argv: list[str] | None = None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    # Protokol memakai stdout asli; apa pun yang dicetak pustaka dialihkan ke stderr.
    protocol = sys.stdout
    if hasattr(protocol, "reconfigure"):
        protocol.reconfigure(encoding="utf-8")
    # Log di stderr juga UTF-8 (exe beku memakai cp1252 bila tidak diatur), agar nama file
    # non-ASCII di log pustaka tidak menjadi byte yang tidak bisa dibaca Rust.
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    emit = _writer(protocol)

    # Baca stdin sebagai byte dan decode UTF-8 secara eksplisit: exe PyInstaller mengabaikan
    # PYTHONUTF8/PYTHONIOENCODING, sehingga sys.stdin.read() memakai cp1252 dan nama file
    # non-ASCII (mis. "–", "é") rusak.
    raw = argv[0] if argv and argv[0] != "-" else sys.stdin.buffer.read().decode("utf-8-sig")
    try:
        request = json.loads(raw)
    except json.JSONDecodeError:
        emit({"type": "error", "code": "INVALID_REQUEST", "message": "Perintah bukan JSON yang valid."})
        return 1

    with contextlib.redirect_stdout(sys.stderr):
        final = run(request, emit)
    return 0 if final["type"] == "result" else 1
