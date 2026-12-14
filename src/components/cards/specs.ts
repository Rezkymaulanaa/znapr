/**
 * Isi kartu input per aksi (PRD 5 & 9.5), dalam bentuk deklaratif.
 * Label, opsi, dan hint berisi KUNCI kamus (src/lib/i18n.ts) yang diterjemahkan saat ditampilkan;
 * pesan validasi dibentuk dengan t() saat dipanggil sehingga ikut bahasa aktif.
 * InputCard.tsx merender field-field ini; `toOptions` mengubah nilai kartu menjadi opsi engine.
 */
import type { FileInfo } from "../../lib/engine";
import { t } from "../../lib/i18n";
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
  /** Kunci kamus. */
  label: string;
  showIf?: (v: Values) => boolean;
}

/** `label`/`hint` = kunci kamus; label yang diawali "=" ditampilkan apa adanya (mis. "=A4"). */
export type Option = { value: string; label: string; hint?: string };

export type Field =
  | (Base & { kind: "segmented"; options: Option[]; default: string })
  | (Base & {
      kind: "text";
      default?: string;
      placeholder?: string;
      password?: boolean;
      validate?: (value: string, v: Values, ctx: Ctx) => string | null;
    })
  | (Base & { kind: "number"; default: number; min: number; max?: (ctx: Ctx) => number | undefined; suffix?: string })
  | (Base & { kind: "slider"; default: number; min: number; max: number; step: number; format: (n: number) => string })
  | (Base & { kind: "color"; default: string; options: Option[] })
  | { kind: "order"; key: "order"; label: string }
  | { kind: "preview"; key: "preview"; label: string; of: "watermark_pdf" | "page_numbers" }
  /** Grid thumbnail halaman yang mengisi field teks `target` (hanya untuk satu PDF). */
  | (Base & { kind: "pages"; target: string; mode: "split" | "select" })
  /** Perkiraan ukuran hasil Compress PDF untuk kekuatan yang dipilih. */
  | { kind: "estimate"; key: "estimate"; label: string };

export interface CardSpec {
  fields: Field[];
  toOptions?: (v: Values) => Record<string, unknown>;
  /** Kunci kamus untuk tombol kirim (default: card.process). */
  submitLabel?: string;
}

/** Terjemahkan label opsi/field; awalan "=" berarti teks literal. */
export const label = (key: string) => (key.startsWith("=") ? key.slice(1) : t(key));

const required = (key: string) => (value: string) => (value.trim() ? null : t(key));

const orderField: Field = { kind: "order", key: "order", label: "order.label" };

export const PASSWORD_FIELD: Field = {
  kind: "text",
  key: "password",
  label: "f.password",
  password: true,
  placeholder: "f.password.ph",
  validate: required("f.password.err"),
};

/** Preset Compress PDF → kekuatan 0–100 (sama dengan engine/znapr_engine/ops/compress.py). */
export const COMPRESS_PRESETS: Record<string, number> = { low: 25, medium: 50, high: 75 };

/** Kekuatan kompresi dari nilai kartu: preset, atau slider bila "Atur sendiri". */
export const compressStrength = (v: Values) =>
  v.level === "custom" ? Number(v.strength) : (COMPRESS_PRESETS[String(v.level)] ?? 50);

