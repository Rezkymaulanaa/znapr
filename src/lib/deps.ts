import { invoke } from "@tauri-apps/api/core";
import type { Action } from "./actions";
import { extensionOf, kindOf } from "./fileTypes";
import type { Settings } from "./settings";

/** Status komponen dari engine `detect` (lihat src-tauri/src/deps.rs). */
export interface DepStatus {
  ghostscript: string | null;
  ms_office: { word: boolean; excel: boolean; powerpoint: boolean };
  libreoffice: string | null;
  tessdata: { ind: string | null; eng: string | null };
}

export type DepKind = "ocr" | "libreoffice";

export interface DepProgress {
  kind: DepKind;
  stage: "resolve" | "download" | "verify" | "install" | "done" | "error" | "cancelled";
  received: number;
  total: number;
  message: string;
}

export const getDeps = (refresh = false) => invoke<DepStatus>("get_deps", { refresh });
export const installDep = (kind: DepKind) => invoke<DepStatus>("install_dep", { kind });
export const cancelDep = (kind: DepKind) => invoke("cancel_dep", { kind });

/** Teks untuk dialog persetujuan unduhan (PRD 8.5). */
export const DEP_INFO: Record<DepKind, { title: string; size: string; body: string }> = {
  ocr: {
    title: "Butuh paket OCR",
    size: "± 5 MB",
    body: "Untuk membaca teks dari hasil scan, Znapr butuh data bahasa Indonesia dan Inggris (± 5 MB) dari proyek resmi Tesseract. Unduh sekarang?",
  },
  libreoffice: {
    title: "Butuh LibreOffice",
    size: "± 360 MB",
    body: "Microsoft Office tidak ditemukan. Untuk mengubah dokumen Office ke PDF, Znapr butuh LibreOffice (gratis, ± 360 MB) dari situs resmi The Document Foundation. Unduh dan pasang sekarang?",
  },
};

const APP_FOR_EXT: Record<string, keyof DepStatus["ms_office"]> = {
  doc: "word", docx: "word", odt: "word", rtf: "word",
  xls: "excel", xlsx: "excel", ods: "excel",
  ppt: "powerpoint", pptx: "powerpoint", odp: "powerpoint",
};

/** Komponen yang belum ada untuk menjalankan aksi ini, atau null jika siap. */
export function missingDep(action: Action, files: string[], s: DepStatus, settings: Settings | null = null): DepKind | null {
  if (action.id === "ocr") {
    const langs = settings?.ocrLanguages ?? ["ind", "eng"];
    return langs.every((l) => s.tessdata[l]) ? null : "ocr";
  }

  const office = files.filter((f) => kindOf(f) === "office");
  const usesOffice =
    action.id === "office_to_pdf" || ((action.id === "combine_to_pdf" || action.id === "each_to_pdf") && office.length > 0);
  if (!usesOffice || s.libreoffice) return null;
  const engine = settings?.officeEngine ?? "auto";
  if (engine === "libreoffice") return "libreoffice"; // dipaksa LibreOffice, tapi belum terpasang
  if (engine === "msoffice") return null; // dipaksa MS Office: engine yang memberi pesan jika tidak ada
  // Microsoft Office cukup jika aplikasi untuk SEMUA jenis dokumen tersedia (Word/Excel/PowerPoint).
  const covered = office.every((f) => {
    const app = APP_FOR_EXT[extensionOf(f)];
    return app ? s.ms_office[app] : false;
  });
  return covered ? null : "libreoffice";
}
