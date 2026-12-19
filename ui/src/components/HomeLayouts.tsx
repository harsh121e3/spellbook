import {
  BatteryCharging,
  Cpu,
  Fan,
  Gamepad2,
  HardDrive,
  Keyboard,
  Layers,
  Mic,
  MicOff,
  Monitor,
  Palette,
  SlidersHorizontal,
  Sun,
  Usb,
  Zap,
} from "lucide-react";
import type {
  AuraMode,
  CustomTheme,
  GpuMode,
  HardwareCapabilities,
  PerformanceMode,
  PowerProfileConfig,
  SpellbookConfig,
  TelemetrySnapshot,
} from "../types";
import type { MageMood } from "./SpellbookMage";
import { HomeVitalsDeck } from "./HomeVitalsDeck";
import { PortalEmblem } from "./PortalEmblem";
import { TempHistoryChart } from "./TempHistoryChart";

const BRIGHTNESS_LABELS = ["Off", "Low", "Med", "Max"];

export interface HomeLayoutSharedProps {
  config: SpellbookConfig;
  caps: HardwareCapabilities;
  tel: TelemetrySnapshot;
  activeCustomTheme?: CustomTheme;
  activeEmblemUrl?: string | null;
  activeProfile: PowerProfileConfig;
  lore: {
    badge: string;
    perfLabels: Record<PerformanceMode, string>;
    gpuLabels: Record<GpuMode, string>;
    dockTitles?: {
      power?: string;
      gpu?: string;
      display?: string;
      battery?: string;
      light?: string;
    };
  };
  mageMood: MageMood;
  cpuPct: number;
  gpuPct: number;
  gpuSub: string;
  gpuBusy: boolean;
  muxRebootPending: boolean;
  micMuted: boolean;
  visualBusy: boolean;
  homeActionMsg: string | null;
  onSetPerformanceMode: (mode: PerformanceMode) => void;
  onRequestGpuMode: (mode: GpuMode) => void;
  onSetRefreshRate: (hz: number) => void;
  onToggleOverdrive: () => void;
  onSetBatteryLimit: (cap: number) => void;
  onQuickLightMode: (mode: AuraMode) => void;
  onSetLightBrightness: (lvl: number) => void;
  onScreenBrightness: (pct: number) => void;
  onToggleTouchpad: () => void;
  onToggleMic: () => void;
  onToggleFnLock: () => void;
  onToggleHud: () => void;
  onCycleVisual: () => void;
  onToggleCustomFans: () => void;
  onOpenPage: (page: "games" | "performance" | "battery" | "display" | "lighting") => void;
  onOpenDrive: (letter: string) => void;
}

