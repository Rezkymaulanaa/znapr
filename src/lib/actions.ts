/**
 * Definisi aksi dan aturan roda kontekstual (PRD Bagian 5 & 6).
 * Setiap aksi tahu cara menyusun perintah engine dari daftar file.
 */
import type { ComponentType } from "react";
import {
  ArrowMinimize24Regular,
  ArrowRotateClockwise24Regular,
  ArrowSwap24Regular,
  Cut24Regular,
  DocumentPdf24Regular,
  DocumentText24Regular,
  Image24Regular,
  LockClosed24Regular,
  LockOpen24Regular,
  Merge24Regular,
  MoreHorizontal24Regular,
  NumberSymbol24Regular,
  ResizeImage24Regular,
  ScanText24Regular,
  ShieldLock24Regular,
  TextEffects24Regular,
  DocumentMultiple24Regular,
} from "@fluentui/react-icons";
import { kindOf, type FileKind } from "./fileTypes";

export type Icon = ComponentType<{ className?: string }>;

/** Perintah untuk engine Python (lihat engine/znapr_engine/cli.py). */
export interface EngineRequest {
  op: string;
  inputs: string[];
  options?: Record<string, unknown>;
  output_dir?: string;
}

/**
 * none     → langsung diproses.
 * optional → punya kartu input, tapi nilai default valid (Enter = default).
 * required → wajib diisi di kartu input (password, rentang, teks).
 */
export type InputNeed = "none" | "optional" | "required";

export interface Action {
  id: string;
  /** Kunci kamus (src/lib/i18n.ts); terjemahkan dengan t() saat ditampilkan. */
  label: string;
  /** Kunci kamus untuk tooltip di bawah roda (PRD 9.3). */
  description: string;
  icon: Icon;
  input: InputNeed;
  /** Susun satu atau lebih perintah engine dengan opsi default. `files` sudah dalam urutan akhir. */
  plan: (files: string[]) => EngineRequest[];
}

export interface Group {
  id: string;
  label: string;
  description: string;
  icon: Icon;
  children: Action[];
}

export type SliceDef = (Action | Group) & { disabled?: boolean };

export interface WheelModel {
  kind: FileKind | "mixed";
  /** Jumlah file di hub: kunci jumlah (count.pdf, …) + n, diterjemahkan dengan tn(). */
  hubCount: { key: string; n: number };
  slices: SliceDef[];
  /** Kunci pesan pengganti tooltip saat semua irisan nonaktif. */
  message?: string;
}

export const isGroup = (s: Action | Group): s is Group => "children" in s;

/** Urutan default = urutan nama file (PRD PDF-02), angka diurutkan secara alami. */
export const byName = (files: string[]) =>
  [...files].sort((a, b) =>
    (a.split(/[\\/]/).pop() ?? a).localeCompare(b.split(/[\\/]/).pop() ?? b, "id", {
      numeric: true,
      sensitivity: "base",
    }),
  );

const single = (op: string, options: Record<string, unknown> = {}) =>
  (files: string[]): EngineRequest[] => [{ op, inputs: files, options }];

// ---------- Aksi ----------

