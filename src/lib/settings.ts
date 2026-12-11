import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useAppStore } from "./store";

/** Pengaturan (src-tauri/src/settings.rs, PRD Bagian 11). */
export interface Settings {
  trigger: "ctrl" | "alt" | "shift" | "ctrl_shift" | "xbutton1";
  autostart: boolean;
  theme: "system" | "light" | "dark";
  outputMode: "same" | "fixed";
  outputDir: string;
  suffixes: Record<string, string>;
  compressLevel: "low" | "medium" | "high";
  imageQuality: "high" | "medium" | "low";
  ocrLanguages: ("ind" | "eng")[];
  officeEngine: "auto" | "msoffice" | "libreoffice";
  animation: "full" | "reduced" | "system";
  language: "id" | "en";
}

export const getSettings = () => invoke<Settings>("get_settings");

/** Simpan sebagian pengaturan; Rust menyiarkan hasilnya ke semua jendela. */
export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const current = useAppStore.getState().settings ?? (await getSettings());
  const saved = await invoke<Settings>("set_settings", { settings: { ...current, ...patch } });
  useAppStore.getState().setSettings(saved);
  return saved;
}

/** Opsi engine yang berasal dari Pengaturan, untuk satu operasi. */
export function settingsOptions(op: string, s: Settings | null): { options: Record<string, unknown>; outputDir?: string } {
  if (!s) return { options: {} };
  const options: Record<string, unknown> = {};
  const suffix = s.suffixes[op];
  if (suffix) options.suffix = suffix;
  if (op === "office_to_pdf" || op === "combine_to_pdf") options.office_engine = s.officeEngine;
  if (op === "ocr") options.languages = s.ocrLanguages;
  return { options, outputDir: s.outputMode === "fixed" ? s.outputDir : undefined };
}

// ---------- tampilan: tema, animasi, warna aksen ----------

interface Accent {
  light: string;
  dark: string;
}

/** Teks di atas warna aksen: hitam atau putih, mana yang kontrasnya lebih tinggi. */
function onColor(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (lum + 0.05) / 0.05 > 1.05 / (lum + 0.05) ? "#000000" : "#ffffff";
}

function applyAppearance(s: Settings) {
  const root = document.documentElement;
  if (s.theme === "system") delete root.dataset.theme;
  else root.dataset.theme = s.theme;
  root.dataset.motion = s.animation;
  root.lang = s.language;
}

function applyAccent(accent: Accent | null) {
  const root = document.documentElement.style;
  if (!accent) return;
  root.setProperty("--win-accent-light", accent.light);
  root.setProperty("--win-accent-dark", accent.dark);
  root.setProperty("--win-on-accent-light", onColor(accent.light));
  root.setProperty("--win-on-accent-dark", onColor(accent.dark));
}

/** framer-motion: full → animasi penuh, reduced → selalu dikurangi, system → ikuti Windows. */
export function reducedMotionMode(s: Settings | null): "never" | "always" | "user" {
  if (s?.animation === "full") return "never";
  if (s?.animation === "reduced") return "always";
  return "user";
}

/** Muat pengaturan & terapkan tampilan; ikuti perubahan dari jendela lain. Pasang sekali per jendela. */
export function useSettingsSync() {
  useEffect(() => {
    const { setSettings } = useAppStore.getState();
    const accept = (s: Settings) => {
      setSettings(s);
      applyAppearance(s);
    };
    getSettings().then(accept).catch(() => {});
    invoke<Accent | null>("get_accent").then(applyAccent).catch(() => {});
    const off = listen<Settings>("settings-changed", (e) => accept(e.payload));
    // Warna aksen Windows bisa berubah saat aplikasi berjalan; baca ulang saat jendela difokuskan.
    const onFocus = () => invoke<Accent | null>("get_accent").then(applyAccent).catch(() => {});
    window.addEventListener("focus", onFocus);
    return () => {
      off.then((f) => f());
      window.removeEventListener("focus", onFocus);
    };
  }, []);
}
