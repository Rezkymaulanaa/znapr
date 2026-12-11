import { AnimatePresence, motion } from "framer-motion";
import { invoke } from "@tauri-apps/api/core";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import {
  ArrowSync20Regular,
  CheckmarkCircle20Regular,
  Clock20Regular,
  Dismiss16Regular,
  DismissCircle20Regular,
  ErrorCircle20Regular,
  FolderOpen20Regular,
} from "@fluentui/react-icons";
import { cancelJob, clearJobs, isActive, type JobInfo } from "../lib/jobs";
import { useAppStore } from "../lib/store";
import { fileNameOf } from "../lib/fileTypes";
import { formatBytes } from "../lib/format";
import { t } from "../lib/i18n";
import "./JobList.css";

const STATUS_ICON = {
  queued: <Clock20Regular />,
  running: <ArrowSync20Regular className="job-spin" />,
  done: <CheckmarkCircle20Regular />,
  error: <ErrorCircle20Regular />,
  cancelled: <DismissCircle20Regular />,
} as const;

/** Aktivitas sesi ini: job antre, berjalan, dan yang baru selesai (riwayat permanen di halaman Riwayat). */
export default function JobList() {
  const jobs = useAppStore((s) => s.jobs);
  if (jobs.length === 0) return null;
  const ordered = [...jobs].reverse(); // terbaru di atas

  return (
    <section className="jobs">
      <div className="jobs-header">
        <h3>{t("jobs.title")}</h3>
        {jobs.some((j) => !isActive(j)) && (
          <button className="link-button" onClick={() => clearJobs()}>
            {t("jobs.clear")}
          </button>
        )}
      </div>
      <ul className="glass job-list">
        <AnimatePresence initial={false}>
          {ordered.map((job) => (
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

function JobRow({ job }: { job: JobInfo }) {
  const before = job.stats?.before_bytes;
  const after = job.stats?.after_bytes;
  const first = job.outputs[0];

  const message =
    job.status === "done" && first
      ? `${fileNameOf(first)}${job.outputs.length > 1 ? ` +${job.outputs.length - 1}` : ""}` +
        (before && after && before !== after ? ` · ${t("jobs.size", { before: formatBytes(before), after: formatBytes(after) })}` : "") +
        (job.message ? ` · ${job.message}` : "")
      : job.message;

  return (
    <>
      <span className="job-status">{STATUS_ICON[job.status]}</span>
      <div className="job-body">
        <div className="job-title">{job.title}</div>
        <div className="job-message">{message}</div>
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
      {isActive(job) && (
        <button className="job-action" onClick={() => cancelJob(job.id)} title={t("jobs.cancel")}>
          <Dismiss16Regular />
          <span>{t("jobs.cancel")}</span>
        </button>
      )}
      {job.status === "error" && job.errorCode === "WRITE_FAILED" && (
        <button className="job-action" onClick={() => invoke("retry_job_documents", { id: job.id })} title={t("jobs.save_documents_title")}>
          <FolderOpen20Regular />
          <span>{t("jobs.save_documents")}</span>
        </button>
      )}
      {job.status === "done" && first && (
        <button className="job-action" onClick={() => revealItemInDir(first).catch(() => {})} title={t("jobs.open_folder")}>
          <FolderOpen20Regular />
          <span>{t("jobs.open_folder")}</span>
        </button>
      )}
    </>
  );
}
