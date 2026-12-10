import React from "react";
import ReactDOM from "react-dom/client";
import MainWindow from "./windows/MainWindow";
import "./styles/tokens.css";
import "./styles/global.css";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <MainWindow />
  </React.StrictMode>,
);
