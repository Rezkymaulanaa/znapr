mod deps;
#[cfg(debug_assertions)]
mod diag;
mod engine;
mod history;
mod hook;
mod i18n;
mod jobs;
#[cfg(windows)]
mod notify;
mod overlay;
mod pill;
mod settings;
mod tray;
mod windows;

use std::sync::atomic::Ordering;

use tauri::RunEvent;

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
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_autostart::Builder::new()
                .args(["--minimized"])
                .build(),
        )
        .manage(jobs::Jobs::default())
        .manage(history::History::default())
        .manage(deps::Deps::default())
        .manage(settings::SettingsState::default())
        .setup(|app| {
            settings::init(app.handle());
            tray::setup(app.handle())?;
            // Dijalankan otomatis saat Windows menyala (--minimized): langsung ke tray, tanpa jendela.
            if !std::env::args().any(|a| a == "--minimized") {
                tray::show_main(app.handle(), tray::ROUTE_HOME);
            }
            overlay::init(app.handle());
            hook::start(app.handle().clone());
            #[cfg(debug_assertions)]
            if std::env::var_os("ZNAPR_DIAG").is_some() {
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(6));
                    if std::env::var("ZNAPR_DIAG").as_deref() == Ok("ocr") {
                        diag::ocr_install(&handle);
                    } else {
                        diag::report(&handle, "6s setelah start");
                        diag::safety(&handle);
                    }
                    std::process::exit(0);
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_trigger_paused,
            open_main,
            jobs::enqueue_job,
            jobs::cancel_job,
            jobs::list_jobs,
            jobs::clear_jobs,
            jobs::run_helper,
            jobs::retry_job_documents,
            history::get_history,
            history::clear_history,
            overlay::overlay_hide,
            overlay::overlay_card,
            overlay::overlay_busy,
            overlay::show_toast,
            deps::get_deps,
            deps::install_dep,
            deps::cancel_dep,
            settings::get_settings,
            settings::set_settings,
            settings::get_accent,
        ])
        .build(tauri::generate_context!())
        .expect("gagal menjalankan Znapr")
        .run(|_app, event| {
            // Menutup jendela utama tidak menghentikan aplikasi: Znapr tetap hidup di tray.
            // Hanya menu tray "Keluar" (app.exit) yang benar-benar keluar.
            if let RunEvent::ExitRequested {
                api, code: None, ..
            } = event
            {
                api.prevent_exit();
            }
        });
}