const A = {
  compress: {
    id: "compress_pdf", label: "action.compress", icon: ArrowMinimize24Regular, input: "optional",
    description: "action.compress.desc",
    plan: single("compress_pdf", { level: "medium" }),
  },
  compressAll: {
    id: "compress_pdf", label: "action.compress", icon: ArrowMinimize24Regular, input: "optional",
    description: "action.compress_all.desc",
    plan: single("compress_pdf", { level: "medium" }),
  },
  split: {
    id: "split_pdf", label: "action.split", icon: Cut24Regular, input: "required",
    description: "action.split.desc",
    plan: single("split_pdf"),
  },
  rotate: {
    id: "rotate_pdf", label: "action.rotate", icon: ArrowRotateClockwise24Regular, input: "optional",
    description: "action.rotate.desc",
    plan: single("rotate_pdf", { angle: "right" }),
  },
  rotateAll: {
    id: "rotate_pdf", label: "action.rotate", icon: ArrowRotateClockwise24Regular, input: "optional",
    description: "action.rotate_all.desc",
    plan: single("rotate_pdf", { angle: "right" }),
  },
  merge: {
    id: "merge_pdf", label: "action.merge", icon: Merge24Regular, input: "optional",
    description: "action.merge.desc",
    plan: (files) => [{ op: "merge_pdf", inputs: files }],
  },
  toWord: {
    id: "pdf_to_word", label: "action.to_word", icon: DocumentText24Regular, input: "none",
    description: "action.to_word.desc",
    plan: single("pdf_to_word"),
  },
  toImages: {
    id: "pdf_to_images", label: "action.to_images", icon: Image24Regular, input: "optional",
    description: "action.to_images.desc",
    plan: single("pdf_to_images", { dpi: 150, format: "jpg" }),
  },
  lock: {
    id: "lock_pdf", label: "action.lock", icon: LockClosed24Regular, input: "required",
    description: "action.lock.desc",
    plan: single("lock_pdf"),
  },
  unlock: {
    id: "unlock_pdf", label: "action.unlock", icon: LockOpen24Regular, input: "required",
    description: "action.unlock.desc",
    plan: single("unlock_pdf"),
  },
  watermark: {
    id: "watermark_pdf", label: "action.watermark", icon: TextEffects24Regular, input: "required",
    description: "action.watermark.desc",
    plan: single("watermark_pdf"),
  },
  ocr: {
    id: "ocr", label: "action.ocr", icon: ScanText24Regular, input: "none",
    description: "action.ocr.desc",
    plan: single("ocr"),
  },
  numbers: {
    id: "page_numbers", label: "action.numbers", icon: NumberSymbol24Regular, input: "optional",
    description: "action.numbers.desc",
    plan: single("page_numbers", { position: "bottom_center", format: "n" }),
  },
  officeToPdf: {
    id: "office_to_pdf", label: "action.office_to_pdf", icon: DocumentPdf24Regular, input: "none",
    description: "action.office_to_pdf.desc",
    plan: single("office_to_pdf"),
  },
  combine: {
    id: "combine_to_pdf", label: "action.combine", icon: DocumentMultiple24Regular, input: "optional",
    description: "action.combine.desc",
    plan: (files) => [{ op: "combine_to_pdf", inputs: files }],
  },
  imagesToPdf: {
    id: "images_to_pdf", label: "action.images_to_pdf", icon: DocumentPdf24Regular, input: "optional",
    description: "action.images_to_pdf.desc",
    plan: (files) => [{ op: "images_to_pdf", inputs: files, options: { page_size: "fit" } }],
  },
  compressImage: {
    id: "compress_image", label: "action.compress_image", icon: ArrowMinimize24Regular, input: "optional",
    description: "action.compress_image.desc",
    plan: single("compress_image", { quality: "medium" }),
  },
  resizeImage: {
    id: "resize_image", label: "action.resize_image", icon: ResizeImage24Regular, input: "required",
    description: "action.resize_image.desc",
    plan: single("resize_image"),
  },
  eachToPdf: {
    id: "each_to_pdf", label: "action.each_to_pdf", icon: DocumentPdf24Regular, input: "none",
    description: "action.each_to_pdf.desc",
    plan: (files) => {
      const office = files.filter((f) => kindOf(f) === "office");
      const images = files.filter((f) => kindOf(f) === "image");
      return [
        ...(office.length ? [{ op: "office_to_pdf", inputs: office }] : []),
        // images_to_pdf menggabung semua input; satu perintah per gambar = satu PDF per gambar.
        ...images.map((img) => ({ op: "images_to_pdf", inputs: [img], options: { page_size: "fit" } })),
      ];
    },
  },
} satisfies Record<string, Action>;

const convertGroup: Group = {
  id: "convert", label: "group.convert", icon: ArrowSwap24Regular,
  description: "group.convert.desc",
  children: [A.toWord, A.toImages],
};
const securityGroup: Group = {
  id: "security", label: "group.security", icon: ShieldLock24Regular,
  description: "group.security.desc",
  children: [A.lock, A.unlock, A.watermark],
};
const moreGroup: Group = {
  id: "more", label: "group.more", icon: MoreHorizontal24Regular,
  description: "group.more.desc",
  children: [A.ocr, A.numbers],
};

const COUNT_KEY: Record<FileKind, string> = {
  pdf: "count.pdf",
  office: "count.office",
  image: "count.image",
  unsupported: "count.file",
};

/** Isi roda berdasarkan jenis file yang di-drag (PRD Bagian 6). */
export function buildWheel(files: string[]): WheelModel {
  const kinds = new Set(files.map(kindOf));
  const n = files.length;

  if (n === 0 || kinds.has("unsupported")) {
    return {
      kind: "unsupported",
      hubCount: { key: COUNT_KEY.unsupported, n },
      slices: [A.combine, A.eachToPdf].map((s) => ({ ...s, disabled: true })),
      message: "wheel.unsupported",
    };
  }
  if (kinds.size > 1) {
    return { kind: "mixed", hubCount: { key: "count.file", n }, slices: [A.combine, A.eachToPdf] };
  }
  const kind = [...kinds][0] as Exclude<FileKind, "unsupported">;
  const hubCount = { key: COUNT_KEY[kind], n };
  switch (kind) {
    case "pdf":
      return n === 1
        ? { kind, hubCount, slices: [A.compress, A.split, A.rotate, convertGroup, securityGroup, moreGroup] }
        : { kind, hubCount, slices: [A.merge, A.compressAll, A.rotateAll, convertGroup, securityGroup, moreGroup] };
    case "office":
      return { kind, hubCount, slices: [A.officeToPdf, { ...A.combine, disabled: n < 2 }] };
    case "image":
      return { kind, hubCount, slices: [A.imagesToPdf, A.compressImage, A.resizeImage, A.ocr] };
  }
}
