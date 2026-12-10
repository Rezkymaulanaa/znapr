//! Menjalankan engine Python (sidecar) dan meneruskan event JSON Lines-nya ke frontend.
//! Antrean job (maks. 2 paralel) dan pembatalan menyusul di M3 (jobs.rs).

use std::io::{BufRead, BufReader, Read, Write};
use std::path::PathBuf;
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use tauri::ipc::Channel;

#[cfg(windows)]
use std::os::windows::process::CommandExt;
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Mode pengembangan: Python di engine/.venv. Bisa diganti lewat ZNAPR_ENGINE_PYTHON.
#[cfg(debug_assertions)]
fn engine_command() -> Result<Command, String> {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("engine");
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

/// Rilis: znapr-engine.exe hasil PyInstaller di samping aplikasi (dibundel di M7).
#[cfg(not(debug_assertions))]
fn engine_command() -> Result<Command, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let sidecar = exe.with_file_name("znapr-engine.exe");
    if !sidecar.is_file() {
        return Err(format!("{} tidak ditemukan", sidecar.display()));
    }
    let mut cmd = Command::new(sidecar);
    cmd.arg("-");
    Ok(cmd)
}

/// Jalankan satu perintah engine sampai selesai. Setiap event dikirim ke `on_event`;
/// nilai kembalian adalah event terakhir (`result` atau `error`).
pub fn run(request: Value, on_event: Channel<Value>) -> Value {
    let mut temp_dir: Option<PathBuf> = None;
    match run_inner(&request, &on_event, &mut temp_dir) {
        Ok(last) => last,
        Err(detail) => {
            eprintln!("[engine] gagal: {detail}");
            // Engine crash: bersihkan file sementara; aplikasi utama tetap berjalan (PRD 12).
            if let Some(dir) = temp_dir {
                let _ = std::fs::remove_dir_all(dir);
            }
            let event = json!({
                "type": "error",
                "code": "ENGINE_FAILED",
                "message": "Mesin pemroses berhenti tiba-tiba. Coba lagi.",
            });
            let _ = on_event.send(event.clone());
            event
        }
    }
}

fn run_inner(
    request: &Value,
    on_event: &Channel<Value>,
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

    let mut child = cmd.spawn().map_err(|e| format!("tidak bisa menjalankan engine: {e}"))?;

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
        let mut text = String::new();
        if let Some(s) = stderr.as_mut() {
            let _ = s.read_to_string(&mut text);
        }
        text
    });

    let stdout = child.stdout.take().ok_or("stdout engine tidak tersedia")?;
    let mut last: Option<Value> = None;
    for line in BufReader::new(stdout).lines() {
        let line = line.map_err(|e| format!("gagal membaca keluaran engine: {e}"))?;
        if line.trim().is_empty() {
            continue;
        }
        match serde_json::from_str::<Value>(&line) {
            Ok(event) => {
                if event["type"] == "started" {
                    *temp_dir = event["temp_dir"].as_str().map(PathBuf::from);
                }
                let _ = on_event.send(event.clone());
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
