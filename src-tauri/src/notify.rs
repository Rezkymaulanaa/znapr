//! Notifikasi Windows dengan tombol aksi (PRD 7.1, 12).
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
    /// Hasil gagal disimpan: tawarkan mengulang job dengan hasil di Documents\Znapr (PRD 12).
    RetryToDocuments(String),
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

    let tr = |key: &str| crate::i18n::t(app, key);
    let mut toast = Toast::new(&app_id(app)).title(title).text1(body);
    toast = match &buttons {
        Buttons::File(_) => toast
            .add_button(&tr("notify.open_file"), "open")
            .add_button(&tr("notify.open_folder"), "folder"),
        Buttons::Details => toast.add_button(&tr("notify.details"), "details"),
        Buttons::RetryToDocuments(_) => toast
            .add_button(&tr("notify.save_to_documents"), "retry_docs")
            .add_button(&tr("notify.details"), "details"),
    };
    let handle = app.clone();
    toast = toast.on_activated(move |action| {
        match (action.as_deref(), &buttons) {
            (Some("open"), Buttons::File(p)) => {
                let _ = handle.opener().open_path(p, None::<&str>);
            }
            (Some("folder"), Buttons::File(p)) | (None, Buttons::File(p)) => {
                // Klik badan notifikasi juga menampilkan file di folder.
                let _ = handle.opener().reveal_item_in_dir(p);
            }
            (Some("retry_docs"), Buttons::RetryToDocuments(job_id)) => {
                crate::jobs::retry_to_documents(&handle, job_id);
            }
            _ => crate::tray::show_main(&handle, crate::tray::ROUTE_HISTORY),
        }
        Ok(())
    });
    if let Err(err) = toast.show() {
        eprintln!("[notify] gagal menampilkan notifikasi: {err}");
    }
}
