import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { AnimatePresence, motion, useDragControls } from "framer-motion";
import { ReOrderDotsHorizontal20Regular } from "@fluentui/react-icons";
import { byName } from "../../lib/actions";
import { inspectFiles } from "../../lib/engine";
import { fileNameOf } from "../../lib/fileTypes";
import { t, tn } from "../../lib/i18n";
import { submitAction } from "../../lib/runAction";
import { useAppStore, type CardState } from "../../lib/store";
import { ColorSwatches, NumberField, Segmented, Slider, TextField } from "./fields";
import Estimate from "./Estimate";
import OrderList from "./OrderList";
import PagePicker from "./PagePicker";
import Preview from "./Preview";
import { compressStrength, initialValues, label, PASSWORD_FIELD, SPECS, validate, type Field, type Option, type Values } from "./specs";
import "./cards.css";

const CARD_W = 320;
/** Kartu dengan grid halaman dibuat lebih lebar agar thumbnail terbaca. */
const CARD_W_WIDE = 412;
const MAX_PASSWORD_ATTEMPTS = 3;

/** Kartu kaca untuk aksi yang butuh input (PRD 7.1 langkah 5, 9.5). */
export default function InputCard() {
  const card = useAppStore((s) => s.card);
  return (
    <AnimatePresence>
      {card && <CardView key={`${card.action.id}:${card.files.join("|")}`} card={card} />}
    </AnimatePresence>
  );
}

