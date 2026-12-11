//! Antrean job (PRD 8.2): FIFO, maksimal 2 job paralel, bisa dibatalkan.
//!
//! Rust menjadi sumber kebenaran status job. Setiap perubahan dikirim ke semua jendela
//! lewat event `job-update`, sehingga jendela utama dan pil progres selalu sinkron.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::Semaphore;

use crate::{engine, history, notify, pill};

const MAX_PARALLEL: usize = 2;
/// Job yang sudah selesai disimpan di memori untuk daftar Aktivitas (riwayat permanen di history.rs).
const KEEP_FINISHED: usize = 30;

#[derive(Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Status {
    Queued,
    Running,
    Done,
    Error,
    Cancelled,
}

impl Status {
    pub fn is_active(self) -> bool {
        matches!(self, Status::Queued | Status::Running)
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JobInfo {
    pub id: String,
    pub title: String,
    pub action: String,
    pub inputs: Vec<String>,
    pub status: Status,
    pub percent: f64,
    pub message: String,
    pub outputs: Vec<String>,
    pub stats: Value,
    pub failures: Value,
    pub error_code: Option<String>,
    pub created_at: u64,
    pub finished_at: Option<u64>,
    /// Perintah engine asli, untuk diulang (mis. simpan ke Documents\Znapr). Tidak dikirim ke UI
    /// karena bisa berisi password.
    #[serde(skip)]
    pub request: Value,
}

#[derive(Default)]
struct State {
    jobs: Vec<JobInfo>,
    pids: HashMap<String, u32>,
    next_id: u64,
}

pub struct Jobs {
    state: Mutex<State>,
    permits: Arc<Semaphore>,
}

impl Default for Jobs {
    fn default() -> Self {
        Self {
            state: Mutex::default(),
            permits: Arc::new(Semaphore::new(MAX_PARALLEL)),
        }
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

impl Jobs {
    /// Ubah satu job lalu kirim `job-update`. Mengembalikan salinan job setelah diubah.
    fn update(&self, app: &AppHandle, id: &str, f: impl FnOnce(&mut JobInfo)) -> Option<JobInfo> {
        let snapshot = {
            let mut st = self.state.lock().unwrap();
            let job = st.jobs.iter_mut().find(|j| j.id == id)?;
            f(job);
            job.clone()
        };
        let _ = app.emit("job-update", &snapshot);
        Some(snapshot)
    }

    fn status(&self, id: &str) -> Option<Status> {
        self.state
            .lock()
            .unwrap()
            .jobs
            .iter()
            .find(|j| j.id == id)
            .map(|j| j.status)
    }

    pub fn any_active(&self) -> bool {
        self.state
            .lock()
            .unwrap()
            .jobs
            .iter()
            .any(|j| j.status.is_active())
    }

    fn prune(&self) {
        let mut st = self.state.lock().unwrap();
        let finished: Vec<usize> = st
            .jobs
            .iter()
            .enumerate()
            .filter(|(_, j)| !j.status.is_active())
            .map(|(i, _)| i)
            .collect();
        if finished.len() > KEEP_FINISHED {
            let drop: Vec<usize> = finished[..finished.len() - KEEP_FINISHED].to_vec();
            let mut i = 0;
            st.jobs.retain(|_| {
                let keep = !drop.contains(&i);
                i += 1;
                keep
            });
        }
    }
}

/// Masukkan satu perintah engine ke antrean. Kembali segera dengan id job.
#[tauri::command]
pub fn enqueue_job(app: AppHandle, title: String, action: String, request: Value) -> String {
    let jobs = app.state::<Jobs>();
    let mut request = request;
    // Bahasa pesan engine mengikuti Pengaturan (engine/znapr_engine/i18n.py).
    request["lang"] = Value::String(crate::settings::current(&app).language);
    let job = {
        let mut st = jobs.state.lock().unwrap();
        st.next_id += 1;
        let job = JobInfo {
            id: format!("job-{}", st.next_id),
            title,
            action,
            inputs: request["inputs"]
                .as_array()
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_str().map(String::from))
                        .collect()
                })
                .unwrap_or_default(),
            status: Status::Queued,
            percent: 0.0,
            message: crate::i18n::localize(&app, "Menunggu giliran…"),
            outputs: vec![],
            stats: Value::Null,
            failures: Value::Null,
            error_code: None,
            created_at: now_ms(),
            finished_at: None,
            request: request.clone(),
        };
        st.jobs.push(job.clone());
        job
    };
    let _ = app.emit("job-update", &job);
    pill::on_jobs_changed(&app);

    let id = job.id.clone();
    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        let jobs = handle.state::<Jobs>();
        // Semaphore tokio adil (FIFO): job dijalankan sesuai urutan masuk.
        let Ok(_permit) = jobs.permits.clone().acquire_owned().await else {
            return;
        };
        if jobs.status(&id) != Some(Status::Queued) {
            return; // dibatalkan saat masih antre
        }
        jobs.update(&handle, &id, |j| {
            j.status = Status::Running;
            j.message = crate::i18n::localize(&handle, "Memulai…");
        });

        let run_handle = handle.clone();
        let run_id = id.clone();
        let final_event = tauri::async_runtime::spawn_blocking(move || {
            let jobs = run_handle.state::<Jobs>();
            engine::run(
                &request,
                |event| {
                    if event["type"] == "progress" {
                        jobs.update(&run_handle, &run_id, |j| {
                            j.percent = event["percent"].as_f64().unwrap_or(j.percent);
                            j.message = event["message"].as_str().unwrap_or("").to_string();
                        });
                    }
                },
                |pid| {
                    jobs.state.lock().unwrap().pids.insert(run_id.clone(), pid);
                },
            )
        })
        .await
        .unwrap_or(Value::Null);

        jobs.state.lock().unwrap().pids.remove(&id);
        finish(&handle, &id, final_event);
    });

    job.id
}

