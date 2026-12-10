import { create } from "zustand";
import type { Failure } from "./engine";

export type Route = "home" | "history" | "settings";

export type JobStatus = "running" | "done" | "error" | "needs-input";

export interface Job {
  id: string;
  title: string;
  status: JobStatus;
  percent: number;
  message: string;
  outputs: string[];
  stats?: Record<string, number>;
  failures?: Failure[];
  startedAt: number;
}

interface AppState {
  route: Route;
  triggerPaused: boolean;
  dragging: boolean;
  jobs: Job[];
  setRoute: (route: Route) => void;
  setTriggerPaused: (paused: boolean) => void;
  setDragging: (dragging: boolean) => void;
  addJob: (job: Job) => void;
  updateJob: (id: string, patch: Partial<Job>) => void;
  clearFinished: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  route: "home",
  triggerPaused: false,
  dragging: false,
  jobs: [],
  setRoute: (route) => set({ route }),
  setTriggerPaused: (triggerPaused) => set({ triggerPaused }),
  setDragging: (dragging) => set({ dragging }),
  addJob: (job) => set((s) => ({ jobs: [job, ...s.jobs].slice(0, 50) })),
  updateJob: (id, patch) => set((s) => ({ jobs: s.jobs.map((j) => (j.id === id ? { ...j, ...patch } : j)) })),
  clearFinished: () => set((s) => ({ jobs: s.jobs.filter((j) => j.status === "running") })),
}));
