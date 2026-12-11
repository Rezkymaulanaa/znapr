import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { buildWheel, isGroup, type Action, type WheelModel } from "../../lib/actions";
import { clampCenter, hitTest, type Hit } from "./geometry";
import Wheel, { DWELL_MS } from "./Wheel";

interface DropWheelProps {
  /** Dipanggil saat file dilepas di irisan aksi yang aktif; `anchor` = titik drop (px CSS jendela). */
  onAction: (action: Action, files: string[], anchor: { x: number; y: number }) => void;
  /** Status drag untuk area drop di halaman (hover highlight). */
  onDragState?: (dragging: boolean) => void;
  /** Drag keluar jendela, atau dilepas di hub / luar roda / irisan nonaktif. */
  onCancel?: () => void;
}

interface Session {
  files: string[];
  model: WheelModel;
  center: { x: number; y: number };
}

type Exit = "cancel" | "drop";
interface ExitInfo {
  kind: Exit;
  /** Jarak dari pusat roda ke pojok kanan bawah (tujuan animasi "tersedot"). */
  dx: number;
  dy: number;
}

const OUTSIDE: Hit = { zone: "outside" };

/**
 * Lapisan roda di atas seluruh jendela. Mengikuti event drag-drop Tauri:
 * enter → roda muncul di posisi kursor, over → hit-testing, drop → aksi atau batal.
 * Komponen yang sama akan dipakai di jendela overlay global (M4).
 */