/// Catat hasil akhir, kirim notifikasi, simpan riwayat.
fn finish(app: &AppHandle, id: &str, event: Value) {
    let jobs = app.state::<Jobs>();
    let cancelled = jobs.status(id) == Some(Status::Cancelled);
    let Some(job) = jobs.update(app, id, |j| {
        j.finished_at = Some(now_ms());
        if cancelled {
            j.message = crate::i18n::localize(app, "Dibatalkan");
            return;
        }
        if event["type"] == "result" {
            j.status = Status::Done;
            j.percent = 100.0;
            j.outputs = event["outputs"]
                .as_array()
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_str().map(String::from))
                        .collect()
                })
                .unwrap_or_default();
            j.stats = event["stats"].clone();
            j.failures = event["failures"].clone();
            // Kosong = selesai tanpa catatan; UI & notifikasi menampilkan teks "Selesai" sendiri.
            j.message = event["message"].as_str().unwrap_or("").to_string();
        } else {
            j.status = Status::Error;
            j.error_code = event["code"].as_str().map(String::from);
            j.failures = event["failures"].clone();
            // Pesan engine sudah diterjemahkan engine; pesan dari Rust (engine crash) diterjemahkan di sini.
            let message = event["message"]
                .as_str()
                .unwrap_or("Terjadi kesalahan saat memproses file.");
            j.message = crate::i18n::localize(app, message);
        }
    }) else {
        return;
    };
    jobs.prune();
    pill::on_jobs_changed(app);
    if cancelled {
        return;
    }

    history::add(
        app,
        history::Entry {
            id: job.id.clone(),
            title: job.title.clone(),
            action: job.action.clone(),
            inputs: job.inputs.clone(),
            outputs: job.outputs.clone(),
            status: if job.status == Status::Done {
                "done"
            } else {
                "error"
            }
            .into(),
            message: job.message.clone(),
            stats: job.stats.clone(),
            failures: job.failures.clone(),
            finished_at: job.finished_at.unwrap_or_default(),
        },
    );
    notify_result(app, &job);
}

fn file_name(path: &str) -> &str {
    path.rsplit(['\\', '/']).next().unwrap_or(path)
}

/// Ukuran file gaya Indonesia: "12,4 MB".
pub fn format_bytes(bytes: u64) -> String {
    let units = ["B", "KB", "MB", "GB"];
    let mut value = bytes as f64;
    let mut unit = 0;
    while value >= 1024.0 && unit < units.len() - 1 {
        value /= 1024.0;
        unit += 1;
    }
    if unit == 0 {
        format!("{bytes} B")
    } else {
        format!("{value:.1} {}", units[unit]).replace('.', ",")
    }
}

