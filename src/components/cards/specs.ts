/**
 * Isi kartu input per aksi (PRD 5 & 9.5), dalam bentuk deklaratif.
 * Kartu.tsx merender field-field ini; `toOptions` mengubah nilai kartu menjadi opsi engine.
 */
import type { FileInfo } from "../../lib/engine";
import { rangeError } from "../../lib/ranges";

export type Values = Record<string, string | number>;

export interface Ctx {
  files: string[];
  info: FileInfo[];
  /** Jumlah halaman PDF terkecil (untuk validasi rentang); undefined jika tidak diketahui. */
  pageCount?: number;
}

interface Base {
  key: string;
  label: string;
  showIf?: (v: Values) => boolean;
}

export type Field =
  | (Base & {
      kind: "segmented";
      options: { value: string; label: string; hint?: string }[];
      default: string;
    })
  | (Base & {
      kind: "text";
      default?: string;
      placeholder?: string;
      password?: boolean;
      validate?: (value: string, v: Values, ctx: Ctx) => string | null;
    })
  | (Base & {
      kind: "number";
      default: number;
      min: number;
      max?: (ctx: Ctx) => number | undefined;
      suffix?: string;
    })
  | (Base & {
      kind: "slider";
      default: number;
      min: number;
      max: number;
      step: number;
      format: (n: number) => string;
    })
  | (Base & { kind: "color"; default: string; options: { value: string; label: string }[] })
  | { kind: "order"; key: "order"; label: string }
  | { kind: "preview"; key: "preview"; label: string; of: "watermark_pdf" | "page_numbers" };

export interface CardSpec {
  fields: Field[];
  toOptions?: (v: Values) => Record<string, unknown>;
  submitLabel?: string;
}

const required = (msg: string) => (value: string) => (value.trim() ? null : msg);

const orderField: Field = { kind: "order", key: "order", label: "Urutan (drag untuk mengubah)" };

export const PASSWORD_FIELD: Field = {
  kind: "text",
  key: "password",
  label: "Password PDF",
  password: true,
  placeholder: "PDF ini terkunci",
  validate: required("Masukkan password untuk membuka PDF."),
};

