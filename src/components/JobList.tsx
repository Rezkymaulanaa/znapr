import { AnimatePresence, motion } from "framer-motion";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import {
  ArrowSync20Regular,
  CheckmarkCircle20Regular,
  ErrorCircle20Regular,
  FolderOpen20Regular,
  Info20Regular,
} from "@fluentui/react-icons";
import { useAppStore, type Job } from "../lib/store";
import { fileNameOf } from "../lib/fileTypes";
import "./JobList.css";

/** Ukuran file dalam format Indonesia, mis. "12,4 MB". */
export function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toLocaleString("id-ID", { maximumFractionDigits: unit === 0 ? 0 : 1 })} ${units[unit]}`;
}

const STATUS_ICON = {
  running: <ArrowSync20Regular className="job-spin" />,
  done: <CheckmarkCircle20Regular />,
  error: <ErrorCircle20Regular />,
  "needs-input": <Info20Regular />,
} as const;

/** Daftar job sementara. Pil progres & notifikasi Windows menyusul di M3. */
export default function JobList() {
  const jobs = useAppStore((s) => s.jobs);
  const clearFinished = useAppStore((s) => s.clearFinished);
  if (jobs.length === 0) return null;

  return (
    <section className="jobs">
      <div className="jobs-header">
        <h3>Aktivitas</h3>
        {jobs.some((j) => j.status !== "running") && (
          <button className="link-button" onClick={clearFinished}>
            Bersihkan
          </button>
        )}
      </div>
      <ul className="glass job-list">
        <AnimatePresence initial={false}>
          {jobs.map((job) => (
            <motion.li
              key={job.id}
              layout
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="job"
              data-status={job.status}
            >
              <JobRow job={job} />
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </section>
  );
}

function JobRow({ job }: { job: Job }) {
  const before = job.stats?.before_bytes;
  const after = job.stats?.after_bytes;
  const first = job.outputs[0];

  return (
    <>
      <span className="job-status">{STATUS_ICON[job.status]}</span>
      <div className="job-body">
        <div className="job-title">{job.title}</div>
        <div className="job-message">
          {job.status === "done" && first
            ? `${fileNameOf(first)}${job.outputs.length > 1 ? ` +${job.outputs.length - 1}` : ""}` +
              (before && after && before !== after ? ` · dari ${formatBytes(before)} jadi ${formatBytes(after)}` : "") +
              (job.message && job.message !== "Selesai" ? ` · ${job.message}` : "")
            : job.message}
        </div>
        {job.status === "running" && (
          <div className="job-progress" role="progressbar" aria-valuenow={job.percent} aria-valuemin={0} aria-valuemax={100}>
            <motion.div className="job-progress-bar" animate={{ width: `${job.percent}%` }} transition={{ duration: 0.2 }} />
          </div>
        )}
        {job.failures && job.failures.length > 0 && (
          <ul className="job-failures">
            {job.failures.map((f) => (
              <li key={f.input}>{f.message}</li>
            ))}
          </ul>
        )}
      </div>
      {job.status === "done" && first && (
        <button className="job-action" onClick={() => revealItemInDir(first)} title="Buka folder">
          <FolderOpen20Regular />
          <span>Buka folder</span>
        </button>
      )}
    </>
  );
}
