import type { Action } from "../../lib/actions";
import { t } from "../../lib/i18n";
import { SUB_IN, SUB_OUT, type Arc } from "./geometry";
import Slice from "./Slice";

interface SubRingProps {
  arcs: Arc[];
  items: Action[];
  hoveredChild: number | null;
  selectedChild: number | null;
}

/** Cincin kedua: hanya di busur irisan induk, berisi 2–4 sub-aksi (PRD 9.3). */
export default function SubRing({ arcs, items, hoveredChild, selectedChild }: SubRingProps) {
  return (
    <g className="wheel-subring">
      {items.map((item, k) => (
        <Slice
          key={item.id}
          arc={arcs[k]}
          rIn={SUB_IN}
          rOut={SUB_OUT}
          icon={item.icon}
          label={t(item.label)}
          hovered={hoveredChild === k}
          selected={selectedChild === k}
          order={k}
          stagger={0.03}
          contentSize={{ w: 76, h: 50 }}
        />
      ))}
    </g>
  );
}
