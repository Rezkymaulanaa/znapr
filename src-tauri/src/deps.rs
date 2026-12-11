//! Dependensi berat (PRD 8.5): deteksi Microsoft Office / LibreOffice / data OCR, dan unduhan
//! LibreOffice & paket OCR — HANYA setelah pengguna setuju. Ini satu-satunya akses internet Znapr.
//!
//! Keamanan unduhan:
//! - Paket OCR: dari rilis tessdata_fast 4.1.0 (resmi), SHA-256 dipatok di kode.
//! - LibreOffice: versi stabil terbaru dari download.documentfoundation.org; SHA-256 diambil
//!   dari situs resmi TDF (bukan mirror), file dari mirror mana pun harus cocok dengan hash itu.

use std::collections::HashSet;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use futures_util::StreamExt;
use serde::Serialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter, Manager};

use crate::engine;

const USER_AGENT: &str = concat!("Znapr/", env!("CARGO_PKG_VERSION"));

/// Data bahasa OCR (tessdata_fast 4.1.0): (bahasa, ukuran byte, SHA-256).
const OCR_FILES: &[(&str, u64, &str)] = &[
    (
        "ind",
        1_122_661,
        "69786901da87ab8766c1ea7fbb10b28f2110c14da3f6c8f2735df131fba95d88",
    ),
    (
        "eng",
        4_113_088,
        "7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2",
    ),
];
const OCR_BASE: &str = "https://github.com/tesseract-ocr/tessdata_fast/raw/4.1.0/";
const LO_BASE: &str = "https://download.documentfoundation.org/libreoffice/stable/";

#[derive(Default)]
pub struct Deps {
    /// Hasil `detect` engine terakhir.
    cache: Mutex<Option<Value>>,
    /// Jenis unduhan yang sedang berjalan ("ocr", "libreoffice").
    running: Mutex<HashSet<String>>,
}

static CANCEL_OCR: AtomicBool = AtomicBool::new(false);
static CANCEL_LO: AtomicBool = AtomicBool::new(false);

fn cancel_flag(kind: &str) -> &'static AtomicBool {
    if kind == "ocr" {
        &CANCEL_OCR
    } else {
        &CANCEL_LO
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Progress<'a> {
    kind: &'a str,
    /// resolve | download | verify | install | done | error | cancelled
    stage: &'a str,
    received: u64,
    total: u64,
    message: String,
}

fn emit(
    app: &AppHandle,
    kind: &str,
    stage: &str,
    received: u64,
    total: u64,
    message: impl Into<String>,
) {
    let message = crate::i18n::localize(app, &message.into());
    let _ = app.emit(
        "dep-progress",
        Progress {
            kind,
            stage,
            received,
            total,
            message,
        },
    );
}

/// Folder data OCR: %LOCALAPPDATA%\com.alif.znapr\tessdata — terpisah dari folder program
/// (installer per-user memasang ke %LOCALAPPDATA%\Znapr) dan ikut terhapus oleh opsi
/// "Hapus data aplikasi" di uninstaller. Engine juga mencarinya di sini (tools.py).
fn tessdata_dir(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_local_data_dir().ok().map(|d| d.join("tessdata"))
}

async fn detect(app: &AppHandle) -> Result<Value, String> {
    let result = tauri::async_runtime::spawn_blocking(|| {
        let mut found = Value::Null;
        engine::run(
            &json!({ "op": "detect" }),
            |event| {
                if event["type"] == "detect" {
                    found = event.clone();
                }
            },
            |_| {},
        );
        found
    })
    .await
    .map_err(|e| e.to_string())?;
    if result.is_null() {
        return Err("Gagal memeriksa komponen.".into());
    }
    *app.state::<Deps>().cache.lock().unwrap() = Some(result.clone());
    Ok(result)
}

/// Status komponen: Ghostscript, Microsoft Office (Word/Excel/PowerPoint), LibreOffice, data OCR.
#[tauri::command]
pub async fn get_deps(app: AppHandle, refresh: bool) -> Result<Value, String> {
    if !refresh && let Some(cached) = app.state::<Deps>().cache.lock().unwrap().clone() {
        return Ok(cached);
    }
    detect(&app).await
}

#[tauri::command]
pub fn cancel_dep(kind: String) {
    cancel_flag(&kind).store(true, Ordering::SeqCst);
}

