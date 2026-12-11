//! Pengaturan Znapr (PRD Bagian 11), disimpan di %APPDATA%\com.alif.znapr\settings.json.
//! Setiap perubahan langsung diterapkan (hook, autostart, tema jendela) dan disiarkan ke semua
//! jendela lewat event `settings-changed`.

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, Theme};
use tauri_plugin_autostart::ManagerExt;

use crate::hook::{self, Trigger};

#[derive(Clone, Serialize, Deserialize, PartialEq, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// ctrl | alt | shift | ctrl_shift | xbutton1
    pub trigger: String,
    pub autostart: bool,
    /// system | light | dark
    pub theme: String,
    /// same (folder yang sama) | fixed (folder tetap)
    pub output_mode: String,
    pub output_dir: String,
    /// Akhiran nama file per aksi; kosong/tidak ada = default (naming.py).
    pub suffixes: BTreeMap<String, String>,
    /// low | medium | high
    pub compress_level: String,
    /// high | medium | low
    pub image_quality: String,
    pub ocr_languages: Vec<String>,
    /// auto | msoffice | libreoffice
    pub office_engine: String,
    /// full | reduced | system
    pub animation: String,
    /// id | en
    pub language: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            trigger: "ctrl".into(),
            autostart: true,
            theme: "system".into(),
            output_mode: "same".into(),
            output_dir: default_output_dir(),
            suffixes: BTreeMap::new(),
            compress_level: "medium".into(),
            image_quality: "medium".into(),
            ocr_languages: vec!["ind".into(), "eng".into()],
            office_engine: "auto".into(),
            animation: "system".into(),
            language: "id".into(),
        }
    }
}

/// `Documents\Znapr` (PRD 10 & 12).
pub fn default_output_dir() -> String {
    let docs = std::env::var_os("USERPROFILE")
        .map(|p| PathBuf::from(p).join("Documents"))
        .unwrap_or_default();
    docs.join("Znapr").to_string_lossy().into_owned()
}

impl Settings {
    /// Rapikan nilai yang tidak dikenal (file diedit manual / versi lama) ke default.
    fn sanitize(mut self) -> Self {
        let d = Settings::default();
        let pick = |v: &mut String, allowed: &[&str], fallback: &str| {
            if !allowed.contains(&v.as_str()) {
                *v = fallback.to_string();
            }
        };
        pick(
            &mut self.trigger,
            &["ctrl", "alt", "shift", "ctrl_shift", "xbutton1"],
            &d.trigger,
        );
        pick(&mut self.theme, &["system", "light", "dark"], &d.theme);
        pick(&mut self.output_mode, &["same", "fixed"], &d.output_mode);
        pick(
            &mut self.compress_level,
            &["low", "medium", "high"],
            &d.compress_level,
        );
        pick(
            &mut self.image_quality,
            &["high", "medium", "low"],
            &d.image_quality,
        );
        pick(
            &mut self.office_engine,
            &["auto", "msoffice", "libreoffice"],
            &d.office_engine,
        );
        pick(
            &mut self.animation,
            &["full", "reduced", "system"],
            &d.animation,
        );
        pick(&mut self.language, &["id", "en"], &d.language);
        self.ocr_languages.retain(|l| l == "ind" || l == "eng");
        if self.ocr_languages.is_empty() {
            self.ocr_languages = d.ocr_languages;
        }
        if self.output_dir.trim().is_empty() {
            self.output_dir = d.output_dir;
        }
        // Akhiran tidak boleh berisi karakter yang dilarang di nama file Windows.
        self.suffixes.retain(|_, v| {
            !v.trim().is_empty() && !v.contains(['\\', '/', ':', '*', '?', '"', '<', '>', '|'])
        });
        self
    }

    pub fn trigger(&self) -> Trigger {
        match self.trigger.as_str() {
            "alt" => Trigger::Alt,
            "shift" => Trigger::Shift,
            "ctrl_shift" => Trigger::CtrlShift,
            "xbutton1" => Trigger::XButton1,
            _ => Trigger::Ctrl,
        }
    }
}

#[derive(Default)]
pub struct SettingsState(Mutex<Option<Settings>>);

fn path(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_data_dir()
        .ok()
        .map(|d| d.join("settings.json"))
}

/// Muat pengaturan (atau default). `first_run` = belum ada file pengaturan.
fn load(app: &AppHandle) -> (Settings, bool) {
    match path(app).and_then(|p| std::fs::read(p).ok()) {
        Some(bytes) => (
            serde_json::from_slice::<Settings>(&bytes)
                .unwrap_or_default()
                .sanitize(),
            false,
        ),
        None => (Settings::default(), true),
    }
}

fn save(app: &AppHandle, s: &Settings) -> Result<(), String> {
    let p = path(app).ok_or("Folder data aplikasi tidak ditemukan.")?;
    if let Some(dir) = p.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let tmp = p.with_extension("json.tmp");
    std::fs::write(
        &tmp,
        serde_json::to_vec_pretty(s).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &p).map_err(|e| e.to_string())
}

