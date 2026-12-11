//! Notifikasi Windows dengan tombol Buka file / Buka folder (PRD 7.1).
//!
//! Plugin notifikasi Tauri belum mendukung tombol aksi di desktop, jadi toast WinRT
//! dipanggil langsung. Klik tombol ditangani selama Znapr berjalan (selalu, karena di tray).

use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;

pub enum Buttons {
    /// Buka file + Buka folder untuk `path`.
    File(String),
    /// "Lihat detail" → jendela Riwayat (batch gagal sebagian, error).
    Details,
}

fn app_id(app: &AppHandle) -> String {
    // Aplikasi yang belum di-install tidak punya AUMID terdaftar; saat dev pakai milik PowerShell.
    if cfg!(debug_assertions) {
        tauri_winrt_notification::Toast::POWERSHELL_APP_ID.to_string()
    } else {
        app.config().identifier.clone()
    }
}

pub fn show(app: &AppHandle, title: &str, body: &str, buttons: Buttons) {
    use tauri_winrt_notification::Toast;

    let mut toast = Toast::new(&app_id(app)).title(title).text1(body);
    toast = match &buttons {
        Buttons::File(_) => toast
            .add_button("Buka file", "open")
            .add_button("Buka folder", "folder"),
        Buttons::Details => toast.add_button("Lihat detail", "details"),
    };
    let handle = app.clone();
    let target = match buttons {
        Buttons::File(p) => Some(p),
        Buttons::Details => None,
    };
    toast = toast.on_activated(move |action| {
        match (action.as_deref(), &target) {
            (Some("open"), Some(p)) => {
                let _ = handle.opener().open_path(p, None::<&str>);
            }
            (Some("folder"), Some(p)) => {
                let _ = handle.opener().reveal_item_in_dir(p);
            }
            (Some("details"), _) => crate::tray::show_main(&handle, crate::tray::ROUTE_HISTORY),
            // Klik badan notifikasi: tampilkan file di folder (atau Riwayat).
            (None, Some(p)) => {
                let _ = handle.opener().reveal_item_in_dir(p);
            }
            _ => crate::tray::show_main(&handle, crate::tray::ROUTE_HISTORY),
        }
        Ok(())
    });
    if let Err(err) = toast.show() {
        eprintln!("[notify] gagal menampilkan notifikasi: {err}");
    }
}
