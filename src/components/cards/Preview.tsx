import { useEffect, useState } from "react";
import { runHelper } from "../../lib/engine";
import { t } from "../../lib/i18n";

interface PreviewProps {
  of: "watermark_pdf" | "page_numbers";
  file: string;
  options: Record<string, unknown>;
  /** Opsi belum valid (mis. teks watermark kosong): tampilkan halaman tanpa efek. */
  valid: boolean;
  password?: string;
}

/** Pratinjau halaman dengan efek yang akan diterapkan, diperbarui 250 ms setelah opsi berubah. */
export default function Preview({ of, file, options, valid, password }: PreviewProps) {
  const [src, setSrc] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const key = JSON.stringify({ of, file, options, valid, password });

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      // Opsi belum lengkap: pratinjau watermark dengan teks kosong tidak bisa dibuat, pakai spasi.
      const opts = valid ? options : of === "watermark_pdf" ? { ...options, text: " " } : options;
      const res = await runHelper({
        op: "preview",
        inputs: [file],
        options: { of, width: 288, ...opts, ...(password ? { password } : {}) },
      });
      if (!alive) return;
      if (res.type === "result") {
        setSrc(res.preview as string);
        setPage(res.page as number);
      }
      setLoading(false);
    }, 250);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return (
    <div className="field">
      <div className="field-row">
        <span className="field-label">{t("preview.label")}</span>
        <span className="field-value">{t("preview.page", { n: page })}</span>
      </div>
      <div className="preview" data-loading={loading}>
        {src ? <img src={src} alt={t("preview.alt", { n: page })} draggable={false} /> : <div className="preview-empty" />}
      </div>
    </div>
  );
}
