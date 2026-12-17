import { useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { api } from "../api";
import { applyThemeToDocument } from "../themes";
import type { HardwareCapabilities, SpellbookConfig, TelemetrySnapshot } from "../types";

export function FloatingHudStrip() {
  const [config, setConfig] = useState<SpellbookConfig | null>(null);
  const [caps, setCaps] = useState<HardwareCapabilities | null>(null);
  const [tel, setTel] = useState<TelemetrySnapshot | null>(null);
  const dragStarted = useRef(false);
  const winAccentRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    document.documentElement.classList.add("hud-root");
    let active = true;
    Promise.all([api.getConfig(), api.getCapabilities(), api.getTelemetry()]).then(([c, cap, t]) => {
      if (!active) return;
      winAccentRef.current = cap.windows_accent_hex;
      setConfig(c);
      setCaps(cap);
      setTel(t);
      applyThemeToDocument(c.theme, c.custom_accent_hex, cap.windows_accent_hex, undefined, c.custom_themes);
    });
    const unsubTel = api.subscribeTelemetry((s) => active && setTel(s));
    const unsubCfg = api.subscribeConfig((c) => {
      if (!active) return;
      setConfig(c);
      applyThemeToDocument(c.theme, c.custom_accent_hex, winAccentRef.current, undefined, c.custom_themes);
    });
    return () => {
      active = false;
      unsubTel();
      unsubCfg();
    };
  }, []);

  useEffect(() => {
    if (!config?.hud.move_mode) return;
    let active = true;
    let timer: number | undefined;
    let unlisten: (() => void) | undefined;
    if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
      void getCurrentWindow().onMoved(() => {
          if (!active) return;
          if (!dragStarted.current) return;
          window.clearTimeout(timer);
          timer = window.setTimeout(() => {
            dragStarted.current = false;
            void api.finishHudMove();
          }, 550);
        }).then((fn) => {
        if (active) unlisten = fn;
        else fn();
      });
    }
    return () => {
      active = false;
      dragStarted.current = false;
      window.clearTimeout(timer);
      unlisten?.();
    };
  }, [config?.hud.move_mode]);

  if (!config || !tel || !config.hud.enabled || (config.hud.game_only && !tel.is_fullscreen_active)) {
    return null;
  }

  const hud = config.hud;
  const ramUsed = tel.ram_used_mb / 1024;
  const ramTotal = Math.max(0.1, tel.ram_total_mb / 1024);
  const ramPct = Math.min(100, Math.max(0, (ramUsed / ramTotal) * 100));
  const ringR = 38;
  const ringC = 2 * Math.PI * ringR;
  const ringOff = ringC - (ringC * ramPct) / 100;

  const fpsVal = tel.fps ?? 0;
  const maxDialFps = Math.max(60, caps?.display.current_hz ?? 144, fpsVal);
  const fpsPct = Math.min(100, (fpsVal / maxDialFps) * 100);
  const dialR = 28;
  const dialC = 2 * Math.PI * dialR;
  const dialArc = dialC * 0.72;
  const dialOff = dialArc - (dialArc * fpsPct) / 100;

  const fpsSeries = tel.fps_history?.length >= 2 ? tel.fps_history.slice(-16) : [fpsVal, fpsVal];
  const sparkPeak = Math.max(60, ...fpsSeries);
  const sparkPts = fpsSeries
    .map((f, i, arr) => {
      const x = (i / Math.max(1, arr.length - 1)) * 68;
      const y = 16 - (Math.min(sparkPeak, Math.max(0, f)) / sparkPeak) * 14;
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <div
      onMouseDown={(event) => {
        if (!hud.move_mode || event.button !== 0) return;
        dragStarted.current = true;
        void getCurrentWindow().startDragging();
      }}
      style={{
        width: "100vw",
        height: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 8,
        background: "transparent",
        cursor: hud.move_mode ? "move" : "default",
      }}
    >
      <div
        style={{
          width: 540,
          height: 116,
          flexShrink: 0,
          transform: `scale(${hud.scale_percent / 100})`,
          transformOrigin: "center",
          background: `linear-gradient(120deg, color-mix(in srgb, var(--bg-bar) ${hud.opacity_percent}%, transparent), color-mix(in srgb, var(--bg-card) ${hud.opacity_percent}%, transparent), color-mix(in srgb, var(--bg-bar) ${hud.opacity_percent}%, transparent))`,
          border: hud.move_mode ? "2px dashed var(--accent)" : "1.5px solid var(--border-strong)",
          borderRadius: config.theme === "cyberpunk" ? 10 : 20,
          boxShadow: "var(--accent-glow), 0 6px 18px rgba(0, 0, 0, 0.58)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "8px 14px",
          gap: 12,
          position: "relative",
          overflow: "hidden",
        }}
      >
        {hud.move_mode && <div style={{ position: "absolute", top: 5, right: 14, fontSize: 9, fontWeight: 800, letterSpacing: ".12em", color: "var(--accent)", zIndex: 2 }}>DRAG TO MOVE</div>}
        {/* Top subtle accent light beam */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: "12%",
            right: "12%",
            height: 2,
            background: "linear-gradient(90deg, transparent, var(--accent), var(--accent-2), transparent)",
            opacity: 0.75,
          }}
        />
        {hud.move_mode && (
          <div
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => void api.finishHudMove()}
            style={{
              position: "absolute",
              top: 4,
              right: 8,
              zIndex: 5,
              fontSize: 9.5,
              fontWeight: 700,
              letterSpacing: "0.08em",
              padding: "2px 7px",
              borderRadius: 999,
              background: "var(--accent)",
              color: "#0A0C12",
              cursor: "pointer",
            }}
            title="Click to lock HUD position immediately"
          >
            DRAG TO MOVE · LOCK
          </div>
        )}

        {/* LEFT: FPS Speedometer Dial + Value + Mini Sparkline */}
        {hud.show_fps && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            <svg width="68" height="68" viewBox="0 0 74 74">
              <circle
                cx="37"
                cy="37"
                r={dialR}
                fill="none"
                stroke="var(--border-subtle)"
                strokeWidth="5"
                strokeDasharray={`${dialArc} ${dialC}`}
                strokeLinecap="round"
                transform="rotate(140 37 37)"
              />
              <circle
                cx="37"
                cy="37"
                r={dialR}
                fill="none"
                stroke="var(--accent-2)"
                strokeWidth="5"
                strokeDasharray={`${dialArc} ${dialC}`}
                strokeDashoffset={dialOff}
                strokeLinecap="round"
                transform="rotate(140 37 37)"
              />
              <line
                x1="37"
                y1="37"
                x2={37 + Math.cos(((140 + (fpsPct / 100) * 260) * Math.PI) / 180) * 20}
                y2={37 + Math.sin(((140 + (fpsPct / 100) * 260) * Math.PI) / 180) * 20}
                stroke="var(--text-primary)"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              <circle cx="37" cy="37" r="3.5" fill="var(--accent)" />
            </svg>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
              <div
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: 24,
                  fontWeight: 800,
                  lineHeight: 1,
                  color: "var(--text-primary)",
                }}
              >
                {tel.fps != null ? tel.fps : "—"}
              </div>
              <div style={{ fontSize: 9.5, letterSpacing: "0.14em", color: "var(--text-muted)", fontWeight: 700 }}>
                FPS
              </div>
              {sparkPts && (
                <svg width="70" height="18" viewBox="0 0 70 18" style={{ marginTop: 2 }}>
                  <path d={sparkPts} fill="none" stroke="var(--accent-2)" strokeWidth="1.4" />
                </svg>
              )}
            </div>
          </div>
        )}

        {/* MIDDLE: GPU & CPU Rows + Mode/Battery Status */}
        {(hud.show_temps || hud.show_fans) && (
          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              gap: 6,
              borderLeft: hud.show_fps ? "1px solid var(--border-subtle)" : "none",
              paddingLeft: hud.show_fps ? 12 : 0,
            }}
          >
            {/* GPU Row */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontSize: 11.5, fontWeight: 800, color: "var(--accent-2)", width: 32 }}>GPU</span>
              {hud.show_temps && (
                <span style={{ fontSize: 13.5, fontWeight: 700, minWidth: 44 }}>
                  {tel.gpu_temp_c != null ? `${Math.round(tel.gpu_temp_c)}°C` : tel.gpu_mode.toUpperCase()}
                </span>
              )}
              <div style={{ flex: 1, maxWidth: 68, height: 4, borderRadius: 4, background: "var(--bg-sunken)", overflow: "hidden" }}>
                <div
                  style={{
                    height: "100%",
                    width: `${Math.min(100, tel.gpu_usage_pct ?? (tel.gpu_mode === "eco" ? 0 : 25))}%`,
                    background: "var(--accent-2)",
                  }}
                />
              </div>
              {hud.show_fans && (
                <span style={{ fontSize: 11, color: "var(--text-secondary)", minWidth: 62, textAlign: "right" }}>
                  {(tel.gpu_fan_rpm ?? 0).toLocaleString()} RPM
                </span>
              )}
            </div>

            <div style={{ height: 1, background: "var(--border-subtle)" }} />

            {/* CPU Row */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontSize: 11.5, fontWeight: 800, color: "var(--accent)", width: 32 }}>CPU</span>
              {hud.show_temps && (
                <span style={{ fontSize: 13.5, fontWeight: 700, minWidth: 44 }}>
                  {tel.cpu_temp_c != null ? `${Math.round(tel.cpu_temp_c)}°C` : `${Math.round(tel.cpu_usage_pct)}%`}
                </span>
              )}
              <div style={{ flex: 1, maxWidth: 68, height: 4, borderRadius: 4, background: "var(--bg-sunken)", overflow: "hidden" }}>
                <div
                  style={{
                    height: "100%",
                    width: `${Math.min(100, tel.cpu_usage_pct)}%`,
                    background: "var(--accent)",
                  }}
                />
              </div>
              {hud.show_fans && (
                <span style={{ fontSize: 11, color: "var(--text-secondary)", minWidth: 62, textAlign: "right" }}>
                  {(tel.cpu_fan_rpm ?? 0).toLocaleString()} RPM
                </span>
              )}
            </div>

            {(hud.show_mode || hud.show_battery) && (
              <div style={{ display: "flex", gap: 8, fontSize: 9.5, color: "var(--text-muted)", letterSpacing: "0.08em", textTransform: "uppercase" }}>
                {hud.show_mode && <span>MODE: {tel.performance_mode}</span>}
                {hud.show_battery && tel.battery_percent != null && <span>BAT: {tel.battery_percent}%</span>}
              </div>
            )}
          </div>
        )}

        {/* RIGHT: Circular Tick-Marked RAM Ring */}
        {hud.show_ram_ring && (
          <div style={{ position: "relative", width: 92, height: 92, flexShrink: 0, display: "grid", placeItems: "center" }}>
            <svg width="92" height="92" viewBox="0 0 92 92">
              <circle cx="46" cy="46" r="43" fill="var(--bg-sunken)" stroke="var(--border-subtle)" strokeWidth="1" />
              <circle cx="46" cy="46" r={ringR} fill="none" stroke="var(--border-subtle)" strokeWidth="4.5" />
              <circle
                cx="46"
                cy="46"
                r={ringR}
                fill="none"
                stroke="var(--accent-2)"
                strokeWidth="4.5"
                strokeDasharray={ringC}
                strokeDashoffset={ringOff}
                strokeLinecap="round"
                transform="rotate(-90 46 46)"
              />
            </svg>
            <div style={{ position: "absolute", textAlign: "center", lineHeight: 1.15 }}>
              <div style={{ fontSize: 8.5, letterSpacing: "0.12em", color: "var(--text-muted)", fontWeight: 700 }}>RAM</div>
              <div style={{ fontSize: 15, fontWeight: 800, color: "var(--text-primary)" }}>{ramUsed.toFixed(1)}G</div>
              <div style={{ fontSize: 9, color: "var(--text-secondary)" }}>/ {ramTotal.toFixed(1)}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
