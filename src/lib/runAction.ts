import type { Action } from "./actions";
import { runEngine } from "./engine";
import { fileNameOf } from "./fileTypes";
import { useAppStore } from "./store";

let seq = 0;

/**
 * Jalankan aksi dari roda. Aksi dengan input wajib menunggu kartu input (M3);
 * lainnya langsung diproses dengan opsi default. Perintah dijalankan berurutan
 * (antrean paralel & pembatalan menyusul di M3).
 */
export async function runAction(action: Action, files: string[]): Promise<void> {
  const { addJob, updateJob } = useAppStore.getState();
  const who = files.length === 1 ? fileNameOf(files[0]) : `${files.length} file`;

  if (action.input === "required") {
    addJob({
      id: `job-${++seq}`,
      title: `${action.label} · ${who}`,
      status: "needs-input",
      percent: 0,
      message: "Aksi ini butuh kartu input (password, rentang, atau teks) yang dibuat di M3.",
      outputs: [],
      startedAt: Date.now(),
    });
    return;
  }

  for (const request of action.plan(files)) {
    const id = `job-${++seq}`;
    const reqWho = request.inputs.length === 1 ? fileNameOf(request.inputs[0]) : `${request.inputs.length} file`;
    addJob({
      id,
      title: `${action.label} · ${reqWho}`,
      status: "running",
      percent: 0,
      message: "Memulai…",
      outputs: [],
      startedAt: Date.now(),
    });
    const final = await runEngine(request, (e) => {
      if (e.type === "progress") updateJob(id, { percent: e.percent, message: e.message });
    });
    if (final.type === "result") {
      updateJob(id, {
        status: "done",
        percent: 100,
        message: final.message ?? "Selesai",
        outputs: final.outputs,
        stats: final.stats,
        failures: final.failures,
      });
    } else {
      updateJob(id, { status: "error", message: final.message, failures: final.failures });
    }
  }
}
