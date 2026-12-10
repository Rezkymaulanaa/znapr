import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { EngineRequest } from "./actions";
import type { Failure } from "./engine";
import { useAppStore } from "./store";

export type JobStatus = "queued" | "running" | "done" | "error" | "cancelled";

/** Status job dari antrean Rust (src-tauri/src/jobs.rs). */
export interface JobInfo {
  id: string;
  title: string;
  action: string;
  inputs: string[];
  status: JobStatus;
  percent: number;
  message: string;
  outputs: string[];
  stats: Record<string, number> | null;
  failures: Failure[] | null;
  errorCode: string | null;
  createdAt: number;
  finishedAt: number | null;
}

export const isActive = (j: JobInfo) => j.status === "queued" || j.status === "running";

export const enqueueJob = (title: string, action: string, request: EngineRequest) =>
  invoke<string>("enqueue_job", { title, action, request });

export const cancelJob = (id: string) => invoke("cancel_job", { id });

export const clearJobs = () => invoke("clear_jobs");

/** Sinkronkan daftar job di store dengan antrean Rust. Pasang sekali per jendela. */
export function useJobSync() {
  const { setJobs, upsertJob } = useAppStore.getState();
  useEffect(() => {
    const refresh = () => invoke<JobInfo[]>("list_jobs").then(setJobs).catch(() => {});
    refresh();
    const offUpdate = listen<JobInfo>("job-update", (e) => upsertJob(e.payload));
    const offClear = listen("jobs-cleared", refresh);
    return () => {
      offUpdate.then((f) => f());
      offClear.then((f) => f());
    };
  }, [setJobs, upsertJob]);
}
