//! Jendela yang dibuat sesuai kebutuhan (jendela utama, pil progres), agar saat idle hanya
//! overlay yang memakai proses renderer WebView2 (PRD 13: RAM idle ≤ 80 MB).
//!
//! Catatan Tauri: membuat jendela dari dalam command sinkron bisa deadlock di Windows,
//! jadi pemanggil menjalankan `create` dari task async.

use std::collections::HashSet;
use std::sync::Mutex;

use tauri::{AppHandle, WebviewWindow, WebviewWindowBuilder};

/// Label yang sedang dibuat, mencegah jendela ganda saat dipanggil beruntun.
static CREATING: Mutex<Option<HashSet<String>>> = Mutex::new(None);

/// Buat jendela dari konfigurasinya di tauri.conf.json. `init` = skrip yang dijalankan
/// sebelum halaman dimuat (mis. halaman awal jendela utama).
pub fn create(app: &AppHandle, label: &str, init: Option<&str>) -> Option<WebviewWindow> {
    {
        let mut guard = CREATING.lock().unwrap();
        let set = guard.get_or_insert_with(HashSet::new);
        if !set.insert(label.to_string()) {
            return None; // sedang dibuat oleh panggilan lain
        }
    }
    let result = (|| {
        let cfg = app
            .config()
            .app
            .windows
            .iter()
            .find(|w| w.label == label)?
            .clone();
        let mut builder = WebviewWindowBuilder::from_config(app, &cfg).ok()?;
        if let Some(script) = init {
            builder = builder.initialization_script(script);
        }
        builder
            .build()
            .map_err(|e| eprintln!("[windows] gagal membuat jendela {label}: {e}"))
            .ok()
    })();
    CREATING.lock().unwrap().as_mut().map(|s| s.remove(label));
    result
}
