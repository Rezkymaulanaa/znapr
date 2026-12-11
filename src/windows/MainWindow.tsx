import { useEffect, type ReactNode } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  ArrowDownload48Regular,
  History24Regular,
  Home24Regular,
  PauseCircle20Regular,
  Settings24Regular,
} from "@fluentui/react-icons";
import { reducedMotionMode, useSettingsSync } from "../lib/settings";
import { t, useLang } from "../lib/i18n";
import { useAppStore, type Route } from "../lib/store";
import { startAction } from "../lib/runAction";
import { useJobSync } from "../lib/jobs";
import DropWheel from "../components/wheel/DropWheel";
import InputCard from "../components/cards/InputCard";
import DepDialog from "../components/DepDialog";
import JobList from "../components/JobList";
import History from "./History";
import Settings from "./Settings";
import "./MainWindow.css";

const NAV: { route: Route; label: string; icon: ReactNode }[] = [
  { route: "home", label: "nav.home", icon: <Home24Regular /> },
  { route: "history", label: "nav.history", icon: <History24Regular /> },
  { route: "settings", label: "nav.settings", icon: <Settings24Regular /> },
];

export default function MainWindow() {
  const { route, setRoute, triggerPaused, setTriggerPaused, setDragging } = useAppStore();
  const notice = useAppStore((s) => s.notice);
  useJobSync();
  useSettingsSync();
  const settings = useAppStore((s) => s.settings);
  // Ganti bahasa → render ulang seluruh isi jendela agar semua teks t() ikut berganti.
  const lang = useLang();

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
    // Animasi sesuai Pengaturan: penuh / dikurangi / ikuti "Efek animasi" Windows (PRD 9.4).
    <MotionConfig reducedMotion={reducedMotionMode(settings)}>
      <div className="app" key={lang}>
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
              <span>{t(item.label)}</span>
            </button>
          ))}
          {triggerPaused && (
            <div className="paused-badge" role="status">
              <PauseCircle20Regular /> {t("nav.paused")}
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

      {/* Roda muncul di halaman mana pun saat file di-drag ke jendela (PRD 7.3). */}
      <DropWheel
        onAction={(action, files, anchor) => {
          setRoute("home");
          void startAction(files, action, anchor);
        }}
        onDragState={setDragging}
      />

      <InputCard />
      <DepDialog />

      <AnimatePresence>
        {notice && (
          <motion.div
            className="notice glass"
            role="alert"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
          >
            {notice}
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}

/** Area drop cadangan (PRD 7.3) + job yang sedang/baru selesai. */
function Home() {
  const dragging = useAppStore((s) => s.dragging);

  return (
    <>
      <header className="page-header">
        <h2>{t("nav.home")}</h2>
        <p>{t("home.subtitle")}</p>
      </header>

      <div className="glass dropzone" data-hover={dragging}>
        <ArrowDownload48Regular className="dropzone-icon" />
        <h3>{dragging ? t("home.drop_active") : t("home.drop_idle")}</h3>
        <p>{t("home.drop_hint")}</p>
      </div>

      <JobList />
    </>
  );
}