function CardView({ card }: { card: CardState }) {
  const { closeCard, showNotice } = useAppStore.getState();
  const spec = SPECS[card.action.id] ?? { fields: [] };
  const passwordFirst = card.needsPassword && card.action.id !== "unlock_pdf";
  const fields: Field[] = passwordFirst ? [PASSWORD_FIELD, ...spec.fields] : spec.fields;

  const [values, setValues] = useState<Values>(() => {
    // Default dari Pengaturan (PRD 11): level kompresi PDF & kualitas gambar.
    const v = initialValues(fields);
    const s = useAppStore.getState().settings;
    if (s && card.action.id === "compress_pdf") {
      v.level = s.compressLevel;
      // Slider "Atur sendiri" mulai dari posisi preset default supaya perpindahannya mulus.
      v.strength = compressStrength({ level: s.compressLevel });
    }
    if (s && card.action.id === "compress_image") v.quality = s.imageQuality;
    return v;
  });
  const [order, setOrder] = useState<string[]>(() => byName(card.files));
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [submitted, setSubmitted] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const pages = card.info.map((i) => i.pages).filter((n): n is number => typeof n === "number");
  const ctx = { files: card.files, info: card.info, pageCount: pages.length ? Math.min(...pages) : undefined };
  const errors = validate(fields, values, ctx);
  if (passwordError) errors.password = passwordError;
  // Grid halaman hanya untuk satu PDF yang jumlah halamannya diketahui.
  const single = card.files.length === 1 ? card.info[0] : undefined;
  const pickerTotal = single?.kind === "pdf" ? single.pages : undefined;
  const showsPicker = (f: Field) => f.kind === "pages" && (!f.showIf || f.showIf(values));
  const wide = card.files.length === 1 && fields.some(showsPicker) && (pickerTotal !== undefined || single?.password_ok === false);
  const cardW = wide ? CARD_W_WIDE : CARD_W;
  const shownError = (key: string) => (submitted || touched.has(key) ? errors[key] : undefined);

  const set = (key: string, value: string | number) => {
    setValues((v) => ({ ...v, [key]: value }));
    setTouched((t) => new Set(t).add(key));
    if (key === "password") setPasswordError(null);
  };

  // ---------- posisi: muncul dari titik drop, tetap di dalam jendela ----------
  const ref = useRef<HTMLFormElement>(null);
  // Kartu bisa digeser lewat judulnya, dibatasi di dalam jendela (scrim = seluas jendela).
  const drag = useDragControls();
  const bounds = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  useLayoutEffect(() => {
    const place = () => {
      const h = ref.current?.offsetHeight ?? 300;
      setPos({
        left: Math.max(16, Math.min(card.anchor.x - cardW / 2, window.innerWidth - cardW - 16)),
        top: Math.max(16, Math.min(card.anchor.y - 48, window.innerHeight - h - 16)),
      });
    };
    place();
    // Overlay bisa berubah ukuran setelah kartu dibuat (mis. ditampilkan ulang dari posisi parkir).
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [card.anchor.x, card.anchor.y, cardW]);

  // Fokus otomatis ke kontrol pertama (PRD 9.5).
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>(
      'input:not([type="hidden"]), [role="radio"][tabindex="0"], .order-buttons button:not(:disabled)',
    );
    el?.focus();
  }, []);

  const options = (): Record<string, unknown> => {
    const base = spec.toOptions ? spec.toOptions(values) : { ...values };
    delete (base as Values).password;
    const pw = values.password;
    return pw ? { ...base, password: pw } : base;
  };

  const submit = async () => {
    if (busy) return;
    setSubmitted(true);
    const invalid = Object.keys(errors);
    if (invalid.length) {
      ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }

    // Cek password lebih dulu supaya salah ketik tidak jadi job gagal (PRD 12: salah 3x → batal).
    const lockedPaths = card.info.filter((i) => i.password_ok === false).map((i) => i.path);
    if (values.password && lockedPaths.length) {
      setBusy(true);
      const check = await inspectFiles(lockedPaths, String(values.password));
      setBusy(false);
      if (check && check.some((i) => i.password_ok === false)) {
        const used = attempts + 1;
        setAttempts(used);
        if (used >= MAX_PASSWORD_ATTEMPTS) {
          closeCard();
          showNotice(t("card.password_3x"));
          return;
        }
        setPasswordError(t("card.password_wrong", { n: MAX_PASSWORD_ATTEMPTS - used }));
        ref.current?.querySelector<HTMLInputElement>('input[type="password"]')?.select();
        return;
      }
    }

    const hasOrder = fields.some((f) => f.kind === "order");
    closeCard();
    await submitAction(card.action, hasOrder ? order : card.files, options());
  };

  const onKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeCard();
    } else if (e.key === "Enter" && (e.target as HTMLElement).tagName === "BUTTON") {
      // Enter = Proses, juga saat fokus di segmented control / tombol urutan.
      const btn = e.target as HTMLButtonElement;
      if (btn.type !== "submit") {
        e.preventDefault();
        void submit();
      }
    }
  };

  const Icon = card.action.icon;
  const who = card.files.length === 1 ? fileNameOf(card.files[0]) : tn("count.file", card.files.length);
  const opts = (options: Option[]) => options.map((o) => ({ value: o.value, label: label(o.label), hint: o.hint && t(o.hint) }));
  const previewFile = card.files[0];

  return (
    <>
      <motion.div
        ref={bounds}
        className="card-scrim"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15 }}
        onClick={closeCard}
      />
      <motion.form
        ref={ref}
        className="input-card glass"
        role="dialog"
        aria-modal="true"
        aria-label={t(card.action.label)}
        style={{
          left: pos.left,
          top: pos.top,
          width: cardW,
          transformOrigin: `${card.anchor.x - pos.left}px ${card.anchor.y - pos.top}px`,
        }}
        initial={{ opacity: 0, scale: 0.3 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.92, transition: { duration: 0.12 } }}
        transition={{ type: "spring", stiffness: 380, damping: 32 }}
        drag
        dragControls={drag}
        dragListener={false}
        dragMomentum={false}
        dragElastic={0}
        dragConstraints={bounds}
        onKeyDown={onKeyDown}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <header className="card-header" onPointerDown={(e) => drag.start(e)} title={t("card.drag")}>
          <span className="card-icon">
            <Icon />
          </span>
          <div className="card-title">
            <h2>{t(card.action.label)}</h2>
            <p title={card.files.join("\n")}>{who}</p>
          </div>
          <ReOrderDotsHorizontal20Regular className="card-grip" aria-hidden />
        </header>

        <div className="card-body">
          {fields.map((f) => {
            if ("showIf" in f && f.showIf && !f.showIf(values)) return null;
            switch (f.kind) {
              case "segmented":
                return (
                  <Segmented key={f.key} label={t(f.label)} value={String(values[f.key])} options={opts(f.options)} onChange={(v) => set(f.key, v)} />
                );
              case "text":
                return (
                  <TextField
                    key={f.key}
                    label={t(f.label)}
                    value={String(values[f.key] ?? "")}
                    placeholder={f.placeholder && t(f.placeholder)}
                    password={f.password}
                    error={shownError(f.key)}
                    onChange={(v) => set(f.key, v)}
                  />
                );
              case "number":
                return (
                  <NumberField
                    key={f.key}
                    label={t(f.label)}
                    value={values[f.key]}
                    min={f.min}
                    max={f.max?.(ctx)}
                    suffix={f.suffix}
                    error={shownError(f.key)}
                    onChange={(v) => set(f.key, v)}
                  />
                );
              case "slider":
                return (
                  <Slider
                    key={f.key}
                    label={t(f.label)}
                    value={Number(values[f.key])}
                    min={f.min}
                    max={f.max}
                    step={f.step}
                    format={f.format}
                    onChange={(v) => set(f.key, v)}
                  />
                );
              case "color":
                return <ColorSwatches key={f.key} label={t(f.label)} value={String(values[f.key])} options={opts(f.options)} onChange={(v) => set(f.key, v)} />;
              case "order":
                return <OrderList key="order" label={t(f.label)} items={order} onChange={setOrder} password={values.password ? String(values.password) : undefined} />;
              case "pages": {
                if (!wide) return null;
                return (
                  <PagePicker
                    key={f.key}
                    file={card.files[0]}
                    total={pickerTotal}
                    value={String(values[f.target] ?? "")}
                    onChange={(v) => set(f.target, v)}
                    mode={f.mode}
                    password={values.password ? String(values.password) : undefined}
                    locked={pickerTotal === undefined && !values.password}
                  />
                );
              }
              case "estimate":
                return (
                  <Estimate
                    key="estimate"
                    files={card.files}
                    strength={compressStrength(values)}
                    password={values.password ? String(values.password) : undefined}
                  />
                );
              case "preview":
                return (
                  <Preview
                    key="preview"
                    of={f.of}
                    file={previewFile}
                    options={spec.toOptions ? spec.toOptions(values) : values}
                    valid={Object.keys(errors).length === 0}
                    password={values.password ? String(values.password) : undefined}
                  />
                );
            }
          })}
        </div>

        <footer className="card-footer">
          <span className="card-keys">{t("card.keys")}</span>
          <button type="button" className="btn" onClick={closeCard}>
            {t("card.cancel")}
          </button>
          <button type="submit" className="btn btn-accent" disabled={busy}>
            {busy ? t("card.checking") : t(spec.submitLabel ?? "card.process")}
          </button>
        </footer>
      </motion.form>
    </>
  );
}
