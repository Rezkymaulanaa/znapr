import { motion } from "framer-motion";
import {
  Dismiss24Regular,
  Document24Regular,
  DocumentMultiple24Regular,
  DocumentPdf24Regular,
  DocumentText24Regular,
  Image24Regular,
} from "@fluentui/react-icons";
import type { WheelModel } from "../../lib/actions";
import { t, tn } from "../../lib/i18n";
import { HUB_R } from "./geometry";

const KIND_ICON = {
  pdf: DocumentPdf24Regular,
  office: DocumentText24Regular,
  image: Image24Regular,
  mixed: DocumentMultiple24Regular,
  unsupported: Document24Regular,
} as const;

/** Hub tengah: ikon jenis file + jumlah, sekaligus zona batal (ikon ✕ saat di-hover). */
export default function Hub({ model, hovered }: { model: WheelModel; hovered: boolean }) {
  const Icon = hovered ? Dismiss24Regular : KIND_ICON[model.kind];
  return (
    <motion.div
      className="wheel-hub glass"
      data-hover={hovered}
      style={{ width: HUB_R * 2, height: HUB_R * 2, marginLeft: -HUB_R, marginTop: -HUB_R }}
      animate={{ scale: hovered ? 1.06 : 1 }}
      transition={{ duration: 0.12 }}
    >
      <Icon className="wheel-hub-icon" />
      <span>{hovered ? t("wheel.cancel") : tn(model.hubCount.key, model.hubCount.n)}</span>
    </motion.div>
  );
}
