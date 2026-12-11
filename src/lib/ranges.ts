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
