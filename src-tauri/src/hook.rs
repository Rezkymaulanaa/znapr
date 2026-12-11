//! Hook mouse/keyboard global + state machine pemicu (PRD 7.4, 8.2).
//!
//! Prinsip:
//! - Hook hanya MEMBACA event dan selalu meneruskannya (`CallNextHookEx`), sehingga drag-drop
//!   biasa di Explorer tidak terganggu. Satu-satunya pengecualian: tombol mouse samping saat
//!   dipakai sebagai pemicu ditelan, agar Explorer tidak menjalankan "Back" di tengah drag.
//! - Callback hook dibuat sangat ringan (Windows melepas hook yang lambat). Pekerjaan berat
//!   (menampilkan overlay) dikirim lewat channel ke thread pekerja.
//! - Tidak ada polling: thread hook tidur di `GetMessageW` sampai ada event.

// Modul FFI: isi fungsi-fungsi unsafe di sini memang seluruhnya panggilan Win32.
#![allow(unsafe_op_in_unsafe_fn)]

use std::cell::RefCell;
use std::collections::HashMap;
use std::sync::OnceLock;
use std::sync::atomic::{AtomicU8, Ordering};
use std::sync::mpsc::{self, Sender};

use tauri::AppHandle;
use windows_sys::Win32::Foundation::{CloseHandle, HWND, LPARAM, LRESULT, POINT, WPARAM};
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::System::Threading::{
    OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW,
};
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
    VK_ESCAPE, VK_LCONTROL, VK_LMENU, VK_LSHIFT, VK_RCONTROL, VK_RMENU, VK_RSHIFT,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, GA_ROOT, GetAncestor, GetMessageW, GetWindowThreadProcessId, KBDLLHOOKSTRUCT,
    MSG, MSLLHOOKSTRUCT, SetWindowsHookExW, WH_KEYBOARD_LL, WH_MOUSE_LL, WM_KEYDOWN, WM_KEYUP,
    WM_LBUTTONDOWN, WM_LBUTTONUP, WM_MOUSEMOVE, WM_SYSKEYDOWN, WM_SYSKEYUP, WM_XBUTTONDOWN,
    WM_XBUTTONUP, WindowFromPoint, XBUTTON1,
};

use crate::{overlay, tray};

/// Jarak gerak (px) sebelum dianggap drag (PRD 7.4).
const DRAG_THRESHOLD: i32 = 8;

/// Tombol pemicu (PRD 11). Disetel dari Pengaturan (M6); default Ctrl.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
#[repr(u8)]
pub enum Trigger {
    Ctrl = 0,
    Alt = 1,
    Shift = 2,
    CtrlShift = 3,
    XButton1 = 4,
}

static TRIGGER: AtomicU8 = AtomicU8::new(Trigger::Ctrl as u8);

#[allow(dead_code)] // dipakai halaman Pengaturan (M6)
pub fn set_trigger(t: Trigger) {
    TRIGGER.store(t as u8, Ordering::SeqCst);
}

fn trigger() -> Trigger {
    match TRIGGER.load(Ordering::SeqCst) {
        1 => Trigger::Alt,
        2 => Trigger::Shift,
        3 => Trigger::CtrlShift,
        4 => Trigger::XButton1,
        _ => Trigger::Ctrl,
    }
}