/// Unduh & pasang komponen ("ocr" atau "libreoffice"). Progres lewat event `dep-progress`.
/// Mengembalikan status komponen terbaru.
#[tauri::command]
pub async fn install_dep(app: AppHandle, kind: String) -> Result<Value, String> {
    if kind != "ocr" && kind != "libreoffice" {
        return Err("Komponen tidak dikenal.".into());
    }
    if !app
        .state::<Deps>()
        .running
        .lock()
        .unwrap()
        .insert(kind.clone())
    {
        return Err("Unduhan komponen ini sedang berjalan.".into());
    }
    cancel_flag(&kind).store(false, Ordering::SeqCst);

    let result = if kind == "ocr" {
        install_ocr(&app).await
    } else {
        install_libreoffice(&app).await
    };
    app.state::<Deps>().running.lock().unwrap().remove(&kind);

    match result {
        Ok(()) => {
            let status = detect(&app).await?;
            emit(&app, &kind, "done", 0, 0, "Selesai");
            if kind == "libreoffice" {
                crate::notify::show(
                    &app,
                    &crate::i18n::t(&app, "deps.lo_installed_title"),
                    &crate::i18n::t(&app, "deps.lo_installed_body"),
                    crate::notify::Buttons::Details,
                );
            }
            Ok(status)
        }
        Err(message) => {
            let message = crate::i18n::localize(&app, &message);
            let cancelled = cancel_flag(&kind).load(Ordering::SeqCst);
            emit(
                &app,
                &kind,
                if cancelled { "cancelled" } else { "error" },
                0,
                0,
                message.clone(),
            );
            if kind == "libreoffice" && !cancelled {
                crate::notify::show(
                    &app,
                    &crate::i18n::t(&app, "deps.lo_failed_title"),
                    &message,
                    crate::notify::Buttons::Details,
                );
            }
            Err(message)
        }
    }
}

async fn install_ocr(app: &AppHandle) -> Result<(), String> {
    let dir = tessdata_dir(app).ok_or("Folder data aplikasi tidak ditemukan.")?;
    std::fs::create_dir_all(&dir)
        .map_err(|e| format!("Tidak bisa membuat folder {}: {e}", dir.display()))?;
    let missing: Vec<_> = OCR_FILES
        .iter()
        .filter(|(lang, size, _)| {
            std::fs::metadata(dir.join(format!("{lang}.traineddata")))
                .ok()
                .map(|m| m.len())
                != Some(*size)
        })
        .collect();
    let total: u64 = missing.iter().map(|(_, size, _)| size).sum();
    let mut done = 0u64;
    for (lang, size, sha) in missing {
        let url = format!("{OCR_BASE}{lang}.traineddata");
        let dest = dir.join(format!("{lang}.traineddata"));
        download(app, "ocr", &url, &dest, sha, done, total).await?;
        done += size;
    }
    Ok(())
}

/// Versi stabil LibreOffice terbaru dari daftar folder situs resmi.
async fn latest_libreoffice(client: &reqwest::Client) -> Result<String, String> {
    let html = client
        .get(LO_BASE)
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|_| "Tidak bisa menghubungi situs LibreOffice. Periksa koneksi internet.")?
        .text()
        .await
        .map_err(|e| e.to_string())?;
    newest_version(&html).ok_or_else(|| "Versi LibreOffice tidak ditemukan.".into())
}

/// Ambil versi X.Y.Z tertinggi dari daftar folder HTML (`<a href="26.8.3/">`).
fn newest_version(html: &str) -> Option<String> {
    html.split("href=\"")
        .skip(1)
        .filter_map(|s| s.split('"').next())
        .filter_map(|href| href.strip_suffix('/'))
        .filter_map(|v| {
            let parts: Option<Vec<u32>> = v.split('.').map(|p| p.parse().ok()).collect();
            parts.filter(|p| p.len() == 3).map(|p| (p, v.to_string()))
        })
        .max()
        .map(|(_, v)| v)
}

async fn install_libreoffice(app: &AppHandle) -> Result<(), String> {
    let client = http()?;
    emit(
        app,
        "libreoffice",
        "resolve",
        0,
        0,
        "Mencari versi terbaru…",
    );
    let version = latest_libreoffice(&client).await?;
    let file = format!("LibreOffice_{version}_Win_x86-64.msi");
    let url = format!("{LO_BASE}{version}/win/x86_64/{file}");
    let sha_text = client
        .get(format!("{url}.sha256"))
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|_| "Tidak bisa mengambil kode verifikasi LibreOffice.")?
        .text()
        .await
        .map_err(|e| e.to_string())?;
    let sha = sha_text
        .split_whitespace()
        .next()
        .unwrap_or_default()
        .to_lowercase();
    if sha.len() != 64 {
        return Err("Kode verifikasi LibreOffice tidak valid.".into());
    }

    let dest = std::env::temp_dir().join("znapr").join(&file);
    std::fs::create_dir_all(dest.parent().unwrap()).map_err(|e| e.to_string())?;
    download(app, "libreoffice", &url, &dest, &sha, 0, 0).await?;

    emit(
        app,
        "libreoffice",
        "install",
        0,
        0,
        "Memasang LibreOffice… setujui izin Windows yang muncul.",
    );
    let msi = dest.clone();
    let code = tauri::async_runtime::spawn_blocking(move || run_elevated_msi(&msi))
        .await
        .map_err(|e| e.to_string())??;
    let _ = std::fs::remove_file(&dest);
    match code {
        0 | 3010 => Ok(()), // 3010 = sukses, perlu restart
        1602 => Err("Pemasangan dibatalkan.".into()),
        1618 => Err("Ada pemasangan lain yang sedang berjalan. Coba lagi nanti.".into()),
        other => Err(format!("Pemasangan LibreOffice gagal (kode {other}).")),
    }
}

