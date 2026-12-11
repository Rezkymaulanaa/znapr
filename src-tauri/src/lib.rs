#[cfg(debug_assertions)]
mod diag;
mod engine;
mod history;
mod hook;
mod jobs;
#[cfg(windows)]
mod notify;
mod overlay;
mod pill;
mod tray;

use std::sync::atomic::Ordering;

use tauri::WindowEvent;

/// Status pemicu saat ini, agar frontend bisa menampilkan "dijeda" saat dibuka.
#[tauri::command]
fn get_trigger_paused() -> bool {
    tray::PAUSED.load(Ordering::SeqCst)
}

/// Tampilkan jendela utama di halaman tertentu (dipakai pil progres).
#[tauri::command]
fn open_main(app: tauri::AppHandle, route: String) {
    tray::show_main(&app, &route);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Harus didaftarkan pertama: instance kedua cukup memunculkan jendela yang sudah ada.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            tray::show_main(app, tray::ROUTE_HOME);
        }))
        .plugin(tauri_plugin_opener::init())
        .manage(jobs::Jobs::default())
        .manage(history::History::default())
        .setup(|app| {
            tray::setup(app.handle())?;
            overlay::init(app.handle());
            hook::start(app.handle().clone());
            #[cfg(debug_assertions)]
            if std::env::var_os("ZNAPR_DIAG").is_some() {
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(6));
                    diag::report(&handle, "6s setelah start");
                    diag::safety(&handle);
                    std::process::exit(0);
                });
            }
            Ok(())
        })
        // Menutup jendela utama hanya menyembunyikannya; aplikasi tetap hidup di tray.
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_trigger_paused,
            open_main,
            jobs::enqueue_job,
            jobs::cancel_job,
            jobs::list_jobs,
            jobs::clear_jobs,
            jobs::run_helper,
            history::get_history,
            history::clear_history,
            overlay::overlay_hide,
            overlay::overlay_card,
            overlay::overlay_busy,
            overlay::show_toast,
        ])
        .run(tauri::generate_context!())
        .expect("gagal menjalankan Znapr");
}
