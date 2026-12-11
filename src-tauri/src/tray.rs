//! Ikon tray & menunya (PRD 7.3).

use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{
    AppHandle, Emitter, Manager, Wry,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};

/// Pemicu global dijeda dari menu tray. Atomik global agar bisa dibaca langsung oleh thread hook.
pub static PAUSED: AtomicBool = AtomicBool::new(false);

/// Halaman di jendela utama yang bisa dibuka dari tray.
pub const ROUTE_HOME: &str = "home";
pub const ROUTE_HISTORY: &str = "history";
pub const ROUTE_SETTINGS: &str = "settings";

/// Tampilkan jendela utama di halaman `route`. Jendela utama dihancurkan saat ditutup
/// (hemat RAM), jadi dibuat ulang bila perlu dengan halaman awal = `route`.
pub fn show_main(app: &AppHandle, route: &str) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        let _ = win.emit("navigate", route);
        return;
    }
    let handle = app.clone();
    let script = format!("window.__ZNAPR_ROUTE__ = {route:?};");
    tauri::async_runtime::spawn(async move {
        if let Some(win) = crate::windows::create(&handle, "main", Some(&script)) {
            let _ = win.show();
            let _ = win.set_focus();
        }
    });
}

fn toggle_label(app: &AppHandle, paused: bool) -> String {
    crate::i18n::t(app, if paused { "tray.resume" } else { "tray.pause" })
}

/// Item menu tray, disimpan agar labelnya bisa diganti saat bahasa diubah.
struct TrayItems {
    open: MenuItem<Wry>,
    history: MenuItem<Wry>,
    settings: MenuItem<Wry>,
    toggle: MenuItem<Wry>,
    quit: MenuItem<Wry>,
}

static ITEMS: Mutex<Option<TrayItems>> = Mutex::new(None);

/// Perbarui label menu & tooltip tray sesuai bahasa di Pengaturan.
pub fn relabel(app: &AppHandle) {
    let t = |key: &str| crate::i18n::t(app, key);
    if let Some(items) = ITEMS.lock().unwrap().as_ref() {
        let _ = items.open.set_text(t("tray.open"));
        let _ = items.history.set_text(t("tray.history"));
        let _ = items.settings.set_text(t("tray.settings"));
        let _ = items
            .toggle
            .set_text(toggle_label(app, PAUSED.load(Ordering::SeqCst)));
        let _ = items.quit.set_text(t("tray.quit"));
    }
    if let Some(tray) = app.tray_by_id("znapr-tray") {
        let _ = tray.set_tooltip(Some(t("tray.tooltip")));
    }
}

pub fn setup(app: &AppHandle) -> tauri::Result<()> {
    let t = |key: &str| crate::i18n::t(app, key);
    let open = MenuItem::with_id(app, "open", t("tray.open"), true, None::<&str>)?;
    let history = MenuItem::with_id(app, "history", t("tray.history"), true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "settings", t("tray.settings"), true, None::<&str>)?;
    let toggle: MenuItem<Wry> =
        MenuItem::with_id(app, "toggle", toggle_label(app, false), true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", t("tray.quit"), true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[
            &open,
            &history,
            &settings,
            &PredefinedMenuItem::separator(app)?,
            &toggle,
            &PredefinedMenuItem::separator(app)?,
            &quit,
        ],
    )?;

    let icon = app
        .default_window_icon()
        .cloned()
        .expect("ikon aplikasi tidak ditemukan di tauri.conf.json");

    let toggle_in_menu = toggle.clone();
    TrayIconBuilder::with_id("znapr-tray")
        .icon(icon)
        .tooltip(t("tray.tooltip"))
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app, event| match event.id().as_ref() {
            "open" => show_main(app, ROUTE_HOME),
            "history" => show_main(app, ROUTE_HISTORY),
            "settings" => show_main(app, ROUTE_SETTINGS),
            "toggle" => {
                let paused = !PAUSED.fetch_xor(true, Ordering::SeqCst);
                let _ = toggle_in_menu.set_text(toggle_label(app, paused));
                let _ = app.emit("trigger-paused", paused);
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main(tray.app_handle(), ROUTE_HOME);
            }
        })
        .build(app)?;

    *ITEMS.lock().unwrap() = Some(TrayItems {
        open,
        history,
        settings,
        toggle,
        quit,
    });
    Ok(())
}
