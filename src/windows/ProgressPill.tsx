import { invoke } from "@tauri-apps/api/core";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { Dismiss16Regular } from "@fluentui/react-icons";
import { t, useLang } from "../lib/i18n";
import { cancelJob, isActive, useJobSync, type JobInfo } from "../lib/jobs";
import { reducedMotionMode, useSettingsSync } from "../lib/settings";
import { useAppStore } from "../lib/store";
import "./ProgressPill.css";

const R = 15;
const CIRC = 2 * Math.PI * R;

/**
 * Pil progres di pojok kanan bawah (PRD 7.1 langkah 6, 9.4).
 * Rust menampilkan/menyembunyikan jendelanya; komponen ini hanya menggambar status.
 */
export default function ProgressPill() {
  useJobSync();
  useSettingsSync();
  const jobs = useAppStore((s) => s.jobs);
  const settings = useAppStore((s) => s.settings);
  const lang = useLang();

  const active = jobs.filter(isActive);
  const running = active.filter((j) => j.status === "running");
  const primary: JobInfo | undefined =
    running[0] ?? active[0] ?? [...jobs].filter((j) => j.finishedAt).sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0))[0];
  if (!primary) return null;

  const others = active.length - 1;
  const state: "running" | "done" | "error" | "cancelled" =
    isActive(primary) ? "running" : primary.status === "done" ? "done" : primary.status === "error" ? "error" : "cancelled";
  const percent = state === "running" ? (primary.status === "queued" ? 0 : primary.percent) : 100;

  const subtitle =
    state === "running"
      ? primary.status === "queued"
        ? t("jobs.queued")
        : `${Math.round(percent)}%${primary.message ? ` · ${primary.message}` : ""}`
      : state === "done"
        ? primary.message || t("jobs.done")
        : primary.message;

  return (
    <MotionConfig reducedMotion={reducedMotionMode(settings)}>
    <div className="pill-stage" key={lang}>
      <motion.div
        className="pill"
        data-state={state}
        initial={{ opacity: 0, y: 12, scale: 0.96 }}
        animate={
          state === "error"
            ? { opacity: 1, y: 0, scale: 1, x: [0, -4, 4, -4, 4, -4, 0] } // getar 3 kali (PRD 9.4)
            : { opacity: 1, y: 0, scale: 1, x: 0 }
        }
        transition={state === "error" ? { x: { duration: 0.3 } } : { type: "spring", stiffness: 420, damping: 30 }}
        onClick={() => invoke("open_main", { route: state === "error" ? "history" : "home" })}
        role="status"
        aria-live="polite"
      >
        <span className="pill-ring">
          <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden>
            <circle className="pill-ring-track" cx="20" cy="20" r={R} />
            <motion.circle
              className="pill-ring-bar"
              cx="20"
              cy="20"
              r={R}
              strokeDasharray={CIRC}
              animate={{ strokeDashoffset: CIRC * (1 - percent / 100), opacity: state === "running" ? 1 : 0 }}
              transition={{ duration: 0.25 }}
              transform="rotate(-90 20 20)"
            />
            <AnimatePresence>
              {state === "done" && (
                <motion.path
                  key="check"
                  className="pill-check"
                  d="M12.5 20.5 L18 26 L28 15"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.4, ease: "easeOut" }}
                />
              )}
              {(state === "error" || state === "cancelled") && (
                <motion.path
                  key="x"
                  className="pill-x"
                  d="M14 14 L26 26 M26 14 L14 26"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.3 }}
                />
              )}
            </AnimatePresence>
          </svg>
          {state === "running" && primary.status === "running" && (
            <span className="pill-percent">{Math.round(percent)}</span>
          )}
        </span>

        <span className="pill-text">
          <span className="pill-title">{primary.title}</span>
          <span className="pill-sub">{subtitle}</span>
        </span>

        {others > 0 && <span className="pill-more">+{others}</span>}

        {state === "running" && (
          <button
            className="pill-cancel"
            aria-label={t("pill.cancel", { title: primary.title })}
            title={t("jobs.cancel")}
            onClick={(e) => {
              e.stopPropagation();
              void cancelJob(primary.id);
            }}
          >
            <Dismiss16Regular />
          </button>
        )}
      </motion.div>
    </div>
    </MotionConfig>
  );
}
