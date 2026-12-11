import { AnimatePresence, motion } from "framer-motion";
import { isGroup, type WheelModel } from "../../lib/actions";
import { t } from "../../lib/i18n";
import {
  arcPath, mainArc, RING_IN, RING_OUT, slicePath, SUB_IN, SUB_OUT, subArcs, WHEEL_EXTENT,
  type Hit,
} from "./geometry";
import Hub from "./Hub";
import Slice from "./Slice";
import SubRing from "./SubRing";
import "./wheel.css";

export interface WheelProps {
  model: WheelModel;
  hit: Hit;
  /** Irisan yang cincin keduanya terbuka. */
  openGroup: number | null;
  /** Irisan ▸ yang sedang menunggu 350 ms sebelum cincin kedua terbuka. */
  dwellGroup: number | null;
  /** Bagian yang dipilih saat drop (untuk animasi denyut). */
  selected: Hit | null;
  /** Titik drop relatif pusat (untuk riak). */
  dropPoint: { x: number; y: number } | null;
}

const SIZE = WHEEL_EXTENT * 2;
export const DWELL_MS = 350;

/** Roda radial: kaca HTML di belakang, irisan SVG di depan, hub dan tooltip di atasnya. */
export default function Wheel({ model, hit, openGroup, dwellGroup, selected, dropPoint }: WheelProps) {
  const n = model.slices.length;
  const hovered = (i: number) => hit.zone === "main" && hit.index === i;
  const group = openGroup !== null ? model.slices[openGroup] : null;
  const subItems = group && isGroup(group) ? group.children : [];
  const subs = openGroup !== null ? subArcs(mainArc(openGroup, n), subItems.length) : [];
  const subClip = subs.map((a) => slicePath(a, SUB_IN, SUB_OUT)).join(" ");

  const tooltip = describe(model, hit, openGroup);

  return (
    <div className="wheel" style={{ width: SIZE, height: SIZE }}>
      {/* Kaca cincin kedua, dipotong mengikuti bentuk sub-irisan. */}
      <AnimatePresence>
        {openGroup !== null && (
          <motion.div
            key={`subglass-${openGroup}`}
            className="wheel-subglass"
            style={{ clipPath: `path("${translatePath(subClip)}")` }}
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.92, transition: { duration: 0.12 } }}
            transition={{ duration: 0.22 }}
          />
        )}
      </AnimatePresence>

      <div className="wheel-glass glass" style={{ width: RING_OUT * 2, height: RING_OUT * 2 }} />

      <svg
        className="wheel-svg"
        width={SIZE}
        height={SIZE}
        viewBox={`${-WHEEL_EXTENT} ${-WHEEL_EXTENT} ${SIZE} ${SIZE}`}
        aria-hidden
      >
        {model.slices.map((s, i) => (
          <Slice
            key={`${s.id}-${i}`}
            arc={mainArc(i, n)}
            rIn={RING_IN}
            rOut={RING_OUT}
            icon={s.icon}
            label={t(s.label)}
            hasChildren={isGroup(s)}
            hovered={hovered(i) || (openGroup === i)}
            disabled={s.disabled}
            selected={selected?.zone === "main" && selected.index === i}
            order={i}
            stagger={0.025}
          />
        ))}

        {/* Indikator tunggu ▸: garis progres tipis di tepi luar irisan selama 350 ms. */}
        {dwellGroup !== null && openGroup !== dwellGroup && (
          <motion.path
            key={`dwell-${dwellGroup}`}
            className="wheel-dwell"
            d={arcPath(inset(mainArc(dwellGroup, n), 6), RING_OUT - 3)}
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: DWELL_MS / 1000, ease: "linear" }}
          />
        )}

        {openGroup !== null && (
          <SubRing
            arcs={subs}
            items={subItems}
            hoveredChild={hit.zone === "sub" ? hit.child : null}
            selectedChild={selected?.zone === "sub" ? selected.child : null}
          />
        )}

        {/* Riak aksen dari titik drop. */}
        {dropPoint && (
          <motion.circle
            className="wheel-ripple"
            cx={dropPoint.x}
            cy={dropPoint.y}
            initial={{ r: 0, opacity: 0.45 }}
            animate={{ r: 140, opacity: 0 }}
            transition={{ duration: 0.36, ease: "easeOut" }}
          />
        )}
      </svg>

      <Hub model={model} hovered={hit.zone === "hub"} />

      <AnimatePresence mode="wait">
        <motion.div
          key={tooltip}
          className="wheel-tooltip glass"
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, transition: { duration: 0.06 } }}
          transition={{ duration: 0.12 }}
        >
          {tooltip}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function describe(model: WheelModel, hit: Hit, openGroup: number | null): string {
  if (hit.zone === "hub") return t("wheel.tip_hub");
  if (hit.zone === "sub") {
    const g = model.slices[hit.index];
    if (isGroup(g)) return t(g.children[hit.child].description);
  }
  if (hit.zone === "main") {
    const s = model.slices[hit.index];
    if (model.message && s.disabled) return t(model.message);
    if (s.disabled) return t("wheel.needs_two", { label: t(s.label) });
    if (isGroup(s) && openGroup !== hit.index) return t("wheel.tip_hold", { desc: t(s.description) });
    return t(s.description);
  }
  return model.message ? t(model.message) : t("wheel.tip_default");
}

function inset(arc: { start: number; end: number }, deg: number) {
  return { start: arc.start + deg, end: arc.end - deg };
}

/** clip-path: path() memakai koordinat elemen (0,0 di kiri atas), bukan pusat roda. */
function translatePath(d: string): string {
  // Angka di path berpasangan x,y untuk perintah M/L/A (setelah 5 parameter A).
  return d.replace(/(-?\d+(?:\.\d+)?(?:e-?\d+)?),(-?\d+(?:\.\d+)?(?:e-?\d+)?)/g, (_, x, y) =>
    `${(+x + WHEEL_EXTENT).toFixed(2)},${(+y + WHEEL_EXTENT).toFixed(2)}`,
  );
}