/// Pesan dari thread hook ke thread pekerja.
enum Command {
    /// Tampilkan overlay; koordinat kursor layar (piksel fisik).
    Show { x: i32, y: i32 },
    /// Tombol mouse dilepas saat roda tampil (drop atau batal; overlay yang memutuskan).
    MouseUp,
    /// Esc ditekan saat roda tampil.
    Escape,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Phase {
    Idle,
    Armed { x: i32, y: i32 },
    Dragging,
    WheelVisible,
}

#[derive(Default)]
struct Keys {
    ctrl_l: bool,
    ctrl_r: bool,
    shift_l: bool,
    shift_r: bool,
    alt_l: bool,
    alt_r: bool,
}

impl Keys {
    fn ctrl(&self) -> bool {
        self.ctrl_l || self.ctrl_r
    }
    fn shift(&self) -> bool {
        self.shift_l || self.shift_r
    }
    fn alt(&self) -> bool {
        self.alt_l || self.alt_r
    }
    /// Apakah kombinasi tombol pemicu keyboard sedang ditekan?
    fn trigger_held(&self, t: Trigger) -> bool {
        match t {
            Trigger::Ctrl => self.ctrl(),
            Trigger::Alt => self.alt(),
            Trigger::Shift => self.shift(),
            Trigger::CtrlShift => self.ctrl() && self.shift(),
            Trigger::XButton1 => false,
        }
    }
}

struct HookState {
    phase: Phase,
    keys: Keys,
    /// Cache PID → apakah prosesnya explorer.exe.
    explorer_pids: HashMap<u32, bool>,
    tx: Sender<Command>,
}

thread_local! {
    static STATE: RefCell<Option<HookState>> = const { RefCell::new(None) };
}

static STARTED: OnceLock<()> = OnceLock::new();

/// Pasang hook di thread khusus (sekali saja) dan jalankan thread pekerja.
pub fn start(app: AppHandle) {
    if STARTED.set(()).is_err() {
        return;
    }
    let (tx, rx) = mpsc::channel::<Command>();

    // Thread pekerja: menerjemahkan perintah hook menjadi aksi jendela Tauri.
    let worker_app = app.clone();
    std::thread::Builder::new()
        .name("znapr-hook-worker".into())
        .spawn(move || {
            for cmd in rx {
                match cmd {
                    Command::Show { x, y } => overlay::show(&worker_app, x, y),
                    Command::MouseUp => overlay::mouse_up(&worker_app),
                    Command::Escape => overlay::escape(&worker_app),
                }
            }
        })
        .expect("gagal membuat thread pekerja hook");

    // Thread hook: wajib punya message loop sendiri agar callback LL dipanggil.
    std::thread::Builder::new()
        .name("znapr-hook".into())
        .spawn(move || unsafe {
            STATE.with(|s| {
                *s.borrow_mut() = Some(HookState {
                    phase: Phase::Idle,
                    keys: Keys::default(),
                    explorer_pids: HashMap::new(),
                    tx,
                })
            });
            let module = GetModuleHandleW(std::ptr::null());
            let mouse = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_proc), module, 0);
            let keyboard = SetWindowsHookExW(WH_KEYBOARD_LL, Some(keyboard_proc), module, 0);
            if mouse.is_null() || keyboard.is_null() {
                eprintln!("[hook] gagal memasang hook global");
                return;
            }
            let mut msg: MSG = std::mem::zeroed();
            while GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0) > 0 {}
        })
        .expect("gagal membuat thread hook");
}

/// Kembalikan state machine ke IDLE (dipanggil saat overlay disembunyikan).
/// Aman dipanggil dari thread mana pun: diteruskan lewat atomik yang dicek di callback.
pub fn reset() {
    RESET_REQUESTED.store(1, Ordering::SeqCst);
}

static RESET_REQUESTED: AtomicU8 = AtomicU8::new(0);

fn with_state<R>(f: impl FnOnce(&mut HookState) -> R) -> Option<R> {
    STATE.with(|s| {
        s.borrow_mut().as_mut().map(|st| {
            if RESET_REQUESTED.swap(0, Ordering::SeqCst) == 1 && st.phase == Phase::WheelVisible {
                st.phase = Phase::Idle;
            }
            f(st)
        })
    })
}

/// Apakah jendela di bawah titik layar milik explorer.exe (File Explorer atau Desktop)?
unsafe fn is_explorer_at(st: &mut HookState, pt: POINT) -> bool {
    let hwnd: HWND = WindowFromPoint(pt);
    if hwnd.is_null() {
        return false;
    }
    let root = GetAncestor(hwnd, GA_ROOT);
    let mut pid = 0u32;
    GetWindowThreadProcessId(if root.is_null() { hwnd } else { root }, &mut pid);
    if pid == 0 {
        return false;
    }
    if let Some(&known) = st.explorer_pids.get(&pid) {
        return known;
    }
    let is_explorer = process_is_explorer(pid);
    if st.explorer_pids.len() > 256 {
        st.explorer_pids.clear(); // PID bisa dipakai ulang; cegah cache tumbuh tanpa batas
    }
    st.explorer_pids.insert(pid, is_explorer);
    is_explorer
}

unsafe fn process_is_explorer(pid: u32) -> bool {
    let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
    if handle.is_null() {
        return false;
    }
    let mut buf = [0u16; 512];
    let mut len = buf.len() as u32;
    let ok =
        QueryFullProcessImageNameW(handle, PROCESS_NAME_WIN32, buf.as_mut_ptr(), &mut len) != 0;
    CloseHandle(handle);
    if !ok {
        return false;
    }
    let path = String::from_utf16_lossy(&buf[..len as usize]);
    path.rsplit('\\')
        .next()
        .is_some_and(|name| name.eq_ignore_ascii_case("explorer.exe"))
}

