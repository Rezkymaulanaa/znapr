//! Teks antarmuka di sisi Rust (menu tray, notifikasi, pesan unduhan) dalam bahasa Indonesia
//! dan English, mengikuti Pengaturan > Bahasa antarmuka. Teks frontend ada di src/lib/i18n.ts.

use tauri::AppHandle;

/// Ambil teks untuk `key` sesuai bahasa di Pengaturan. Kunci tak dikenal dikembalikan apa adanya.
pub fn t(app: &AppHandle, key: &str) -> String {
    let en = crate::settings::current(app).language == "en";
    lookup(key, en).unwrap_or(key).to_string()
}

/// Seperti `t`, lalu ganti `{name}` dengan nilai yang diberikan.
pub fn tf(app: &AppHandle, key: &str, args: &[(&str, &str)]) -> String {
    let mut s = t(app, key);
    for (name, value) in args {
        s = s.replace(&format!("{{{name}}}"), value);
    }
    s
}

/// Terjemahkan pesan Rust yang dibentuk dalam bahasa Indonesia (status job, unduhan komponen)
/// saat bahasa English aktif. Bagian dinamis setelah awalan (detail error, kode) dipertahankan.
pub fn localize(app: &AppHandle, message: &str) -> String {
    if crate::settings::current(app).language != "en" {
        return message.to_string();
    }
    localize_en(message)
}

fn localize_en(message: &str) -> String {
    for (id, en) in MESSAGES {
        if let Some(rest) = message.strip_prefix(id) {
            return format!("{en}{rest}");
        }
    }
    message.to_string()
}

/// (awalan Indonesia, awalan English). Urutan penting: yang lebih spesifik lebih dulu.
const MESSAGES: &[(&str, &str)] = &[
    ("Menunggu giliran…", "Waiting in queue…"),
    ("Memulai…", "Starting…"),
    ("Dibatalkan", "Cancelled"),
    (
        "Terjadi kesalahan saat memproses file.",
        "Something went wrong while processing the file.",
    ),
    (
        "Mesin pemroses berhenti tiba-tiba. Coba lagi.",
        "The processing engine stopped unexpectedly. Please try again.",
    ),
    ("Gagal memeriksa komponen.", "Couldn't check components."),
    ("Komponen tidak dikenal.", "Unknown component."),
    (
        "Unduhan komponen ini sedang berjalan.",
        "This component is already downloading.",
    ),
    (
        "Folder data aplikasi tidak ditemukan.",
        "The app data folder was not found.",
    ),
    ("Tidak bisa membuat folder", "Can't create folder"),
    (
        "Tidak bisa menghubungi situs LibreOffice. Periksa koneksi internet.",
        "Can't reach the LibreOffice website. Check your internet connection.",
    ),
    (
        "Versi LibreOffice tidak ditemukan.",
        "No LibreOffice version was found.",
    ),
    ("Mencari versi terbaru…", "Finding the latest version…"),
    (
        "Tidak bisa mengambil kode verifikasi LibreOffice.",
        "Can't fetch the LibreOffice verification code.",
    ),
    (
        "Kode verifikasi LibreOffice tidak valid.",
        "The LibreOffice verification code is invalid.",
    ),
    (
        "Memasang LibreOffice… setujui izin Windows yang muncul.",
        "Installing LibreOffice… approve the Windows permission prompt.",
    ),
    ("Pemasangan dibatalkan.", "Installation was cancelled."),
    (
        "Ada pemasangan lain yang sedang berjalan. Coba lagi nanti.",
        "Another installation is in progress. Try again later.",
    ),
    (
        "Pemasangan LibreOffice gagal (kode",
        "LibreOffice installation failed (code",
    ),
    (
        "Izin administrator ditolak. LibreOffice tidak dipasang.",
        "Administrator permission was denied. LibreOffice was not installed.",
    ),
    (
        "Tidak bisa menjalankan pemasang LibreOffice.",
        "Can't start the LibreOffice installer.",
    ),
    (
        "Tidak bisa mengunduh. Periksa koneksi internet.",
        "Can't download. Check your internet connection.",
    ),
    (
        "Tidak bisa menulis file (disk penuh?):",
        "Can't write the file (disk full?):",
    ),
    ("Tidak bisa menulis file:", "Can't write the file:"),
    ("Unduhan dibatalkan.", "Download cancelled."),
    (
        "Koneksi terputus saat mengunduh. Coba lagi.",
        "The connection dropped during the download. Please try again.",
    ),
    (
        "File unduhan rusak atau tidak cocok dengan versi resmi. Coba lagi.",
        "The download is damaged or doesn't match the official version. Please try again.",
    ),
    ("Tidak bisa menyimpan file:", "Can't save the file:"),
    ("Mengunduh…", "Downloading…"),
    ("Memverifikasi…", "Verifying…"),
    ("Selesai", "Done"),
];

fn lookup(key: &str, en: bool) -> Option<&'static str> {
    let (id, english) = match key {
        // Menu tray
        "tray.open" => ("Buka Znapr", "Open Znapr"),
        "tray.history" => ("Riwayat", "History"),
        "tray.settings" => ("Pengaturan", "Settings"),
        "tray.pause" => ("Jeda pemicu", "Pause trigger"),
        "tray.resume" => ("Lanjutkan pemicu", "Resume trigger"),
        "tray.quit" => ("Keluar", "Quit"),
        "tray.tooltip" => ("Znapr — drag, spin, done.", "Znapr — drag, spin, done."),
        // Tombol notifikasi
        "notify.open_file" => ("Buka file", "Open file"),
        "notify.open_folder" => ("Buka folder", "Open folder"),
        "notify.details" => ("Lihat detail", "View details"),
        "notify.save_to_documents" => ("Simpan ke Documents\\Znapr", "Save to Documents\\Znapr"),
        // Notifikasi hasil job
        "job.done" => ("Selesai", "Done"),
        "job.failed" => ("Gagal — {title}", "Failed — {title}"),
        "job.write_failed_title" => ("Tidak bisa menyimpan hasil", "Couldn't save the result"),
        "job.and_more" => (" dan {n} file lain", " and {n} more files"),
        "job.size" => (
            " (dari {before} jadi {after})",
            " (from {before} to {after})",
        ),
        // Komponen
        "deps.lo_installed_title" => ("LibreOffice terpasang", "LibreOffice installed"),
        "deps.lo_installed_body" => (
            "Dokumen Office sekarang bisa diubah ke PDF.",
            "Office documents can now be converted to PDF.",
        ),
        "deps.lo_failed_title" => ("Gagal memasang LibreOffice", "Couldn't install LibreOffice"),
        _ => return None,
    };
    Some(if en { english } else { id })
}

#[cfg(test)]
mod tests {
    use super::lookup;

    #[test]
    fn localize_keeps_dynamic_suffix() {
        assert_eq!(
            super::localize_en("Pemasangan LibreOffice gagal (kode 1603)."),
            "LibreOffice installation failed (code 1603)."
        );
        assert_eq!(
            super::localize_en("Tidak bisa menulis file (disk penuh?): os error 112"),
            "Can't write the file (disk full?): os error 112"
        );
        assert_eq!(super::localize_en("pesan lain"), "pesan lain");
    }

    #[test]
    fn both_languages_present() {
        assert_eq!(lookup("tray.quit", false), Some("Keluar"));
        assert_eq!(lookup("tray.quit", true), Some("Quit"));
        assert_eq!(lookup("tidak.ada", true), None);
    }
}
