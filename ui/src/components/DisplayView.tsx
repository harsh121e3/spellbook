import {
  Cpu,
  Crosshair,
  Eye,
  Film,
  Flame,
  Gauge,
  Layers,
  Leaf,
  Monitor,
  Mountain,
  Palette,
  Plus,
  RefreshCw,
  Shield,
  Sliders,
  Sparkles,
  Sun,
  X,
  Zap,
} from "lucide-react";
import { api } from "../api";
import type {
  GpuLockingApp,
  GpuMode,
  HardwareCapabilities,
  ScreenCorner,
  SpellbookConfig,
  TelemetrySnapshot,
  VisualMode,
} from "../types";

const VISUAL_MODES: {
  id: VisualMode;
  label: string;
  mood: string;
  swatch: string;
  icon: typeof Palette;
}[] = [
  {
    id: "default",
    label: "Default",
    mood: "Balanced sRGB",
    swatch: "linear-gradient(90deg, #64748B, #94A3B8, #E2E8F0)",
    icon: Sliders,
  },
  {
    id: "vivid",
    label: "Vivid",
    mood: "Rich & Punchy",
    swatch: "linear-gradient(90deg, #FF3B7F, #A855F7, #06B6D4)",
    icon: Sparkles,
  },
  {
    id: "fps",
    label: "FPS",
    mood: "Shadow Boost",
    swatch: "linear-gradient(90deg, #F59E0B, #FACC15, #38BDF8)",
    icon: Crosshair,
  },
  {
    id: "cinema",
    label: "Cinema",
    mood: "Deep Contrast",
    swatch: "linear-gradient(90deg, #0F172A, #D97706, #0EA5E9)",
    icon: Film,
  },
  {
    id: "racing",
    label: "Racing",
    mood: "Crisp Motion",
    swatch: "linear-gradient(90deg, #EF4444, #F97316, #F8FAFC)",
    icon: Gauge,
  },
  {
    id: "scenery",
    label: "Scenery",
    mood: "Lush & Bright",
    swatch: "linear-gradient(90deg, #10B981, #38BDF8, #A7F3D0)",
    icon: Mountain,
  },
  {
    id: "rts",
    label: "RTS / RPG",
    mood: "Sharp Detail",
    swatch: "linear-gradient(90deg, #8B5CF6, #EC4899, #F59E0B)",
    icon: Shield,
  },
  {
    id: "eyecare",
    label: "Eyecare",
    mood: "Warm Low-Blue",
    swatch: "linear-gradient(90deg, #D97706, #FBBF24, #FEF3C7)",
    icon: Eye,
  },
  {
    id: "disabled",
    label: "Disabled",
    mood: "Native ICC",
    swatch: "linear-gradient(90deg, #334155, #475569, #334155)",
    icon: Monitor,
  },
];

const TEMP_STEPS = [
  { val: 5, label: "Warmest", dot: "#FF8C42" },
  { val: 28, label: "Warm", dot: "#FFB973" },
  { val: 50, label: "Neutral", dot: "#F8FAFC" },
  { val: 75, label: "Cool", dot: "#93C5FD" },
  { val: 95, label: "Coldest", dot: "#38BDF8" },
] as const;

function colorTempLabel(temp: number): string {
  if (temp <= 15) return "Warmest";
  if (temp <= 38) return "Warm";
  if (temp <= 62) return "Neutral";
  if (temp <= 84) return "Cool";
  return "Coldest";
}

function kelvinApprox(temp: number): string {
  const k = Math.round(4500 + (temp / 100) * 4000);
  return `${k}K`;
}

interface DisplayViewProps {
  config: SpellbookConfig;
  caps: HardwareCapabilities;
  tel: TelemetrySnapshot;
  minHz: number;
  gpuBusy: boolean;
  gpuAppsBusy: boolean;
  gpuLockingApps: GpuLockingApp[];
  gpuStatusMsg: { text: string; tone: "ok" | "warn" } | null;
  showGpuHelper: boolean;
  muxRebootPending: boolean;
  visualErr: string | null;
  hudExcludeDraft: string;
  onSetConfig: (cfg: SpellbookConfig) => void;
  onSetGpuBusy: (v: boolean) => void;
  onSetGpuStatusMsg: (m: { text: string; tone: "ok" | "warn" } | null) => void;
  onSetShowGpuHelper: (v: boolean) => void;
  onSetVisualErr: (err: string | null) => void;
  onSetHudExcludeDraft: (v: string) => void;
  onSetRebootModal: (m: { message: string } | null) => void;
  onRequestGpuMode: (mode: GpuMode) => void;
  onRefreshGpuLockingApps: () => Promise<void>;
  onRefreshRate: (hz: number) => Promise<void>;
  onScreenBrightness: (pct: number) => void;
}

