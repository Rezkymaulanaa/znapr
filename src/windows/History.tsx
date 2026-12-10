import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { CheckmarkCircle20Regular, ErrorCircle20Regular, FolderOpen20Regular } from "@fluentui/react-icons";
import { formatBytes } from "../lib/format";
import type { Failure } from "../lib/engine";
import { fileNameOf } from "../lib/fileTypes";

interface Entry {
  id: string;
  title: string;
  action: string;
  inputs: string[];
  outputs: string[];
  status: "done" | "error";
  message: string;
  stats: Record<string, number> | null;
  failures: Failure[] | null;
  finishedAt: number;
}

const timeFmt = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" });

/** Riwayat 50 aksi terakhir (PRD 11), disimpan oleh Rust (history.rs). */
export default function History() {
  const [entries, setEntries] = useState<Entry[]>([]);

  useEffect(() => {
    const load = () => invoke<Entry[]>("get_history").then(setEntries).catch(() => {});
    load();
    const off = listen("history-changed", load);
    return () => {
      off.then((f) => f());
    };
  }, []);

  return (
    <>
      <header className="page-header page-header-row">
        <div>
          <h2>Riwayat</h2>
          <p>50 aksi terakhir. File asli tidak pernah diubah.</p>
        </div>
        {entries.length > 0 && (
          <button className="link-button" onClick={() => invoke("clear_history")}>
            Hapus riwayat
          </button>
        )}
      </header>

      {entries.length === 0 ? (
        <div className="glass empty">Belum ada aksi.</div>
      ) : (
        <ul className="glass job-list">
          {entries.map((e) => {
            const before = e.stats?.before_bytes;
            const after = e.stats?.after_bytes;
            const first = e.outputs[0];
            return (
              <li key={e.id + e.finishedAt} className="job" data-status={e.status}>
                <span className="job-status">
                  {e.status === "done" ? <CheckmarkCircle20Regular /> : <ErrorCircle20Regular />}
                </span>
                <div className="job-body">
                  <div className="job-title">{e.title}</div>
                  <div className="job-message">
                    {timeFmt.format(new Date(e.finishedAt))}
                    {first && ` · ${fileNameOf(first)}${e.outputs.length > 1 ? ` +${e.outputs.length - 1}` : ""}`}
                    {before && after && before !== after ? ` · ${formatBytes(before)} → ${formatBytes(after)}` : ""}
                    {e.status === "error" || (e.message && e.message !== "Selesai") ? ` · ${e.message}` : ""}
                  </div>
                  {e.failures && e.failures.length > 0 && (
                    <ul className="job-failures">
                      {e.failures.map((f) => (
                        <li key={f.input}>{f.message}</li>
                      ))}
                    </ul>
                  )}
                </div>
                {first && (
                  <button className="job-action" onClick={() => revealItemInDir(first).catch(() => {})} title="Buka folder">
                    <FolderOpen20Regular />
                    <span>Buka folder</span>
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
