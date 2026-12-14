import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Checkmark12Filled } from "@fluentui/react-icons";
import { runHelper } from "../../lib/engine";
import { t, tn } from "../../lib/i18n";
import { pagesOf, rangeCount, rangesOf } from "../../lib/ranges";

const BATCH = 24;
const THUMB_PX = 160;

interface PagePickerProps {
  file: string;
  /** Jumlah halaman; undefined untuk PDF terkunci (diketahui setelah thumbnail pertama dimuat). */
  total?: number;
  /** Teks rentang yang disinkronkan dua arah dengan kolom teks di atasnya. */
  value: string;
  onChange: (value: string) => void;
  /** split: tiap rentang berurutan = satu file; select: sekadar daftar halaman. */
  mode: "split" | "select";
  password?: string;
  /** PDF terkunci dan password belum diisi: thumbnail belum bisa dibuat. */
  locked: boolean;
}

/**
 * Grid thumbnail halaman yang bisa dicentang (Shift+klik = rentang). Thumbnail dimuat per 24
 * halaman saat terlihat di layar, jadi PDF tebal tetap ringan.
 */
export default function PagePicker({ file, total: knownTotal, value, onChange, mode, password, locked }: PagePickerProps) {
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  const [failed, setFailed] = useState(false);
  const [total, setTotal] = useState(knownTotal ?? 0);
  const requested = useRef(new Set<number>());
  const generation = useRef(0); // naik saat file/password berubah; respons lama diabaikan
  const anchor = useRef<number | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const selected = pagesOf(value, total);

  // Password berubah: mulai ulang (ditunda agar tidak memanggil engine tiap ketukan tombol).
  const [pw, setPw] = useState(password);
  useEffect(() => {
    const timer = window.setTimeout(() => setPw(password), 400);
    return () => window.clearTimeout(timer);
  }, [password]);
  useEffect(() => {
    generation.current += 1;
    requested.current = new Set();
    setThumbs({});
    setFailed(false);
    setTotal(knownTotal ?? 0);
    // Jumlah halaman belum diketahui (PDF terkunci): muat batch pertama untuk mengetahuinya.
    if (knownTotal === undefined && pw) void load(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, pw]);

  const load = async (batch: number) => {
    if (requested.current.has(batch)) return;
    requested.current.add(batch);
    const gen = generation.current;
    const res = await runHelper({
      op: "page_thumbnails",
      inputs: [file],
      options: { start: batch * BATCH + 1, count: BATCH, size: THUMB_PX, ...(pw ? { password: pw } : {}) },
    });
    if (gen !== generation.current) return;
    if (res.type !== "result") {
      setFailed(true);
      return;
    }
    setTotal(res.total as number);
    const got: Record<number, string> = {};
    for (const p of res.pages as { n: number; url: string }[]) got[p.n] = p.url;
    setThumbs((prev) => ({ ...prev, ...got }));
  };

  // Muat batch untuk tile yang terlihat (atau hampir terlihat) di area gulir.
  useEffect(() => {
    if (locked || !grid.current) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const n = Number((e.target as HTMLElement).dataset.page);
          void load(Math.floor((n - 1) / BATCH));
        }
      },
      { root: grid.current, rootMargin: "200px 0px" },
    );
    grid.current.querySelectorAll("[data-page]").forEach((el) => io.observe(el));
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, pw, total, locked]);

  const toggle = (n: number, e: MouseEvent) => {
    const next = new Set(selected);
    if (e.shiftKey && anchor.current !== null) {
      // Shift+klik: samakan semua halaman di antara klik terakhir dan halaman ini.
      const on = selected.has(anchor.current); // ikuti keadaan halaman yang terakhir diklik
      const [a, b] = anchor.current < n ? [anchor.current, n] : [n, anchor.current];
      for (let p = a; p <= b; p++) (on ? next.add(p) : next.delete(p));
    } else if (next.has(n)) next.delete(n);
    else next.add(n);
    anchor.current = n;
    onChange(rangesOf(next));
  };

  const all = () => onChange(total > 1 ? `1-${total}` : "1");
  const none = () => onChange("");
  const summary =
    mode === "split"
      ? selected.size
        ? t("pages.summary.split", { pages: tn("count.page", selected.size), files: tn("count.file", rangeCount(value)) })
        : t("pages.summary.none")
      : selected.size
        ? tn("count.page", selected.size)
        : t("pages.summary.none");

  return (
    <div className="field">
      <div className="field-row">
        <span className="field-label">{t("pages.label")}</span>
        <span className="page-actions">
          <button type="button" className="link-btn" onClick={all} disabled={locked}>
            {t("pages.all")}
          </button>
          <button type="button" className="link-btn" onClick={none} disabled={locked || !selected.size}>
            {t("pages.none")}
          </button>
        </span>
      </div>
      {locked ? (
        <div className="page-grid-empty">{t("pages.locked")}</div>
      ) : failed ? (
        <div className="page-grid-empty">{t("pages.failed")}</div>
      ) : !total ? (
        <div className="page-grid-empty">{t("pages.loading")}</div>
      ) : (
        <div className="page-grid" ref={grid} role="group" aria-label={t("pages.label")}>
          {Array.from({ length: total }, (_, i) => i + 1).map((n) => {
            const on = selected.has(n);
            return (
              <button
                key={n}
                type="button"
                role="checkbox"
                aria-checked={on}
                aria-label={t("preview.page", { n })}
                className="page-tile"
                data-page={n}
                onClick={(e) => toggle(n, e)}
              >
                <span className="page-thumb">
                  {thumbs[n] ? <img src={thumbs[n]} alt="" draggable={false} /> : <span className="page-thumb-wait" />}
                  <span className="page-check" aria-hidden>
                    {on && <Checkmark12Filled />}
                  </span>
                </span>
                <span className="page-num">{n}</span>
              </button>
            );
          })}
        </div>
      )}
      <span className="field-hint">
        {summary} · {t(mode === "split" ? "pages.hint.split" : "pages.hint.select")}
      </span>
    </div>
  );
}
