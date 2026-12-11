//! Menjalankan engine Python (sidecar) dan meneruskan event JSON Lines-nya.

use std::io::{BufRead, BufReader, Read, Write};
use std::path::PathBuf;
use std::process::{Command, Stdio};

use serde_json::{Value, json};

#[cfg(windows)]
use std::os::windows::process::CommandExt;
#[cfg(windows)]
pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Mode pengembangan: Python di engine/.venv. Bisa diganti lewat ZNAPR_ENGINE_PYTHON.
#[cfg(debug_assertions)]
fn engine_command() -> Result<Command, String> {
    // Tanpa ".." di path: Python membandingkan sys.prefix secara harfiah dan memberi peringatan.
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .expect("src-tauri punya folder induk")
        .join("engine");
    let python = std::env::var_os("ZNAPR_ENGINE_PYTHON")
        .map(PathBuf::from)
        .unwrap_or_else(|| dir.join(".venv").join("Scripts").join("python.exe"));
    if !python.is_file() {
        return Err(format!(
            "Python engine tidak ditemukan di {}. Jalankan setup engine (lihat README).",
            python.display()
        ));
    }
    let mut cmd = Command::new(python);
    cmd.args(["-m", "znapr_engine", "-"]).current_dir(dir);
    Ok(cmd)
}

/// Rilis: engine hasil PyInstaller (engine/build.py) dibundel installer sebagai resource di
/// `<folder instal>\engine\znapr-engine.exe`, bersama Ghostscript.
#[cfg(not(debug_assertions))]
fn engine_command() -> Result<Command, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let sidecar = exe
        .parent()
        .ok_or("folder aplikasi tidak ditemukan")?
        .join("engine")
        .join("znapr-engine.exe");
    if !sidecar.is_file() {
        return Err(format!("{} tidak ditemukan", sidecar.display()));
    }
    let mut cmd = Command::new(sidecar);
    cmd.arg("-");
    Ok(cmd)
}

/// Jalankan satu perintah engine sampai selesai (memblokir; panggil dari spawn_blocking).
///
/// - `on_event` menerima setiap event JSON (started, progress, result, error).
/// - `on_spawn` menerima PID proses engine, dipakai untuk pembatalan.
///
/// Nilai kembalian selalu event akhir `result` atau `error`. Jika engine berhenti tanpa
/// hasil (crash atau dibunuh karena dibatalkan), folder sementaranya dibersihkan.
pub fn run(request: &Value, mut on_event: impl FnMut(&Value), on_spawn: impl FnOnce(u32)) -> Value {
    let mut temp_dir: Option<PathBuf> = None;
    match run_inner(request, &mut on_event, on_spawn, &mut temp_dir) {
        Ok(last) => last,
        Err(detail) => {
            eprintln!("[engine] gagal: {detail}");
            if let Some(dir) = temp_dir {
                let _ = std::fs::remove_dir_all(dir);
            }
            let event = json!({
                "type": "error",
                "code": "ENGINE_FAILED",
                "message": "Mesin pemroses berhenti tiba-tiba. Coba lagi.",
            });
            on_event(&event);
            event
        }
    }
}

fn run_inner(
    request: &Value,
    on_event: &mut impl FnMut(&Value),
    on_spawn: impl FnOnce(u32),
    temp_dir: &mut Option<PathBuf>,
) -> Result<Value, String> {
    let mut cmd = engine_command()?;
    cmd.stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .env("PYTHONUTF8", "1")
        .env("PYTHONIOENCODING", "utf-8");
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("tidak bisa menjalankan engine: {e}"))?;
    on_spawn(child.id());

    // Perintah lewat stdin (bebas masalah kutip/escape di argumen); tutup agar engine mulai.
    {
        let mut stdin = child.stdin.take().ok_or("stdin engine tidak tersedia")?;
        stdin
            .write_all(request.to_string().as_bytes())
            .map_err(|e| format!("gagal mengirim perintah: {e}"))?;
    }

    // stderr dibaca di thread terpisah agar buffer-nya tidak penuh dan memblokir engine.
    let mut stderr = child.stderr.take();
    let stderr_thread = std::thread::spawn(move || {
        // Baca sebagai byte lalu ubah toleran: log pustaka bisa berisi byte non-UTF-8.
        let mut bytes = Vec::new();
        if let Some(s) = stderr.as_mut() {
            let _ = s.read_to_end(&mut bytes);
        }
        String::from_utf8_lossy(&bytes).into_owned()
    });

    let stdout = child.stdout.take().ok_or("stdout engine tidak tersedia")?;
    let mut last: Option<Value> = None;
    for line in BufReader::new(stdout).lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() {
            continue;
        }
        match serde_json::from_str::<Value>(&line) {
            Ok(event) => {
                if event["type"] == "started" {
                    *temp_dir = event["temp_dir"].as_str().map(PathBuf::from);
                }
                on_event(&event);
                last = Some(event);
            }
            Err(_) => eprintln!("[engine stdout] {line}"),
        }
    }

    let status = child.wait().map_err(|e| e.to_string())?;
    let stderr_text = stderr_thread.join().unwrap_or_default();
    if !stderr_text.trim().is_empty() {
        eprintln!("[engine stderr] {}", stderr_text.trim_end());
    }

    match last {
        Some(event) if event["type"] == "result" || event["type"] == "error" => Ok(event),
        _ => Err(format!("engine berhenti tanpa hasil ({status})")),
    }
}

/// Hentikan proses engine beserta proses turunannya (Ghostscript, LibreOffice, …).
pub fn kill_tree(pid: u32) {
    let mut cmd = Command::new("taskkill");
    cmd.args(["/PID", &pid.to_string(), "/T", "/F"])
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    let _ = cmd.status();
}
