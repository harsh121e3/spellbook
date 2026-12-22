import {
  Activity,
  BatteryCharging,
  BookOpen,
  Cpu,
  Fan,
  Flame,
  Gamepad2,
  HardDrive,
  Keyboard,
  Layers,
  Mic,
  MicOff,
  Monitor,
  Shield,
  Sparkles,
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

function renderMageOrEmblem(p: HomeLayoutSharedProps, size: number) {
  const ct = p.activeCustomTheme;
  const showMage = (ct?.centerpiece_mode ?? "mage-ring") !== "emblem";
  if (showMage) {
    return (
      <SpellbookMage
        variant={ct?.mage_variant ?? "classic"}
        hairStyle={ct?.mage_hair_style}
        hairHex={ct?.mage_hair_hex}
        headgear={ct?.mage_headgear}
        backFx={ct?.mage_back_fx}
        weapon={ct?.mage_weapon}
        faceMark={ct?.mage_face_mark}
        eyeLeftHex={ct?.mage_eye_left_hex}
        eyeRightHex={ct?.mage_eye_right_hex}
        cloakHex={ct?.mage_cloak_hex}
        trimHex={ct?.mage_trim_hex}
        familiar={ct?.mage_familiar}
        expression={ct?.mage_expression}
        overdriveEnabled={ct?.mage_overdrive_enabled}
        overdriveHeadgear={ct?.mage_overdrive_headgear}
        overdriveBackFx={ct?.mage_overdrive_back_fx}
        overdriveWeapon={ct?.mage_overdrive_weapon}
        overdriveFaceMark={ct?.mage_overdrive_face_mark}
        overdriveEyeHex={ct?.mage_overdrive_eye_hex}
        mood={p.mageMood}
        size={size}
      />
    );
  }
  if (p.activeEmblemUrl) {
    return (
      <img
        src={p.activeEmblemUrl}
        alt=""
        style={{ width: Math.round(size * 0.84), height: Math.round(size * 0.84), objectFit: "cover", borderRadius: "50%" }}
      />
    );
  }
  return <Sparkles size={Math.round(size * 0.36)} style={{ color: "var(--accent)" }} />;
}

function GrimoireCornerFiligree() {
  const path = "M2,18 L2,4 Q2,2 4,2 L18,2 M6,13 L6,6 L13,6";
  return (
    <>
      <svg className="grimoire-corner tl" viewBox="0 0 22 22" aria-hidden="true">
        <path d={path} fill="none" stroke="var(--accent)" strokeWidth="1.5" strokeLinecap="round" opacity="0.72" />
        <circle cx="6" cy="6" r="1.5" fill="var(--accent-2)" />
      </svg>
      <svg className="grimoire-corner tr" viewBox="0 0 22 22" aria-hidden="true">
        <path d={path} fill="none" stroke="var(--accent)" strokeWidth="1.5" strokeLinecap="round" opacity="0.72" />
        <circle cx="6" cy="6" r="1.5" fill="var(--accent-2)" />
      </svg>
      <svg className="grimoire-corner bl" viewBox="0 0 22 22" aria-hidden="true">
        <path d={path} fill="none" stroke="var(--accent)" strokeWidth="1.5" strokeLinecap="round" opacity="0.72" />
        <circle cx="6" cy="6" r="1.5" fill="var(--accent-2)" />
      </svg>
      <svg className="grimoire-corner br" viewBox="0 0 22 22" aria-hidden="true">
        <path d={path} fill="none" stroke="var(--accent)" strokeWidth="1.5" strokeLinecap="round" opacity="0.72" />
        <circle cx="6" cy="6" r="1.5" fill="var(--accent-2)" />
      </svg>
    </>
  );
}

/**
 * FANTASY GRIMOIRE HOME LAYOUT
 * An enchanted two-page RPG spellbook spread:
 * - Left folio: Crowned Code Mage Sanctuary, RPG Vitality/Mana bars, & Quick Enchantments
 * - Right folio: Ornate Power Stances, GPU Realms, Screen/Cell/Light Seals & Thermal Chronicle
 */
export function FantasyGrimoireHome(p: HomeLayoutSharedProps) {
  const { config, caps, tel, activeProfile, lore } = p;
  const gpuSleeping = tel.hw_gpu_eco === true || config.gpu_mode === "eco";
  const shortModel = caps.device_model.replace(/^ASUS\s+/i, "");
  const hudLabel = !config.hud.enabled ? "Off" : config.hud.game_only ? "Armed" : "On";
  const ramUsedGb = tel.ram_used_mb / 1024;
  const ramTotalGb = tel.ram_total_mb / 1024;
  const ramPct = tel.ram_total_mb > 0 ? Math.min(100, Math.round((tel.ram_used_mb / tel.ram_total_mb) * 100)) : 0;
  const battPct = Math.max(0, Math.min(100, tel.battery_percent ?? 0));
  const moodTitle =
    p.mageMood === "overdrive"
      ? "AWAKENED OVERDRIVE"
      : p.mageMood === "charging"
        ? "CHANNELING MANA"
        : p.mageMood === "active"
          ? "CASTING ACTIVE"
          : "ARCANE SANCTUARY";

  return (
    <div className="grimoire-spread-root">
      <div className="grimoire-spread-grid">
        {/* LEFT FOLIO: MAGE SANCTUARY & RPG STATUS BARS */}
        <section className="card grimoire-folio grimoire-folio-left">
          <GrimoireCornerFiligree />

          <div className="grimoire-folio-head">
            <span className="grimoire-chapter-tag">
              <BookOpen size={12} /> FOLIO I · GUARDIAN
            </span>
            <span className="grimoire-rank-pill">{moodTitle}</span>
          </div>

          {/* Crowned Code Mage Medallion */}
          <div className="grimoire-medallion-stage">
            <div className="grimoire-rune-halo">
              <svg className="grimoire-halo-svg" viewBox="0 0 180 180" aria-hidden="true">
                <circle
                  cx="90"
                  cy="90"
                  r="82"
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="1"
                  strokeDasharray="3 6"
                  opacity="0.55"
                />
                <circle
                  cx="90"
                  cy="90"
                  r="72"
                  fill="none"
                  stroke="var(--accent-2)"
                  strokeWidth="1.2"
                  strokeDasharray="18 10 4 10"
                  opacity="0.6"
                />
                <polygon
                  points="90,3 95,12 85,12"
                  fill="var(--accent)"
                  opacity="0.85"
                />
                <polygon
                  points="90,177 95,168 85,168"
                  fill="var(--accent-2)"
                  opacity="0.85"
                />
              </svg>
              <div className="grimoire-mage-core">{renderMageOrEmblem(p, 122)}</div>
            </div>

            <div style={{ textAlign: "center", marginTop: 8 }}>
              <div style={{ fontFamily: "var(--font-display)", fontSize: 18, fontWeight: 800, letterSpacing: "0.02em" }}>
                {shortModel}
              </div>
              <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                <span style={{ color: "var(--accent)", fontWeight: 700 }}>{lore.badge}</span>
                {" · "}
                {caps.bios_version}
              </div>
            </div>
          </div>

          {/* RPG Vitality / Essence / Mana / Reserve Bars */}
          <div className="grimoire-rpg-bars">
            <button type="button" className="grimoire-stat-row" onClick={() => p.onOpenPage("performance")}>
              <div className="grimoire-stat-top">
                <span className="grimoire-stat-name">
                  <Flame size={12} style={{ color: "var(--accent)" }} /> CPU Vitality
                </span>
                <span className="grimoire-stat-val">
                  {tel.cpu_temp_c != null ? `${Math.round(tel.cpu_temp_c)}°C` : "—"} ·{" "}
                  {tel.cpu_watts != null ? `${Math.round(tel.cpu_watts)}W` : "—"}
                </span>
              </div>
              <div className="grimoire-bar-track">
                <div className="grimoire-bar-fill primary" style={{ width: `${Math.max(6, Math.min(100, p.cpuPct))}%` }} />
              </div>
            </button>

            <button type="button" className="grimoire-stat-row" onClick={() => p.onOpenPage("display")}>
              <div className="grimoire-stat-top">
                <span className="grimoire-stat-name">
                  <Sparkles size={12} style={{ color: "var(--accent-2)" }} /> GPU Essence
                </span>
                <span className="grimoire-stat-val" style={{ color: gpuSleeping ? "var(--accent-2)" : "var(--text-primary)" }}>
                  {gpuSleeping
                    ? "ECO · 0W"
                    : `${tel.gpu_temp_c != null ? `${Math.round(tel.gpu_temp_c)}°C` : "Idle"} · ${tel.gpu_watts != null ? `${Math.round(tel.gpu_watts)}W` : "—"}`}
                </span>
              </div>
              <div className="grimoire-bar-track">
                <div
                  className="grimoire-bar-fill secondary"
                  style={{ width: `${gpuSleeping ? 10 : Math.max(8, Math.min(100, p.gpuPct))}%` }}
                />
              </div>
            </button>

            <button type="button" className="grimoire-stat-row" onClick={() => p.onOpenPage("battery")}>
              <div className="grimoire-stat-top">
                <span className="grimoire-stat-name">
                  <BatteryCharging size={12} style={{ color: "var(--accent)" }} /> Mana Vessel
                </span>
                <span className="grimoire-stat-val">
                  {battPct}% · {tel.power_source === "battery" ? "Battery" : `Cap ${config.charge_once_to_100 ? 100 : config.charge_limit_percent}%`}
                </span>
              </div>
              <div className="grimoire-bar-track">
                <div className="grimoire-bar-fill mana" style={{ width: `${battPct}%` }} />
              </div>
            </button>

            <div className="grimoire-stat-row static">
              <div className="grimoire-stat-top">
                <span className="grimoire-stat-name">
                  <Shield size={12} style={{ color: "var(--accent-2)" }} /> Arcane Memory
                </span>
                <span className="grimoire-stat-val">
                  {ramUsedGb.toFixed(1)} / {ramTotalGb.toFixed(0)} GB ({ramPct}%)
                </span>
              </div>
              <div className="grimoire-bar-track">
                <div className="grimoire-bar-fill secondary" style={{ width: `${ramPct}%` }} />
              </div>
            </div>
          </div>

          {/* Quick Enchantments 2x3 Grid */}
          <div>
            <div className="grimoire-section-label">QUICK ENCHANTMENTS</div>
            <div className="grimoire-enchant-grid">
              <button
                type="button"
                className={`dock-btn ${config.touchpad_enabled ? "active" : ""}`}
                onClick={p.onToggleTouchpad}
              >
                Touchpad: {config.touchpad_enabled ? "On" : "Off"}
              </button>
              <button
                type="button"
                className={`dock-btn ${p.micMuted ? "active-2" : ""}`}
                onClick={p.onToggleMic}
                style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 4 }}
              >
                {p.micMuted ? <MicOff size={11} /> : <Mic size={11} />}
                {p.micMuted ? "Muted" : "Mic Live"}
              </button>
              <button
                type="button"
                className={`dock-btn ${config.fn_lock ? "active" : ""}`}
                onClick={p.onToggleFnLock}
              >
                Fn-Lock: {config.fn_lock ? "On" : "Off"}
              </button>
              <button
                type="button"
                className={`dock-btn ${config.hud.enabled ? "active" : ""}`}
                onClick={p.onToggleHud}
              >
                HUD: {hudLabel}
              </button>
              <button
                type="button"
                className={`dock-btn ${activeProfile.apply_custom_fans ? "active-2" : ""}`}
                onClick={p.onToggleCustomFans}
              >
                Fans: {activeProfile.apply_custom_fans ? "Custom" : "Auto"}
              </button>
              <button
                type="button"
                className="dock-btn"
                onClick={() => p.onOpenPage("games")}
                style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 4 }}
              >
                <Gamepad2 size={11} /> Games ({config.automation.app_rules.length})
              </button>
            </div>
            {p.homeActionMsg && (
              <div style={{ fontSize: 11, color: "var(--accent)", fontWeight: 600, marginTop: 7, textAlign: "center" }}>
                {p.homeActionMsg}
              </div>
            )}
          </div>
        </section>

        {/* RIGHT FOLIO: SPELLCASTING CONTROLS & THERMAL CHRONICLE */}
        <section className="card grimoire-folio grimoire-folio-right">
          <GrimoireCornerFiligree />

          <div className="grimoire-folio-head">
            <span className="grimoire-chapter-tag">
              <Sparkles size={12} /> FOLIO II · SPELLCASTING &amp; SEALS
            </span>
            <span style={{ fontSize: 11, color: "var(--text-muted)", fontVariantNumeric: "tabular-nums" }}>
              Fans {(tel.cpu_fan_rpm ?? 0).toLocaleString()} / {(tel.gpu_fan_rpm ?? 0).toLocaleString()} RPM
            </span>
          </div>

          {/* Power Stance Crest Cards */}
          <div>
            <div className="grimoire-section-label">
              I. {lore.dockTitles?.power ?? "POWER STANCE"} · CEILING {activeProfile.spl_watts}W / {activeProfile.cpu_temp_limit_c}°C
            </div>
            <div className="grimoire-stance-grid">
              {(
                [
                  { id: "silent", hint: "Whisper · Battery" },
                  { id: "balanced", hint: "Adaptive · Everyday" },
                  { id: "turbo", hint: "Unleashed · Peak FPS" },
                ] as const
              ).map((s) => {
                const active = config.performance_mode === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    className={`grimoire-crest-btn ${active ? "active" : ""}`}
                    onClick={() => p.onSetPerformanceMode(s.id)}
                  >
                    <span className="grimoire-crest-title">{lore.perfLabels[s.id]}</span>
                    <span className="grimoire-crest-hint">{s.hint}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* GPU Realm Switcher */}
          <div>
            <div className="grimoire-section-label" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span>II. {lore.dockTitles?.gpu ?? "GPU REALM"}</span>
              <span style={{ color: "var(--accent-2)" }}>
                {p.muxRebootPending
                  ? "Restart Pending"
                  : tel.hw_gpu_eco === true
                    ? "dGPU Sleeping (0W)"
                    : config.gpu_mode === "ultimate"
                      ? "Direct MUX"
                      : "Hybrid Optimus"}
              </span>
            </div>
            <div className="grimoire-realm-grid">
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
          </div>

          {/* Display, Battery Seal & Illumination Split */}
          <div className="grimoire-seals-grid">
            <div className="grimoire-seal-box">
              <div className="grimoire-seal-head">
                <span>
                  <Monitor size={12} /> Display Optics
                </span>
                <span style={{ color: "var(--accent)", fontWeight: 800 }}>{config.screen_brightness}%</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                <Sun size={12} style={{ color: "var(--accent)", flexShrink: 0 }} />
                <input
                  type="range"
                  min={5}
                  max={100}
                  value={config.screen_brightness}
                  onChange={(e) => p.onScreenBrightness(Number(e.target.value))}
                  style={{ flex: 1 }}
                />
              </div>
              <div className="dock-pills" style={{ gap: 5 }}>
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
                    onClick={p.onToggleOverdrive}
                  >
                    OD
                  </button>
                )}
              </div>
            </div>

            <div className="grimoire-seal-box">
              <div className="grimoire-seal-head">
                <span>
                  <Keyboard size={12} /> Cell Seal &amp; Runes
                </span>
                <span style={{ color: "var(--accent-2)", fontWeight: 800 }}>
                  Cap {config.charge_once_to_100 ? 100 : config.charge_limit_percent}%
                </span>
              </div>
              <div className="dock-pills" style={{ gap: 5 }}>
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
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <div className="dock-pills" style={{ flex: 1, gap: 4 }}>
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
                      style={{ padding: "5px 4px", fontSize: 10.5 }}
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
                  style={{ width: 64 }}
                  title={`Keyboard brightness: ${BRIGHTNESS_LABELS[config.aura.brightness] ?? config.aura.brightness}`}
                />
              </div>
            </div>
          </div>

          {/* Live Thermal Chronicle inside Right Folio */}
          <div style={{ marginTop: "auto" }}>
            <TempHistoryChart
              samples={tel.temp_history}
              fpsHistory={tel.fps_history}
              liveFps={tel.fps}
              gpuSleeping={gpuSleeping}
            />
          </div>
        </section>
      </div>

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
              <div className="dock-label" style={{ justifyContent: "space-between", width: "100%" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "var(--accent)" }}>
                  {drv.is_usb || drv.is_removable ? <Usb size={11} /> : <HardDrive size={11} />}
                  {drv.label} ({drv.drive_letter})
                </span>
                <span style={{ fontSize: 9.5, color: "var(--text-muted)" }}>{drv.free_gb.toFixed(0)} GB free</span>
              </div>
            </button>
          ))}
        </section>
      )}
    </div>
  );
}

