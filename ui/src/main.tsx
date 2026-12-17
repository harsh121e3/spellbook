import React from "react";
import ReactDOM from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { App } from "./App";
import { FloatingHudStrip } from "./windows/FloatingHudStrip";
import { ToastOverlay } from "./windows/ToastOverlay";
import "./styles.css";

// Make Spellbook feel 100% like a native desktop utility: suppress WebView2 browser context menus
// ("Back / Refresh / Save as / Print / More tools") and ALL browser find/search/navigation shortcuts.
window.addEventListener(
  "contextmenu",
  (e) => {
    const target = e.target as HTMLElement | null;
    if (target && target.closest("input[type='text'], input:not([type]), textarea")) {
      return;
    }
    e.preventDefault();
  },
  true,
);

window.addEventListener(
  "keydown",
  (e) => {
    const k = e.key.toLowerCase();
    const ctrl = e.ctrlKey || e.metaKey;
    const isFindOrSearch = e.key === "F3" || (ctrl && (k === "f" || k === "g" || k === "k" || k === "e"));
    const isBrowserNav =
      e.key === "F5" ||
      e.key === "F7" ||
      (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) ||
      (ctrl && (k === "r" || k === "h" || k === "j" || k === "l" || k === "n" || k === "t" || k === "w"));
    const isBrowserSaveOrPrint = ctrl && (k === "p" || k === "s" || k === "u");
    const isBrowserZoom = ctrl && (k === "+" || k === "-" || k === "=" || k === "0");
    const isDevTools =
      e.key === "F12" || (ctrl && e.shiftKey && (k === "i" || k === "j" || k === "c"));

    if (isFindOrSearch || isBrowserNav || isBrowserSaveOrPrint || isBrowserZoom || isDevTools) {
      e.preventDefault();
      e.stopPropagation();
    }
  },
  true,
);

const hash = window.location.hash.toLowerCase();
const windowLabel = "__TAURI_INTERNALS__" in window ? getCurrentWindow().label : "";

function RootRouter() {
  if (windowLabel === "hud" || hash === "#hud") return <FloatingHudStrip />;
  if (windowLabel === "toast" || hash === "#toast") return <ToastOverlay />;
  return <App />;
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <RootRouter />
  </React.StrictMode>,
);