export default function DropWheel({ onAction, onDragState, onCancel }: DropWheelProps) {
  const [session, setSession] = useState<Session | null>(null);
  const [hit, setHit] = useState<Hit>(OUTSIDE);
  const [openGroup, setOpenGroup] = useState<number | null>(null);
  const [dwellGroup, setDwellGroup] = useState<number | null>(null);
  const [selected, setSelected] = useState<Hit | null>(null);
  const [dropPoint, setDropPoint] = useState<{ x: number; y: number } | null>(null);
  const [exit, setExit] = useState<Exit>("cancel");

  // Ref agar handler event Tauri (didaftarkan sekali) selalu membaca state terbaru.
  const live = useRef({ session, hit, openGroup, dwellGroup });
  live.current = { session, hit, openGroup, dwellGroup };
  const dwellTimer = useRef<number | undefined>(undefined);
  const lastCenter = useRef({ x: 0, y: 0 });
  const onActionRef = useRef(onAction);
  onActionRef.current = onAction;
  const onDragRef = useRef(onDragState);
  onDragRef.current = onDragState;
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  const clearDwell = () => {
    window.clearTimeout(dwellTimer.current);
    dwellTimer.current = undefined;
    setDwellGroup(null);
  };

  const reset = useCallback(() => {
    clearDwell();
    setSession(null);
    setHit(OUTSIDE);
    setOpenGroup(null);
  }, []);

  /** Posisi event Tauri (piksel fisik) → koordinat relatif pusat roda (px CSS). */
  const toLocal = (pos: { x: number; y: number }, center: { x: number; y: number }) => {
    const dpr = window.devicePixelRatio || 1;
    return { x: pos.x / dpr - center.x, y: pos.y / dpr - center.y };
  };

  const updateHit = useCallback((local: { x: number; y: number }, s: Session) => {
    const { openGroup: open, dwellGroup: dwell } = live.current;
    const n = s.model.slices.length;
    const openInfo =
      open !== null && isGroup(s.model.slices[open])
        ? { index: open, childCount: (s.model.slices[open] as { children: Action[] }).children.length }
        : null;
    const h = hitTest(local.x, local.y, n, openInfo);
    setHit(h);

    if (h.zone === "main") {
      const slice = s.model.slices[h.index];
      if (open !== null && open !== h.index) setOpenGroup(null);
      if (isGroup(slice) && !slice.disabled && open !== h.index) {
        if (dwell !== h.index) {
          clearDwell();
          setDwellGroup(h.index);
          dwellTimer.current = window.setTimeout(() => {
            setOpenGroup(h.index);
            setDwellGroup(null);
          }, DWELL_MS);
        }
      } else if (dwell !== null) {
        clearDwell();
      }
    } else if (h.zone === "hub") {
      clearDwell();
      setOpenGroup(null);
    } else if (h.zone === "outside" && dwell !== null) {
      clearDwell();
    }
  }, []);

  useEffect(() => {
    const unlisten = getCurrentWebview().onDragDropEvent((event) => {
      const p = event.payload;
      const s = live.current.session;

      if (p.type === "enter") {
        const dpr = window.devicePixelRatio || 1;
        const center = clampCenter(p.position.x / dpr, p.position.y / dpr, window.innerWidth, window.innerHeight);
        const next: Session = { files: p.paths, model: buildWheel(p.paths), center };
        setSelected(null);
        setDropPoint(null);
        setExit("cancel");
        setOpenGroup(null);
        clearDwell();
        setSession(next);
        live.current.session = next;
        lastCenter.current = center;
        updateHit(toLocal(p.position, center), next);
        onDragRef.current?.(true);
      } else if (p.type === "over" && s) {
        updateHit(toLocal(p.position, s.center), s);
      } else if (p.type === "leave") {
        setExit("cancel");
        reset();
        onDragRef.current?.(false);
        onCancelRef.current?.();
      } else if (p.type === "drop" && s) {
        onDragRef.current?.(false);
        const local = toLocal(p.position, s.center);
        const { openGroup: open } = live.current;
        const openInfo =
          open !== null && isGroup(s.model.slices[open])
            ? { index: open, childCount: (s.model.slices[open] as { children: Action[] }).children.length }
            : null;
        const h = hitTest(local.x, local.y, s.model.slices.length, openInfo);
        const action = resolve(s.model, h);
        clearDwell();
        if (!action) {
          setExit("cancel");
          reset();
          onCancelRef.current?.();
          return;
        }
        // Denyut irisan + riak (180 ms), lalu roda "tersedot" ke arah pil progres.
        setSelected(h);
        setDropPoint(local);
        setExit("drop");
        window.setTimeout(() => {
          reset();
          onActionRef.current(action, s.files, { x: s.center.x + local.x, y: s.center.y + local.y });
        }, 180);
      }
    });
    return () => {
      unlisten.then((f) => f());
      window.clearTimeout(dwellTimer.current);
    };
  }, [reset, updateHit]);

  const exitInfo: ExitInfo = {
    kind: exit,
    dx: window.innerWidth - 56 - lastCenter.current.x,
    dy: window.innerHeight - 56 - lastCenter.current.y,
  };

  return (
    <div className="drop-wheel-layer">
      <AnimatePresence custom={exitInfo}>
        {session && (
          <motion.div
            key="wheel"
            className="drop-wheel-anchor"
            style={{ left: session.center.x, top: session.center.y }}
            custom={exitInfo}
            variants={wheelVariants}
            initial="hidden"
            animate="shown"
            exit="exit"
          >
            <Wheel
              model={session.model}
              hit={hit}
              openGroup={openGroup}
              dwellGroup={dwellGroup}
              selected={selected}
              dropPoint={dropPoint}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Aksi untuk bagian roda yang terkena; null = batal (hub, luar roda, irisan nonaktif, induk ▸). */
function resolve(model: WheelModel, h: Hit): Action | null {
  if (h.zone === "main") {
    const s = model.slices[h.index];
    return !s.disabled && !isGroup(s) ? s : null;
  }
  if (h.zone === "sub") {
    const g = model.slices[h.index];
    return isGroup(g) ? g.children[h.child] : null;
  }
  return null;
}

const wheelVariants = {
  hidden: { opacity: 0, scale: 0.6, filter: "blur(8px)" },
  shown: {
    opacity: 1,
    scale: 1,
    filter: "blur(0px)",
    transition: { type: "spring" as const, stiffness: 420, damping: 30, filter: { duration: 0.15 } },
  },
  exit: ({ kind, dx, dy }: ExitInfo) =>
    kind === "drop"
      ? {
          // "Tersedot" ke pojok kanan bawah (lokasi pil progres, M3).
          opacity: 0,
          scale: 0.15,
          x: dx,
          y: dy,
          transition: { duration: 0.26, ease: [0.4, 0, 1, 1] as const },
        }
      : { opacity: 0, scale: 0.6, transition: { duration: 0.15 } },
};
