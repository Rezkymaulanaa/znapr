//! Riwayat 50 aksi terakhir (PRD 11), disimpan di %APPDATA%\com.alif.znapr\history.json.

use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager};

const MAX_ENTRIES: usize = 50;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub id: String,
    pub title: String,
    pub action: String,
    pub inputs: Vec<String>,
    pub outputs: Vec<String>,
    /// "done" atau "error".
    pub status: String,
    pub message: String,
    #[serde(default)]
    pub stats: Value,
    #[serde(default)]
    pub failures: Value,
    pub finished_at: u64,
}

#[derive(Default)]
pub struct History {
    lock: Mutex<()>,
}

fn path(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_data_dir()
        .ok()
        .map(|d| d.join("history.json"))
}

fn load(app: &AppHandle) -> Vec<Entry> {
    path(app)
        .and_then(|p| std::fs::read(p).ok())
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

fn save(app: &AppHandle, entries: &[Entry]) {
    let Some(p) = path(app) else { return };
    if let Some(dir) = p.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    // Tulis ke file sementara lalu ganti nama, agar riwayat tidak rusak jika aplikasi mati di tengah jalan.
    let tmp = p.with_extension("json.tmp");
    if let Ok(bytes) = serde_json::to_vec_pretty(entries)
        && std::fs::write(&tmp, bytes).is_ok()
    {
        let _ = std::fs::rename(&tmp, &p);
    }
}

pub fn add(app: &AppHandle, entry: Entry) {
    let state = app.state::<History>();
    let _guard = state.lock.lock().unwrap();
    let mut entries = load(app);
    entries.insert(0, entry);
    entries.truncate(MAX_ENTRIES);
    save(app, &entries);
    let _ = app.emit("history-changed", ());
}

#[tauri::command]
pub fn get_history(app: AppHandle, state: tauri::State<History>) -> Vec<Entry> {
    let _guard = state.lock.lock().unwrap();
    load(&app)
}

#[tauri::command]
pub fn clear_history(app: AppHandle, state: tauri::State<History>) {
    let _guard = state.lock.lock().unwrap();
    save(&app, &[]);
    let _ = app.emit("history-changed", ());
}