function ExternalDrivesStrip({
  drives,
  onOpenDrive,
}: {
  drives: TelemetrySnapshot["external_drives"];
  onOpenDrive: (letter: string) => void;
}) {
  if (drives.length === 0) return null;
  return (
    <section
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${Math.min(4, drives.length)}, minmax(0, 1fr))`,
        gap: 10,
      }}
    >
      {drives.map((drv) => {
        const pct = drv.total_gb > 0 ? Math.min(100, Math.round((drv.used_gb / drv.total_gb) * 100)) : 0;
        return (
          <button
            key={drv.drive_letter}
            className="footer-pill"
            onClick={() => onOpenDrive(drv.drive_letter)}
            title={`Click to open ${drv.drive_letter}\\ in File Explorer (${drv.file_system})`}
            style={{
              cursor: "pointer",
              textAlign: "left",
              borderColor: "var(--border-strong)",
              width: "100%",
            }}
          >
            <div style={{ width: "100%" }}>
              <div className="dock-label" style={{ justifyContent: "space-between", width: "100%" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "var(--accent)" }}>
                  {drv.is_usb || drv.is_removable ? <Usb size={11} /> : <HardDrive size={11} />}
                  {drv.label} ({drv.drive_letter})
                </span>
                <span style={{ fontSize: 9.5, color: "var(--text-muted)" }}>{drv.kind}</span>
              </div>
              <div style={{ fontSize: 12, fontWeight: 700, marginTop: 3 }}>
                {drv.used_gb.toFixed(0)} / {drv.total_gb.toFixed(0)} GB{" "}
                <span style={{ fontSize: 10.5, fontWeight: 500, color: "var(--text-muted)" }}>
                  ({drv.free_gb.toFixed(0)} GB free)
                </span>
              </div>
              <div
                style={{
                  height: 4,
                  borderRadius: 99,
                  background: "var(--bg-sunken)",
                  marginTop: 5,
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    width: `${pct}%`,
                    height: "100%",
                    borderRadius: 99,
                    background: "linear-gradient(90deg, var(--accent), var(--accent-2))",
                  }}
                />
              </div>
            </div>
          </button>
        );
      })}
    </section>
  );
}

/**
 * LAYOUT 2: BENTO COCKPIT — Modern Asymmetric Glass Workstation Layout
 * Left tall luminous Sanctuary hero column (Code Mage + live CPU/GPU capsules + Power & GPU switches)
 * Right modular asymmetric Bento grid (above-the-fold thermal graph + quick hardware command pad + 3-tile controls + vitals).
 */
export function BentoCockpitHome(p: HomeLayoutSharedProps) {
  const { config, caps, tel, activeProfile, lore } = p;
  const gpuSleeping = tel.hw_gpu_eco === true || config.gpu_mode === "eco";
  const hudLabel = !config.hud.enabled
    ? "Off"
    : config.hud.game_only
      ? "Armed"
      : "On";

  return (
    <div className="bento-home-root">
      <div className="bento-home-grid">
        {/* LEFT TALL HERO SANCTUARY COLUMN */}
        <aside className="card bento-sanctuary">
          <div className="bento-sanctuary-aura" />

          <div className="bento-emblem-stage">
            <PortalEmblem
              theme={config.theme}
              customTheme={p.activeCustomTheme}
              emblemUrl={p.activeEmblemUrl}
              deviceModel={caps.device_model}
              biosVersion={caps.bios_version}
              badge={lore.badge}
              mageMood={p.mageMood}
            />
          </div>

          {/* Dual Luminous CPU / GPU Capsules */}
          <div className="bento-telemetry-pair">
            <div className="bento-capsule">
              <div className="bento-cap-head">
                <span className="bento-cap-dot" style={{ background: "var(--accent)" }} />
                <span>CPU</span>
                <span className="bento-cap-rpm">{(tel.cpu_fan_rpm ?? 0).toLocaleString()} RPM</span>
              </div>
              <div className="bento-cap-val">
                {tel.cpu_temp_c != null ? `${Math.round(tel.cpu_temp_c)}°C` : "—"}
                <span className="bento-cap-w">{tel.cpu_watts != null ? `${Math.round(tel.cpu_watts)}W` : ""}</span>
              </div>
              <div className="bento-cap-bar">
                <div style={{ width: `${Math.max(8, p.cpuPct)}%`, background: "var(--accent)" }} />
              </div>
            </div>

            <div className="bento-capsule">
              <div className="bento-cap-head">
                <span className="bento-cap-dot" style={{ background: "var(--accent-2)" }} />
                <span>GPU</span>
                <span className="bento-cap-rpm">
                  {gpuSleeping ? "Sleeping" : `${(tel.gpu_fan_rpm ?? 0).toLocaleString()} RPM`}
                </span>
              </div>
              <div className="bento-cap-val">
                {gpuSleeping ? "ECO" : tel.gpu_temp_c != null ? `${Math.round(tel.gpu_temp_c)}°C` : "Idle"}
                <span className="bento-cap-w">
                  {!gpuSleeping && tel.gpu_watts != null ? `${Math.round(tel.gpu_watts)}W` : ""}
                </span>
              </div>
              <div className="bento-cap-bar">
                <div
                  style={{
                    width: `${gpuSleeping ? 10 : Math.max(10, p.gpuPct)}%`,
                    background: "var(--accent-2)",
                    opacity: gpuSleeping ? 0.35 : 1,
                  }}
                />
              </div>
            </div>
          </div>

          {/* Power Profile Switcher */}
          <div className="bento-control-block">
            <div className="dock-label" style={{ justifyContent: "space-between" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <Zap size={12} /> {lore.dockTitles?.power ?? "Power Profile"}
              </span>
              <span style={{ fontSize: 10, color: "var(--text-muted)", fontWeight: 600 }}>
                {activeProfile.spl_watts}W / {activeProfile.fppt_watts}W
              </span>
            </div>
            <div className="dock-pills">
              {(["silent", "balanced", "turbo"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`dock-btn ${config.performance_mode === m ? "active" : ""}`}
                  onClick={() => p.onSetPerformanceMode(m)}
                >
                  {lore.perfLabels[m]}
                </button>
              ))}
            </div>
          </div>

          {/* GPU Mode 2x2 Matrix */}
          <div className="bento-control-block">
            <div className="dock-label" style={{ justifyContent: "space-between" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <Cpu size={12} /> {lore.dockTitles?.gpu ?? "GPU Mode"}
              </span>
              <span style={{ fontSize: 9.5, color: "var(--accent-2)", fontWeight: 700 }}>
                {p.muxRebootPending
                  ? "Reboot Pending"
                  : tel.hw_gpu_eco === true
                    ? "dGPU OFF"
                    : "Hybrid Ready"}
              </span>
            </div>
            <div className="bento-gpu-grid">
              {(["eco", "standard", "optimized", "ultimate"] as GpuMode[]).map((g) => {
                const unsupported =
                  (g === "ultimate" && !caps.supports_gpu_mux) ||
                  ((g === "eco" || g === "optimized") && !caps.supports_gpu_eco);
                return (
                  <button
                    key={g}
                    type="button"
                    className={`dock-btn ${config.gpu_mode === g ? "active-2" : ""}`}
                    disabled={p.gpuBusy || unsupported}
                    style={unsupported ? { opacity: 0.42, cursor: "not-allowed" } : undefined}
                    onClick={() => p.onRequestGpuMode(g)}
                  >
                    {lore.gpuLabels[g]}
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        {/* RIGHT ASYMMETRIC BENTO WORKSPACE */}
        <div className="bento-workspace">
          {/* Top Row: Live Thermal Chart + Hardware Command Pad */}
          <div className="bento-top-row">
            <TempHistoryChart
              samples={tel.temp_history}
              fpsHistory={tel.fps_history}
              liveFps={tel.fps}
              gpuSleeping={gpuSleeping}
            />

            <div className="card bento-quick-pad">
              <div className="dock-label" style={{ justifyContent: "space-between", marginBottom: 4 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <SlidersHorizontal size={12} /> Quick Controls
                </span>
                <span style={{ fontSize: 10.5, fontWeight: 800, color: "var(--accent)" }}>
                  {config.screen_brightness}% LCD
                </span>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                <Sun size={13} style={{ color: "var(--accent)", flexShrink: 0 }} />
                <input
                  type="range"
                  min={5}
                  max={100}
                  value={config.screen_brightness}
                  onChange={(e) => p.onScreenBrightness(Number(e.target.value))}
                  style={{ flex: 1 }}
                />
              </div>

              <div className="bento-toggle-grid">
                <button
                  type="button"
                  className={`dock-btn ${config.touchpad_enabled ? "active" : ""}`}
                  title="Toggle Windows Precision TouchPad (Ctrl+Win+F24)"
                  onClick={p.onToggleTouchpad}
                >
                  Touchpad: {config.touchpad_enabled ? "On" : "Off"}
                </button>
                <button
                  type="button"
                  className={`dock-btn ${p.micMuted ? "active-2" : ""}`}
                  style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 4 }}
                  title="Toggle Microphone Mute & M3 LED"
                  onClick={p.onToggleMic}
                >
                  {p.micMuted ? <MicOff size={11} /> : <Mic size={11} />}
                  Mic: {p.micMuted ? "Muted" : "Live"}
                </button>
                <button
                  type="button"
                  className={`dock-btn ${config.fn_lock ? "active" : ""}`}
                  title="Toggle Fn-Lock (F1–F10 media shortcuts)"
                  onClick={p.onToggleFnLock}
                >
                  Fn-Lock: {config.fn_lock ? "On" : "Off"}
                </button>
                <button
                  type="button"
                  className={`dock-btn ${config.hud.enabled ? "active" : ""}`}
                  style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 4 }}
                  title="Toggle Floating Game FPS HUD Overlay"
                  onClick={p.onToggleHud}
                >
                  <Layers size={11} />
                  HUD: {hudLabel}
                </button>
                {caps.supports_visual && (
                  <button
                    type="button"
                    className="dock-btn"
                    disabled={p.visualBusy}
                    title="Cycle ASUS GameVisual colour preset"
                    onClick={p.onCycleVisual}
                  >
                    <Palette size={11} style={{ verticalAlign: "middle", marginRight: 3 }} />
                    {config.visual_mode.toUpperCase()}
                  </button>
                )}
                <button
                  type="button"
                  className={`dock-btn ${activeProfile.apply_custom_fans ? "active-2" : ""}`}
                  title="Toggle between Custom Fan Curves and BIOS Auto Fans"
                  onClick={p.onToggleCustomFans}
                >
                  <Fan size={11} style={{ verticalAlign: "middle", marginRight: 3 }} />
                  Fans: {activeProfile.apply_custom_fans ? "Custom" : "Auto"}
                </button>
              </div>

              <button
                type="button"
                className="dock-btn"
                style={{ width: "100%", marginTop: 6, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 5 }}
                onClick={() => p.onOpenPage("games")}
              >
                <Gamepad2 size={12} />
                Game Auto-Boost Hub ({config.automation.app_rules.length} armed)
              </button>

              {p.homeActionMsg && (
                <div style={{ fontSize: 10.5, color: "var(--accent)", marginTop: 6, fontWeight: 600 }}>
                  {p.homeActionMsg}
                </div>
              )}
            </div>
          </div>

          {/* Middle Row: 3 Equal Glass Bento Cards (Display, Battery, Keyboard RGB) */}
          <div className="bento-mid-row">
            <div className="dock-card">
              <div className="dock-label" style={{ justifyContent: "space-between" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <Monitor size={12} /> {lore.dockTitles?.display ?? "Display Refresh"}
                </span>
                <span style={{ fontSize: 9.5, color: "var(--text-muted)" }}>
                  {caps.display.width}×{caps.display.height}
                </span>
              </div>
              <div className="dock-pills">
                {caps.display.available_hz.map((hz) => (
                  <button
                    key={hz}
                    type="button"
                    className={`dock-btn ${caps.display.current_hz === hz ? "active" : ""}`}
                    onClick={() => p.onSetRefreshRate(hz)}
                  >
                    {hz} Hz
                  </button>
                ))}
                {caps.supports_overdrive && (
                  <button
                    type="button"
                    className={`dock-btn ${config.screen_overdrive ? "active-2" : ""}`}
                    title="Panel Overdrive (3 ms response)"
                    onClick={p.onToggleOverdrive}
                  >
                    OD
                  </button>
                )}
              </div>
              <div className="dock-sub">GameVisual: {config.visual_mode.toUpperCase()}</div>
            </div>

            <div className="dock-card">
              <div className="dock-label" style={{ justifyContent: "space-between" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <BatteryCharging size={12} /> {lore.dockTitles?.battery ?? "Battery Cap"}
                </span>
                <span style={{ fontSize: 10, fontWeight: 700, color: "var(--accent)" }}>
                  {tel.battery_percent ?? 0}%
                </span>
              </div>
              <div className="dock-pills">
                {[60, 80, 100].map((cap) => (
                  <button
                    key={cap}
                    type="button"
                    className={`dock-btn ${!config.charge_once_to_100 && config.charge_limit_percent === cap ? "active" : ""}`}
                    onClick={() => p.onSetBatteryLimit(cap)}
                  >
                    {cap}%
                  </button>
                ))}
              </div>
              <div className="dock-sub">
                {config.charge_once_to_100
                  ? `100% Once active (restores ${config.charge_limit_percent}%)`
                  : `Stops charging at ${config.charge_limit_percent}%`}
              </div>
            </div>

            <div className="dock-card">
              <div className="dock-label" style={{ justifyContent: "space-between" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <Keyboard size={12} /> {lore.dockTitles?.light ?? "Keyboard Light"}
                </span>
                <span style={{ fontSize: 10, color: "var(--accent)", fontWeight: 700 }}>
                  {BRIGHTNESS_LABELS[config.aura.brightness] ?? config.aura.brightness}
                </span>
              </div>
              <div className="dock-pills">
                {(
                  [
                    { id: "static", label: "Static" },
                    { id: "breathe", label: "Breathe" },
                    { id: "keypressripple", label: "Ripple" },
                  ] as { id: AuraMode; label: string }[]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`dock-btn ${!config.aura.accent_sync && config.aura.mode === item.id ? "active" : ""}`}
                    onClick={() => p.onQuickLightMode(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <input
                type="range"
                min={0}
                max={3}
                step={1}
                value={config.aura.brightness}
                onChange={(e) => p.onSetLightBrightness(Number(e.target.value))}
              />
            </div>
          </div>

          {/* Bottom Row: Live Vitals Deck */}
          <HomeVitalsDeck
            theme={config.theme}
            customTheme={p.activeCustomTheme}
            config={config}
            caps={caps}
            tel={tel}
            activeProfile={activeProfile}
            onOpenBattery={() => p.onOpenPage("battery")}
            onOpenPerformance={() => p.onOpenPage("performance")}
          />

          <ExternalDrivesStrip drives={tel.external_drives} onOpenDrive={p.onOpenDrive} />
        </div>
      </div>
    </div>
  );
}

/**
 * LAYOUT 3: ZEN SHOWCASE — Art-First Open Wallpaper Stage & Floating Glass Command Ribbon
 * Leaves the upper-right canvas completely open so custom wallpapers shine unobstructed,
 * with crisp typographic telemetry, a unified frosted command ribbon, and a sleek lower split drawer.
 */
export function ZenShowcaseHome(p: HomeLayoutSharedProps) {
  const { config, caps, tel, activeProfile, lore } = p;
  const gpuSleeping = tel.hw_gpu_eco === true || config.gpu_mode === "eco";
  const hudLabel = !config.hud.enabled
    ? "Off"
    : config.hud.game_only
      ? "Armed"
      : "On";
  const shortModel = caps.device_model.replace(/^ASUS\s+/i, "");

  return (
    <div className="zen-home-root">
      {/* OPEN ART-FIRST TOP STAGE (TRANSPARENT SO WALLPAPER BREATHES!) */}
      <section className="zen-open-stage">
        <div className="zen-hero-cluster">
          <div className="zen-mini-portal">
            <PortalEmblem
              theme={config.theme}
              customTheme={p.activeCustomTheme}
              emblemUrl={p.activeEmblemUrl}
              deviceModel={caps.device_model}
              biosVersion={caps.bios_version}
              badge={lore.badge}
              mageMood={p.mageMood}
            />
          </div>

          <div className="zen-editorial-readout">
            <div className="zen-eyebrow">
              <span>{shortModel}</span>
              <span style={{ opacity: 0.4 }}>·</span>
              <span>{caps.bios_version}</span>
              <span style={{ opacity: 0.4 }}>·</span>
              <span style={{ color: "var(--accent)", fontWeight: 800 }}>{lore.badge}</span>
            </div>

            <div className="zen-big-stats">
              <div className="zen-stat-block">
                <div className="zen-stat-label">CPU PACKAGE</div>
                <div className="zen-stat-number">
                  {tel.cpu_temp_c != null ? `${Math.round(tel.cpu_temp_c)}°` : "—"}
                  <span className="zen-stat-unit">
                    {tel.cpu_watts != null ? `${Math.round(tel.cpu_watts)}W` : ""}
                  </span>
                </div>
                <div className="zen-stat-sub">{(tel.cpu_fan_rpm ?? 0).toLocaleString()} RPM</div>
                <div className="zen-hairline">
                  <div style={{ width: `${Math.max(8, p.cpuPct)}%`, background: "var(--accent)" }} />
                </div>
              </div>

              <div className="zen-stat-divider" />

              <div className="zen-stat-block">
                <div className="zen-stat-label">DISCRETE GPU</div>
                <div className="zen-stat-number" style={{ color: gpuSleeping ? "var(--accent-2)" : "var(--text-primary)" }}>
                  {gpuSleeping ? "ECO" : tel.gpu_temp_c != null ? `${Math.round(tel.gpu_temp_c)}°` : "IDLE"}
                  <span className="zen-stat-unit">
                    {!gpuSleeping && tel.gpu_watts != null ? `${Math.round(tel.gpu_watts)}W` : ""}
                  </span>
                </div>
                <div className="zen-stat-sub">
                  {gpuSleeping ? "dGPU Powered Off" : `${(tel.gpu_fan_rpm ?? 0).toLocaleString()} RPM`}
                </div>
                <div className="zen-hairline">
                  <div
                    style={{
                      width: `${gpuSleeping ? 12 : Math.max(10, p.gpuPct)}%`,
                      background: "var(--accent-2)",
                      opacity: gpuSleeping ? 0.35 : 1,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Minimal Floating Telemetry Pill tucked in upper-right corner (keeps wallpaper center completely clear!) */}
        <div className="zen-corner-pill">
          <span style={{ color: "var(--accent)", fontWeight: 800 }}>{caps.display.current_hz} Hz</span>
          {config.screen_overdrive && <span style={{ opacity: 0.7 }}>· OD</span>}
          <span style={{ opacity: 0.35 }}>|</span>
          <span>{tel.battery_percent ?? 0}%</span>
          {tel.fps != null && tel.fps > 0 && (
            <>
              <span style={{ opacity: 0.35 }}>|</span>
              <span style={{ color: "var(--accent-2)", fontWeight: 800 }}>{tel.fps} FPS</span>
            </>
          )}
        </div>
      </section>

      {/* FLOATING FROSTED UNIFIED COMMAND RIBBON */}
      <section className="card zen-command-ribbon">
        <div className="zen-ribbon-group">
          <span className="zen-ribbon-k">Power</span>
          <div className="dock-pills">
            {(["silent", "balanced", "turbo"] as const).map((m) => (
              <button
                key={m}
                type="button"
                className={`dock-btn ${config.performance_mode === m ? "active" : ""}`}
                onClick={() => p.onSetPerformanceMode(m)}
              >
                {lore.perfLabels[m]}
              </button>
            ))}
          </div>
        </div>

        <div className="zen-ribbon-sep" />

        <div className="zen-ribbon-group">
          <span className="zen-ribbon-k">GPU</span>
          <div className="dock-pills">
            {(["eco", "standard", "optimized", "ultimate"] as GpuMode[]).map((g) => {
              const unsupported =
                (g === "ultimate" && !caps.supports_gpu_mux) ||
                ((g === "eco" || g === "optimized") && !caps.supports_gpu_eco);
              return (
                <button
                  key={g}
                  type="button"
                  className={`dock-btn ${config.gpu_mode === g ? "active-2" : ""}`}
                  disabled={p.gpuBusy || unsupported}
                  style={unsupported ? { opacity: 0.4, cursor: "not-allowed" } : undefined}
                  onClick={() => p.onRequestGpuMode(g)}
                >
                  {lore.gpuLabels[g]}
                </button>
              );
            })}
          </div>
        </div>

        <div className="zen-ribbon-sep" />

        <div className="zen-ribbon-group">
          <span className="zen-ribbon-k">Panel</span>
          <div className="dock-pills">
            {caps.display.available_hz.map((hz) => (
              <button
                key={hz}
                type="button"
                className={`dock-btn ${caps.display.current_hz === hz ? "active" : ""}`}
                onClick={() => p.onSetRefreshRate(hz)}
              >
                {hz}Hz
              </button>
            ))}
            {caps.supports_overdrive && (
              <button
                type="button"
                className={`dock-btn ${config.screen_overdrive ? "active-2" : ""}`}
                onClick={p.onToggleOverdrive}
              >
                OD
              </button>
            )}
          </div>
        </div>

        <div className="zen-ribbon-sep" />

        <div className="zen-ribbon-group">
          <span className="zen-ribbon-k">Cap</span>
          <div className="dock-pills">
            {[60, 80, 100].map((cap) => (
              <button
                key={cap}
                type="button"
                className={`dock-btn ${!config.charge_once_to_100 && config.charge_limit_percent === cap ? "active" : ""}`}
                onClick={() => p.onSetBatteryLimit(cap)}
              >
                {cap}%
              </button>
            ))}
          </div>
        </div>

        <div className="zen-ribbon-sep" />

        <div className="zen-ribbon-group">
          <span className="zen-ribbon-k">RGB</span>
          <div className="dock-pills">
            {(
              [
                { id: "static", label: "Static" },
                { id: "breathe", label: "Breathe" },
                { id: "keypressripple", label: "Ripple" },
              ] as { id: AuraMode; label: string }[]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                className={`dock-btn ${!config.aura.accent_sync && config.aura.mode === item.id ? "active" : ""}`}
                onClick={() => p.onQuickLightMode(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div style={{ display: "inline-flex", gap: 3, marginLeft: 4 }}>
            {[0, 1, 2, 3].map((lvl) => (
              <button
                key={lvl}
                type="button"
                title={`Keyboard Brightness: ${BRIGHTNESS_LABELS[lvl]}`}
                onClick={() => p.onSetLightBrightness(lvl)}
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: "50%",
                  border: "1px solid var(--border-strong)",
                  background: config.aura.brightness >= lvl && lvl > 0
                    ? "var(--accent)"
                    : config.aura.brightness === 0 && lvl === 0
                      ? "var(--text-muted)"
                      : "var(--bg-sunken)",
                  cursor: "pointer",
                  padding: 0,
                }}
              />
            ))}
          </div>
        </div>
      </section>

      {/* LOWER SPLIT GLASS DRAWER: LEFT CHART + TOGGLES | RIGHT 2x2 VITALS MATRIX */}
      <section className="zen-lower-split">
        <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
          <TempHistoryChart
            samples={tel.temp_history}
            fpsHistory={tel.fps_history}
            liveFps={tel.fps}
            gpuSleeping={gpuSleeping}
          />

          <div
            className="card"
            style={{
              padding: "9px 13px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 165, flex: "1 1 175px" }}>
              <Sun size={13} style={{ color: "var(--accent)", flexShrink: 0 }} />
              <input
                type="range"
                min={5}
                max={100}
                value={config.screen_brightness}
                onChange={(e) => p.onScreenBrightness(Number(e.target.value))}
                style={{ flex: 1 }}
              />
              <span style={{ fontSize: 11, fontWeight: 800, color: "var(--accent)", minWidth: 30, textAlign: "right" }}>
                {config.screen_brightness}%
              </span>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
              <button
                type="button"
                className={`dock-btn ${config.touchpad_enabled ? "active" : ""}`}
                style={{ padding: "4px 9px", flex: "none" }}
                onClick={p.onToggleTouchpad}
              >
                Touchpad: {config.touchpad_enabled ? "On" : "Off"}
              </button>
              <button
                type="button"
                className={`dock-btn ${p.micMuted ? "active-2" : ""}`}
                style={{ padding: "4px 9px", flex: "none", display: "inline-flex", alignItems: "center", gap: 4 }}
                onClick={p.onToggleMic}
              >
                {p.micMuted ? <MicOff size={11} /> : <Mic size={11} />}
                {p.micMuted ? "Muted" : "Live"}
              </button>
              <button
                type="button"
                className={`dock-btn ${config.fn_lock ? "active" : ""}`}
                style={{ padding: "4px 9px", flex: "none" }}
                onClick={p.onToggleFnLock}
              >
                Fn: {config.fn_lock ? "On" : "Off"}
              </button>
              <button
                type="button"
                className={`dock-btn ${config.hud.enabled ? "active" : ""}`}
                style={{ padding: "4px 9px", flex: "none" }}
                onClick={p.onToggleHud}
              >
                HUD: {hudLabel}
              </button>
              {caps.supports_visual && (
                <button
                  type="button"
                  className="dock-btn"
                  disabled={p.visualBusy}
                  style={{ padding: "4px 9px", flex: "none" }}
                  onClick={p.onCycleVisual}
                >
                  {config.visual_mode.toUpperCase()}
                </button>
              )}
              <button
                type="button"
                className={`dock-btn ${activeProfile.apply_custom_fans ? "active-2" : ""}`}
                style={{ padding: "4px 9px", flex: "none" }}
                onClick={p.onToggleCustomFans}
              >
                Fans: {activeProfile.apply_custom_fans ? "Custom" : "Auto"}
              </button>
              <button
                type="button"
                className="dock-btn"
                style={{ padding: "4px 9px", flex: "none" }}
                onClick={() => p.onOpenPage("games")}
              >
                Games ({config.automation.app_rules.length})
              </button>
            </div>
            {p.homeActionMsg && (
              <div style={{ width: "100%", fontSize: 10.5, color: "var(--accent)", fontWeight: 600 }}>
                {p.homeActionMsg}
              </div>
            )}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
          <HomeVitalsDeck
            theme={config.theme}
            customTheme={p.activeCustomTheme}
            config={config}
            caps={caps}
            tel={tel}
            activeProfile={activeProfile}
            columns={2}
            onOpenBattery={() => p.onOpenPage("battery")}
            onOpenPerformance={() => p.onOpenPage("performance")}
          />
          <ExternalDrivesStrip drives={tel.external_drives} onOpenDrive={p.onOpenDrive} />
        </div>
      </section>
    </div>
  );
}
