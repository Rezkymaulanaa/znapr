//! Jendela overlay roda global (PRD 8.2): transparan, tanpa bingkai, selalu di atas,
//! seukuran monitor tempat kursor berada.
//!
//! Dua hal penting yang ditemukan saat uji M4:
//! 1. Target drop OLE (wry) hanya didaftarkan ke jendela anak WebView2 yang sudah ada saat
//!    jendela dibuat. Jika overlay dibuat tersembunyi, `Chrome_RenderWidgetHostHWND` tidak
//!    terdaftar → drop ditolak (kursor ikon dilarang). Karena itu overlay dibuat TAMPIL di luar
//!    layar dan tidak pernah `hide()`; "sembunyi" = diparkir di luar layar.
//! 2. Overlay selebar layar yang tertinggal akan menelan semua klik. Karena itu Rust sendiri
//!    yang memastikan overlay diparkir (setelah mouse dilepas, Esc, atau batas waktu),
//!    tidak bergantung pada JavaScript overlay.

use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager};
use windows_sys::Win32::Foundation::HWND;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    GWL_EXSTYLE, GetWindowLongPtrW, HWND_TOPMOST, SWP_NOACTIVATE, SWP_SHOWWINDOW,
    SetWindowLongPtrW, SetWindowPos, WS_EX_APPWINDOW, WS_EX_TOOLWINDOW,
};

use crate::hook;

pub const LABEL: &str = "overlay";
/// Posisi parkir di luar layar.
const PARK: (i32, i32, i32, i32) = (-32000, -32000, 16, 16);
/// Setelah mouse dilepas tanpa kartu input terbuka, overlay diparkir paling lambat sekian.
const AFTER_MOUSEUP: Duration = Duration::from_millis(700);
/// Batas waktu cadangan: overlay tanpa kartu tidak boleh menutupi layar lebih lama dari ini.
const WATCHDOG: Duration = Duration::from_secs(15);

static ACTIVE: AtomicBool = AtomicBool::new(false);
static CARD_OPEN: AtomicBool = AtomicBool::new(false);
static GENERATION: AtomicU64 = AtomicU64::new(0);
/// Area monitor terakhir (x, y, w, h), untuk menampilkan ulang overlay saat kartu terbuka telat.
static LAST_RECT: Mutex<(i32, i32, i32, i32)> = Mutex::new((0, 0, 0, 0));

fn hwnd(app: &AppHandle) -> Option<HWND> {
    app.get_webview_window(LABEL)?
        .hwnd()
        .ok()
        .map(|h| h.0 as HWND)
}

fn place(hwnd: HWND, (x, y, w, h): (i32, i32, i32, i32)) {
    unsafe {
        SetWindowPos(
            hwnd,
            HWND_TOPMOST,
            x,
            y,
            w,
            h,
            SWP_NOACTIVATE | SWP_SHOWWINDOW,
        )
    };
}

/// Dipanggil sekali saat start: parkir overlay dan jadikan tool window (tidak muncul di Alt+Tab).
pub fn init(app: &AppHandle) {
    let Some(h) = hwnd(app) else { return };
    unsafe {
        let ex = GetWindowLongPtrW(h, GWL_EXSTYLE);
        SetWindowLongPtrW(
            h,
            GWL_EXSTYLE,
            (ex | WS_EX_TOOLWINDOW as isize) & !(WS_EX_APPWINDOW as isize),
        );
    }
    place(h, PARK);
}

/// Tampilkan overlay menutupi monitor di titik (x, y) (piksel fisik layar).
pub fn show(app: &AppHandle, x: i32, y: i32) {
    let Some(h) = hwnd(app) else { return };
    let monitor = app
        .monitor_from_point(x as f64, y as f64)
        .ok()
        .flatten()
        .or_else(|| app.primary_monitor().ok().flatten());
    let Some(monitor) = monitor else { return };
    let rect = (
        monitor.position().x,
        monitor.position().y,
        monitor.size().width as i32,
        monitor.size().height as i32,
    );
    *LAST_RECT.lock().unwrap() = rect;
    CARD_OPEN.store(false, Ordering::SeqCst);
    ACTIVE.store(true, Ordering::SeqCst);
    let generation = GENERATION.fetch_add(1, Ordering::SeqCst) + 1;

    let _ = app.emit_to(LABEL, "overlay-show", ());
    // SWP_NOACTIVATE: jangan rebut fokus dari Explorer di tengah drag OLE.
    place(h, rect);
    arm_watchdog(app, generation);
}

