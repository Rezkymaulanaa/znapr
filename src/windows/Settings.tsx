import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import {
  ArrowClockwise16Regular,
  CheckmarkCircle20Filled,
  Circle20Regular,
} from "@fluentui/react-icons";
import { cancelDep, getDeps, installDep, type DepKind, type DepProgress, type DepStatus } from "../lib/deps";
import { formatBytes } from "../lib/format";
import "./Settings.css";

/** Halaman Pengaturan (PRD Bagian 11). M5: status komponen; pengaturan lain menyusul di M6. */
export default function Settings() {
  return (
    <>
      <header className="page-header">
        <h2>Pengaturan</h2>
        <p>Komponen pemrosesan file. Pengaturan lain (tombol pemicu, tema, lokasi hasil) menyusul.</p>
      </header>
      <Components />
    </>
  );
}

function Components() {
  const [deps, setDeps] = useState<DepStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [progress, setProgress] = useState<Partial<Record<DepKind, DepProgress>>>({});
  const [errors, setErrors] = useState<Partial<Record<DepKind, string>>>({});

  const refresh = async (force: boolean) => {
    setChecking(true);
    try {
      setDeps(await getDeps(force));
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    void refresh(false);
    // Progres unduhan, juga yang dimulai dari dialog lalu dilanjutkan di latar belakang.
    const off = listen<DepProgress>("dep-progress", (e) => {
      const p = e.payload;
      setProgress((prev) => ({ ...prev, [p.kind]: p }));
      if (p.stage === "done") void refresh(false);
    });
    return () => {
      off.then((f) => f());
    };
  }, []);

  const install = async (kind: DepKind) => {
    setErrors((e) => ({ ...e, [kind]: undefined }));
    try {
      setDeps(await installDep(kind));
    } catch (err) {
      setErrors((e) => ({ ...e, [kind]: String(err) }));
    }
  };

  const busy = (kind: DepKind) => {
    const stage = progress[kind]?.stage;
    return stage !== undefined && !["done", "error", "cancelled"].includes(stage);
  };

  const office = deps?.ms_office;
  const officeApps = office
    ? [office.word && "Word", office.excel && "Excel", office.powerpoint && "PowerPoint"].filter(Boolean).join(", ")
    : "";
  const ocrReady = !!(deps?.tessdata.ind && deps?.tessdata.eng);

  return (
    <section className="settings-section">
      <div className="settings-section-head">
        <h3>Komponen</h3>
        <button className="link-button" onClick={() => refresh(true)} disabled={checking}>
          <ArrowClockwise16Regular /> {checking ? "Memeriksa…" : "Periksa ulang"}
        </button>
      </div>
      <ul className="glass settings-list">
        <Row
          ok={!!deps?.ghostscript}
          title="Kompresi PDF (Ghostscript)"
          detail={deps ? (deps.ghostscript ? "Terpasang" : "Tidak ditemukan. Pasang ulang Znapr.") : "…"}
        />
        <Row
          ok={!!officeApps}
          title="Microsoft Office"
          detail={deps ? (officeApps ? `Terdeteksi: ${officeApps}. Dipakai lebih dulu untuk Office → PDF.` : "Tidak terdeteksi") : "…"}
        />
        <Row
          ok={!!deps?.libreoffice}
          title="LibreOffice"
          detail={
            deps
              ? deps.libreoffice
                ? "Terpasang (cadangan bila Microsoft Office tidak ada)"
                : "Belum terpasang. Dibutuhkan bila Microsoft Office tidak ada (± 360 MB)."
              : "…"
          }
          kind="libreoffice"
          installed={!!deps?.libreoffice}
          progress={progress.libreoffice}
          busy={busy("libreoffice")}
          error={errors.libreoffice}
          onInstall={() => install("libreoffice")}
        />
        <Row
          ok={ocrReady}
          title="Paket OCR (Indonesia + Inggris)"
          detail={deps ? (ocrReady ? "Terpasang" : "Belum terpasang (± 5 MB). Diunduh saat OCR pertama kali dipakai.") : "…"}
          kind="ocr"
          installed={ocrReady}
          progress={progress.ocr}
          busy={busy("ocr")}
          error={errors.ocr}
          onInstall={() => install("ocr")}
        />
      </ul>
      <p className="settings-note">
        Unduhan hanya dilakukan setelah Anda setuju, langsung dari situs resmi, dan diverifikasi sebelum dipasang. File
        Anda tetap diproses di perangkat ini.
      </p>
    </section>
  );
}

interface RowProps {
  ok: boolean;
  title: string;
  detail: string;
  kind?: DepKind;
  installed?: boolean;
  progress?: DepProgress;
  busy?: boolean;
  error?: string;
  onInstall?: () => void;
}

function Row({ ok, title, detail, kind, installed, progress, busy, error, onInstall }: RowProps) {
  const pct = progress && progress.total > 0 ? Math.min(100, (progress.received / progress.total) * 100) : null;
  return (
    <li className="settings-row">
      <span className="settings-status" data-ok={ok}>
        {ok ? <CheckmarkCircle20Filled /> : <Circle20Regular />}
      </span>
      <div className="settings-row-body">
        <div className="settings-row-title">{title}</div>
        <div className="settings-row-detail">{detail}</div>
        {busy && progress && (
          <div className="settings-progress">
            <div className="job-progress">
              <div className="job-progress-bar" style={{ width: pct === null ? "100%" : `${pct}%`, opacity: pct === null ? 0.4 : 1 }} />
            </div>
            <span>
              {progress.stage === "download" && progress.total > 0
                ? `${formatBytes(progress.received)} / ${formatBytes(progress.total)}`
                : progress.message}
            </span>
          </div>
        )}
        {error && !busy && <div className="field-error">{error}</div>}
      </div>
      {kind && !installed && onInstall && (
        busy ? (
          <button className="btn" onClick={() => cancelDep(kind)}>
            Batalkan
          </button>
        ) : (
          <button className="btn btn-accent" onClick={onInstall}>
            Unduh
          </button>
        )
      )}
    </li>
  );
}
