import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { CheckmarkCircle20Regular, ErrorCircle20Regular, FolderOpen20Regular } from "@fluentui/react-icons";
import { formatBytes } from "../lib/format";
import type { Failure } from "../lib/engine";
import { fileNameOf } from "../lib/fileTypes";
import { locale, t } from "../lib/i18n";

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


/** Riwayat 50 aksi terakhir (PRD 11), disimpan oleh Rust (history.rs). */
export default function History() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const timeFmt = new Intl.DateTimeFormat(locale(), { dateStyle: "medium", timeStyle: "short" });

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
          <h2>{t("nav.history")}</h2>
          <p>{t("history.subtitle")}</p>
        </div>
        {entries.length > 0 && (
          <button className="link-button" onClick={() => invoke("clear_history")}>
            {t("history.clear")}
          </button>
        )}
      </header>

      {entries.length === 0 ? (
        <div className="glass empty">{t("history.empty")}</div>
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
                    {e.message && (e.status === "error" || (e.message !== "Selesai" && e.message !== "Done")) ? ` · ${e.message}` : ""}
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
                  <button className="job-action" onClick={() => revealItemInDir(first).catch(() => {})} title={t("jobs.open_folder")}>
                    <FolderOpen20Regular />
                    <span>{t("jobs.open_folder")}</span>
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
