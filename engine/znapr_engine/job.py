"""Konteks satu job: input, opsi, folder sementara, pelaporan progres, dan batch."""

from __future__ import annotations

import shutil
import tempfile
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable

from .errors import EngineError, file_not_found
from .naming import deliver

Emit = Callable[[dict], None]


@dataclass
class Job:
    op: str
    inputs: list[Path]
    options: dict
    output_dir: Path | None
    emit: Emit
    temp_root: Path = field(init=False)
    _outputs: list[Path] = field(default_factory=list, init=False)
    _failures: list[dict] = field(default_factory=list, init=False)
    _stats: dict = field(default_factory=dict, init=False)
    _messages: list[str] = field(default_factory=list, init=False)
    #: Data tambahan untuk operasi bantu (inspect, thumbnails, preview), ikut di event result.
    extra: dict = field(default_factory=dict, init=False)
    _names: dict = field(default_factory=dict, init=False)

    def __post_init__(self) -> None:
        base = Path(tempfile.gettempdir()) / "znapr"
        base.mkdir(parents=True, exist_ok=True)
        self.temp_root = base / f"job-{uuid.uuid4().hex[:12]}"
        self.temp_root.mkdir()

    # ---------- folder & file ----------

    def temp(self, name: str) -> Path:
        """Path PENDEK di folder sementara job untuk hasil bernama `name`.

        Nama asli bisa sangat panjang; dua nama panjang dalam satu path (mis. folder Split
        berisi file) mudah melewati batas 260 karakter Windows. Jadi file sementara memakai
        nama pendek (ekstensi tetap), dan nama aslinya diambil lewat `name_of()` saat dikirim.
        """
        ext = Path(name).suffix if "." in name and len(Path(name).suffix) <= 6 else ""
        path = self.temp_root / uuid.uuid4().hex[:8] / f"{'f' if ext else 'd'}{ext}"
        path.parent.mkdir(parents=True, exist_ok=True)
        self._names[path] = name
        return path

    def name_of(self, temp_path: Path) -> str:
        """Nama hasil yang dimaksud untuk path sementara dari `temp()`."""
        return self._names.get(temp_path, temp_path.name)

    def out_dir_for(self, source: Path) -> Path:
        """Lokasi hasil: folder tetap dari Pengaturan, atau folder yang sama dengan file sumber."""
        return self.output_dir or source.parent

    def deliver(self, temp_path: Path, final_path: Path) -> Path:
        try:
            target = deliver(temp_path, final_path)
        except OSError as exc:
            raise EngineError(
                "WRITE_FAILED",
                f"Tidak bisa menyimpan hasil ke {final_path.parent}. "
                "Folder mungkin penuh atau tidak bisa ditulisi.",
            ) from exc
        self._outputs.append(target)
        return target

    def cleanup(self) -> None:
        shutil.rmtree(self.temp_root, ignore_errors=True)

    # ---------- pelaporan ----------

    def progress(self, percent: float, message: str = "") -> None:
        self.emit({"type": "progress", "percent": max(0, min(100, round(percent))), "message": message})

    def add_stats(self, **stats: int) -> None:
        for key, value in stats.items():
            self._stats[key] = self._stats.get(key, 0) + value

    def note(self, message: str) -> None:
        if message not in self._messages:
            self._messages.append(message)

    def fail(self, source: Path, err: EngineError) -> None:
        self._failures.append({"input": str(source), "code": err.code, "message": err.message})

    # ---------- batch ----------

    def each(self, fn: Callable[[Path, Callable[[float, str], None]], None]) -> None:
        """Jalankan `fn` untuk tiap input (aksi satu-file yang menerima banyak file, PRD 6).

        Kegagalan satu file dicatat dan file berikutnya tetap diproses.
        `fn` menerima callback progres lokal 0–100 yang dipetakan ke porsi file itu.
        """
        total = len(self.inputs)
        for i, source in enumerate(self.inputs):
            def local(pct: float, msg: str = "", _i=i) -> None:
                prefix = f"[{_i + 1}/{total}] " if total > 1 else ""
                self.progress((_i + pct / 100) * 100 / total, prefix + msg)

            try:
                fn(source, local)
            except EngineError as err:
                if total == 1:
                    raise
                self.fail(source, err)

    def result(self) -> dict:
        if not self._outputs and self._failures:
            first = self._failures[0]
            return {
                "type": "error",
                "code": first["code"],
                "message": first["message"],
                "failures": self._failures,
            }
        out: dict = {"type": "result", "outputs": [str(p) for p in self._outputs], "stats": self._stats}
        if self._failures:
            out["failures"] = self._failures
            ok = len(self.inputs) - len(self._failures)
            self.note(f"{ok} dari {len(self.inputs)} berhasil.")
        if self._messages:
            out["message"] = " ".join(self._messages)
        out.update(self.extra)
        return out


def resolve_inputs(raw: list) -> list[Path]:
    paths = []
    for item in raw:
        path = Path(str(item))
        if not path.is_file():
            raise file_not_found(path.name)
        paths.append(path)
    return paths