fn notify_result(app: &AppHandle, job: &JobInfo) {
    let has_failures = job.failures.as_array().is_some_and(|f| !f.is_empty());
    if job.status == Status::Error {
        if job.error_code.as_deref() == Some("WRITE_FAILED") {
            // PRD 12: disk penuh / folder tanpa izin tulis → tawarkan simpan ke Documents\Znapr.
            notify::show(
                app,
                &crate::i18n::t(app, "job.write_failed_title"),
                &job.message,
                notify::Buttons::RetryToDocuments(job.id.clone()),
            );
        } else {
            notify::show(
                app,
                &crate::i18n::tf(app, "job.failed", &[("title", &job.title)]),
                &job.message,
                notify::Buttons::Details,
            );
        }
        return;
    }
    let Some(first) = job.outputs.first() else {
        return;
    };
    let mut body = file_name(first).to_string();
    if job.outputs.len() > 1 {
        let n = (job.outputs.len() - 1).to_string();
        body.push_str(&crate::i18n::tf(app, "job.and_more", &[("n", &n)]));
    }
    if let (Some(before), Some(after)) = (
        job.stats["before_bytes"].as_u64(),
        job.stats["after_bytes"].as_u64(),
    ) && before != after
    {
        let (before, after) = (format_bytes(before), format_bytes(after));
        body.push_str(&crate::i18n::tf(
            app,
            "job.size",
            &[("before", &before), ("after", &after)],
        ));
    }
    if has_failures {
        notify::show(app, &job.message, &body, notify::Buttons::Details);
    } else {
        let extra = if job.message.is_empty() {
            String::new()
        } else {
            format!("\n{}", job.message)
        };
        notify::show(
            app,
            &crate::i18n::t(app, "job.done"),
            &format!("{body}{extra}"),
            notify::Buttons::File(first.clone()),
        );
    }
}

/// Ulangi job yang gagal disimpan, dengan hasil di Documents\Znapr (PRD 12).
pub fn retry_to_documents(app: &AppHandle, id: &str) {
    let jobs = app.state::<Jobs>();
    let Some(job) = jobs
        .state
        .lock()
        .unwrap()
        .jobs
        .iter()
        .find(|j| j.id == id)
        .cloned()
    else {
        return;
    };
    let mut request = job.request.clone();
    request["output_dir"] = Value::String(crate::settings::default_output_dir());
    enqueue_job(app.clone(), job.title, job.action, request);
}

#[tauri::command]
pub fn retry_job_documents(app: AppHandle, id: String) {
    retry_to_documents(&app, &id);
}

/// Batalkan job: yang masih antre langsung dilewati; yang berjalan dihentikan prosesnya.
#[tauri::command]
pub fn cancel_job(app: AppHandle, id: String) {
    let jobs = app.state::<Jobs>();
    let pid = {
        let st = jobs.state.lock().unwrap();
        st.pids.get(&id).copied()
    };
    let changed = jobs.update(&app, &id, |j| {
        if j.status.is_active() {
            j.status = Status::Cancelled;
            j.message = crate::i18n::localize(&app, "Dibatalkan");
            j.finished_at = Some(now_ms());
        }
    });
    if let Some(pid) = pid {
        // Folder sementara dibersihkan oleh engine::run saat proses berhenti tanpa hasil.
        std::thread::spawn(move || engine::kill_tree(pid));
    }
    if changed.is_some() {
        pill::on_jobs_changed(&app);
    }
}

#[tauri::command]
pub fn list_jobs(app: AppHandle) -> Vec<JobInfo> {
    app.state::<Jobs>().state.lock().unwrap().jobs.clone()
}

/// Hapus job yang sudah selesai dari daftar Aktivitas.
#[tauri::command]
pub fn clear_jobs(app: AppHandle) {
    let jobs = app.state::<Jobs>();
    jobs.state
        .lock()
        .unwrap()
        .jobs
        .retain(|j| j.status.is_active());
    let _ = app.emit("jobs-cleared", ());
}

/// Perintah bantu kartu input (inspect, thumbnails, preview): langsung jalan, tidak masuk antrean.
#[tauri::command]
pub async fn run_helper(app: AppHandle, request: Value) -> Result<Value, String> {
    let mut request = request;
    request["lang"] = Value::String(crate::settings::current(&app).language);
    tauri::async_runtime::spawn_blocking(move || engine::run(&request, |_| {}, |_| {}))
        .await
        .map_err(|e| e.to_string())
}
