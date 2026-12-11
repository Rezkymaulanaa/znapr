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

/// Uji unduhan paket OCR: batal di tengah jalan, lalu unduh penuh + verifikasi + deteksi ulang.
pub fn ocr_install(app: &AppHandle) {
    let dir = std::path::PathBuf::from(std::env::var_os("LOCALAPPDATA").unwrap())
        .join("com.alif.znapr")
        .join("tessdata");
    let backup = dir.with_file_name("tessdata.bak-diag");
    let _ = std::fs::remove_dir_all(&backup);
    if dir.exists() {
        std::fs::rename(&dir, &backup).expect("pindahkan tessdata");
    }
    let handle = app.clone();
    let dir_in = dir.clone();
    tauri::async_runtime::block_on(async move {
        let dir = dir_in;
        // 1) Batal: setel flag segera setelah unduhan mulai.
        let h2 = handle.clone();
        let canceller = std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(300));
            crate::deps::cancel_dep("ocr".into());
            drop(h2);
        });
        let r = crate::deps::install_dep(handle.clone(), "ocr".into()).await;
        canceller.join().unwrap();
        let leftovers: Vec<_> = std::fs::read_dir(&dir)
            .map(|d| d.flatten().map(|e| e.file_name()).collect())
            .unwrap_or_default();
        eprintln!(
            "[diag] batal: {:?} | sisa file: {:?}",
            r.as_ref().err(),
            leftovers
        );
        // 2) Unduh penuh.
        let t = std::time::Instant::now();
        let r = crate::deps::install_dep(handle.clone(), "ocr".into()).await;
        match r {
            Ok(status) => eprintln!(
                "[diag] unduh OK dalam {} ms | tessdata terdeteksi: {}",
                t.elapsed().as_millis(),
                status["tessdata"]
            ),
            Err(e) => eprintln!("[diag] unduh GAGAL: {e}"),
        }
    });
    let installed_ok = ["ind", "eng"]
        .iter()
        .all(|l| dir.join(format!("{l}.traineddata")).is_file());
    if installed_ok {
        let _ = std::fs::remove_dir_all(&backup);
    } else if backup.exists() {
        let _ = std::fs::remove_dir_all(&dir);
        let _ = std::fs::rename(&backup, &dir); // kembalikan data lama
    }
    eprintln!("[diag] tessdata akhir lengkap: {installed_ok}");
}
