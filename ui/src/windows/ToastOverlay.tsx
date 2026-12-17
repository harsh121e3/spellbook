import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { applyThemeToDocument } from "../themes";
import type { CoalescedToast, NotificationConfig } from "../types";

export function ToastOverlay() {
  const [notifCfg, setNotifCfg] = useState<NotificationConfig>({
    enabled: true,
    location: "bottom-right",
    duration_secs: 3,
    show_progress: true,
    suppress_fullscreen: true,
    category_power: true,
    category_display: true,
    category_light: true,
    category_devices: true,
  });
  const [toast, setToast] = useState<(CoalescedToast & { updatedAt: number }) | null>(null);
  const [remainingPct, setRemainingPct] = useState(100);

  useEffect(() => {
    document.documentElement.classList.add("hud-root");
    let active = true;
    Promise.all([api.getConfig(), api.getCapabilities(), api.getLatestToast()]).then(([c, cap, latest]) => {
      if (!active) return;
      setNotifCfg(c.notifications);
      applyThemeToDocument(c.theme, c.custom_accent_hex, cap.windows_accent_hex, undefined, c.custom_themes);
      if (latest) {
        setToast({ ...latest, updatedAt: Date.now() });
      }
    });

    const unsubCfg = api.subscribeConfig((c) => {
      if (!active) return;
      setNotifCfg(c.notifications);
      applyThemeToDocument(c.theme, c.custom_accent_hex, undefined, undefined, c.custom_themes);
    });

    const unsubToast = api.subscribeToast((incoming) => {
      if (!active) return;
      setToast({ ...incoming, updatedAt: Date.now() });
    });

    return () => {
      active = false;
      unsubCfg();
      unsubToast();
    };
  }, []);

  const dismiss = useCallback(() => {
    setToast(null);
    void api.hideToastWindow();
  }, []);

  useEffect(() => {
    if (!toast) return;
    const totalMs = Math.max(1500, notifCfg.duration_secs * 1000);
    setRemainingPct(100);
    const start = performance.now();
    const tick = window.setInterval(() => {
      const elapsed = performance.now() - start;
      const pct = Math.max(0, 100 - (elapsed / totalMs) * 100);
      setRemainingPct(pct);
      if (elapsed >= totalMs) {
        window.clearInterval(tick);
        dismiss();
      }
    }, 45);
    return () => window.clearInterval(tick);
  }, [toast?.updatedAt, toast?.key, notifCfg.duration_secs, dismiss]);

  if (!toast) return null;

  return (
    <div
      style={{
        width: "100vw",
        height: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 8,
        background: "transparent",
      }}
    >
      <div
        className="coalesced-toast"
        style={{ width: "100%" }}
        onClick={() => {
          void api.navigateMainPage(toast.target_page);
          dismiss();
        }}
        title="Click to jump to this setting in Spellbook"
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <span style={{ fontSize: 13.5, fontWeight: 700, color: "var(--text-primary)" }}>{toast.title}</span>
          <span
            style={{
              fontSize: 10,
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.09em",
              color: "var(--accent)",
              padding: "2px 6px",
              borderRadius: 999,
              background: "color-mix(in srgb, var(--accent) 18%, transparent)",
            }}
          >
            {toast.category}
          </span>
        </div>

        {toast.detail && (
          <div style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>{toast.detail}</div>
        )}

        {notifCfg.show_progress && toast.progress_pct != null && (
          <div className="toast-bar-track">
            <div
              className="toast-bar-fill"
              style={{ width: `${Math.max(0, Math.min(100, toast.progress_pct))}%` }}
            />
          </div>
        )}

        {notifCfg.show_progress && (
          <div style={{ height: 2.5, borderRadius: 2, background: "var(--border-subtle)", overflow: "hidden" }}>
            <div
              style={{
                height: "100%",
                width: `${remainingPct}%`,
                background: "var(--accent)",
                opacity: 0.78,
                transition: "width 0.05s linear",
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
