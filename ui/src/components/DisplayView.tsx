import { Cpu, Layers, Monitor, Plus, RefreshCw, X } from "lucide-react";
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

const VISUAL_MODES: { id: VisualMode; label: string }[] = [
  { id: "default", label: "Default" },
  { id: "racing", label: "Racing" },
  { id: "scenery", label: "Scenery" },
  { id: "rts", label: "RTS / RPG" },
  { id: "fps", label: "FPS" },
  { id: "cinema", label: "Cinema" },
  { id: "vivid", label: "Vivid" },
  { id: "eyecare", label: "Eyecare" },
  { id: "disabled", label: "Disabled" },
];

function colorTempLabel(temp: number): string {
  if (temp <= 15) return "Warmest";
  if (temp <= 38) return "Warm";
  if (temp <= 62) return "Neutral";
  if (temp <= 84) return "Cool";
  return "Coolest";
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
 * Clean, single-screen G-Helper-inspired Display, GPU Mode & Floating HUD view:
 * - Zero fake rainbow panel boxes or empty black preview boxes
 * - Never auto-pokes NVML when opened (on-demand Eco Helper scan only)
 * - Clean 2-column layout with crisp, self-explanatory hardware controls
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
    (config.gpu_mode === "optimized" && tel.power_source === "battery");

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

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Display &amp; GPU</h1>
          <div className="page-subtitle">
            {caps.display.width}×{caps.display.height} @ {caps.display.current_hz} Hz · Clean G-Helper GPU switching, panel refresh &amp; FPS overlay.
          </div>
        </div>
        <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
          <span className="status-pill accent">{hwBadge}</span>
          <span className="status-pill">
            {caps.display.current_hz} Hz{config.screen_overdrive ? " · OD" : ""}
          </span>
        </div>
      </div>

      <div className="grid-2" style={{ marginBottom: 0, alignItems: "start" }}>
        {/* LEFT COLUMN: GPU MODE + SCREEN SETTINGS */}
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {/* GPU MODE CARD (G-HELPER CLEAN) */}
          <div className="card">
            <div className="card-title" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                <Cpu size={15} style={{ color: "var(--accent)" }} /> GPU Mode
              </span>
              {caps.is_nvidia_gpu !== false && !isEcoActive && (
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
                  {gpuAppsBusy ? "Scanning…" : "Check Apps Using dGPU"}
                </button>
              )}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
              {(
                [
                  {
                    id: "eco",
                    title: "Eco",
                    desc: caps.supports_gpu_eco
                      ? "Turns dGPU off completely for max battery."
                      : "Not supported by BIOS.",
                    unsupported: !caps.supports_gpu_eco,
                  },
                  {
                    id: "standard",
                    title: "Standard",
                    desc: "Hybrid mode — wakes for games, sleeps on desktop.",
                    unsupported: false,
                  },
                  {
                    id: "optimized",
                    title: "Optimized",
                    desc: caps.supports_gpu_eco
                      ? "Standard on charger, auto Eco on battery."
                      : "Requires BIOS Eco support.",
                    unsupported: !caps.supports_gpu_eco,
                  },
                  {
                    id: "ultimate",
                    title: "Ultimate (MUX)",
                    desc: caps.supports_gpu_mux
                      ? "Direct dGPU to screen (needs restart)."
                      : "No hardware MUX on this model.",
                    unsupported: !caps.supports_gpu_mux,
                  },
                ] as { id: GpuMode; title: string; desc: string; unsupported: boolean }[]
              ).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  disabled={gpuBusy || g.unsupported}
                  className={`seg-btn ${config.gpu_mode === g.id ? "active" : ""}`}
                  style={{
                    textAlign: "left",
                    padding: "10px 11px",
                    opacity: g.unsupported ? 0.42 : 1,
                    cursor: g.unsupported ? "not-allowed" : "pointer",
                  }}
                  onClick={() => onRequestGpuMode(g.id)}
                >
                  <div style={{ fontWeight: 700, fontSize: 12.5 }}>{g.title}</div>
                  <div style={{ fontSize: 10.5, opacity: 0.78, marginTop: 2, lineHeight: 1.35 }}>{g.desc}</div>
                </button>
              ))}
            </div>

            {gpuStatusMsg && (
              <div
                style={{
                  marginTop: 10,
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

            {/* ON-DEMAND ECO HELPER (ONLY SHOWN WHEN USER SCANS OR ECO SWITCH WAS BLOCKED) */}
            {showGpuHelper && !isEcoActive && (
              <div
                style={{
                  marginTop: 10,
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

          {/* SCREEN & PANEL CARD */}
          <div className="card">
            <div className="card-title">
              <Monitor size={15} style={{ color: "var(--accent)" }} /> Laptop Screen
            </div>

            <div className="setting-row" style={{ paddingTop: 2 }}>
              <div>
                <div className="setting-label">Refresh Rate{caps.supports_overdrive ? " & Overdrive" : ""}</div>
                <div className="setting-desc">Switch panel Hz or toggle 3 ms response</div>
              </div>
              <div className="seg-group">
                {caps.display.available_hz.map((hz) => (
                  <button
                    key={hz}
                    type="button"
                    className={`seg-btn ${caps.display.current_hz === hz ? "active" : ""}`}
                    onClick={() => void onRefreshRate(hz)}
                  >
                    {hz} Hz
                  </button>
                ))}
                {caps.supports_overdrive && (
                  <button
                    type="button"
                    className={`seg-btn ${config.screen_overdrive ? "active" : ""}`}
                    onClick={async () =>
                      onSetConfig(
                        await api.setDisplayFlags(!config.screen_overdrive, config.miniled_multizone, config.screen_auto_refresh),
                      )
                    }
                  >
                    OD {config.screen_overdrive ? "On" : "Off"}
                  </button>
                )}
              </div>
            </div>

            <div className="setting-row">
              <div>
                <div className="setting-label">Brightness</div>
                <div className="setting-desc">Internal panel backlight</div>
              </div>
              <div className="slider-wrap">
                <input
                  type="range"
                  min={5}
                  max={100}
                  value={config.screen_brightness}
                  onChange={(e) => onScreenBrightness(Number(e.target.value))}
                />
                <span className="slider-val">{config.screen_brightness}%</span>
              </div>
            </div>

            <div className="setting-row">
              <div>
                <div className="setting-label">Drop to {minHz} Hz on Battery</div>
                <div className="setting-desc">Saves power automatically when unplugged</div>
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
              <div className="setting-row">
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

            {caps.supports_visual && (
              <>
                <div className="setting-row">
                  <div>
                    <div className="setting-label">ASUS GameVisual</div>
                    <div className="setting-desc">Optional screen colour profile</div>
                  </div>
                  <select
                    className="select-input"
                    value={config.visual_mode}
                    onChange={async (e) => {
                      onSetVisualErr(null);
                      try {
                        onSetConfig(await api.setVisual(e.target.value as VisualMode, config.color_temp));
                      } catch (err) {
                        onSetVisualErr(String(err));
                      }
                    }}
                  >
                    {VISUAL_MODES.map((m) => (
                      <option key={m.id} value={m.id}>{m.label}</option>
                    ))}
                  </select>
                </div>

                <div className="setting-row" style={{ borderBottom: "none", paddingBottom: 0 }}>
                  <div>
                    <div className="setting-label">Colour Temperature</div>
                    <div className="setting-desc">Warm ↔ Neutral ↔ Cool</div>
                  </div>
                  <div className="slider-wrap">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      disabled={config.visual_mode === "disabled" || config.visual_mode === "eyecare"}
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
                    <span className="slider-val">{colorTempLabel(config.color_temp)}</span>
                  </div>
                </div>
                {visualErr && <div style={{ marginTop: 6, fontSize: 11.5, color: "#FF7D75" }}>{visualErr}</div>}
              </>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: STREAMLINED FLOATING FPS HUD */}
        <div className="card">
          <div className="card-title" style={{ justifyContent: "space-between" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
              <Layers size={15} style={{ color: "var(--accent-2)" }} /> Floating FPS HUD
            </span>
            <span className="status-pill" style={{ fontSize: 10.5 }}>
              {tel.fps_source === "etw" ? "ETW FPS" : "DWM FPS"}
            </span>
          </div>

          <div className="setting-row" style={{ paddingTop: 2 }}>
            <div>
              <div className="setting-label">Enable Floating HUD</div>
              <div className="setting-desc">Click-through transparent FPS &amp; temp strip</div>
            </div>
            <button
              type="button"
              className={`toggle ${config.hud.enabled ? "on" : ""}`}
              onClick={async () => onSetConfig(await api.setHudConfig({ ...config.hud, enabled: !config.hud.enabled }))}
            />
          </div>

          <div className="setting-row">
            <div>
              <div className="setting-label">Show Only in Games</div>
              <div className="setting-desc">Auto-hides on desktop &amp; browsers</div>
            </div>
            <button
              type="button"
              className={`toggle ${config.hud.game_only ? "on" : ""}`}
              onClick={async () => onSetConfig(await api.setHudConfig({ ...config.hud, game_only: !config.hud.game_only }))}
            />
          </div>

          <div className="setting-row">
            <div>
              <div className="setting-label">Position</div>
              <div className="setting-desc">Snap to a corner or drag freely</div>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
              <div className="seg-group">
                {(
                  [
                    { id: "top-left", label: "TL" },
                    { id: "top-right", label: "TR" },
                    { id: "bottom-left", label: "BL" },
                    { id: "bottom-right", label: "BR" },
                  ] as { id: ScreenCorner; label: string }[]
                ).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`seg-btn ${config.hud.corner === c.id ? "active" : ""}`}
                    style={{ padding: "5px 9px", fontSize: 11 }}
                    onClick={async () => onSetConfig(await api.setHudConfig({ ...config.hud, corner: c.id }))}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className={`seg-btn ${config.hud.move_mode ? "active" : ""}`}
                style={{ padding: "5px 10px", fontSize: 11 }}
                disabled={!config.hud.enabled}
                onClick={async () => onSetConfig(await api.setHudConfig({ ...config.hud, move_mode: !config.hud.move_mode }))}
              >
                {config.hud.move_mode ? "Lock" : "Drag HUD"}
              </button>
            </div>
          </div>

          <div className="setting-row">
            <div className="setting-label">Size</div>
            <div className="slider-wrap">
              <input
                type="range"
                min={60}
                max={140}
                step={5}
                value={config.hud.scale_percent}
                onChange={async (e) => onSetConfig(await api.setHudConfig({ ...config.hud, scale_percent: Number(e.target.value) }))}
              />
              <span className="slider-val">{config.hud.scale_percent}%</span>
            </div>
          </div>

          <div className="setting-row">
            <div className="setting-label">Opacity</div>
            <div className="slider-wrap">
              <input
                type="range"
                min={45}
                max={100}
                step={5}
                value={config.hud.opacity_percent}
                onChange={async (e) => onSetConfig(await api.setHudConfig({ ...config.hud, opacity_percent: Number(e.target.value) }))}
              />
              <span className="slider-val">{config.hud.opacity_percent}%</span>
            </div>
          </div>

          <div className="setting-row" style={{ borderBottom: config.hud.game_only ? undefined : "none" }}>
            <div>
              <div className="setting-label">Shown Metrics</div>
              <div className="setting-desc">Pick what appears on the strip</div>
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

          {config.hud.game_only && (
            <div style={{ marginTop: 10, padding: "9px 11px", borderRadius: 10, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)" }}>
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
