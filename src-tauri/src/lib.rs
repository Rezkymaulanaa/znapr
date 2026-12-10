mod engine;
mod tray;

use std::sync::atomic::Ordering;

use serde_json::Value;
use tauri::{ipc::Channel, WindowEvent};
use tray::TriggerState;

/// Status pemicu saat ini, agar frontend bisa menampilkan "dijeda" saat dibuka.
#[tauri::command]
fn get_trigger_paused(state: tauri::State<TriggerState>) -> bool {
    state.paused.load(Ordering::SeqCst)
}

/// Jalankan satu perintah engine; progres dialirkan lewat `on_event`, hasil akhir dikembalikan.
#[tauri::command]
async fn run_engine(request: Value, on_event: Channel<Value>) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || engine::run(request, on_event))
        .await
        .map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Harus didaftarkan pertama: instance kedua cukup memunculkan jendela yang sudah ada.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            tray::show_main(app, tray::ROUTE_HOME);
        }))
        .plugin(tauri_plugin_opener::init())
        .manage(TriggerState::default())
        .setup(|app| {
            tray::setup(app.handle())?;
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
        .invoke_handler(tauri::generate_handler![get_trigger_paused, run_engine])
        .run(tauri::generate_context!())
        .expect("gagal menjalankan Znapr");
}
