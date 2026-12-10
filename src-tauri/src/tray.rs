//! Ikon tray & menunya (PRD 7.3).

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, Wry,
};

/// Status pemicu global. Dibaca oleh hook (M4) dan bisa dijeda dari menu tray.
#[derive(Default)]
pub struct TriggerState {
    pub paused: AtomicBool,
}

/// Halaman di jendela utama yang bisa dibuka dari tray.
pub const ROUTE_HOME: &str = "home";
pub const ROUTE_HISTORY: &str = "history";
pub const ROUTE_SETTINGS: &str = "settings";

/// Tampilkan jendela utama, bawa ke depan, lalu minta frontend pindah ke `route`.
pub fn show_main(app: &AppHandle, route: &str) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        let _ = win.emit("navigate", route);
    }
}

fn toggle_label(paused: bool) -> &'static str {
    if paused {
        "Lanjutkan pemicu"
    } else {
        "Jeda pemicu"
    }
}

pub fn setup(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Buka Znapr", true, None::<&str>)?;
    let history = MenuItem::with_id(app, "history", "Riwayat", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "settings", "Pengaturan", true, None::<&str>)?;
    let toggle: MenuItem<Wry> =
        MenuItem::with_id(app, "toggle", toggle_label(false), true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Keluar", true, None::<&str>)?;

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

    TrayIconBuilder::with_id("znapr-tray")
        .icon(icon)
        .tooltip("Znapr — drag, spin, done.")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app, event| match event.id().as_ref() {
            "open" => show_main(app, ROUTE_HOME),
            "history" => show_main(app, ROUTE_HISTORY),
            "settings" => show_main(app, ROUTE_SETTINGS),
            "toggle" => {
                let state = app.state::<TriggerState>();
                let paused = !state.paused.fetch_xor(true, Ordering::SeqCst);
                let _ = toggle.set_text(toggle_label(paused));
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

    Ok(())
}
