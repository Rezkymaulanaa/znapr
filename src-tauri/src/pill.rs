//! Jendela pil progres (PRD 7.1 langkah 6): kecil, di pojok kanan bawah di atas taskbar,
//! selalu di atas, tidak mengambil fokus. Tampil selama ada job aktif.

use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize};

use crate::jobs::Jobs;

pub const LABEL: &str = "pill";
const WIDTH: f64 = 320.0;
const HEIGHT: f64 = 76.0;
const MARGIN: f64 = 12.0;
/// Pil tetap tampil sebentar setelah semua job selesai, agar centang/error sempat terlihat.
const LINGER: Duration = Duration::from_millis(2600);

static GENERATION: AtomicU64 = AtomicU64::new(0);

/// Letakkan pil di pojok kanan bawah area kerja monitor tempat kursor berada.
fn place(app: &AppHandle) {
    let Some(win) = app.get_webview_window(LABEL) else { return };
    let monitor = app
        .cursor_position()
        .ok()
        .and_then(|p| app.monitor_from_point(p.x, p.y).ok().flatten())
        .or_else(|| app.primary_monitor().ok().flatten());
    let Some(monitor) = monitor else { return };
    let scale = monitor.scale_factor();
    let area = monitor.work_area();
    let (w, h) = ((WIDTH * scale) as u32, (HEIGHT * scale) as u32);
    let m = (MARGIN * scale) as i32;
    let _ = win.set_size(PhysicalSize::new(w, h));
    let _ = win.set_position(PhysicalPosition::new(
        area.position.x + area.size.width as i32 - w as i32 - m,
        area.position.y + area.size.height as i32 - h as i32 - m,
    ));
}

/// Dipanggil setiap status job berubah: tampilkan pil, atau sembunyikan setelah jeda.
pub fn on_jobs_changed(app: &AppHandle) {
    let Some(win) = app.get_webview_window(LABEL) else { return };
    let generation = GENERATION.fetch_add(1, Ordering::SeqCst) + 1;
    if app.state::<Jobs>().any_active() {
        if !win.is_visible().unwrap_or(false) {
            place(app);
            let _ = win.show();
        }
        return;
    }
    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(LINGER).await;
        // Jangan sembunyikan jika sementara itu ada perubahan (job baru masuk).
        if GENERATION.load(Ordering::SeqCst) == generation && !handle.state::<Jobs>().any_active() {
            if let Some(win) = handle.get_webview_window(LABEL) {
                let _ = win.hide();
            }
        }
    });
}