/// Batas waktu cadangan: parkir jika generasi ini masih berlaku dan tidak ada kartu terbuka.
fn arm_watchdog(app: &AppHandle, generation: u64) {
    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(WATCHDOG);
        if GENERATION.load(Ordering::SeqCst) == generation && !CARD_OPEN.load(Ordering::SeqCst) {
            park(&handle);
        }
    });
}

/// Parkir overlay di luar layar dan kembalikan hook ke IDLE.
pub fn park(app: &AppHandle) {
    ACTIVE.store(false, Ordering::SeqCst);
    CARD_OPEN.store(false, Ordering::SeqCst);
    GENERATION.fetch_add(1, Ordering::SeqCst);
    if let Some(h) = hwnd(app) {
        place(h, PARK);
    }
    let _ = app.emit_to(LABEL, "overlay-parked", ());
    hook::reset();
}

/// Tombol mouse dilepas saat roda tampil. Drop (jika ada) sudah diterima overlay pada saat ini;
/// beri waktu untuk animasi dan pemeriksaan file, lalu parkir kecuali kartu input terbuka.
pub fn mouse_up(app: &AppHandle) {
    let _ = app.emit_to(LABEL, "overlay-mouseup", ());
    let generation = GENERATION.load(Ordering::SeqCst);
    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(AFTER_MOUSEUP);
        if GENERATION.load(Ordering::SeqCst) == generation && !CARD_OPEN.load(Ordering::SeqCst) {
            park(&handle);
        }
    });
}

/// Esc ditekan saat roda tampil (PRD 7.2): roda tertutup.
pub fn escape(app: &AppHandle) {
    if !CARD_OPEN.load(Ordering::SeqCst) {
        park(app);
    }
}

/// Drop diterima di irisan aksi: overlay sedang memeriksa file (bisa > 700 ms karena startup
/// Python). Batalkan timer parkir setelah mouse dilepas; batas waktu cadangan tetap berlaku.
#[tauri::command]
pub fn overlay_busy(app: AppHandle) {
    let generation = GENERATION.fetch_add(1, Ordering::SeqCst) + 1;
    arm_watchdog(&app, generation);
}

#[tauri::command]
pub fn overlay_hide(app: AppHandle) {
    park(&app);
}

/// Kartu input dibuka/ditutup di overlay. Saat terbuka: pastikan overlay tampil (bisa saja sudah
/// diparkir jika pemeriksaan file lama) dan beri fokus keyboard untuk mengetik.
#[tauri::command]
pub fn overlay_card(app: AppHandle, open: bool) {
    if !open {
        park(&app);
        return;
    }
    CARD_OPEN.store(true, Ordering::SeqCst);
    ACTIVE.store(true, Ordering::SeqCst);
    GENERATION.fetch_add(1, Ordering::SeqCst);
    if let Some(h) = hwnd(&app) {
        place(h, *LAST_RECT.lock().unwrap());
    }
    if let Some(win) = app.get_webview_window(LABEL) {
        let _ = win.set_focus();
    }
}

/// Pesan singkat dari overlay (mis. file rusak) sebagai notifikasi Windows,
/// karena overlay sendiri langsung diparkir.
#[tauri::command]
pub fn show_toast(app: AppHandle, title: String, body: String) {
    crate::notify::show(&app, &title, &body, crate::notify::Buttons::Details);
}

#[allow(dead_code)]
pub fn is_active() -> bool {
    ACTIVE.load(Ordering::SeqCst)
}
