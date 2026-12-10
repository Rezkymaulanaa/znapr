/**
 * Validasi rentang halaman "1-3, 5, 8-10" di kartu input. Aturannya sama dengan
 * engine/znapr_engine/pdfio.py::parse_ranges, supaya pesan error muncul langsung saat mengetik.
 */
export function rangeError(spec: string, pageCount?: number): string | null {
  if (!spec.trim()) return "Isi rentang halaman, misalnya 1-3, 5.";
  let any = false;
  for (const raw of spec.split(",")) {
    const part = raw.trim();
    if (!part) continue;
    const m = /^(\d+)\s*(?:-\s*(\d+))?$/.exec(part);
    if (!m) return `'${part}' bukan rentang yang valid. Contoh: 1-3, 5.`;
    const start = Number(m[1]);
    const end = Number(m[2] ?? m[1]);
    if (start < 1 || end < start) return `Rentang '${part}' tidak valid.`;
    if (pageCount !== undefined && end > pageCount) return `PDF ini hanya punya ${pageCount} halaman.`;
    any = true;
  }
  return any ? null : "Isi rentang halaman, misalnya 1-3, 5.";
}
