import { create } from "zustand";
import type { Action } from "./actions";
import type { DepKind } from "./deps";
import type { FileInfo } from "./engine";
import type { JobInfo } from "./jobs";
import type { Settings } from "./settings";

export type Route = "home" | "history" | "settings";

/** Kartu input yang sedang terbuka (PRD 9.5). */
export interface CardState {
  action: Action;
  files: string[];
  /** Info file dari engine `inspect` (jumlah halaman, terkunci). */
  info: FileInfo[];
  /** Perlu password untuk membuka PDF terkunci sebelum aksi dijalankan. */
  needsPassword: boolean;
  /** Titik asal animasi kartu (posisi drop di jendela, px CSS). */
  anchor: { x: number; y: number };
}

/** Dialog persetujuan unduhan komponen (PRD 8.5); aksi dilanjutkan setelah terpasang. */
export interface DepDialogState {
  kind: DepKind;
  action: Action;
  files: string[];
  anchor: { x: number; y: number };
}

interface AppState {
  route: Route;
  triggerPaused: boolean;
  dragging: boolean;
  jobs: JobInfo[];
  card: CardState | null;
  depDialog: DepDialogState | null;
  notice: string | null;
  settings: Settings | null;
  setSettings: (s: Settings) => void;
  setRoute: (route: Route) => void;
  setTriggerPaused: (paused: boolean) => void;
  setDragging: (dragging: boolean) => void;
  setJobs: (jobs: JobInfo[]) => void;
  upsertJob: (job: JobInfo) => void;
  openCard: (card: CardState) => void;
  closeCard: () => void;
  openDepDialog: (d: DepDialogState) => void;
  closeDepDialog: () => void;
  showNotice: (message: string) => void;
}

let noticeTimer: number | undefined;

/** Halaman awal saat jendela utama dibuat ulang dari tray (lihat tray.rs::show_main). */
const initialRoute: Route = (["home", "history", "settings"] as const).includes(window.__ZNAPR_ROUTE__ as Route)
  ? (window.__ZNAPR_ROUTE__ as Route)
  : "home";

export const useAppStore = create<AppState>((set) => ({
  route: initialRoute,
  triggerPaused: false,
  dragging: false,
  jobs: [],
  card: null,
  depDialog: null,
  notice: null,
  settings: null,
  setSettings: (settings) => set({ settings }),
  setRoute: (route) => set({ route }),
  setTriggerPaused: (triggerPaused) => set({ triggerPaused }),
  setDragging: (dragging) => set({ dragging }),
  setJobs: (jobs) => set({ jobs }),
  upsertJob: (job) =>
    set((s) => {
      const i = s.jobs.findIndex((j) => j.id === job.id);
      if (i < 0) return { jobs: [...s.jobs, job] };
      const jobs = s.jobs.slice();
      jobs[i] = job;
      return { jobs };
    }),
  openCard: (card) => set({ card }),
  closeCard: () => set({ card: null }),
  openDepDialog: (depDialog) => set({ depDialog }),
  closeDepDialog: () => set({ depDialog: null }),
  showNotice: (notice) => {
    window.clearTimeout(noticeTimer);
    set({ notice });
    noticeTimer = window.setTimeout(() => set({ notice: null }), 4500);
  },
}));