fn show(st: &mut HookState, x: i32, y: i32) {
    st.phase = Phase::WheelVisible;
    let _ = st.tx.send(Command::Show { x, y });
}

unsafe extern "system" fn mouse_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    let mut swallow = false;
    if code >= 0 && !tray::PAUSED.load(Ordering::Relaxed) {
        let info = &*(lparam as *const MSLLHOOKSTRUCT);
        let (x, y) = (info.pt.x, info.pt.y);
        let msg = wparam as u32;
        with_state(|st| match (st.phase, msg) {
            (Phase::Idle, WM_LBUTTONDOWN) => {
                if is_explorer_at(st, info.pt) {
                    st.phase = Phase::Armed { x, y };
                }
            }
            (Phase::Armed { x: sx, y: sy }, WM_MOUSEMOVE) => {
                if (x - sx).abs() > DRAG_THRESHOLD || (y - sy).abs() > DRAG_THRESHOLD {
                    st.phase = Phase::Dragging;
                    // Tombol pemicu sudah ditekan sebelum drag dimulai (mis. Ctrl+drag): langsung tampil.
                    if st.keys.trigger_held(trigger()) {
                        show(st, x, y);
                    }
                }
            }
            (Phase::Armed { .. } | Phase::Dragging, WM_LBUTTONUP) => st.phase = Phase::Idle,
            (Phase::Dragging, WM_XBUTTONDOWN) if trigger() == Trigger::XButton1 => {
                if (info.mouseData >> 16) as u16 == XBUTTON1 {
                    swallow = true;
                    show(st, x, y);
                }
            }
            (Phase::WheelVisible, WM_XBUTTONUP) if trigger() == Trigger::XButton1 => {
                swallow = (info.mouseData >> 16) as u16 == XBUTTON1;
            }
            (Phase::WheelVisible, WM_LBUTTONUP) => {
                st.phase = Phase::Idle;
                let _ = st.tx.send(Command::MouseUp);
            }
            _ => {}
        });
    }
    if swallow {
        return 1;
    }
    CallNextHookEx(std::ptr::null_mut(), code, wparam, lparam)
}

unsafe extern "system" fn keyboard_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code >= 0 {
        let info = &*(lparam as *const KBDLLHOOKSTRUCT);
        let msg = wparam as u32;
        let down = msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN;
        let up = msg == WM_KEYUP || msg == WM_SYSKEYUP;
        if down || up {
            let paused = tray::PAUSED.load(Ordering::Relaxed);
            with_state(|st| {
                let vk = info.vkCode as u16;
                match vk {
                    VK_LCONTROL => st.keys.ctrl_l = down,
                    VK_RCONTROL => st.keys.ctrl_r = down,
                    VK_LSHIFT => st.keys.shift_l = down,
                    VK_RSHIFT => st.keys.shift_r = down,
                    VK_LMENU => st.keys.alt_l = down,
                    VK_RMENU => st.keys.alt_r = down,
                    _ => {}
                }
                if paused || !down {
                    return;
                }
                match st.phase {
                    Phase::Dragging if st.keys.trigger_held(trigger()) => {
                        let mut pt: POINT = unsafe { std::mem::zeroed() };
                        unsafe {
                            windows_sys::Win32::UI::WindowsAndMessaging::GetCursorPos(&mut pt)
                        };
                        show(st, pt.x, pt.y);
                    }
                    Phase::WheelVisible if vk == VK_ESCAPE => {
                        st.phase = Phase::Idle;
                        let _ = st.tx.send(Command::Escape);
                    }
                    _ => {}
                }
            });
        }
    }
    CallNextHookEx(std::ptr::null_mut(), code, wparam, lparam)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn trigger_combinations() {
        let mut k = Keys::default();
        assert!(!k.trigger_held(Trigger::Ctrl));
        k.ctrl_r = true;
        assert!(k.trigger_held(Trigger::Ctrl));
        assert!(!k.trigger_held(Trigger::CtrlShift));
        k.shift_l = true;
        assert!(k.trigger_held(Trigger::CtrlShift));
        assert!(!k.trigger_held(Trigger::Alt));
        assert!(!k.trigger_held(Trigger::XButton1));
    }

    #[test]
    fn explorer_name_match() {
        // Proses ini (cargo test) jelas bukan explorer.exe.
        assert!(!unsafe { process_is_explorer(std::process::id()) });
    }
}
