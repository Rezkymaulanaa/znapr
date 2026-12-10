"""Kode error engine. Pesan ditulis dalam bahasa Indonesia sederhana (PRD Bagian 12)."""


class EngineError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


def invalid_option(message: str) -> EngineError:
    return EngineError("INVALID_OPTION", message)


def file_not_found(name: str) -> EngineError:
    return EngineError("FILE_NOT_FOUND", f"File {name} tidak ditemukan.")


def file_unreadable(name: str) -> EngineError:
    return EngineError("FILE_UNREADABLE", f"File {name} tidak bisa dibaca, mungkin rusak.")


def pdf_encrypted(name: str) -> EngineError:
    return EngineError("PDF_ENCRYPTED", f"PDF {name} terkunci. Masukkan password.")


def wrong_password(name: str) -> EngineError:
    return EngineError("WRONG_PASSWORD", f"Password untuk {name} salah.")