export const SPECS: Record<string, CardSpec> = {
  compress_pdf: {
    fields: [
      {
        kind: "segmented", key: "level", label: "Tingkat kompresi", default: "medium",
        options: [
          { value: "low", label: "Rendah", hint: "Kualitas tertinggi, ukuran sedikit berkurang" },
          { value: "medium", label: "Sedang", hint: "Seimbang antara kualitas dan ukuran" },
          { value: "high", label: "Tinggi", hint: "Ukuran terkecil, gambar lebih buram" },
        ],
      },
    ],
  },

  merge_pdf: { fields: [orderField], submitLabel: "Gabungkan" },
  combine_to_pdf: { fields: [orderField], submitLabel: "Gabungkan" },

  split_pdf: {
    fields: [
      {
        kind: "segmented", key: "mode", label: "Cara memisah", default: "ranges",
        options: [
          { value: "ranges", label: "Rentang" },
          { value: "each", label: "Per halaman" },
          { value: "every_n", label: "Setiap N" },
        ],
      },
      {
        kind: "text", key: "ranges", label: "Rentang halaman", placeholder: "mis. 1-3, 5, 8-10",
        showIf: (v) => v.mode === "ranges",
        validate: (value, _v, ctx) => rangeError(value, ctx.pageCount),
      },
      {
        kind: "number", key: "n", label: "Halaman per bagian", default: 2, min: 1,
        max: (ctx) => ctx.pageCount, showIf: (v) => v.mode === "every_n",
      },
    ],
    toOptions: (v) =>
      v.mode === "ranges" ? { mode: "ranges", ranges: v.ranges } : v.mode === "each" ? { mode: "each" } : { mode: "every_n", n: v.n },
  },

  rotate_pdf: {
    fields: [
      {
        kind: "segmented", key: "angle", label: "Arah putar", default: "right",
        options: [
          { value: "right", label: "90° kanan" },
          { value: "left", label: "90° kiri" },
          { value: "180", label: "180°" },
        ],
      },
      {
        kind: "segmented", key: "which", label: "Halaman", default: "all",
        options: [
          { value: "all", label: "Semua" },
          { value: "some", label: "Tertentu" },
        ],
      },
      {
        kind: "text", key: "pages", label: "Halaman yang diputar", placeholder: "mis. 2, 4-5",
        showIf: (v) => v.which === "some",
        validate: (value, _v, ctx) => rangeError(value, ctx.pageCount),
      },
    ],
    toOptions: (v) => ({ angle: v.angle, pages: v.which === "all" ? "all" : v.pages }),
  },

  pdf_to_images: {
    fields: [
      {
        kind: "segmented", key: "dpi", label: "Resolusi", default: "150",
        options: [
          { value: "72", label: "72 DPI", hint: "Ukuran kecil, untuk layar" },
          { value: "150", label: "150 DPI", hint: "Seimbang (disarankan)" },
          { value: "300", label: "300 DPI", hint: "Tajam, untuk cetak" },
        ],
      },
      {
        kind: "segmented", key: "format", label: "Format", default: "jpg",
        options: [
          { value: "jpg", label: "JPG" },
          { value: "png", label: "PNG" },
        ],
      },
    ],
    toOptions: (v) => ({ dpi: Number(v.dpi), format: v.format }),
  },

  lock_pdf: {
    fields: [
      {
        kind: "text", key: "new_password", label: "Password baru", password: true,
        validate: required("Isi password baru."),
      },
      {
        kind: "text", key: "confirm_password", label: "Ulangi password", password: true,
        validate: (value, v) => (!value ? "Ulangi password untuk konfirmasi." : value !== v.new_password ? "Password tidak sama." : null),
      },
    ],
    submitLabel: "Kunci",
  },

  unlock_pdf: {
    fields: [{ ...PASSWORD_FIELD, label: "Password saat ini", placeholder: "" }],
    submitLabel: "Buka kunci",
  },

  watermark_pdf: {
    fields: [
      {
        kind: "text", key: "text", label: "Teks watermark", placeholder: "mis. RAHASIA",
        validate: required("Isi teks watermark."),
      },
      {
        kind: "slider", key: "opacity", label: "Transparansi", default: 30, min: 10, max: 60, step: 5,
        format: (n) => `${n}%`,
      },
      {
        kind: "segmented", key: "position", label: "Posisi", default: "diagonal",
        options: [
          { value: "diagonal", label: "Miring" },
          { value: "center", label: "Tengah" },
          { value: "bottom_right", label: "Pojok" },
        ],
      },
      {
        kind: "segmented", key: "size", label: "Ukuran", default: "auto",
        options: [
          { value: "auto", label: "Otomatis" },
          { value: "24", label: "Kecil" },
          { value: "48", label: "Sedang" },
          { value: "96", label: "Besar" },
        ],
      },
      {
        kind: "color", key: "color", label: "Warna", default: "#808080",
        options: [
          { value: "#808080", label: "Abu-abu" },
          { value: "#C42B1C", label: "Merah" },
          { value: "#0067C0", label: "Biru" },
          { value: "#1B1B1B", label: "Hitam" },
        ],
      },
      { kind: "preview", key: "preview", label: "Pratinjau", of: "watermark_pdf" },
    ],
    toOptions: (v) => ({
      text: v.text,
      opacity: Number(v.opacity) / 100,
      position: v.position,
      color: v.color,
      ...(v.size === "auto" ? {} : { size: Number(v.size) }),
    }),
  },

  page_numbers: {
    fields: [
      {
        kind: "segmented", key: "position", label: "Posisi", default: "bottom_center",
        options: [
          { value: "bottom_center", label: "Bawah tengah" },
          { value: "bottom_right", label: "Bawah kanan" },
          { value: "top_right", label: "Atas kanan" },
        ],
      },
      {
        kind: "segmented", key: "format", label: "Format", default: "n",
        options: [
          { value: "n", label: "1" },
          { value: "page_n", label: "Halaman 1" },
          { value: "n_of_total", label: "1 dari 20" },
        ],
      },
      { kind: "number", key: "start_page", label: "Mulai di halaman", default: 1, min: 1, max: (ctx) => ctx.pageCount },
      { kind: "number", key: "start_number", label: "Angka awal", default: 1, min: 0 },
      { kind: "preview", key: "preview", label: "Pratinjau", of: "page_numbers" },
    ],
    toOptions: (v) => ({
      position: v.position,
      format: v.format,
      start_page: Number(v.start_page),
      start_number: Number(v.start_number),
    }),
  },

  images_to_pdf: {
    fields: [
      {
        kind: "segmented", key: "page_size", label: "Ukuran halaman", default: "fit",
        options: [
          { value: "fit", label: "Sesuai gambar" },
          { value: "a4", label: "A4" },
          { value: "f4", label: "F4" },
          { value: "letter", label: "Letter" },
        ],
      },
      orderField,
    ],
  },

  compress_image: {
    fields: [
      {
        kind: "segmented", key: "quality", label: "Kualitas", default: "medium",
        options: [
          { value: "high", label: "Tinggi", hint: "Hampir tidak terlihat bedanya" },
          { value: "medium", label: "Sedang", hint: "Seimbang (disarankan)" },
          { value: "low", label: "Rendah", hint: "Ukuran terkecil" },
        ],
      },
    ],
  },

  resize_image: {
    fields: [
      {
        kind: "segmented", key: "mode", label: "Ubah berdasarkan", default: "width",
        options: [
          { value: "width", label: "Lebar (px)" },
          { value: "percent", label: "Persentase" },
        ],
      },
      { kind: "number", key: "width", label: "Lebar baru", default: 1080, min: 1, suffix: "px", showIf: (v) => v.mode === "width" },
      { kind: "number", key: "percent", label: "Ukuran baru", default: 50, min: 1, max: () => 1000, suffix: "%", showIf: (v) => v.mode === "percent" },
      {
        kind: "segmented", key: "format", label: "Format", default: "keep",
        options: [
          { value: "keep", label: "Asli" },
          { value: "jpg", label: "JPG" },
          { value: "png", label: "PNG" },
          { value: "webp", label: "WEBP" },
        ],
      },
    ],
    toOptions: (v) => ({
      ...(v.mode === "width" ? { width: Number(v.width) } : { percent: Number(v.percent) }),
      ...(v.format === "keep" ? {} : { format: v.format }),
    }),
  },
};

/** Nilai awal semua field (yang punya default). */
export function initialValues(fields: Field[]): Values {
  const v: Values = {};
  for (const f of fields) {
    if (f.kind === "order" || f.kind === "preview") continue;
    v[f.key] = f.default ?? "";
  }
  return v;
}

/** Pesan error per field yang sedang tampil. */
export function validate(fields: Field[], v: Values, ctx: Ctx): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const f of fields) {
    if (f.kind === "order" || f.kind === "preview") continue;
    if (f.showIf && !f.showIf(v)) continue;
    if (f.kind === "text" && f.validate) {
      const err = f.validate(String(v[f.key] ?? ""), v, ctx);
      if (err) errors[f.key] = err;
    }
    if (f.kind === "number") {
      const n = Number(v[f.key]);
      const max = f.max?.(ctx);
      if (!Number.isInteger(n) || String(v[f.key]).trim() === "") errors[f.key] = "Isi dengan angka bulat.";
      else if (n < f.min) errors[f.key] = `Minimal ${f.min}.`;
      else if (max !== undefined && n > max) errors[f.key] = `Maksimal ${max}.`;
    }
  }
  return errors;
}