export const SPECS: Record<string, CardSpec> = {
  compress_pdf: {
    fields: [
      {
        kind: "segmented", key: "level", label: "f.level", default: "medium",
        options: [
          { value: "low", label: "f.level.low", hint: "f.level.low.hint" },
          { value: "medium", label: "f.level.medium", hint: "f.level.medium.hint" },
          { value: "high", label: "f.level.high", hint: "f.level.high.hint" },
          { value: "custom", label: "f.level.custom", hint: "f.level.custom.hint" },
        ],
      },
      {
        kind: "slider", key: "strength", label: "f.strength", default: 50, min: 0, max: 100, step: 5,
        format: (n) => `${n}`, showIf: (v) => v.level === "custom",
      },
      { kind: "estimate", key: "estimate", label: "estimate.label" },
    ],
    toOptions: (v) => ({ strength: compressStrength(v) }),
  },

  merge_pdf: { fields: [orderField], submitLabel: "card.submit.merge" },
  combine_to_pdf: { fields: [orderField], submitLabel: "card.submit.merge" },

  split_pdf: {
    fields: [
      {
        kind: "segmented", key: "mode", label: "f.split_mode", default: "ranges",
        options: [
          { value: "ranges", label: "f.split_mode.ranges" },
          { value: "each", label: "f.split_mode.each" },
          { value: "every_n", label: "f.split_mode.every_n" },
        ],
      },
      {
        kind: "text", key: "ranges", label: "f.ranges", placeholder: "f.ranges.ph",
        showIf: (v) => v.mode === "ranges",
        validate: (value, _v, ctx) => rangeError(value, ctx.pageCount),
      },
      { kind: "pages", key: "ranges_picker", label: "pages.label", target: "ranges", mode: "split", showIf: (v) => v.mode === "ranges" },
      {
        kind: "number", key: "n", label: "f.n", default: 2, min: 1,
        max: (ctx) => ctx.pageCount, showIf: (v) => v.mode === "every_n",
      },
    ],
    toOptions: (v) =>
      v.mode === "ranges" ? { mode: "ranges", ranges: v.ranges } : v.mode === "each" ? { mode: "each" } : { mode: "every_n", n: v.n },
  },

  rotate_pdf: {
    fields: [
      {
        kind: "segmented", key: "angle", label: "f.angle", default: "right",
        options: [
          { value: "right", label: "f.angle.right" },
          { value: "left", label: "f.angle.left" },
          { value: "180", label: "=180°" },
        ],
      },
      {
        kind: "segmented", key: "which", label: "f.which", default: "all",
        options: [
          { value: "all", label: "f.which.all" },
          { value: "some", label: "f.which.some" },
        ],
      },
      {
        kind: "text", key: "pages", label: "f.pages", placeholder: "f.pages.ph",
        showIf: (v) => v.which === "some",
        validate: (value, _v, ctx) => rangeError(value, ctx.pageCount),
      },
      { kind: "pages", key: "pages_picker", label: "pages.label", target: "pages", mode: "select", showIf: (v) => v.which === "some" },
    ],
    toOptions: (v) => ({ angle: v.angle, pages: v.which === "all" ? "all" : v.pages }),
  },

  pdf_to_images: {
    fields: [
      {
        kind: "segmented", key: "dpi", label: "f.dpi", default: "150",
        options: [
          { value: "72", label: "=72 DPI", hint: "f.dpi.72.hint" },
          { value: "150", label: "=150 DPI", hint: "f.dpi.150.hint" },
          { value: "300", label: "=300 DPI", hint: "f.dpi.300.hint" },
        ],
      },
      {
        kind: "segmented", key: "format", label: "f.format", default: "jpg",
        options: [
          { value: "jpg", label: "=JPG" },
          { value: "png", label: "=PNG" },
        ],
      },
    ],
    toOptions: (v) => ({ dpi: Number(v.dpi), format: v.format }),
  },

  lock_pdf: {
    fields: [
      { kind: "text", key: "new_password", label: "f.new_password", password: true, validate: required("f.new_password.err") },
      {
        kind: "text", key: "confirm_password", label: "f.confirm_password", password: true,
        validate: (value, v) =>
          !value ? t("f.confirm_password.err") : value !== v.new_password ? t("f.confirm_password.mismatch") : null,
      },
    ],
    submitLabel: "card.submit.lock",
  },

  unlock_pdf: {
    fields: [{ ...PASSWORD_FIELD, label: "f.current_password", placeholder: undefined }],
    submitLabel: "card.submit.unlock",
  },

  watermark_pdf: {
    fields: [
      { kind: "text", key: "text", label: "f.wm_text", placeholder: "f.wm_text.ph", validate: required("f.wm_text.err") },
      { kind: "slider", key: "opacity", label: "f.opacity", default: 30, min: 10, max: 60, step: 5, format: (n) => `${n}%` },
      {
        kind: "segmented", key: "position", label: "f.position", default: "diagonal",
        options: [
          { value: "diagonal", label: "f.position.diagonal" },
          { value: "center", label: "f.position.center" },
          { value: "bottom_right", label: "f.position.corner" },
        ],
      },
      {
        kind: "segmented", key: "size", label: "f.size", default: "auto",
        options: [
          { value: "auto", label: "f.size.auto" },
          { value: "24", label: "f.size.small" },
          { value: "48", label: "f.size.medium" },
          { value: "96", label: "f.size.large" },
        ],
      },
      {
        kind: "color", key: "color", label: "f.color", default: "#808080",
        options: [
          { value: "#808080", label: "f.color.gray" },
          { value: "#C42B1C", label: "f.color.red" },
          { value: "#0067C0", label: "f.color.blue" },
          { value: "#1B1B1B", label: "f.color.black" },
        ],
      },
      { kind: "preview", key: "preview", label: "preview.label", of: "watermark_pdf" },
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
        kind: "segmented", key: "position", label: "f.position", default: "bottom_center",
        options: [
          { value: "bottom_center", label: "f.num_position.bottom_center" },
          { value: "bottom_right", label: "f.num_position.bottom_right" },
          { value: "top_right", label: "f.num_position.top_right" },
        ],
      },
      {
        kind: "segmented", key: "format", label: "f.format", default: "n",
        options: [
          { value: "n", label: "=1" },
          { value: "page_n", label: "f.num_format.page_n" },
          { value: "n_of_total", label: "f.num_format.n_of_total" },
        ],
      },
      { kind: "number", key: "start_page", label: "f.start_page", default: 1, min: 1, max: (ctx) => ctx.pageCount },
      { kind: "number", key: "start_number", label: "f.start_number", default: 1, min: 0 },
      { kind: "preview", key: "preview", label: "preview.label", of: "page_numbers" },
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
        kind: "segmented", key: "page_size", label: "f.page_size", default: "fit",
        options: [
          { value: "fit", label: "f.page_size.fit" },
          { value: "a4", label: "=A4" },
          { value: "f4", label: "=F4" },
          { value: "letter", label: "=Letter" },
        ],
      },
      orderField,
    ],
  },

  compress_image: {
    fields: [
      {
        kind: "segmented", key: "quality", label: "f.quality", default: "medium",
        options: [
          { value: "high", label: "f.quality.high", hint: "f.quality.high.hint" },
          { value: "medium", label: "f.quality.medium", hint: "f.quality.medium.hint" },
          { value: "low", label: "f.quality.low", hint: "f.quality.low.hint" },
        ],
      },
    ],
  },

  resize_image: {
    fields: [
      {
        kind: "segmented", key: "mode", label: "f.resize_mode", default: "width",
        options: [
          { value: "width", label: "f.resize_mode.width" },
          { value: "percent", label: "f.resize_mode.percent" },
        ],
      },
      { kind: "number", key: "width", label: "f.width", default: 1080, min: 1, suffix: "px", showIf: (v) => v.mode === "width" },
      { kind: "number", key: "percent", label: "f.percent", default: 50, min: 1, max: () => 1000, suffix: "%", showIf: (v) => v.mode === "percent" },
      {
        kind: "segmented", key: "format", label: "f.format", default: "keep",
        options: [
          { value: "keep", label: "f.format.keep" },
          { value: "jpg", label: "=JPG" },
          { value: "png", label: "=PNG" },
          { value: "webp", label: "=WEBP" },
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
    if (f.kind === "order" || f.kind === "preview" || f.kind === "pages" || f.kind === "estimate") continue;
    v[f.key] = f.default ?? "";
  }
  return v;
}

/** Pesan error per field yang sedang tampil (sudah diterjemahkan). */
export function validate(fields: Field[], v: Values, ctx: Ctx): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const f of fields) {
    if (f.kind === "order" || f.kind === "preview" || f.kind === "pages" || f.kind === "estimate") continue;
    if (f.showIf && !f.showIf(v)) continue;
    if (f.kind === "text" && f.validate) {
      const err = f.validate(String(v[f.key] ?? ""), v, ctx);
      if (err) errors[f.key] = err;
    }
    if (f.kind === "number") {
      const n = Number(v[f.key]);
      const max = f.max?.(ctx);
      if (!Number.isInteger(n) || String(v[f.key]).trim() === "") errors[f.key] = t("field.err.integer");
      else if (n < f.min) errors[f.key] = t("field.err.min", { n: f.min });
      else if (max !== undefined && n > max) errors[f.key] = t("field.err.max", { n: max });
    }
  }
  return errors;
}
