import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import {
  ArrowDownload48Regular,
  Document24Regular,
  DocumentPdf24Regular,
  DocumentText24Regular,
  History24Regular,
  Home24Regular,
  Image24Regular,
  PauseCircle20Regular,
  Settings24Regular,
} from "@fluentui/react-icons";
import { useAppStore, type Route } from "../lib/store";
import { fileNameOf, kindOf, type FileKind } from "../lib/fileTypes";
import Settings from "./Settings";
import "./MainWindow.css";

const NAV: { route: Route; label: string; icon: ReactNode }[] = [
  { route: "home", label: "Beranda", icon: <Home24Regular /> },
  { route: "history", label: "Riwayat", icon: <History24Regular /> },
  { route: "settings", label: "Pengaturan", icon: <Settings24Regular /> },
];

const KIND_ICON: Record<FileKind, ReactNode> = {
  pdf: <DocumentPdf24Regular />,
  office: <DocumentText24Regular />,
  image: <Image24Regular />,
  unsupported: <Document24Regular />,
};

const KIND_LABEL: Record<FileKind, string> = {
  pdf: "PDF",
  office: "Dokumen Office",
  image: "Gambar",
  unsupported: "Belum didukung",
};

export default function MainWindow() {
  const { route, setRoute, triggerPaused, setTriggerPaused } = useAppStore();

  // Sinkron dengan tray: navigasi dari menu & status jeda pemicu.
  useEffect(() => {
    invoke<boolean>("get_trigger_paused").then(setTriggerPaused).catch(() => {});
    const offNav = listen<Route>("navigate", (e) => setRoute(e.payload));
    const offPause = listen<boolean>("trigger-paused", (e) => setTriggerPaused(e.payload));
    return () => {
      offNav.then((f) => f());
      offPause.then((f) => f());
    };
  }, [setRoute, setTriggerPaused]);

  return (
    <div className="app">
      <nav className="sidebar">
        <div className="brand">
          <span className="brand-mark" aria-hidden />
          <div>
            <h1>Znapr</h1>
            <p>drag, spin, done.</p>
          </div>
        </div>
        {NAV.map((item) => (
          <button
            key={item.route}
            className="nav-item"
            aria-current={route === item.route ? "page" : undefined}
            onClick={() => setRoute(item.route)}
          >
            {route === item.route && (
              <motion.span
                layoutId="nav-pill"
                className="nav-pill"
                transition={{ type: "spring", stiffness: 420, damping: 30 }}
              />
            )}
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
        {triggerPaused && (
          <div className="paused-badge" role="status">
            <PauseCircle20Regular /> Pemicu dijeda
          </div>
        )}
      </nav>

      <main className="content">
        <AnimatePresence mode="wait">
          <motion.section
            key={route}
            className="page"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.16 }}
          >
            {route === "home" && <Home />}
            {route === "history" && <History />}
            {route === "settings" && <Settings />}
          </motion.section>
        </AnimatePresence>
      </main>
    </div>
  );
}

/** Area drop cadangan (PRD 7.3). Roda menyusul di M2; untuk sekarang tampilkan file yang dikenali. */
function Home() {
  const [hovering, setHovering] = useState(false);
  const [files, setFiles] = useState<string[]>([]);

  useEffect(() => {
    const off = getCurrentWebview().onDragDropEvent((e) => {
      const p = e.payload;
      if (p.type === "enter" || p.type === "over") setHovering(true);
      else if (p.type === "leave") setHovering(false);
      else if (p.type === "drop") {
        setHovering(false);
        setFiles(p.paths);
      }
    });
    return () => {
      off.then((f) => f());
    };
  }, []);

  return (
    <>
      <header className="page-header">
        <h2>Beranda</h2>
        <p>Drag file ke sini, atau drag dari Explorer sambil menahan Ctrl.</p>
      </header>

      <motion.div
        className="glass dropzone"
        data-hover={hovering}
        animate={{ scale: hovering ? 1.015 : 1 }}
        transition={{ type: "spring", stiffness: 420, damping: 30 }}
      >
        <ArrowDownload48Regular className="dropzone-icon" />
        <h3>{hovering ? "Lepaskan untuk memilih aksi" : "Lepas file di sini"}</h3>
        <p>PDF, dokumen Office, dan gambar. Semua diproses di perangkat ini.</p>
      </motion.div>

      {files.length > 0 && (
        <ul className="glass file-list">
          {files.map((path) => {
            const kind = kindOf(path);
            return (
              <li key={path} data-kind={kind}>
                {KIND_ICON[kind]}
                <span className="file-name" title={path}>
                  {fileNameOf(path)}
                </span>
                <span className="file-kind">{KIND_LABEL[kind]}</span>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function History() {
  return (
    <>
      <header className="page-header">
        <h2>Riwayat</h2>
        <p>50 aksi terakhir akan tampil di sini.</p>
      </header>
      <div className="glass empty">Belum ada aksi.</div>
    </>
  );
}
