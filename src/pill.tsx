import React from "react";
import ReactDOM from "react-dom/client";
import { MotionConfig } from "framer-motion";
import ProgressPill from "./windows/ProgressPill";
import "./styles/tokens.css";
import "./styles/global.css";

// Jendela pil transparan: hanya pil yang terlihat.
document.documentElement.style.background = "transparent";
document.body.style.background = "transparent";
document.documentElement.dataset.surface = "solid";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <MotionConfig reducedMotion="user">
      <ProgressPill />
    </MotionConfig>
  </React.StrictMode>,
);