/// Jalankan `msiexec /i <msi> /passive` dengan izin administrator (UAC) dan tunggu selesai.
fn run_elevated_msi(msi: &Path) -> Result<u32, String> {
    use windows_sys::Win32::Foundation::{CloseHandle, ERROR_CANCELLED, GetLastError};
    use windows_sys::Win32::System::Threading::{
        GetExitCodeProcess, INFINITE, WaitForSingleObject,
    };
    use windows_sys::Win32::UI::Shell::{
        SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW, ShellExecuteExW,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    let wide = |s: &str| {
        s.encode_utf16()
            .chain(std::iter::once(0))
            .collect::<Vec<u16>>()
    };
    let verb = wide("runas");
    let file = wide("msiexec.exe");
    let params = wide(&format!("/i \"{}\" /passive /norestart", msi.display()));
    unsafe {
        let mut info: SHELLEXECUTEINFOW = std::mem::zeroed();
        info.cbSize = std::mem::size_of::<SHELLEXECUTEINFOW>() as u32;
        info.fMask = SEE_MASK_NOCLOSEPROCESS;
        info.lpVerb = verb.as_ptr();
        info.lpFile = file.as_ptr();
        info.lpParameters = params.as_ptr();
        info.nShow = SW_SHOWNORMAL;
        if ShellExecuteExW(&mut info) == 0 {
            return Err(if GetLastError() == ERROR_CANCELLED {
                "Izin administrator ditolak. LibreOffice tidak dipasang.".into()
            } else {
                "Tidak bisa menjalankan pemasang LibreOffice.".into()
            });
        }
        WaitForSingleObject(info.hProcess, INFINITE);
        let mut code = 0u32;
        GetExitCodeProcess(info.hProcess, &mut code);
        CloseHandle(info.hProcess);
        Ok(code)
    }
}

fn http() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .connect_timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| e.to_string())
}

/// Unduh `url` ke `dest` (lewat file .part), cocokkan SHA-256, lalu ganti nama.
/// `offset`/`overall` dipakai untuk progres gabungan beberapa file.
async fn download(
    app: &AppHandle,
    kind: &str,
    url: &str,
    dest: &Path,
    sha: &str,
    offset: u64,
    overall: u64,
) -> Result<(), String> {
    let response = http()?
        .get(url)
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|_| "Tidak bisa mengunduh. Periksa koneksi internet.")?;
    let total = if overall > 0 {
        overall
    } else {
        response.content_length().unwrap_or(0)
    };
    let part = dest.with_extension("part");
    let mut file =
        std::fs::File::create(&part).map_err(|e| format!("Tidak bisa menulis file: {e}"))?;
    let mut hasher = Sha256::new();
    let mut received = offset;
    let mut last = Instant::now();
    let mut stream = response.bytes_stream();

    let fail = |part: &Path, msg: String| {
        let _ = std::fs::remove_file(part);
        Err::<(), String>(msg)
    };

    while let Some(chunk) = stream.next().await {
        if cancel_flag(kind).load(Ordering::SeqCst) {
            drop(file);
            return fail(&part, "Unduhan dibatalkan.".into());
        }
        let chunk = match chunk {
            Ok(c) => c,
            Err(_) => {
                drop(file);
                return fail(&part, "Koneksi terputus saat mengunduh. Coba lagi.".into());
            }
        };
        if let Err(e) = file.write_all(&chunk) {
            drop(file);
            return fail(&part, format!("Tidak bisa menulis file (disk penuh?): {e}"));
        }
        hasher.update(&chunk);
        received += chunk.len() as u64;
        if last.elapsed() >= Duration::from_millis(120) {
            emit(app, kind, "download", received, total, "Mengunduh…");
            last = Instant::now();
        }
    }
    drop(file);
    emit(app, kind, "verify", received, total, "Memverifikasi…");
    let actual = format!("{:x}", hasher.finalize());
    if actual != sha {
        return fail(
            &part,
            "File unduhan rusak atau tidak cocok dengan versi resmi. Coba lagi.".into(),
        );
    }
    std::fs::rename(&part, dest)
        .or_else(|_| {
            let _ = std::fs::remove_file(dest);
            std::fs::rename(&part, dest)
        })
        .map_err(|e| format!("Tidak bisa menyimpan file: {e}"))
}

#[cfg(test)]
mod tests {
    use super::newest_version;

    #[test]
    fn picks_highest_semver_not_lexical() {
        let html = r#"<a href="../">..</a> <a href="26.2.7/">26.2.7/</a>
            <a href="26.8.10/">26.8.10/</a> <a href="26.8.3/">26.8.3/</a> <a href="README">x</a>"#;
        assert_eq!(newest_version(html).as_deref(), Some("26.8.10"));
        assert_eq!(newest_version("<html>tidak ada</html>"), None);
    }
}
