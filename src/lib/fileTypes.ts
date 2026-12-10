/** Kategori file untuk roda kontekstual (PRD Bagian 6). */
export type FileKind = "pdf" | "office" | "image" | "unsupported";

const OFFICE_EXT = ["doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "odp"];
const IMAGE_EXT = ["jpg", "jpeg", "png", "webp", "bmp", "tif", "tiff"];

export function extensionOf(path: string): string {
  const name = path.split(/[\\/]/).pop() ?? "";
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

export function fileNameOf(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

export function kindOf(path: string): FileKind {
  const ext = extensionOf(path);
  if (ext === "pdf") return "pdf";
  if (OFFICE_EXT.includes(ext)) return "office";
  if (IMAGE_EXT.includes(ext)) return "image";
  return "unsupported";
}
