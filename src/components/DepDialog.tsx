import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { listen } from "@tauri-apps/api/event";
import { ArrowDownload24Regular } from "@fluentui/react-icons";
import { cancelDep, DEP_INFO, installDep, type DepProgress } from "../lib/deps";
import { formatBytes } from "../lib/format";
import { t } from "../lib/i18n";
import { startAction } from "../lib/runAction";
import { useAppStore, type DepDialogState } from "../lib/store";
import "./cards/cards.css";
import "./JobList.css";
import "./DepDialog.css";

/**
 * Dialog persetujuan unduhan komponen (PRD 8.5): unduhan hanya dimulai setelah pengguna setuju.
 * Paket OCR kecil → ditunggu, lalu aksi otomatis dilanjutkan. LibreOffice besar → bisa
 * dilanjutkan di latar belakang (notifikasi Windows saat selesai).
 */
export default function DepDialog() {
  const dialog = useAppStore((s) => s.depDialog);
  return <AnimatePresence>{dialog && <DialogView key={dialog.kind} dialog={dialog} />}</AnimatePresence>;
}

type Phase = "ask" | "running" | "error";

function DialogView({ dialog }: { dialog: DepDialogState }) {
  const close = useAppStore.getState().closeDepDialog;
  const info = DEP_INFO[dialog.kind];
  const [phase, setPhase] = useState<Phase>("ask");
  const [progress, setProgress] = useState<DepProgress | null>(null);
  const [error, setError] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    ref.current?.querySelector<HTMLButtonElement>(".btn-accent")?.focus();
    const off = listen<DepProgress>("dep-progress", (e) => {
      if (e.payload.kind === dialog.kind) setProgress(e.payload);
    });
    return () => {
      alive.current = false;
      off.then((f) => f());
    };
  }, [dialog.kind]);

  const start = async () => {
    setPhase("running");
    setError("");
    setProgress(null);
    try {
      await installDep(dialog.kind);
      if (!alive.current) return; // dialog sudah ditutup (lanjut di latar belakang)
      close();
      // Komponen siap: lanjutkan aksi yang tadi diminta.
      await startAction(dialog.files, dialog.action, dialog.anchor);
    } catch (err) {
      if (!alive.current) return;
      setError(String(err));
      setPhase("error");
    }
  };

  const cancel = () => {
    if (phase === "running") void cancelDep(dialog.kind);
    close();
  };

  const pct = progress && progress.total > 0 ? Math.min(100, (progress.received / progress.total) * 100) : null;
  const stageText =
    progress?.stage === "download" && progress.total > 0
      ? t("dep.downloading", { done: formatBytes(progress.received), total: formatBytes(progress.total) })
      : (progress?.message ?? t("dep.preparing"));

  return (
    <>
      <motion.div className="card-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
      <motion.div
        ref={ref}
        className="input-card glass dep-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="dep-title"
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.12 } }}
        transition={{ type: "spring", stiffness: 380, damping: 32 }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && phase !== "running") close();
        }}
      >
        <header className="card-header" style={{ cursor: "default" }}>
          <span className="card-icon">
            <ArrowDownload24Regular />
          </span>
          <div className="card-title">
            <h2 id="dep-title">{t(info.title)}</h2>
            <p>{t("dep.once", { size: info.size })}</p>
          </div>
        </header>

        <div className="card-body">
          <p className="dep-text">{t(info.body)}</p>
          {phase === "running" && (
            <div className="dep-progress">
              <div className="job-progress" role="progressbar" aria-valuenow={pct ?? undefined} aria-valuemin={0} aria-valuemax={100}>
                <motion.div
                  className="job-progress-bar"
                  data-indeterminate={pct === null}
                  animate={{ width: pct === null ? "35%" : `${pct}%` }}
                  transition={{ duration: 0.2 }}
                />
              </div>
              <span className="field-hint">{stageText}</span>
            </div>
          )}
          {phase === "error" && (
            <span className="field-error" role="alert">
              {error}
            </span>
          )}
        </div>

        <footer className="card-footer">
          <span className="card-keys" />
          {phase === "ask" && (
            <>
              <button type="button" className="btn" onClick={close}>
                {t("card.cancel")}
              </button>
              <button type="button" className="btn btn-accent" onClick={start}>
                {dialog.kind === "libreoffice" ? t("dep.download_install") : t("dep.download")}
              </button>
            </>
          )}
          {phase === "running" && (
            <>
              <button type="button" className="btn" onClick={cancel}>
                {t("dep.cancel")}
              </button>
              {dialog.kind === "libreoffice" && (
                <button type="button" className="btn btn-accent" onClick={close} title={t("dep.background_hint")}>
                  {t("dep.background")}
                </button>
              )}
            </>
          )}
          {phase === "error" && (
            <>
              <button type="button" className="btn" onClick={close}>
                {t("dep.close")}
              </button>
              <button type="button" className="btn btn-accent" onClick={start}>
                {t("dep.retry")}
              </button>
            </>
          )}
        </footer>
      </motion.div>
    </>
  );
}
