//! Diagnosa sementara (aktif hanya jika env ZNAPR_DIAG diset): jendela anak mana yang
//! terdaftar sebagai target drop OLE (properti "OleDropTargetInterface").

#![allow(unsafe_op_in_unsafe_fn)]

use tauri::{AppHandle, Manager};
use windows_sys::Win32::Foundation::{HWND, LPARAM, RECT};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    EnumChildWindows, GetClassNameW, GetPropW, GetWindowRect,
};

unsafe extern "system" fn visit(hwnd: HWND, lparam: LPARAM) -> i32 {
    let out = &mut *(lparam as *mut Vec<String>);
    let mut buf = [0u16; 128];
    let n = GetClassNameW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
    let class = String::from_utf16_lossy(&buf[..n as usize]);
    let prop: Vec<u16> = "OleDropTargetInterface\0".encode_utf16().collect();
    let registered = !GetPropW(hwnd, prop.as_ptr()).is_null();
    out.push(format!(
        "{class}{}",
        if registered { " [DROP TARGET]" } else { "" }
    ));
    1
}

pub fn report(app: &AppHandle, when: &str) {
    for label in ["main", "overlay"] {
        let Some(win) = app.get_webview_window(label) else {
            continue;
        };
        let Ok(hwnd) = win.hwnd() else { continue };
        let mut children: Vec<String> = Vec::new();
        unsafe { EnumChildWindows(hwnd.0 as _, Some(visit), &mut children as *mut _ as LPARAM) };
        eprintln!("[diag] {when} {label}: {children:?}");
    }
}

fn overlay_rect(app: &AppHandle) -> (i32, i32, i32, i32) {
    let win = app.get_webview_window("overlay").unwrap();
    let h = win.hwnd().unwrap().0 as HWND;
    let mut r: RECT = unsafe { std::mem::zeroed() };
    unsafe { GetWindowRect(h, &mut r) };
    (r.left, r.top, r.right - r.left, r.bottom - r.top)
}

/// Uji jaring pengaman: overlay tampil → mouse dilepas tanpa drop → harus diparkir ≤ 700 ms.
pub fn safety(app: &AppHandle) {
    use std::time::{Duration, Instant};
    crate::overlay::show(app, 100, 100);
    std::thread::sleep(Duration::from_millis(150));
    eprintln!("[diag] setelah show: {:?}", overlay_rect(app));
    let t = Instant::now();
    crate::overlay::mouse_up(app);
    loop {
        std::thread::sleep(Duration::from_millis(25));
        let r = overlay_rect(app);
        if r.0 <= -30000 || t.elapsed() > Duration::from_secs(3) {
            eprintln!(
                "[diag] setelah mouse_up: {:?} dalam {} ms",
                r,
                t.elapsed().as_millis()
            );
            break;
        }
    }
    crate::overlay::show(app, 100, 100);
    std::thread::sleep(Duration::from_millis(150));
    crate::overlay::escape(app);
    std::thread::sleep(Duration::from_millis(50));
    eprintln!("[diag] setelah escape: {:?}", overlay_rect(app));
}
