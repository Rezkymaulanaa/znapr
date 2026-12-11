import { byName, type Action, type EngineRequest } from "./actions";
import { getDeps, missingDep } from "./deps";
import { inspectFiles } from "./engine";
import { fileNameOf, kindOf } from "./fileTypes";
import { t, tn } from "./i18n";
import { enqueueJob } from "./jobs";
import { settingsOptions } from "./settings";
import { useAppStore } from "./store";

const label = (inputs: string[]) => (inputs.length === 1 ? fileNameOf(inputs[0]) : tn("count.file", inputs.length));

/** Masukkan semua perintah aksi ke antrean Rust. `options` menimpa opsi default dari `plan`. */
export async function submitAction(
  action: Action,
  files: string[],
  options: Record<string, unknown> = {},
): Promise<void> {
  const settings = useAppStore.getState().settings;
  const requests: EngineRequest[] = action.plan(files).map((r) => {
    // Urutan: default aksi < Pengaturan (akhiran, mesin Office, bahasa OCR) < pilihan di kartu.
    const fromSettings = settingsOptions(r.op, settings);
    return {
      ...r,
      options: { ...r.options, ...fromSettings.options, ...options },
      ...(fromSettings.outputDir ? { output_dir: fromSettings.outputDir } : {}),
    };
  });
  for (const request of requests) {
    await enqueueJob(`${t(action.label)} · ${label(request.inputs)}`, action.id, request);
  }
}

/**
 * Titik masuk setelah file dilepas di irisan roda (PRD 7.1 langkah 5):
 * aksi tanpa input langsung diproses; aksi dengan input membuka kartu kaca.
 * PDF terkunci selalu meminta password lebih dulu, kecuali untuk aksi Buka kunci (PRD 6).
 */
export async function startAction(dropped: string[], action: Action, anchor: { x: number; y: number }): Promise<void> {
  const { openCard, showNotice, openDepDialog } = useAppStore.getState();
  // Urutan default = urutan nama file (PRD PDF-02); kartu input bisa mengubahnya.
  const files = byName(dropped);

  // Komponen yang belum terpasang (LibreOffice / paket OCR): tawarkan unduh dulu (PRD 8.5, 12).
  const deps = await getDeps().catch(() => null);
  const missing = deps ? missingDep(action, files, deps, useAppStore.getState().settings) : null;
  if (missing) {
    openDepDialog({ kind: missing, action, files, anchor });
    return;
  }
  const pdfs = files.filter((f) => kindOf(f) === "pdf");
  const info = pdfs.length ? ((await inspectFiles(pdfs)) ?? []) : [];

  const unreadable = info.filter((i) => !i.readable);
  if (unreadable.length === files.length && files.length > 0) {
    showNotice(t("notice.unreadable", { name: fileNameOf(unreadable[0].path) }));
    return;
  }

  const locked = info.some((i) => i.password_ok === false);
  const needsPassword = locked && action.id !== "unlock_pdf";

  if (action.input === "none" && !needsPassword) {
    await submitAction(action, files);
    return;
  }
  openCard({ action, files, info, needsPassword, anchor });
}
