import { useEffect, useId, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import {
  ArrowClockwise16Regular,
  CheckmarkCircle20Filled,
  Circle20Regular,
  Folder20Regular,
} from "@fluentui/react-icons";
import { Segmented } from "../components/cards/fields";
import { cancelDep, getDeps, installDep, type DepKind, type DepProgress, type DepStatus } from "../lib/deps";
import { formatBytes } from "../lib/format";
import { t } from "../lib/i18n";
import { saveSettings, type Settings as SettingsT } from "../lib/settings";
import { useAppStore } from "../lib/store";
import "../components/cards/cards.css";
import "./Settings.css";

/** Akhiran nama file yang bisa diubah (PRD 10 & 11), dengan default dari engine/naming.py. */
const SUFFIXES: { op: string; def: string }[] = [
  { op: "compress_pdf", def: "_compressed" },
  { op: "rotate_pdf", def: "_rotated" },
  { op: "split_pdf", def: "_split" },
  { op: "pdf_to_images", def: "_images" },
  { op: "compress_image", def: "_compressed" },
  { op: "ocr", def: "_ocr" },
  { op: "lock_pdf", def: "_locked" },
  { op: "unlock_pdf", def: "_unlocked" },
  { op: "watermark_pdf", def: "_watermark" },
  { op: "page_numbers", def: "_numbered" },
];
const BAD_CHARS = /[\\/:*?"<>|]/;

/** Halaman Pengaturan (PRD Bagian 11). Setiap perubahan langsung disimpan & diterapkan. */
export default function Settings() {
  const s = useAppStore((st) => st.settings);
  if (!s) return null;
  const set = (patch: Partial<SettingsT>) => void saveSettings(patch);

  return (
    <>
      <header className="page-header">
        <h2>{t("nav.settings")}</h2>
        <p>{t("set.subtitle")}</p>
      </header>

      <Section title={t("set.general")}>
        <Item>
          <Segmented
            label={t("set.trigger")}
            value={s.trigger}
            options={[
              { value: "ctrl", label: "Ctrl" },
              { value: "alt", label: "Alt" },
              { value: "shift", label: "Shift" },
              { value: "ctrl_shift", label: "Ctrl+Shift" },
              { value: "xbutton1", label: t("set.trigger.xbutton1"), hint: t("set.trigger.xbutton1.hint") },
            ]}
            onChange={(v) => set({ trigger: v as SettingsT["trigger"] })}
          />
        </Item>
        <Item>
          <Toggle
            label={t("set.autostart")}
            hint={t("set.autostart.hint")}
            checked={s.autostart}
            onChange={(v) => set({ autostart: v })}
          />
        </Item>
        <Item>
          <Segmented
            label={t("set.language")}
            value={s.language}
            options={[
              { value: "id", label: "Indonesia" },
              { value: "en", label: "English" },
            ]}
            onChange={(v) => set({ language: v as SettingsT["language"] })}
          />
        </Item>
      </Section>

      <Section title={t("set.appearance")}>
        <Item>
          <Segmented
            label={t("set.theme")}
            value={s.theme}
            options={[
              { value: "system", label: t("set.follow_windows") },
              { value: "light", label: t("set.theme.light") },
              { value: "dark", label: t("set.theme.dark") },
            ]}
            onChange={(v) => set({ theme: v as SettingsT["theme"] })}
          />
        </Item>
        <Item>
          <Segmented
            label={t("set.animation")}
            value={s.animation}
            options={[
              { value: "system", label: t("set.follow_windows") },
              { value: "full", label: t("set.animation.full") },
              { value: "reduced", label: t("set.animation.reduced") },
            ]}
            onChange={(v) => set({ animation: v as SettingsT["animation"] })}
          />
        </Item>
      </Section>

      <Section title={t("set.output")}>
        <Item>
          <Segmented
            label={t("set.output_mode")}
            value={s.outputMode}
            options={[
              { value: "same", label: t("set.output_mode.same"), hint: t("set.output_mode.same.hint") },
              { value: "fixed", label: t("set.output_mode.fixed"), hint: t("set.output_mode.fixed.hint") },
            ]}
            onChange={(v) => set({ outputMode: v as SettingsT["outputMode"] })}
          />
          {s.outputMode === "fixed" && (
            <div className="folder-pick">
              <Folder20Regular />
              <span className="folder-path" title={s.outputDir}>
                {s.outputDir}
              </span>
              <button
                className="btn"
                onClick={async () => {
                  const dir = await openDialog({ directory: true, defaultPath: s.outputDir, title: t("set.pick_folder") });
                  if (typeof dir === "string") set({ outputDir: dir });
                }}
              >
                {t("set.change")}
              </button>
            </div>
          )}
        </Item>
        <Item>
          <SuffixEditor suffixes={s.suffixes} onChange={(suffixes) => set({ suffixes })} />
        </Item>
      </Section>

      <Section title={t("set.processing")}>
        <Item>
          <Segmented
            label={t("set.compress_level")}
            value={s.compressLevel}
            options={[
              { value: "low", label: t("f.level.low") },
              { value: "medium", label: t("f.level.medium") },
              { value: "high", label: t("f.level.high") },
            ]}
            onChange={(v) => set({ compressLevel: v as SettingsT["compressLevel"] })}
          />
        </Item>
        <Item>
          <Segmented
            label={t("set.image_quality")}
            value={s.imageQuality}
            options={[
              { value: "high", label: t("f.quality.high") },
              { value: "medium", label: t("f.quality.medium") },
              { value: "low", label: t("f.quality.low") },
            ]}
            onChange={(v) => set({ imageQuality: v as SettingsT["imageQuality"] })}
          />
        </Item>
        <Item>
          <Segmented
            label={t("set.ocr_lang")}
            value={s.ocrLanguages.length === 2 ? "both" : s.ocrLanguages[0]}
            options={[
              { value: "both", label: t("set.ocr_lang.both") },
              { value: "ind", label: t("set.ocr_lang.ind") },
              { value: "eng", label: t("set.ocr_lang.eng") },
            ]}
            onChange={(v) => set({ ocrLanguages: v === "both" ? ["ind", "eng"] : [v as "ind" | "eng"] })}
          />
        </Item>
        <Item>
          <Segmented
            label={t("set.office_engine")}
            value={s.officeEngine}
            options={[
              { value: "auto", label: t("set.office_engine.auto"), hint: t("set.office_engine.auto.hint") },
              { value: "msoffice", label: "Microsoft Office" },
              { value: "libreoffice", label: "LibreOffice" },
            ]}
            onChange={(v) => set({ officeEngine: v as SettingsT["officeEngine"] })}
          />
        </Item>
      </Section>

      <Components />

      <Section title={t("set.history")}>
        <Item>
          <div className="settings-inline">
            <div>
              <div className="settings-row-title">{t("set.history.title")}</div>
              <div className="settings-row-detail">{t("set.history.detail")}</div>
            </div>
            <button className="btn" onClick={() => invoke("clear_history")}>
              {t("history.clear")}
            </button>
          </div>
        </Item>
      </Section>
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="settings-section">
      <div className="settings-section-head">
        <h3>{title}</h3>
      </div>
      <div className="glass settings-list">{children}</div>
    </section>
  );
}

function Item({ children }: { children: React.ReactNode }) {
  return <div className="settings-item">{children}</div>;
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  const id = useId();
  return (
    <div className="settings-inline">
      <div>
        <label className="settings-row-title" htmlFor={id}>
          {label}
        </label>
        {hint && <div className="settings-row-detail">{hint}</div>}
      </div>
      <button
        id={id}
        role="switch"
        aria-checked={checked}
        className="toggle"
        onClick={() => onChange(!checked)}
      >
        <span className="toggle-thumb" />
      </button>
    </div>
  );
}

/** Akhiran per aksi: disimpan saat kolom ditinggalkan; kosong = kembali ke default. */
function SuffixEditor({ suffixes, onChange }: { suffixes: Record<string, string>; onChange: (s: Record<string, string>) => void }) {
  const [draft, setDraft] = useState<Record<string, string>>(suffixes);
  useEffect(() => setDraft(suffixes), [suffixes]);

  const commit = (op: string) => {
    const value = (draft[op] ?? "").trim();
    if (BAD_CHARS.test(value)) return;
    const next = { ...suffixes };
    if (value) next[op] = value;
    else delete next[op];
    if (JSON.stringify(next) !== JSON.stringify(suffixes)) onChange(next);
  };

  return (
    <div className="field">
      <span className="field-label">{t("set.suffixes")}</span>
      <div className="suffix-grid">
        {SUFFIXES.map(({ op, def }) => {
          const value = draft[op] ?? "";
          const bad = BAD_CHARS.test(value);
          return (
            <label key={op} className="suffix-row">
              <span>{t(`set.suffix.${op}`)}</span>
              <input
                className="text-input"
                value={value}
                placeholder={def}
                aria-invalid={bad}
                spellCheck={false}
                onChange={(e) => setDraft((d) => ({ ...d, [op]: e.target.value }))}
                onBlur={() => commit(op)}
                onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              />
              {bad && <span className="field-error">{t("set.suffix_bad")}</span>}
            </label>
          );
        })}
      </div>
    </div>
  );
}

// ---------- Komponen (M5) ----------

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
        <h3>{t("set.components")}</h3>
        <button className="link-button" onClick={() => refresh(true)} disabled={checking}>
          <ArrowClockwise16Regular /> {checking ? t("set.checking") : t("set.recheck")}
        </button>
      </div>
      <ul className="glass settings-list">
        <Row
          ok={!!deps?.ghostscript}
          title={t("set.gs")}
          detail={deps ? (deps.ghostscript ? t("set.installed") : t("set.gs.missing")) : "…"}
        />
        <Row
          ok={!!officeApps}
          title="Microsoft Office"
          detail={deps ? (officeApps ? t("set.msoffice.found", { apps: officeApps }) : t("set.msoffice.missing")) : "…"}
        />
        <Row
          ok={!!deps?.libreoffice}
          title="LibreOffice"
          detail={
            deps
              ? deps.libreoffice
                ? t("set.installed")
                : t("set.lo.missing")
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
          title={t("set.ocr")}
          detail={deps ? (ocrReady ? t("set.installed") : t("set.ocr.missing")) : "…"}
          kind="ocr"
          installed={ocrReady}
          progress={progress.ocr}
          busy={busy("ocr")}
          error={errors.ocr}
          onInstall={() => install("ocr")}
        />
      </ul>
      <p className="settings-note">
        {t("set.components.note")}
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
            {t("dep.cancel")}
          </button>
        ) : (
          <button className="btn btn-accent" onClick={onInstall}>
            {t("dep.download")}
          </button>
        )
      )}
    </li>
  );
}