pub fn current(app: &AppHandle) -> Settings {
    app.state::<SettingsState>()
        .0
        .lock()
        .unwrap()
        .clone()
        .unwrap_or_default()
}

/// Terapkan pengaturan ke bagian Rust: tombol pemicu, autostart, tema bingkai jendela.
fn apply(app: &AppHandle, s: &Settings) {
    hook::set_trigger(s.trigger());

    let autolaunch = app.autolaunch();
    let enabled = autolaunch.is_enabled().unwrap_or(false);
    if s.autostart && !enabled {
        if let Err(e) = autolaunch.enable() {
            eprintln!("[settings] gagal mengaktifkan autostart: {e}");
        }
    } else if !s.autostart && enabled {
        let _ = autolaunch.disable();
    }

    let theme = match s.theme.as_str() {
        "light" => Some(Theme::Light),
        "dark" => Some(Theme::Dark),
        _ => None,
    };
    for win in app.webview_windows().values() {
        let _ = win.set_theme(theme);
    }
    crate::tray::relabel(app);
}

/// Dipanggil sekali saat start.
pub fn init(app: &AppHandle) {
    let (mut s, first_run) = load(app);
    if first_run {
        // PRD 11: autostart aktif secara default — tapi jangan daftarkan exe debug saat pengembangan.
        s.autostart = !cfg!(debug_assertions);
        let _ = save(app, &s);
    } else {
        // Sinkron dengan keadaan nyata (mis. dimatikan lewat Task Manager > Startup).
        s.autostart = app.autolaunch().is_enabled().unwrap_or(s.autostart);
    }
    *app.state::<SettingsState>().0.lock().unwrap() = Some(s.clone());
    apply(app, &s);
}

#[tauri::command]
pub fn get_settings(app: AppHandle) -> Settings {
    current(&app)
}

#[tauri::command]
pub fn set_settings(app: AppHandle, settings: Settings) -> Result<Settings, String> {
    let s = settings.sanitize();
    save(&app, &s)?;
    *app.state::<SettingsState>().0.lock().unwrap() = Some(s.clone());
    apply(&app, &s);
    let _ = app.emit("settings-changed", &s);
    Ok(s)
}

/// Warna aksen Windows (PRD 9.2), dari HKCU\...\Explorer\Accent\AccentPalette.
/// Windows 11 memakai AccentDark1 untuk tema terang dan AccentLight2 untuk tema gelap.
#[derive(Serialize)]
pub struct Accent {
    light: String,
    dark: String,
}

#[tauri::command]
pub fn get_accent() -> Option<Accent> {
    use windows_sys::Win32::System::Registry::{
        HKEY_CURRENT_USER, RRF_RT_REG_BINARY, RegGetValueW,
    };
    let wide = |s: &str| {
        s.encode_utf16()
            .chain(std::iter::once(0))
            .collect::<Vec<u16>>()
    };
    let key = wide(r"Software\Microsoft\Windows\CurrentVersion\Explorer\Accent");
    let value = wide("AccentPalette");
    let mut buf = [0u8; 32];
    let mut len = buf.len() as u32;
    let rc = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            key.as_ptr(),
            value.as_ptr(),
            RRF_RT_REG_BINARY,
            std::ptr::null_mut(),
            buf.as_mut_ptr().cast(),
            &mut len,
        )
    };
    if rc != 0 || len < 32 {
        return None;
    }
    // 8 warna RGBA: [Light3, Light2, Light1, Base, Dark1, Dark2, Dark3, (tak dipakai)].
    let hex = |i: usize| {
        format!(
            "#{:02x}{:02x}{:02x}",
            buf[i * 4],
            buf[i * 4 + 1],
            buf[i * 4 + 2]
        )
    };
    Some(Accent {
        light: hex(4),
        dark: hex(1),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_fixes_unknown_values() {
        let mut s = Settings {
            trigger: "f13".into(),
            theme: "neon".into(),
            ..Settings::default()
        };
        s.ocr_languages = vec!["jpn".into()];
        s.suffixes.insert("compress_pdf".into(), "_kecil".into());
        s.suffixes.insert("ocr".into(), "bad/name".into());
        let s = s.sanitize();
        assert_eq!(s.trigger, "ctrl");
        assert_eq!(s.theme, "system");
        assert_eq!(s.ocr_languages, vec!["ind", "eng"]);
        assert_eq!(
            s.suffixes.get("compress_pdf").map(String::as_str),
            Some("_kecil")
        );
        assert!(!s.suffixes.contains_key("ocr"));
    }

    #[test]
    fn missing_fields_use_defaults() {
        let s: Settings = serde_json::from_str(r#"{"theme":"dark"}"#).unwrap();
        assert_eq!(s.theme, "dark");
        assert_eq!(s.trigger, "ctrl");
        assert!(s.autostart);
    }
}
