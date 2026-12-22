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
import { SpellbookMage, type MageMood } from "./SpellbookMage";
import { HomeVitalsDeck } from "./HomeVitalsDeck";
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

/**
 * G-HELPER FOCUS HOME LAYOUT
 * A calm, symmetric, G-Helper-inspired command deck with generous breathing room,
 * properly proportioned Code Mage avatar header, clean 2x2 hardware grid, and live thermal graph.
 */
export function GHelperFocusHome(p: HomeLayoutSharedProps) {
  const { config, caps, tel, activeProfile, lore, activeCustomTheme } = p;
  const gpuSleeping = tel.hw_gpu_eco === true || config.gpu_mode === "eco";
  const shortModel = caps.device_model.replace(/^ASUS\s+/i, "");
  const hudLabel = !config.hud.enabled ? "Off" : config.hud.game_only ? "Armed" : "On";
  const showMage = (activeCustomTheme?.centerpiece_mode ?? "mage-ring") !== "emblem";

  return (
    <div className="focus-home-root">
      {/* 1. SLEEK UNIFIED IDENTITY & LIVE TELEMETRY HEADER */}
      <section className="card focus-hero-bar">
        <div className="focus-hero-identity">
          <div className="focus-avatar-ring">
            {showMage ? (
              <SpellbookMage
                variant={activeCustomTheme?.mage_variant ?? "classic"}
                hairStyle={activeCustomTheme?.mage_hair_style}
                hairHex={activeCustomTheme?.mage_hair_hex}
                headgear={activeCustomTheme?.mage_headgear}
                backFx={activeCustomTheme?.mage_back_fx}
                weapon={activeCustomTheme?.mage_weapon}
                faceMark={activeCustomTheme?.mage_face_mark}
                eyeLeftHex={activeCustomTheme?.mage_eye_left_hex}
                eyeRightHex={activeCustomTheme?.mage_eye_right_hex}
                cloakHex={activeCustomTheme?.mage_cloak_hex}
                trimHex={activeCustomTheme?.mage_trim_hex}
                familiar={activeCustomTheme?.mage_familiar}
                expression={activeCustomTheme?.mage_expression}
                overdriveEnabled={activeCustomTheme?.mage_overdrive_enabled}
                overdriveHeadgear={activeCustomTheme?.mage_overdrive_headgear}
                overdriveBackFx={activeCustomTheme?.mage_overdrive_back_fx}
                overdriveWeapon={activeCustomTheme?.mage_overdrive_weapon}
                overdriveFaceMark={activeCustomTheme?.mage_overdrive_face_mark}
                overdriveEyeHex={activeCustomTheme?.mage_overdrive_eye_hex}
                mood={p.mageMood}
                size={76}
              />
            ) : p.activeEmblemUrl ? (
              <img
                src={p.activeEmblemUrl}
                alt=""
                style={{ width: 64, height: 64, objectFit: "cover", borderRadius: "50%" }}
              />
            ) : (
              <Cpu size={28} style={{ color: "var(--accent)" }} />
            )}
          </div>
          <div>
            <div style={{ fontFamily: "var(--font-display)", fontSize: 19, fontWeight: 800, color: "var(--text-primary)" }}>
              {shortModel}
            </div>
            <div style={{ fontSize: 11.5, color: "var(--text-muted)", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 2 }}>
              <span>{caps.bios_version}</span>
              <span style={{ opacity: 0.4 }}>·</span>
              <span style={{ color: "var(--accent)", fontWeight: 700 }}>{lore.badge}</span>
              <span style={{ opacity: 0.4 }}>·</span>
              <span>{caps.display.width}×{caps.display.height} @ {caps.display.current_hz} Hz</span>
            </div>
          </div>
        </div>

        {/* Clean 3-Stat Live Telemetry Pills */}
        <div className="focus-telemetry-strip">
          <button type="button" className="focus-metric-pill" onClick={() => p.onOpenPage("performance")}>
            <span className="focus-metric-label">CPU</span>
            <span className="focus-metric-main">
              {tel.cpu_temp_c != null ? `${Math.round(tel.cpu_temp_c)}°C` : "—"}
            </span>
            <span className="focus-metric-sub">
              {tel.cpu_watts != null ? `${Math.round(tel.cpu_watts)}W` : "—"} · {(tel.cpu_fan_rpm ?? 0).toLocaleString()} RPM
            </span>
          </button>

          <button type="button" className="focus-metric-pill" onClick={() => p.onOpenPage("display")}>
            <span className="focus-metric-label">GPU</span>
            <span className="focus-metric-main" style={{ color: gpuSleeping ? "var(--accent-2)" : "var(--text-primary)" }}>
              {gpuSleeping ? "ECO" : tel.gpu_temp_c != null ? `${Math.round(tel.gpu_temp_c)}°C` : "Idle"}
            </span>
            <span className="focus-metric-sub">
              {gpuSleeping
                ? "dGPU Sleeping"
                : `${tel.gpu_watts != null ? `${Math.round(tel.gpu_watts)}W · ` : ""}${(tel.gpu_fan_rpm ?? 0).toLocaleString()} RPM`}
            </span>
          </button>

          <button type="button" className="focus-metric-pill" onClick={() => p.onOpenPage("battery")}>
            <span className="focus-metric-label">BATTERY</span>
            <span className="focus-metric-main">{tel.battery_percent ?? 0}%</span>
            <span className="focus-metric-sub">
              {tel.power_source === "battery" ? "On Battery" : `AC · Cap ${config.charge_once_to_100 ? 100 : config.charge_limit_percent}%`}
            </span>
          </button>
        </div>
      </section>

      {/* 2. CLEAN 2x2 G-HELPER HARDWARE COMMAND GRID */}
      <section className="focus-grid-2">
        {/* Card 1: Power Mode */}
        <div className="card focus-panel">
          <div className="focus-panel-head">
            <span className="dock-label">
              <Zap size={13} /> {lore.dockTitles?.power ?? "Power Profile"}
            </span>
            <button
              type="button"
              className={`dock-btn ${activeProfile.apply_custom_fans ? "active-2" : ""}`}
              style={{ flex: "none", padding: "3px 9px", fontSize: 10.5 }}
              title="Toggle Custom Fan Curves vs ASUS BIOS Auto"
              onClick={p.onToggleCustomFans}
            >
              <Fan size={10} style={{ verticalAlign: "middle", marginRight: 4 }} />
              Fans: {activeProfile.apply_custom_fans ? "Custom" : "BIOS Auto"}
            </button>
          </div>
          <div className="dock-pills" style={{ gap: 7 }}>
            {(["silent", "balanced", "turbo"] as const).map((m) => (
              <button
                key={m}
                type="button"
                className={`dock-btn ${config.performance_mode === m ? "active" : ""}`}
                style={{ padding: "9px 10px", fontSize: 12.5 }}
                onClick={() => p.onSetPerformanceMode(m)}
              >
                {lore.perfLabels[m]}
              </button>
            ))}
          </div>
          <div className="dock-sub">
            {tel.manual_override_active
              ? "Manual override active"
              : config.automation.enabled && !config.automation.paused
                ? `Auto-Boost armed · ${activeProfile.spl_watts}W / ${activeProfile.cpu_temp_limit_c}°C`
                : `Power ceiling: ${activeProfile.spl_watts}W sustained / ${activeProfile.fppt_watts}W peak`}
          </div>
        </div>

        {/* Card 2: GPU Mode */}
        <div className="card focus-panel">
          <div className="focus-panel-head">
            <span className="dock-label">
              <Cpu size={13} /> {lore.dockTitles?.gpu ?? "GPU Mode"}
            </span>
            <span style={{ fontSize: 10.5, fontWeight: 700, color: "var(--accent-2)" }}>
              {p.muxRebootPending
                ? "Restart Pending"
                : tel.hw_gpu_eco === true
                  ? "dGPU Off (0W)"
                  : config.gpu_mode === "ultimate"
                    ? "Direct MUX"
                    : "Hybrid Optimus"}
            </span>
          </div>
          <div className="dock-pills" style={{ gap: 6 }}>
            {(["eco", "standard", "optimized", "ultimate"] as GpuMode[]).map((g) => {
              const unsupported =
                (g === "ultimate" && !caps.supports_gpu_mux) ||
                ((g === "eco" || g === "optimized") && !caps.supports_gpu_eco);
              return (
                <button
                  key={g}
                  type="button"
                  className={`dock-btn ${config.gpu_mode === g ? "active-2" : ""}`}
                  style={{
                    padding: "9px 8px",
                    fontSize: 12,
                    opacity: unsupported ? 0.4 : 1,
                    cursor: unsupported ? "not-allowed" : "pointer",
                  }}
                  disabled={p.gpuBusy || unsupported}
                  onClick={() => p.onRequestGpuMode(g)}
                >
                  {lore.gpuLabels[g]}
                </button>
              );
            })}
          </div>
          <div className="dock-sub">
            {config.gpu_mode === "eco"
              ? "Maximum battery life — discrete GPU physically powered off."
              : config.gpu_mode === "optimized"
                ? "Hybrid on AC power · automatically switches to Eco on battery."
                : config.gpu_mode === "ultimate"
                  ? "Direct BIOS MUX to discrete GPU (restart required)."
                  : "Hybrid mode — discrete GPU wakes for games and sleeps when idle."}
          </div>
        </div>

        {/* Card 3: Display & Battery Cap */}
        <div className="card focus-panel">
          <div className="focus-panel-head">
            <span className="dock-label">
              <Monitor size={13} /> Screen &amp; Battery Limit
            </span>
            <span style={{ fontSize: 11, fontWeight: 800, color: "var(--accent)" }}>
              {config.screen_brightness}% Brightness
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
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

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <div className="dock-pills" style={{ flex: "1 1 150px" }}>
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

            <div className="dock-pills" style={{ flex: "1 1 150px" }}>
              {[60, 80, 100].map((cap) => (
                <button
                  key={cap}
                  type="button"
                  className={`dock-btn ${!config.charge_once_to_100 && config.charge_limit_percent === cap ? "active" : ""}`}
                  title={`Stop battery charging at ${cap}%`}
                  onClick={() => p.onSetBatteryLimit(cap)}
                >
                  <BatteryCharging size={10} style={{ verticalAlign: "middle", marginRight: 2 }} />
                  {cap}%
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Card 4: Keyboard Light & Daily Hardware Switches */}
        <div className="card focus-panel">
          <div className="focus-panel-head">
            <span className="dock-label">
              <Keyboard size={13} /> Keyboard &amp; Quick Switches
            </span>
            <span style={{ fontSize: 10.5, fontWeight: 700, color: "var(--accent)" }}>
              RGB: {BRIGHTNESS_LABELS[config.aura.brightness] ?? config.aura.brightness}
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div className="dock-pills" style={{ flex: "1 1 165px" }}>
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
              style={{ width: 92 }}
            />
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            <button
              type="button"
              className={`dock-btn ${config.touchpad_enabled ? "active" : ""}`}
              style={{ flex: "none", padding: "5px 9px" }}
              onClick={p.onToggleTouchpad}
            >
              Touchpad: {config.touchpad_enabled ? "On" : "Off"}
            </button>
            <button
              type="button"
              className={`dock-btn ${p.micMuted ? "active-2" : ""}`}
              style={{ flex: "none", padding: "5px 9px", display: "inline-flex", alignItems: "center", gap: 4 }}
              onClick={p.onToggleMic}
            >
              {p.micMuted ? <MicOff size={11} /> : <Mic size={11} />}
              Mic: {p.micMuted ? "Muted" : "Live"}
            </button>
            <button
              type="button"
              className={`dock-btn ${config.fn_lock ? "active" : ""}`}
              style={{ flex: "none", padding: "5px 9px" }}
              onClick={p.onToggleFnLock}
            >
              Fn-Lock: {config.fn_lock ? "On" : "Off"}
            </button>
            <button
              type="button"
              className={`dock-btn ${config.hud.enabled ? "active" : ""}`}
              style={{ flex: "none", padding: "5px 9px", display: "inline-flex", alignItems: "center", gap: 4 }}
              onClick={p.onToggleHud}
            >
              <Layers size={11} />
              HUD: {hudLabel}
            </button>
            <button
              type="button"
              className="dock-btn"
              style={{ flex: "none", padding: "5px 9px", display: "inline-flex", alignItems: "center", gap: 4 }}
              onClick={() => p.onOpenPage("games")}
            >
              <Gamepad2 size={11} />
              Games ({config.automation.app_rules.length})
            </button>
          </div>
          {p.homeActionMsg && (
            <div style={{ fontSize: 11, color: "var(--accent)", fontWeight: 600 }}>
              {p.homeActionMsg}
            </div>
          )}
        </div>
      </section>

      {/* 3. LIVE THERMAL CHART & COMPACT VITALS */}
      <TempHistoryChart
        samples={tel.temp_history}
        fpsHistory={tel.fps_history}
        liveFps={tel.fps}
        gpuSleeping={gpuSleeping}
      />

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

      {tel.external_drives.length > 0 && (
        <section
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${Math.min(4, tel.external_drives.length)}, minmax(0, 1fr))`,
            gap: 10,
          }}
        >
          {tel.external_drives.map((drv) => (
            <button
              key={drv.drive_letter}
              type="button"
              className="footer-pill"
              onClick={() => p.onOpenDrive(drv.drive_letter)}
              style={{ cursor: "pointer", textAlign: "left", width: "100%" }}
            >
              <div style={{ width: "100%" }}>
                <div className="dock-label" style={{ justifyContent: "space-between", width: "100%" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "var(--accent)" }}>
                    {drv.is_usb || drv.is_removable ? <Usb size={11} /> : <HardDrive size={11} />}
                    {drv.label} ({drv.drive_letter})
                  </span>
                  <span style={{ fontSize: 9.5, color: "var(--text-muted)" }}>{drv.free_gb.toFixed(0)} GB free</span>
                </div>
              </div>
            </button>
          ))}
        </section>
      )}
    </div>
  );
}
