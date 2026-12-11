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
        "job.size" => (" (dari {before} jadi {after})", " (from {before} to {after})"),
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
    fn both_languages_present() {
        assert_eq!(lookup("tray.quit", false), Some("Keluar"));
        assert_eq!(lookup("tray.quit", true), Some("Quit"));
        assert_eq!(lookup("tidak.ada", true), None);
    }
}
