import React from "react";
import ReactDOM from "react-dom/client";
import Overlay from "./windows/Overlay";
import "./styles/tokens.css";
import "./styles/global.css";

// Overlay transparan: kaca tidak bisa mem-blur Explorer di belakangnya, pakai permukaan solid.
document.documentElement.dataset.surface = "solid";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <Overlay />
  </React.StrictMode>,
);
