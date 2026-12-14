import { useEffect, useState } from "react";
import { runHelper } from "../../lib/engine";
import { formatBytes } from "../../lib/format";
import { t } from "../../lib/i18n";

interface EstimateProps {
  files: string[];
  /** Kekuatan kompresi 0–100 yang sedang dipilih. */
  strength: number;
  password?: string;
}

type State = { kind: "loading" } | { kind: "ready"; before: number; after: number } | { kind: "failed" };

/**
 * Perkiraan ukuran hasil Compress PDF. Engine menjalankan kompresi yang sama ke folder sementara,
 * jadi angkanya praktis sama dengan hasil sebenarnya. Dihitung ulang 350 ms setelah slider berhenti.
 */
export default function Estimate({ files, strength, password }: EstimateProps) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [last, setLast] = useState<{ before: number; after: number } | null>(null);
  const key = JSON.stringify({ files, strength, password });

  useEffect(() => {
    let alive = true;
    setState({ kind: "loading" });
    const timer = window.setTimeout(async () => {
      const res = await runHelper({
        op: "compress_estimate",
        inputs: files,
        options: { strength, ...(password ? { password } : {}) },
      });
      if (!alive) return;
      if (res.type === "result") {
        const v = { before: res.before as number, after: res.after as number };
        setState({ kind: "ready", ...v });
        setLast(v);
      } else {
        setState({ kind: "failed" });
      }
    }, 350);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Selama menghitung, tampilkan angka terakhir (redup) agar tidak berkedip.
  const shown = state.kind === "ready" ? state : state.kind === "loading" ? last : null;
  const saved = shown ? 1 - shown.after / Math.max(shown.before, 1) : 0;

  return (
    <div className="field">
      <div className="field-row">
        <span className="field-label">{t("estimate.label")}</span>
        {state.kind === "loading" && <span className="field-value">{t("estimate.loading")}</span>}
      </div>
      <div className="estimate" data-loading={state.kind === "loading"} aria-live="polite">
        {shown ? (
          <>
            <span className="estimate-sizes">
              {formatBytes(shown.before)} → <strong>± {formatBytes(shown.after)}</strong>
            </span>
            <span className="estimate-saved" data-none={saved < 0.01}>
              {saved < 0.01 ? t("estimate.optimal") : `−${Math.round(saved * 100)}%`}
            </span>
          </>
        ) : state.kind === "failed" ? (
          <span className="estimate-none">{t("estimate.failed")}</span>
        ) : (
          <span className="estimate-none">{t("estimate.loading")}</span>
        )}
      </div>
    </div>
  );
}
