import { Channel, invoke } from "@tauri-apps/api/core";
import type { EngineRequest } from "./actions";

/** Event dari engine (lihat engine/znapr_engine/cli.py). */
export type EngineEvent =
  | { type: "started"; temp_dir: string }
  | { type: "progress"; percent: number; message: string }
  | { type: "result"; outputs: string[]; stats: Record<string, number>; message?: string; failures?: Failure[] }
  | { type: "error"; code: string; message: string; failures?: Failure[] };

export interface Failure {
  input: string;
  code: string;
  message: string;
}

export type FinalEvent = Extract<EngineEvent, { type: "result" | "error" }>;

/** Jalankan satu perintah engine lewat Rust; `onEvent` menerima setiap event progres. */
export async function runEngine(request: EngineRequest, onEvent: (e: EngineEvent) => void): Promise<FinalEvent> {
  const channel = new Channel<EngineEvent>();
  channel.onmessage = onEvent;
  try {
    return await invoke<FinalEvent>("run_engine", { request, onEvent: channel });
  } catch (err) {
    return { type: "error", code: "ENGINE_FAILED", message: `Mesin pemroses gagal berjalan. ${String(err)}` };
  }
}
