import { useEffect, useState } from "react";
import type { CoalescedToast, NotificationConfig } from "../types";

interface CoalescedToastViewProps {
  toast: (CoalescedToast & { updatedAt: number }) | null;
  config: NotificationConfig;
  onNavigate: (page: string) => void;
  onExpire: () => void;
}

export function CoalescedToastView({
  toast,
  config,
  onNavigate,
  onExpire,
}: CoalescedToastViewProps) {
  const [remainingPct, setRemainingPct] = useState(100);

  useEffect(() => {
    if (!toast) return;
    const totalMs = Math.max(1500, config.duration_secs * 1000);
    setRemainingPct(100);
    const start = performance.now();
    const tick = window.setInterval(() => {
      const elapsed = performance.now() - start;
      const pct = Math.max(0, 100 - (elapsed / totalMs) * 100);
      setRemainingPct(pct);
      if (elapsed >= totalMs) {
        window.clearInterval(tick);
        onExpire();
      }
    }, 50);
    return () => window.clearInterval(tick);
  }, [toast?.updatedAt, toast?.key, config.duration_secs, onExpire]);

  if (!toast || !config.enabled) return null;

  return (
    <div className={`toast-container ${config.location}`}>
      <div
        className="coalesced-toast"
        onClick={() => {
          onNavigate(toast.target_page);
          onExpire();
        }}
        title="Click to jump to this page"
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: "var(--text-primary)" }}>{toast.title}</span>
          <span style={{ fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--accent)" }}>
            {toast.category}
          </span>
        </div>
        {toast.detail && (
          <div style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>{toast.detail}</div>
        )}
        {config.show_progress && toast.progress_pct != null && (
          <div className="toast-bar-track">
            <div className="toast-bar-fill" style={{ width: `${Math.max(0, Math.min(100, toast.progress_pct))}%` }} />
          </div>
        )}
        {config.show_progress && (
          <div style={{ height: 2, borderRadius: 2, background: "var(--border-subtle)", overflow: "hidden" }}>
            <div
              style={{
                height: "100%",
                width: `${remainingPct}%`,
                background: "var(--accent)",
                opacity: 0.7,
                transition: "width 0.05s linear",
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
