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
  label: string;
  /** Tooltip di bawah roda (PRD 9.3). */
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
  /** Teks di hub, mis. "3 PDF". */
  hubLabel: string;
  slices: SliceDef[];
  /** Pesan pengganti tooltip saat semua irisan nonaktif. */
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
    id: "compress_pdf", label: "Compress", icon: ArrowMinimize24Regular, input: "optional",
    description: "Perkecil ukuran PDF tanpa mengubah isi",
    plan: single("compress_pdf", { level: "medium" }),
  },
  compressAll: {
    id: "compress_pdf", label: "Compress", icon: ArrowMinimize24Regular, input: "optional",
    description: "Perkecil ukuran semua PDF",
    plan: single("compress_pdf", { level: "medium" }),
  },
  split: {
    id: "split_pdf", label: "Split", icon: Cut24Regular, input: "required",
    description: "Pisah PDF per rentang, per halaman, atau setiap N halaman",
    plan: single("split_pdf"),
  },
  rotate: {
    id: "rotate_pdf", label: "Rotate", icon: ArrowRotateClockwise24Regular, input: "optional",
    description: "Putar halaman PDF",
    plan: single("rotate_pdf", { angle: "right" }),
  },
  rotateAll: {
    id: "rotate_pdf", label: "Rotate", icon: ArrowRotateClockwise24Regular, input: "optional",
    description: "Putar halaman semua PDF",
    plan: single("rotate_pdf", { angle: "right" }),
  },
  merge: {
    id: "merge_pdf", label: "Merge", icon: Merge24Regular, input: "optional",
    description: "Gabungkan PDF menjadi satu file",
    plan: (files) => [{ op: "merge_pdf", inputs: files }],
  },
  toWord: {
    id: "pdf_to_word", label: "Word", icon: DocumentText24Regular, input: "none",
    description: "Ubah PDF ke Word yang bisa diedit (terbaik untuk PDF berbasis teks)",
    plan: single("pdf_to_word"),
  },
  toImages: {
    id: "pdf_to_images", label: "Gambar", icon: Image24Regular, input: "optional",
    description: "Setiap halaman jadi gambar JPG/PNG",
    plan: single("pdf_to_images", { dpi: 150, format: "jpg" }),
  },
  lock: {
    id: "lock_pdf", label: "Kunci", icon: LockClosed24Regular, input: "required",
    description: "Lindungi PDF dengan password",
    plan: single("lock_pdf"),
  },
  unlock: {
    id: "unlock_pdf", label: "Buka kunci", icon: LockOpen24Regular, input: "required",
    description: "Hapus password dari PDF (perlu tahu sandinya)",
    plan: single("unlock_pdf"),
  },
  watermark: {
    id: "watermark_pdf", label: "Watermark", icon: TextEffects24Regular, input: "required",
    description: "Tambahkan teks transparan di setiap halaman",
    plan: single("watermark_pdf"),
  },
  ocr: {
    id: "ocr", label: "OCR", icon: ScanText24Regular, input: "none",
    description: "Jadikan teks hasil scan bisa dicari dan disalin",
    plan: single("ocr"),
  },
  numbers: {
    id: "page_numbers", label: "Nomor hal.", icon: NumberSymbol24Regular, input: "optional",
    description: "Beri nomor halaman",
    plan: single("page_numbers", { position: "bottom_center", format: "n" }),
  },
  officeToPdf: {
    id: "office_to_pdf", label: "Ke PDF", icon: DocumentPdf24Regular, input: "none",
    description: "Ubah dokumen Office ke PDF",
    plan: single("office_to_pdf"),
  },
  combine: {
    id: "combine_to_pdf", label: "Gabung PDF", icon: DocumentMultiple24Regular, input: "optional",
    description: "Gabungkan semua file menjadi satu PDF",
    plan: (files) => [{ op: "combine_to_pdf", inputs: files }],
  },
  imagesToPdf: {
    id: "images_to_pdf", label: "Ke PDF", icon: DocumentPdf24Regular, input: "optional",
    description: "Gambar jadi PDF, satu gambar per halaman",
    plan: (files) => [{ op: "images_to_pdf", inputs: files, options: { page_size: "fit" } }],
  },
  compressImage: {
    id: "compress_image", label: "Kompres", icon: ArrowMinimize24Regular, input: "optional",
    description: "Perkecil ukuran file gambar",
    plan: single("compress_image", { quality: "medium" }),
  },
  resizeImage: {
    id: "resize_image", label: "Ubah ukuran", icon: ResizeImage24Regular, input: "required",
    description: "Ubah lebar atau format gambar, rasio tetap terkunci",
    plan: single("resize_image"),
  },
  eachToPdf: {
    id: "each_to_pdf", label: "Ke PDF", icon: DocumentPdf24Regular, input: "none",
    description: "Ubah setiap dokumen dan gambar ke PDF masing-masing",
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
  id: "convert", label: "Convert", icon: ArrowSwap24Regular,
  description: "Ubah PDF ke Word atau gambar",
  children: [A.toWord, A.toImages],
};
const securityGroup: Group = {
  id: "security", label: "Keamanan", icon: ShieldLock24Regular,
  description: "Kunci, buka kunci, atau beri watermark",
  children: [A.lock, A.unlock, A.watermark],
};
const moreGroup: Group = {
  id: "more", label: "Lainnya", icon: MoreHorizontal24Regular,
  description: "OCR dan nomor halaman",
  children: [A.ocr, A.numbers],
};

const KIND_NAME: Record<FileKind, string> = {
  pdf: "PDF",
  office: "dokumen",
  image: "gambar",
  unsupported: "file",
};

/** Isi roda berdasarkan jenis file yang di-drag (PRD Bagian 6). */
export function buildWheel(files: string[]): WheelModel {
  const kinds = new Set(files.map(kindOf));
  const n = files.length;

  if (n === 0 || kinds.has("unsupported")) {
    return {
      kind: "unsupported",
      hubLabel: `${n} ${KIND_NAME.unsupported}`,
      slices: [A.combine, A.eachToPdf].map((s) => ({ ...s, disabled: true })),
      message: "Jenis file ini belum didukung",
    };
  }
  if (kinds.size > 1) {
    return { kind: "mixed", hubLabel: `${n} file`, slices: [A.combine, A.eachToPdf] };
  }
  const kind = [...kinds][0] as Exclude<FileKind, "unsupported">;
  const hubLabel = `${n} ${KIND_NAME[kind]}`;
  switch (kind) {
    case "pdf":
      return n === 1
        ? { kind, hubLabel, slices: [A.compress, A.split, A.rotate, convertGroup, securityGroup, moreGroup] }
        : { kind, hubLabel, slices: [A.merge, A.compressAll, A.rotateAll, convertGroup, securityGroup, moreGroup] };
    case "office":
      return { kind, hubLabel, slices: [A.officeToPdf, { ...A.combine, disabled: n < 2 }] };
    case "image":
      return { kind, hubLabel, slices: [A.imagesToPdf, A.compressImage, A.resizeImage, A.ocr] };
  }
}
