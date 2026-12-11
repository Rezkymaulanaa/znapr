import { useEffect, useState } from "react";
import { Reorder, useDragControls } from "framer-motion";
import {
  ArrowDown16Regular,
  ArrowUp16Regular,
  Document24Regular,
  ReOrderDotsVertical20Regular,
} from "@fluentui/react-icons";
import { thumbnails } from "../../lib/engine";
import { fileNameOf } from "../../lib/fileTypes";
import { t } from "../../lib/i18n";

interface OrderListProps {
  label: string;
  items: string[];
  onChange: (items: string[]) => void;
  password?: string;
}

/** Daftar file yang bisa diurutkan dengan drag (atau tombol ↑↓ untuk keyboard), dengan thumbnail. */
export default function OrderList({ label, items, onChange, password }: OrderListProps) {
  const [thumbs, setThumbs] = useState<Record<string, string | null>>({});

  useEffect(() => {
    let alive = true;
    thumbnails(items, 64, password).then((t) => alive && setThumbs(t));
    return () => {
      alive = false;
    };
    // Thumbnail cukup diambil sekali untuk himpunan file ini (urutan tidak mengubahnya).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.slice().sort().join("|"), password]);

  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length) return;
    const next = items.slice();
    const [it] = next.splice(from, 1);
    next.splice(to, 0, it);
    onChange(next);
  };

  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <Reorder.Group axis="y" values={items} onReorder={onChange} className="order-list">
        {items.map((path, i) => (
          <OrderItem
            key={path}
            path={path}
            index={i}
            count={items.length}
            thumb={thumbs[path]}
            onMove={move}
          />
        ))}
      </Reorder.Group>
    </div>
  );
}

function OrderItem({
  path, index, count, thumb, onMove,
}: {
  path: string;
  index: number;
  count: number;
  thumb: string | null | undefined;
  onMove: (from: number, to: number) => void;
}) {
  const controls = useDragControls();
  return (
    <Reorder.Item value={path} dragListener={false} dragControls={controls} className="order-item">
      <span
        className="order-handle"
        onPointerDown={(e) => controls.start(e)}
        aria-hidden
        title={t("order.drag")}
      >
        <ReOrderDotsVertical20Regular />
      </span>
      <span className="order-index">{index + 1}</span>
      <span className="order-thumb">
        {thumb ? <img src={thumb} alt="" draggable={false} /> : <Document24Regular />}
      </span>
      <span className="order-name" title={path}>
        {fileNameOf(path)}
      </span>
      <span className="order-buttons">
        <button type="button" aria-label={t("order.up", { name: fileNameOf(path) })} disabled={index === 0} onClick={() => onMove(index, index - 1)}>
          <ArrowUp16Regular />
        </button>
        <button type="button" aria-label={t("order.down", { name: fileNameOf(path) })} disabled={index === count - 1} onClick={() => onMove(index, index + 1)}>
          <ArrowDown16Regular />
        </button>
      </span>
    </Reorder.Item>
  );
}
