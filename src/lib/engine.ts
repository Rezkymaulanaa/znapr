import { invoke } from "@tauri-apps/api/core";
import type { EngineRequest } from "./actions";

export interface Failure {
  input: string;
  code: string;
  message: string;
}

/** Event akhir engine (lihat engine/znapr_engine/cli.py). */
export type FinalEvent =
  | ({ type: "result"; outputs: string[]; stats: Record<string, number>; message?: string; failures?: Failure[] } & Record<string, unknown>)
  | { type: "error"; code: string; message: string; failures?: Failure[] };

/** Operasi bantu kartu input (inspect, thumbnails, preview): langsung, tanpa antrean. */
export async function runHelper(request: EngineRequest): Promise<FinalEvent> {
  try {
    return await invoke<FinalEvent>("run_helper", { request });
  } catch (err) {
    return { type: "error", code: "ENGINE_FAILED", message: `Mesin pemroses gagal berjalan. ${String(err)}` };
  }
}

export interface FileInfo {
  path: string;
  kind: "pdf" | "office" | "image" | "unsupported";
  pages?: number;
  encrypted: boolean;
  /** false = terkunci dan butuh password (atau password salah). */
  password_ok?: boolean;
  readable: boolean;
}

export async function inspectFiles(files: string[], password?: string): Promise<FileInfo[] | null> {
  const res = await runHelper({ op: "inspect", inputs: files, options: password ? { password } : {} });
  return res.type === "result" ? (res.files as FileInfo[]) : null;
}

export async function thumbnails(files: string[], size = 64, password?: string): Promise<Record<string, string | null>> {
  const res = await runHelper({ op: "thumbnails", inputs: files, options: { size, ...(password ? { password } : {}) } });
  return res.type === "result" ? (res.thumbnails as Record<string, string | null>) : {};
}
