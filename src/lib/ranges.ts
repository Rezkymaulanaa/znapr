import { t } from "./i18n";

/**
 * Validasi rentang halaman "1-3, 5, 8-10" di kartu input. Aturannya sama dengan
 * engine/znapr_engine/pdfio.py::parse_ranges, supaya pesan error muncul langsung saat mengetik.
 */
export function rangeError(spec: string, pageCount?: number): string | null {
  if (!spec.trim()) return t("range.empty");
  let any = false;
  for (const raw of spec.split(",")) {
    const part = raw.trim();
    if (!part) continue;
    const m = /^(\d+)\s*(?:-\s*(\d+))?$/.exec(part);
    if (!m) return t("range.bad_part", { part });
    const start = Number(m[1]);
    const end = Number(m[2] ?? m[1]);
    if (start < 1 || end < start) return t("range.invalid", { part });
    if (pageCount !== undefined && end > pageCount) return t("range.too_many", { n: pageCount });
    any = true;
  }
  return any ? null : t("range.empty");
}

/** Halaman yang disebut di teks rentang (bagian yang tidak valid diabaikan); dibatasi 1..max. */
export function pagesOf(spec: string, max: number): Set<number> {
  const set = new Set<number>();
  for (const raw of spec.split(",")) {
    const m = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(raw);
    if (!m) continue;
    const start = Math.max(1, Number(m[1]));
    const end = Math.min(max, Number(m[2] ?? m[1]));
    for (let p = start; p <= end; p++) set.add(p);
  }
  return set;
}

/** Himpunan halaman → teks rentang ringkas: {1,2,3,5} → "1-3, 5" (halaman berurutan jadi satu rentang). */
export function rangesOf(pages: Iterable<number>): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    parts.push(i === j ? `${sorted[i]}` : `${sorted[i]}-${sorted[j]}`);
    i = j + 1;
  }
  return parts.join(", ");
}

/** Jumlah bagian (file) yang dihasilkan teks rentang Split: tiap bagian yang dipisah koma = satu file. */
export function rangeCount(spec: string): number {
  return spec.split(",").filter((p) => /^\s*\d+\s*(?:-\s*\d+)?\s*$/.test(p)).length;
}