/**
 * Balanced, visual 2x2 Display, GPU & Floating HUD studio:
 * - Row 1: GPU Mode (icon cards + zero-wake on-demand scan) & Laptop Screen (visual Hz/OD + luminous brightness)
 * - Row 2: ASUS GameVisual & Kelvin Colour Balance (curated 3x3 tone swatches + warm-cool spectrum bar)
 *          & Floating FPS HUD (interactive clickable corner monitor preview with live themed HUD strip)
 */
export function DisplayView({
  config,
  caps,
  tel,
  minHz,
  gpuBusy,
  gpuAppsBusy,
  gpuLockingApps,
  gpuStatusMsg,
  showGpuHelper,
  muxRebootPending,
  visualErr,
  hudExcludeDraft,
  onSetConfig,
  onSetGpuBusy,
  onSetGpuStatusMsg,
  onSetShowGpuHelper,
  onSetVisualErr,
  onSetHudExcludeDraft,
  onSetRebootModal,
  onRequestGpuMode,
  onRefreshGpuLockingApps,
  onRefreshRate,
  onScreenBrightness,
}: DisplayViewProps) {
  const isEcoActive =
    tel.hw_gpu_eco === true ||
    config.gpu_mode === "eco" ||
    (config.gpu_mode === "optimized" &&
      (tel.power_source === "battery" || (Boolean(config.optimized_usbc) && tel.power_source === "usbc")));

  const hwBadge = muxRebootPending
    ? "Restart Pending for MUX"
    : tel.hw_gpu_mux_ultimate === true
      ? "Direct MUX (dGPU)"
      : tel.hw_gpu_eco === true
        ? "Eco Active (dGPU Off)"
        : "Hybrid Ready";

  const addExcludedApp = async () => {
    const raw = hudExcludeDraft.trim();
    if (!raw) return;
    const norm = raw.toLowerCase().endsWith(".exe") ? raw : `${raw}.exe`;
    const cur = config.hud.exclude_apps ?? [];
    if (!cur.some((x) => x.toLowerCase() === norm.toLowerCase())) {
      onSetConfig(await api.setHudConfig({ ...config.hud, exclude_apps: [...cur, norm] }));
    }
    onSetHudExcludeDraft("");
  };

  const tempDisabled = config.visual_mode === "disabled" || config.visual_mode === "eyecare";
  const ramPct = tel.ram_total_mb > 0 ? Math.round((tel.ram_used_mb / tel.ram_total_mb) * 100) : 48;

  const hudPreviewPosStyle = (): React.CSSProperties => {
    switch (config.hud.corner) {
      case "top-left":
        return { top: 10, left: 10 };
      case "bottom-left":
        return { bottom: 10, left: 10 };
      case "bottom-right":
        return { bottom: 10, right: 10 };
      default:
        return { top: 10, right: 10 };
    }
  };

  const previewScale = Math.max(0.76, Math.min(1.12, 0.72 + ((config.hud.scale_percent - 60) / 80) * 0.36));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Display &amp; GPU</h1>
          <div className="page-subtitle">
            {caps.display.width}×{caps.display.height} @ {caps.display.current_hz} Hz · GPU routing, panel colour profiles &amp; live FPS overlay.
          </div>
        </div>
        <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
          <span className="status-pill accent">{hwBadge}</span>
          <span className="status-pill">
            {caps.display.current_hz} Hz{config.screen_overdrive ? " · 3ms OD" : ""}
          </span>
          {caps.supports_visual && (
            <span className="status-pill">
              Visual: {VISUAL_MODES.find((m) => m.id === config.visual_mode)?.label ?? config.visual_mode}
            </span>
          )}
        </div>
      </div>

      {/* ROW 1: GPU MODE + LAPTOP SCREEN (BALANCED HEIGHTS) */}
      <div className="grid-2" style={{ marginBottom: 0, alignItems: "stretch" }}>
        {/* CARD 1: GPU MODE */}
        <div className="card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 10 }}>
          <div>
            <div className="card-title" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                <Cpu size={15} style={{ color: "var(--accent)" }} /> GPU Mode
              </span>
              {caps.is_nvidia_gpu !== false && (
                <div style={{ display: "inline-flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                  {!isEcoActive && (
                    <button
                      type="button"
                      className="seg-btn"
                      style={{ padding: "3px 9px", fontSize: 10.5 }}
                      disabled={gpuAppsBusy || gpuBusy}
                      title="Scan only on demand — never wakes a sleeping dGPU automatically"
                      onClick={() => {
                        onSetShowGpuHelper(true);
                        void onRefreshGpuLockingApps();
                      }}
                    >
                      <RefreshCw size={10} style={{ verticalAlign: "middle", marginRight: 4 }} />
                      {gpuAppsBusy ? "Scanning…" : "Check Apps"}
                    </button>
                  )}
                  <button
                    type="button"
                    className="seg-btn"
                    style={{ padding: "3px 9px", fontSize: 10.5 }}
                    disabled={gpuBusy}
                    title="Re-scan PCIe, restart NVIDIA driver & refresh Optimus if dGPU ever stalls after Eco or sleep"
                    onClick={async () => {
                      onSetGpuBusy(true);
                      onSetGpuStatusMsg({ text: "Recovering dGPU & refreshing NVIDIA services…", tone: "ok" });
                      try {
                        const res = await api.recoverDgpu();
                        onSetConfig(res.config);
                        onSetGpuStatusMsg({ text: res.message, tone: res.requires_reboot ? "warn" : "ok" });
                      } catch (err) {
                        onSetGpuStatusMsg({ text: String(err), tone: "warn" });
                      } finally {
                        onSetGpuBusy(false);
                      }
                    }}
                  >
                    <Zap size={10} style={{ verticalAlign: "middle", marginRight: 3 }} />
                    Recover dGPU
                  </button>
                </div>
              )}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 9 }}>
              {(
                [
                  {
                    id: "eco",
                    title: "Eco",
                    badge: "0W dGPU",
                    icon: Leaf,
                    desc: caps.supports_gpu_eco
                      ? "Powers dGPU off completely for max battery."
                      : "Not supported by BIOS.",
                    unsupported: !caps.supports_gpu_eco,
                  },
                  {
                    id: "standard",
                    title: "Standard",
                    badge: "Hybrid",
                    icon: Layers,
                    desc: "Wakes dGPU for games, sleeps cleanly on desktop.",
                    unsupported: false,
                  },
                  {
                    id: "optimized",
                    title: "Optimized",
                    badge: "Auto",
                    icon: Sparkles,
                    desc: caps.supports_gpu_eco
                      ? "Standard on AC charger, auto Eco on battery."
                      : "Requires BIOS Eco support.",
                    unsupported: !caps.supports_gpu_eco,
                  },
                  {
                    id: "ultimate",
                    title: "Ultimate",
                    badge: "MUX",
                    icon: Zap,
                    desc: caps.supports_gpu_mux
                      ? "Direct dGPU to screen (restart required)."
                      : "No hardware MUX on this model.",
                    unsupported: !caps.supports_gpu_mux,
                  },
                ] as {
                  id: GpuMode;
                  title: string;
                  badge: string;
                  icon: typeof Leaf;
                  desc: string;
                  unsupported: boolean;
                }[]
              ).map((g) => {
                const Icon = g.icon;
                const active = config.gpu_mode === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    disabled={gpuBusy || g.unsupported}
                    className={`disp-gpu-card ${active ? "active" : ""}`}
                    style={{
                      opacity: g.unsupported ? 0.4 : 1,
                      cursor: g.unsupported ? "not-allowed" : "pointer",
                    }}
                    onClick={() => onRequestGpuMode(g.id)}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontWeight: 800, fontSize: 13 }}>
                        <span className={`disp-gpu-icon ${active ? "active" : ""}`}>
                          <Icon size={13} />
                        </span>
                        {g.title}
                      </span>
                      <span className="disp-mini-pill">{g.badge}</span>
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-muted)", lineHeight: 1.38, marginTop: 6 }}>
                      {g.desc}
                    </div>
                  </button>
                );
              })}
            </div>

            {caps.supports_gpu_eco && (
              <div
                className="setting-row"
                style={{
                  borderBottom: "none",
                  paddingTop: 10,
                  paddingBottom: 0,
                  marginTop: 4,
                }}
              >
                <div>
                  <div className="setting-label" style={{ fontSize: 12 }}>
                    Optimized: Keep Eco on USB-C Charger
                  </div>
                  <div className="setting-desc">
                    Avoids waking the dGPU on lower-wattage USB-C PD chargers
                  </div>
                </div>
                <button
                  type="button"
                  className={`toggle ${config.optimized_usbc ? "on" : ""}`}
                  disabled={gpuBusy}
                  onClick={async () => {
                    try {
                      onSetConfig(
                        await api.setGhelperExtras({ optimizedUsbc: !config.optimized_usbc }),
                      );
                    } catch (err) {
                      onSetGpuStatusMsg({ text: String(err), tone: "warn" });
                    }
                  }}
                />
              </div>
            )}
          </div>

          {gpuStatusMsg && (
            <div
              style={{
                padding: "8px 11px",
                borderRadius: 10,
                fontSize: 11.5,
                color: gpuStatusMsg.tone === "warn" ? "#FBBF24" : "var(--accent)",
                background: "var(--bg-sunken)",
                border: "1px solid var(--border-subtle)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <span>{gpuStatusMsg.text}</span>
              {muxRebootPending && (
                <button
                  type="button"
                  className="seg-btn active"
                  style={{ padding: "4px 10px", fontSize: 11, flexShrink: 0 }}
                  onClick={() => onSetRebootModal({ message: gpuStatusMsg.text })}
                >
                  Restart Now
                </button>
              )}
            </div>
          )}

          {showGpuHelper && !isEcoActive && (
            <div
              style={{
                padding: "9px 11px",
                borderRadius: 10,
                background: "var(--bg-sunken)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-secondary)" }}>
                  Apps Using dGPU ({gpuLockingApps.length})
                </span>
                <div style={{ display: "flex", gap: 6 }}>
                  {caps.supports_gpu_eco && gpuLockingApps.some((a) => a.can_terminate) && (
                    <button
                      type="button"
                      className="seg-btn active"
                      style={{ padding: "3px 9px", fontSize: 10.5 }}
                      disabled={gpuBusy || gpuAppsBusy}
                      onClick={async () => {
                        onSetGpuBusy(true);
                        onSetGpuStatusMsg({ text: "Closing user apps holding dGPU & switching to Eco…", tone: "ok" });
                        try {
                          const res = await api.closeGpuAppsAndEco();
                          onSetConfig(res.config);
                          onSetGpuStatusMsg({ text: res.message, tone: res.confirmed_eco ? "ok" : "warn" });
                          if (res.confirmed_eco) onSetShowGpuHelper(false);
                        } finally {
                          onSetGpuBusy(false);
                        }
                      }}
                    >
                      Close Apps &amp; Switch Eco
                    </button>
                  )}
                  <button
                    type="button"
                    className="seg-btn"
                    style={{ padding: "3px 7px", fontSize: 10.5 }}
                    onClick={() => onSetShowGpuHelper(false)}
                  >
                    <X size={11} />
                  </button>
                </div>
              </div>
              {gpuLockingApps.length === 0 ? (
                <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 5 }}>
                  No user apps holding the dGPU awake — Eco can switch cleanly.
                </div>
              ) : (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 7 }}>
                  {gpuLockingApps.map((app) => (
                    <span key={`${app.pid}-${app.name}`} className="status-pill" style={{ fontSize: 10.5, gap: 6, padding: "3px 8px" }}>
                      <span>{app.name}{app.vram_mb > 0 ? ` · ${app.vram_mb} MB` : ""}</span>
                      {app.can_terminate ? (
                        <button
                          type="button"
                          title={`Close ${app.name}`}
                          style={{ border: "none", background: "transparent", color: "#FF7D75", cursor: "pointer", padding: 0, display: "inline-flex" }}
                          onClick={async () => {
                            try {
                              const msg = await api.closeGpuLockingApp(app.pid);
                              onSetGpuStatusMsg({ text: msg, tone: "ok" });
                              await onRefreshGpuLockingApps();
                            } catch (err) {
                              onSetGpuStatusMsg({ text: String(err), tone: "warn" });
                            }
                          }}
                        >
                          <X size={11} />
                        </button>
                      ) : (
                        <span style={{ opacity: 0.55, fontSize: 9.5 }}>sys</span>
                      )}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* CARD 2: LAPTOP SCREEN */}
        <div className="card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 12 }}>
          <div>
            <div className="card-title" style={{ justifyContent: "space-between" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                <Monitor size={15} style={{ color: "var(--accent)" }} /> Laptop Screen
              </span>
              <span className="status-pill" style={{ fontSize: 10.5 }}>
                {caps.display.width}×{caps.display.height}
              </span>
            </div>

            {/* Visual Refresh Rate & Panel Overdrive Tiles */}
            <div className="disp-hz-row">
              {caps.display.available_hz.map((hz) => {
                const active = caps.display.current_hz === hz;
                return (
                  <button
                    key={hz}
                    type="button"
                    className={`disp-hz-tile ${active ? "active" : ""}`}
                    onClick={() => void onRefreshRate(hz)}
                  >
                    <span className="disp-hz-num">{hz} Hz</span>
                    <span className="disp-hz-sub">{hz <= 65 ? "Battery Saver" : "Fluid Gaming"}</span>
                  </button>
                );
              })}
              {caps.supports_overdrive && (
                <button
                  type="button"
                  className={`disp-hz-tile ${config.screen_overdrive ? "active-2" : ""}`}
                  onClick={async () =>
                    onSetConfig(
                      await api.setDisplayFlags(!config.screen_overdrive, config.miniled_multizone, config.screen_auto_refresh),
                    )
                  }
                >
                  <span className="disp-hz-num">OD {config.screen_overdrive ? "On" : "Off"}</span>
                  <span className="disp-hz-sub">3 ms Response</span>
                </button>
              )}
            </div>

            {/* Luminous Brightness Rail */}
            <div className="disp-bright-box">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 7 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700 }}>
                  <Sun
                    size={14}
                    style={{
                      color: "var(--accent)",
                      filter: `drop-shadow(0 0 ${Math.round(config.screen_brightness / 12)}px var(--accent))`,
                    }}
                  />
                  Screen Brightness
                </span>
                <span style={{ fontSize: 12.5, fontWeight: 800, color: "var(--accent)", fontVariantNumeric: "tabular-nums" }}>
                  {config.screen_brightness}%
                </span>
              </div>
              <input
                type="range"
                min={5}
                max={100}
                value={config.screen_brightness}
                onChange={(e) => onScreenBrightness(Number(e.target.value))}
                style={{ width: "100%" }}
              />
            </div>
          </div>

          <div>
            <div className="setting-row" style={{ borderBottom: caps.supports_miniled ? undefined : "none", paddingBottom: caps.supports_miniled ? undefined : 0 }}>
              <div>
                <div className="setting-label">Drop to {minHz} Hz on Battery</div>
                <div className="setting-desc">Automatically lowers refresh rate when unplugged</div>
              </div>
              <button
                type="button"
                className={`toggle ${config.screen_auto_refresh ? "on" : ""}`}
                onClick={async () =>
                  onSetConfig(
                    await api.setDisplayFlags(config.screen_overdrive, config.miniled_multizone, !config.screen_auto_refresh),
                  )
                }
              />
            </div>

            {caps.supports_miniled && (
              <div className="setting-row" style={{ borderBottom: "none", paddingBottom: 0 }}>
                <div>
                  <div className="setting-label">Mini-LED Multizone</div>
                  <div className="setting-desc">Hardware local dimming zones</div>
                </div>
                <button
                  type="button"
                  className={`toggle ${config.miniled_multizone ? "on" : ""}`}
                  onClick={async () =>
                    onSetConfig(
                      await api.setDisplayFlags(config.screen_overdrive, !config.miniled_multizone, config.screen_auto_refresh),
                    )
                  }
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ROW 2: VISUAL ASUS GAMEVISUAL STUDIO + INTERACTIVE FLOATING FPS HUD STUDIO */}
      <div className="grid-2" style={{ marginBottom: 0, alignItems: "stretch" }}>
        {/* CARD 3: ASUS GAMEVISUAL & KELVIN COLOUR BALANCE */}
        {caps.supports_visual && (
          <div className="card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 14 }}>
            <div>
              <div className="card-title" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                  <Palette size={15} style={{ color: "var(--accent)" }} /> ASUS GameVisual &amp; Colour
                </span>
                <span className="status-pill accent" style={{ fontSize: 10.5 }}>
                  {VISUAL_MODES.find((m) => m.id === config.visual_mode)?.label ?? config.visual_mode}
                </span>
              </div>

              {/* 3x3 Visual Swatch Grid */}
              <div className="gv-swatch-grid">
                {VISUAL_MODES.map((m) => {
                  const Icon = m.icon;
                  const active = config.visual_mode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      className={`gv-swatch-card ${active ? "active" : ""}`}
                      onClick={async () => {
                        onSetVisualErr(null);
                        try {
                          onSetConfig(await api.setVisual(m.id, config.color_temp));
                        } catch (err) {
                          onSetVisualErr(String(err));
                        }
                      }}
                    >
                      <div className="gv-tone-bar" style={{ background: m.swatch }} />
                      <div className="gv-card-body">
                        <div style={{ display: "flex", alignItems: "center", gap: 5, fontWeight: 700, fontSize: 12 }}>
                          <Icon size={12} style={{ color: active ? "var(--accent)" : "var(--text-secondary)", flexShrink: 0 }} />
                          <span>{m.label}</span>
                        </div>
                        <div style={{ fontSize: 10, color: "var(--text-muted)", marginTop: 1 }}>{m.mood}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Real Warm-to-Cool Kelvin Spectrum Control */}
            <div className="gv-kelvin-box" style={{ opacity: tempDisabled ? 0.5 : 1 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <Flame size={13} style={{ color: "#FFB973" }} /> Colour Temperature
                </span>
                <span className="status-pill" style={{ fontSize: 10.5 }}>
                  {tempDisabled ? "Locked by Mode" : `${colorTempLabel(config.color_temp)} · ${kelvinApprox(config.color_temp)}`}
                </span>
              </div>

              <div className="gv-kelvin-track-wrap">
                <div className="gv-kelvin-spectrum" />
                <input
                  type="range"
                  className="gv-kelvin-range"
                  min={0}
                  max={100}
                  step={5}
                  disabled={tempDisabled}
                  value={config.color_temp}
                  onChange={async (e) => {
                    const t = Number(e.target.value);
                    onSetConfig({ ...config, color_temp: t });
                    onSetVisualErr(null);
                    try {
                      onSetConfig(await api.setVisual(config.visual_mode, t));
                    } catch (err) {
                      onSetVisualErr(String(err));
                    }
                  }}
                />
              </div>

              <div className="gv-kelvin-steps">
                {TEMP_STEPS.map((st) => {
                  const near = Math.abs(config.color_temp - st.val) <= 10;
                  return (
                    <button
                      key={st.label}
                      type="button"
                      disabled={tempDisabled}
                      className={`gv-step-chip ${near ? "active" : ""}`}
                      onClick={async () => {
                        onSetConfig({ ...config, color_temp: st.val });
                        onSetVisualErr(null);
                        try {
                          onSetConfig(await api.setVisual(config.visual_mode, st.val));
                        } catch (err) {
                          onSetVisualErr(String(err));
                        }
                      }}
                    >
                      <span style={{ width: 7, height: 7, borderRadius: 99, background: st.dot, display: "inline-block" }} />
                      {st.label}
                    </button>
                  );
                })}
              </div>

              {visualErr && <div style={{ marginTop: 7, fontSize: 11.5, color: "#FF7D75" }}>{visualErr}</div>}
            </div>
          </div>
        )}

        {/* CARD 4: INTERACTIVE FLOATING FPS HUD STUDIO */}
        <div className="card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 10 }}>
          <div>
            <div className="card-title" style={{ justifyContent: "space-between" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                <Layers size={15} style={{ color: "var(--accent-2)" }} /> Floating FPS HUD
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span className="status-pill" style={{ fontSize: 10.5 }}>
                  {tel.fps_source === "etw" ? "ETW Kernel FPS" : "DWM FPS"}
                </span>
                <button
                  type="button"
                  className={`seg-btn ${config.hud.move_mode ? "active" : ""}`}
                  style={{ padding: "3px 9px", fontSize: 10.5 }}
                  disabled={!config.hud.enabled}
                  onClick={async () => onSetConfig(await api.setHudConfig({ ...config.hud, move_mode: !config.hud.move_mode }))}
                >
                  {config.hud.move_mode ? "Lock HUD" : "Drag HUD"}
                </button>
              </div>
            </div>

            {/* Interactive Mini Monitor Frame — Click Any Corner to Anchor Live HUD */}
            <div className="hud-stage-monitor">
              <div className="hud-stage-grid-bg" />

              {/* 4 clickable corner anchor hotspots */}
              {(
                [
                  { id: "top-left", label: "TL", pos: { top: 6, left: 6 } },
                  { id: "top-right", label: "TR", pos: { top: 6, right: 6 } },
                  { id: "bottom-left", label: "BL", pos: { bottom: 6, left: 6 } },
                  { id: "bottom-right", label: "BR", pos: { bottom: 6, right: 6 } },
                ] as { id: ScreenCorner; label: string; pos: React.CSSProperties }[]
              ).map((c) => {
                const isActive = config.hud.corner === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    className={`hud-corner-dot ${isActive ? "active" : ""}`}
                    style={c.pos}
                    title={`Snap HUD to ${c.id}`}
                    onClick={async () => onSetConfig(await api.setHudConfig({ ...config.hud, corner: c.id }))}
                  >
                    {c.label}
                  </button>
                );
              })}

              {/* Real Live-Styled Floating HUD Strip Inside Mini Monitor */}
              <div
                className="hud-live-pill"
                style={{
                  ...hudPreviewPosStyle(),
                  opacity: config.hud.enabled ? config.hud.opacity_percent / 100 : 0.42,
                  transform: `scale(${previewScale.toFixed(2)})`,
                  transformOrigin: config.hud.corner.replace("-", " "),
                }}
              >
                {config.hud.show_fps && (
                  <span style={{ color: "var(--accent)", fontWeight: 800 }}>
                    {tel.fps != null && tel.fps > 0 ? Math.round(tel.fps) : caps.display.current_hz} FPS
                  </span>
                )}
                {config.hud.show_temps && (
                  <span>
                    CPU {tel.cpu_temp_c != null ? `${Math.round(tel.cpu_temp_c)}°C` : "54°C"}
                  </span>
                )}
                {config.hud.show_fans && <span>{(tel.cpu_fan_rpm ?? 2100).toLocaleString()} RPM</span>}
                {config.hud.show_ram_ring && <span>RAM {ramPct}%</span>}
                {config.hud.show_mode && (
                  <span style={{ color: "var(--accent-2)", fontWeight: 700 }}>{config.performance_mode.toUpperCase()}</span>
                )}
                {config.hud.show_battery && <span>{tel.battery_percent ?? 80}%</span>}
              </div>

              <div className="hud-stage-hint">
                {config.hud.enabled ? "Click any corner (TL / TR / BL / BR) to reposition live" : "Enable HUD below to activate overlay"}
              </div>
            </div>

            <div className="setting-row">
              <div>
                <div className="setting-label">Enable Floating HUD</div>
                <div className="setting-desc">Click-through transparent FPS &amp; thermal strip</div>
              </div>
              <button
                type="button"
                className={`toggle ${config.hud.enabled ? "on" : ""}`}
                onClick={async () => onSetConfig(await api.setHudConfig({ ...config.hud, enabled: !config.hud.enabled }))}
              />
            </div>

            <div className="setting-row">
              <div>
                <div className="setting-label">Show Only in Fullscreen Games</div>
                <div className="setting-desc">Auto-hides on desktop &amp; browsers</div>
              </div>
              <button
                type="button"
                className={`toggle ${config.hud.game_only ? "on" : ""}`}
                onClick={async () => onSetConfig(await api.setHudConfig({ ...config.hud, game_only: !config.hud.game_only }))}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, padding: "9px 0", borderBottom: "1px solid var(--border-subtle)" }}>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, marginBottom: 4 }}>
                  <span style={{ fontWeight: 600 }}>Size</span>
                  <span style={{ color: "var(--accent)", fontWeight: 700 }}>{config.hud.scale_percent}%</span>
                </div>
                <input
                  type="range"
                  min={60}
                  max={140}
                  step={5}
                  value={config.hud.scale_percent}
                  onChange={async (e) => onSetConfig(await api.setHudConfig({ ...config.hud, scale_percent: Number(e.target.value) }))}
                  style={{ width: "100%" }}
                />
              </div>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, marginBottom: 4 }}>
                  <span style={{ fontWeight: 600 }}>Opacity</span>
                  <span style={{ color: "var(--accent)", fontWeight: 700 }}>{config.hud.opacity_percent}%</span>
                </div>
                <input
                  type="range"
                  min={45}
                  max={100}
                  step={5}
                  value={config.hud.opacity_percent}
                  onChange={async (e) => onSetConfig(await api.setHudConfig({ ...config.hud, opacity_percent: Number(e.target.value) }))}
                  style={{ width: "100%" }}
                />
              </div>
            </div>

            <div className="setting-row" style={{ borderBottom: config.hud.game_only ? undefined : "none", paddingBottom: config.hud.game_only ? undefined : 0 }}>
              <div>
                <div className="setting-label">Visible Metrics</div>
                <div className="setting-desc">Toggle telemetry tiles on the strip</div>
              </div>
              <div className="seg-group" style={{ justifyContent: "flex-end" }}>
                {(
                  [
                    ["show_fps", "FPS"],
                    ["show_temps", "Temps"],
                    ["show_fans", "Fans"],
                    ["show_ram_ring", "RAM"],
                    ["show_mode", "Mode"],
                    ["show_battery", "Battery"],
                  ] as const
                ).map(([field, label]) => (
                  <button
                    key={field}
                    type="button"
                    className={`seg-btn ${config.hud[field] ? "active" : ""}`}
                    style={{ padding: "4px 9px", fontSize: 11 }}
                    onClick={async () => onSetConfig(await api.setHudConfig({ ...config.hud, [field]: !config.hud[field] }))}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {config.hud.game_only && (
            <div style={{ padding: "9px 11px", borderRadius: 10, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)" }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-secondary)", marginBottom: 6 }}>
                Excluded Fullscreen Apps (Browsers / Video Players)
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginBottom: 7 }}>
                {(config.hud.exclude_apps ?? []).map((exe) => (
                  <span key={exe} className="status-pill" style={{ fontSize: 10.5, gap: 5, padding: "2px 7px" }}>
                    {exe}
                    <button
                      type="button"
                      style={{ border: "none", background: "transparent", color: "#FF7D75", cursor: "pointer", padding: 0, display: "inline-flex" }}
                      onClick={async () => {
                        const next = (config.hud.exclude_apps ?? []).filter((x) => x !== exe);
                        onSetConfig(await api.setHudConfig({ ...config.hud, exclude_apps: next }));
                      }}
                    >
                      <X size={10} />
                    </button>
                  </span>
                ))}
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                <input
                  className="text-input"
                  style={{ flex: 1, fontSize: 11.5, padding: "4px 8px" }}
                  placeholder="Add .exe (e.g. potplayer.exe)"
                  value={hudExcludeDraft}
                  onChange={(e) => onSetHudExcludeDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void addExcludedApp();
                  }}
                />
                <button type="button" className="seg-btn" style={{ padding: "4px 9px", fontSize: 11 }} onClick={() => void addExcludedApp()}>
                  <Plus size={11} style={{ verticalAlign: "middle" }} /> Add
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
