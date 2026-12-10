import { motion } from "framer-motion";
import type { Icon } from "../../lib/actions";
import { midAngle, polar, slicePath, type Arc } from "./geometry";

interface SliceProps {
  arc: Arc;
  rIn: number;
  rOut: number;
  icon: Icon;
  label: string;
  /** Penanda ▸ untuk irisan yang punya cincin kedua. */
  hasChildren?: boolean;
  hovered: boolean;
  disabled?: boolean;
  selected?: boolean;
  /** Urutan muncul (stagger searah jarum jam). */
  order: number;
  stagger: number;
  /** Ukuran kotak konten (ikon + label). */
  contentSize?: { w: number; h: number };
}

/** Satu irisan roda (utama atau cincin kedua). */
export default function Slice({
  arc, rIn, rOut, icon: IconCmp, label, hasChildren, hovered, disabled, selected, order, stagger,
  contentSize = { w: 88, h: 56 },
}: SliceProps) {
  const mid = midAngle(arc);
  const [ux, uy] = polar(1, mid);
  const [cx, cy] = polar((rIn + rOut) / 2, mid);
  const lifted = hovered && !disabled;

  return (
    <motion.g
      className="wheel-slice"
      data-hover={lifted}
      data-disabled={disabled || undefined}
      initial={{ opacity: 0, scale: 0.85 }}
      animate={{
        opacity: disabled ? 0.35 : 1,
        // Hover: terangkat 4 px keluar dari pusat + membesar 6% (PRD 9.4).
        scale: selected ? [1.1, 1] : lifted ? 1.06 : 1,
        x: lifted ? ux * 4 : 0,
        y: lifted ? uy * 4 : 0,
      }}
      transition={{
        opacity: { duration: 0.12, delay: order * stagger },
        scale: selected ? { duration: 0.18 } : { type: "spring", stiffness: 420, damping: 30, delay: lifted ? 0 : order * stagger },
        x: { duration: 0.12 },
        y: { duration: 0.12 },
      }}
    >
      <path className="wheel-slice-shape" d={slicePath(arc, rIn, rOut)} />
      <foreignObject
        x={cx - contentSize.w / 2}
        y={cy - contentSize.h / 2}
        width={contentSize.w}
        height={contentSize.h}
        style={{ overflow: "visible", pointerEvents: "none" }}
      >
        <div className="wheel-slice-content">
          <IconCmp className="wheel-slice-icon" />
          <span>
            {label}
            {hasChildren && <span className="wheel-chevron"> ▸</span>}
          </span>
        </div>
      </foreignObject>
    </motion.g>
  );
}
