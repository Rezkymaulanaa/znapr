import { useEffect, useRef } from "react";
import { MotionConfig } from "framer-motion";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import DropWheel from "../components/wheel/DropWheel";
import InputCard from "../components/cards/InputCard";
import DepDialog from "../components/DepDialog";
import { startAction } from "../lib/runAction";
import { reducedMotionMode, useSettingsSync } from "../lib/settings";
import { useLang } from "../lib/i18n";
import { useAppStore } from "../lib/store";

/**
 * Overlay roda global (PRD 7.1, 8.2): jendela transparan seukuran monitor yang ditampilkan
 * Rust saat drag dari Explorer + tombol pemicu. Roda & kartu input sama dengan jendela utama;
 * progres tampil di pil.
 *
 * Rust (overlay.rs) yang menjamin overlay diparkir setelah mouse dilepas, Esc, atau batas waktu.
 * Di sini overlay hanya memberi tahu kapan kartu input dibuka/ditutup, dan memarkir lebih cepat
 * setelah aksi diserahkan atau dibatalkan.
 */
export default function Overlay() {
  // Kartu input atau dialog unduhan: keduanya butuh overlay tetap tampil dan fokus keyboard.
  const card = useAppStore((s) => s.card ?? s.depDialog);
  const notice = useAppStore((s) => s.notice);
  const settings = useAppStore((s) => s.settings);
  useSettingsSync();
  const lang = useLang();
  const cardShown = useRef(false);

  const park = () => void invoke("overlay_hide");

  useEffect(() => {
    // Overlay diparkir (oleh Rust atau oleh kita): bersihkan kartu yang mungkin masih terbuka.
    const reset = () => {
      cardShown.current = false;
      useAppStore.getState().closeCard();
      useAppStore.getState().closeDepDialog();
    };
    const offShow = listen("overlay-show", reset);
    const offParked = listen("overlay-parked", reset);
    return () => {
      offShow.then((f) => f());
      offParked.then((f) => f());
    };
  }, []);

  // Kartu terbuka → overlay tetap tampil & dapat fokus keyboard; kartu ditutup → parkir.
  useEffect(() => {
    if (card && !cardShown.current) {
      cardShown.current = true;
      void invoke("overlay_card", { open: true });
    } else if (!card && cardShown.current) {
      cardShown.current = false;
      void invoke("overlay_card", { open: false });
    }
  }, [card]);

  // Pesan (file rusak, password salah 3x) → notifikasi Windows, lalu parkir.
  useEffect(() => {
    if (!notice) return;
    void invoke("show_toast", { title: "Znapr", body: notice });
    useAppStore.setState({ notice: null });
    const st = useAppStore.getState();
    if (!st.card && !st.depDialog) park();
  }, [notice]);

  return (
    <MotionConfig reducedMotion={reducedMotionMode(settings)} key={lang}>
      <DropWheel
        onAction={async (action, files, anchor) => {
          // Jangan diparkir selagi file diperiksa (startup engine bisa > 700 ms).
          await invoke("overlay_busy");
          await startAction(files, action, anchor);
          // Tanpa kartu: aksi sudah masuk antrean (progres di pil). Beri waktu animasi "tersedot".
          const st = useAppStore.getState();
          if (!st.card && !st.depDialog) window.setTimeout(park, 280);
        }}
        onCancel={() => window.setTimeout(park, 160)}
      />
      <InputCard />
      <DepDialog />
    </MotionConfig>
  );
}