/**
 * CYBER COCKPIT HOME LAYOUT
 * A sharp, futuristic aerospace / tactical HUD layout:
 * - Top telemetry visor bar with holo-framed Code Mage & 4 live digital readout modules
 * - Balanced 2-column tactical matrix: live waveform oscilloscope + stacked 01..04 command rails
 * - Clean vitals deck below
 */
export function CyberCockpitHome(p: HomeLayoutSharedProps) {
  const { config, caps, tel, activeProfile, lore } = p;
  const gpuSleeping = tel.hw_gpu_eco === true || config.gpu_mode === "eco";
  const shortModel = caps.device_model.replace(/^ASUS\s+/i, "");
  const hudLabel = !config.hud.enabled ? "OFF" : config.hud.game_only ? "ARM" : "ON";
  const ramUsedGb = tel.ram_used_mb / 1024;
  const ramTotalGb = tel.ram_total_mb / 1024;
  const ramPct = tel.ram_total_mb > 0 ? Math.min(100, Math.round((tel.ram_used_mb / tel.ram_total_mb) * 100)) : 0;
  const battPct = Math.max(0, Math.min(100, tel.battery_percent ?? 0));

  return (
    <div className="cyber-hud-root">
      {/* TOP TACTICAL VISOR STRIP */}
      <section className="cyber-panel cyber-visor-bar">
        <div className="cyber-identity-cluster">
          <div className="cyber-holo-frame">{renderMageOrEmblem(p, 62)}</div>
          <div>
            <div className="cyber-sys-code">
              <span className="cyber-live-dot" />
              SYS // {shortModel.toUpperCase()}
            </div>
            <div className="cyber-sys-sub">
              <span>{caps.bios_version}</span>
              <span>·</span>
              <span style={{ color: "var(--accent)" }}>{lore.badge.toUpperCase()}</span>
              <span>·</span>
              <span>{caps.display.current_hz}HZ</span>
            </div>
          </div>
        </div>

        <div className="cyber-readout-grid">
          <button type="button" className="cyber-readout-cell" onClick={() => p.onOpenPage("performance")}>
            <div className="cyber-cell-k">CPU // CORE</div>
            <div className="cyber-cell-v">{tel.cpu_temp_c != null ? `${Math.round(tel.cpu_temp_c)}°C` : "--"}</div>
            <div className="cyber-cell-s">
              {tel.cpu_watts != null ? `${Math.round(tel.cpu_watts)}W` : "--"} · {(tel.cpu_fan_rpm ?? 0).toLocaleString()} RPM
            </div>
            <div className="cyber-cell-bar">
              <span style={{ width: `${Math.max(5, Math.min(100, p.cpuPct))}%`, background: "var(--accent)" }} />
            </div>
          </button>

          <button type="button" className="cyber-readout-cell" onClick={() => p.onOpenPage("display")}>
            <div className="cyber-cell-k">GPU // UNIT</div>
            <div className="cyber-cell-v" style={{ color: gpuSleeping ? "var(--accent-2)" : "var(--text-primary)" }}>
              {gpuSleeping ? "ECO" : tel.gpu_temp_c != null ? `${Math.round(tel.gpu_temp_c)}°C` : "IDLE"}
            </div>
            <div className="cyber-cell-s">
              {gpuSleeping
                ? "SLEEP // 0W"
                : `${tel.gpu_watts != null ? `${Math.round(tel.gpu_watts)}W · ` : ""}${(tel.gpu_fan_rpm ?? 0).toLocaleString()} RPM`}
            </div>
            <div className="cyber-cell-bar">
              <span style={{ width: `${gpuSleeping ? 8 : Math.max(8, Math.min(100, p.gpuPct))}%`, background: "var(--accent-2)" }} />
            </div>
          </button>

          <button type="button" className="cyber-readout-cell" onClick={() => p.onOpenPage("battery")}>
            <div className="cyber-cell-k">CELL // PWR</div>
            <div className="cyber-cell-v">{battPct}%</div>
            <div className="cyber-cell-s">
              {tel.power_source === "battery" ? "DISCHARGE" : `AC · CAP ${config.charge_once_to_100 ? 100 : config.charge_limit_percent}%`}
            </div>
            <div className="cyber-cell-bar">
              <span style={{ width: `${battPct}%`, background: "var(--accent)" }} />
            </div>
          </button>

          <div className="cyber-readout-cell static">
            <div className="cyber-cell-k">MEM // RAM</div>
            <div className="cyber-cell-v">{ramPct}%</div>
            <div className="cyber-cell-s">
              {ramUsedGb.toFixed(1)} / {ramTotalGb.toFixed(0)} GB
            </div>
            <div className="cyber-cell-bar">
              <span style={{ width: `${ramPct}%`, background: "var(--accent-2)" }} />
            </div>
          </div>
        </div>
      </section>

      {/* MIDDLE TACTICAL MATRIX: SCOPE + STACKED COMMAND CONSOLES */}
      <section className="cyber-matrix-grid">
        {/* LEFT: LIVE WAVEFORM MONITOR + AUX SWITCH BUS */}
        <div className="cyber-left-col">
          <div className="cyber-panel" style={{ padding: "12px 14px", flex: 1, display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="cyber-rail-head">
              <span>
                <Activity size={12} /> SCOPE // THERMAL &amp; FRAME WAVEFORM
              </span>
              <span style={{ color: "var(--accent-2)" }}>
                {tel.fps != null && tel.fps > 0 ? `${Math.round(tel.fps)} FPS LIVE` : "TELEMETRY LOCK"}
              </span>
            </div>
            <div style={{ flex: 1 }}>
              <TempHistoryChart
                samples={tel.temp_history}
                fpsHistory={tel.fps_history}
                liveFps={tel.fps}
                gpuSleeping={gpuSleeping}
              />
            </div>
          </div>

          <div className="cyber-panel" style={{ padding: "11px 14px" }}>
            <div className="cyber-rail-head" style={{ marginBottom: 8 }}>
              <span>AUX // SUBSYSTEM SWITCHES</span>
              {p.homeActionMsg && <span style={{ color: "var(--accent)" }}>{p.homeActionMsg}</span>}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              <button
                type="button"
                className={`cyber-key-btn ${config.touchpad_enabled ? "active" : ""}`}
                onClick={p.onToggleTouchpad}
              >
                TPAD:{config.touchpad_enabled ? "ON" : "OFF"}
              </button>
              <button
                type="button"
                className={`cyber-key-btn ${p.micMuted ? "active-2" : ""}`}
                onClick={p.onToggleMic}
              >
                MIC:{p.micMuted ? "MUTE" : "LIVE"}
              </button>
              <button
                type="button"
                className={`cyber-key-btn ${config.fn_lock ? "active" : ""}`}
                onClick={p.onToggleFnLock}
              >
                FN-LK:{config.fn_lock ? "ON" : "OFF"}
              </button>
              <button
                type="button"
                className={`cyber-key-btn ${config.hud.enabled ? "active" : ""}`}
                onClick={p.onToggleHud}
              >
                HUD:{hudLabel}
              </button>
              <button
                type="button"
                className={`cyber-key-btn ${activeProfile.apply_custom_fans ? "active-2" : ""}`}
                onClick={p.onToggleCustomFans}
              >
                FANS:{activeProfile.apply_custom_fans ? "CUSTOM" : "BIOS"}
              </button>
              {caps.supports_visual && (
                <button
                  type="button"
                  className="cyber-key-btn"
                  disabled={p.visualBusy}
                  onClick={p.onCycleVisual}
                >
                  VIS:{config.visual_mode.toUpperCase()}
                </button>
              )}
              <button
                type="button"
                className="cyber-key-btn"
                onClick={() => p.onOpenPage("games")}
              >
                GAMES[{config.automation.app_rules.length}]
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT: 01..04 STACKED COMMAND RAILS */}
        <div className="cyber-right-col">
          {/* 01 POWER */}
          <div className="cyber-panel cyber-rail">
            <div className="cyber-rail-head">
              <span>01 // POWER ENVELOPE</span>
              <span style={{ color: "var(--accent)" }}>
                {activeProfile.spl_watts}W / {activeProfile.cpu_temp_limit_c}°C
              </span>
            </div>
            <div className="cyber-seg-row">
              {(["silent", "balanced", "turbo"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`cyber-key-btn wide ${config.performance_mode === m ? "active" : ""}`}
                  onClick={() => p.onSetPerformanceMode(m)}
                >
                  {lore.perfLabels[m]}
                </button>
              ))}
            </div>
          </div>

          {/* 02 GPU */}
          <div className="cyber-panel cyber-rail">
            <div className="cyber-rail-head">
              <span>02 // GPU ROUTING MATRIX</span>
              <span style={{ color: "var(--accent-2)" }}>
                {p.muxRebootPending
                  ? "REBOOT REQ"
                  : tel.hw_gpu_eco === true
                    ? "DGPU OFF"
                    : config.gpu_mode === "ultimate"
                      ? "MUX DIRECT"
                      : "HYBRID"}
              </span>
            </div>
            <div className="cyber-seg-row">
              {(["eco", "standard", "optimized", "ultimate"] as GpuMode[]).map((g) => {
                const unsupported =
                  (g === "ultimate" && !caps.supports_gpu_mux) ||
                  ((g === "eco" || g === "optimized") && !caps.supports_gpu_eco);
                return (
                  <button
                    key={g}
                    type="button"
                    className={`cyber-key-btn wide ${config.gpu_mode === g ? "active-2" : ""}`}
                    style={{ opacity: unsupported ? 0.35 : 1, cursor: unsupported ? "not-allowed" : "pointer" }}
                    disabled={p.gpuBusy || unsupported}
                    onClick={() => p.onRequestGpuMode(g)}
                  >
                    {lore.gpuLabels[g]}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 03 OPTICS */}
          <div className="cyber-panel cyber-rail">
            <div className="cyber-rail-head">
              <span>03 // DISPLAY OPTICS</span>
              <span style={{ color: "var(--accent)" }}>
                {caps.display.current_hz}HZ · LUM {config.screen_brightness}%
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div className="cyber-seg-row" style={{ flex: "0 0 auto" }}>
                {caps.display.available_hz.map((hz) => (
                  <button
                    key={hz}
                    type="button"
                    className={`cyber-key-btn ${caps.display.current_hz === hz ? "active" : ""}`}
                    onClick={() => p.onSetRefreshRate(hz)}
                  >
                    {hz}Hz
                  </button>
                ))}
                {caps.supports_overdrive && (
                  <button
                    type="button"
                    className={`cyber-key-btn ${config.screen_overdrive ? "active-2" : ""}`}
                    onClick={p.onToggleOverdrive}
                  >
                    OD
                  </button>
                )}
              </div>
              <input
                type="range"
                min={5}
                max={100}
                value={config.screen_brightness}
                onChange={(e) => p.onScreenBrightness(Number(e.target.value))}
                style={{ flex: 1 }}
              />
            </div>
          </div>

          {/* 04 CELL CAP & ILLUMINATION */}
          <div className="cyber-panel cyber-rail">
            <div className="cyber-rail-head">
              <span>04 // CELL CAP &amp; CHASSIS RGB</span>
              <span style={{ color: "var(--accent-2)" }}>
                CAP {config.charge_once_to_100 ? 100 : config.charge_limit_percent}% · LED {BRIGHTNESS_LABELS[config.aura.brightness] ?? config.aura.brightness}
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <div className="cyber-seg-row" style={{ flex: "0 0 auto" }}>
                {[60, 80, 100].map((cap) => (
                  <button
                    key={cap}
                    type="button"
                    className={`cyber-key-btn ${!config.charge_once_to_100 && config.charge_limit_percent === cap ? "active" : ""}`}
                    onClick={() => p.onSetBatteryLimit(cap)}
                  >
                    {cap}%
                  </button>
                ))}
              </div>
              <div className="cyber-seg-row" style={{ flex: 1 }}>
                {(
                  [
                    { id: "static", label: "Static" },
                    { id: "breathe", label: "Pulse" },
                    { id: "keypressripple", label: "Ripple" },
                  ] as { id: AuraMode; label: string }[]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`cyber-key-btn wide ${!config.aura.accent_sync && config.aura.mode === item.id ? "active" : ""}`}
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
                style={{ width: 68 }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* BOTTOM SYSTEM VITALS BUS */}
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
              className="cyber-panel"
              onClick={() => p.onOpenDrive(drv.drive_letter)}
              style={{ cursor: "pointer", textAlign: "left", padding: "9px 12px" }}
            >
              <div className="cyber-rail-head">
                <span style={{ color: "var(--accent)" }}>
                  {drv.is_usb || drv.is_removable ? <Usb size={11} /> : <HardDrive size={11} />}
                  {" "}{drv.drive_letter} {drv.label}
                </span>
                <span>{drv.free_gb.toFixed(0)} GB FREE</span>
              </div>
            </button>
          ))}
        </section>
      )}
    </div>
  );
}
