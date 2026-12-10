import { create } from "zustand";

export type Route = "home" | "history" | "settings";

interface AppState {
  route: Route;
  triggerPaused: boolean;
  setRoute: (route: Route) => void;
  setTriggerPaused: (paused: boolean) => void;
}

export const useAppStore = create<AppState>((set) => ({
  route: "home",
  triggerPaused: false,
  setRoute: (route) => set({ route }),
  setTriggerPaused: (triggerPaused) => set({ triggerPaused }),
}));
