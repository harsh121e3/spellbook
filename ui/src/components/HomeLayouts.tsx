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
  Lock,
  Mic,
  MicOff,
  Monitor,
  Moon,
  MousePointer,
  Shield,
  Sparkles,
  Sun,
  Usb,
  Zap,
} from "lucide-react";
import abyssArt from "../assets/crests/abyssal-deep.jpg";
import wyrmArt from "../assets/crests/alabaster-wyrm.jpg";
import sorceressArt from "../assets/crests/arcane-sorceress.jpg";
import vampireArt from "../assets/crests/crimson-nocturne.jpg";
import roninArt from "../assets/crests/neon-ronin.jpg";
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
import { AlabasterWyrmCrest } from "./AlabasterWyrmCrest";
import { ArcaneSorceressMage } from "./ArcaneSorceressMage";
import { AbyssalDeepCrest, CrimsonNocturneCrest, NeonRoninCrest } from "./MythicCrests";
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

function getCenterpieceArtBackdrop(p: HomeLayoutSharedProps): { src: string; pos: string } | null {
  if (!p.activeCustomTheme) {
    switch (p.config.theme) {
      case "alabaster-wyrm":
        return { src: wyrmArt, pos: "center 34%" };
      case "arcane":
        return { src: sorceressArt, pos: "center 20%" };
      case "crimson-nocturne":
        return { src: vampireArt, pos: "center 24%" };
      case "abyssal-deep":
        return { src: abyssArt, pos: "center 38%" };
      case "neon-ronin":
        return { src: roninArt, pos: "center 30%" };
      default:
        return null;
    }
  }
  if (p.activeEmblemUrl) {
    return { src: p.activeEmblemUrl, pos: "center 24%" };
  }
  return null;
}

function renderMageOrEmblem(p: HomeLayoutSharedProps, size: number) {
  const ct = p.activeCustomTheme;
  const loadPct = Math.max(p.cpuPct, p.gpuPct);
  const fanRpm = Math.max(p.tel.cpu_fan_rpm ?? 0, p.tel.gpu_fan_rpm ?? 0);
  if (!ct) {
    if (p.config.theme === "alabaster-wyrm") {
      return <AlabasterWyrmCrest mode={p.config.performance_mode} loadPct={loadPct} fanRpm={fanRpm} size={size} compact={size < 100} />;
    }
    if (p.config.theme === "abyssal-deep") {
      return <AbyssalDeepCrest mode={p.config.performance_mode} loadPct={loadPct} fanRpm={fanRpm} size={size} compact={size < 100} />;
    }
    if (p.config.theme === "crimson-nocturne") {
      return <CrimsonNocturneCrest mode={p.config.performance_mode} loadPct={loadPct} fanRpm={fanRpm} size={size} compact={size < 100} />;
    }
    if (p.config.theme === "neon-ronin") {
      return <NeonRoninCrest mode={p.config.performance_mode} loadPct={loadPct} fanRpm={fanRpm} size={size} compact={size < 100} />;
    }
    if (p.config.theme === "arcane") {
      return (
        <ArcaneSorceressMage
          mood={p.mageMood}
          loadPct={loadPct}
          fanRpm={fanRpm}
          soundEnabled={p.config.startup_sound}
          onBattery={p.tel.power_source === "battery"}
          size={size}
        />
      );
    }
  }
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
        loadPct={loadPct}
        fanRpm={fanRpm}
        soundEnabled={p.config.startup_sound}
        onBattery={p.tel.power_source === "battery"}
        arcaneEnchanted={p.config.theme === "arcane" && !ct}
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

function ExternalDrivesRow({
  drives,
  onOpenDrive,
  variant = "default",
}: {
  drives: TelemetrySnapshot["external_drives"];
  onOpenDrive: (letter: string) => void;
  variant?: "default" | "cyber" | "zen";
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
      {drives.map((drv) => (
        <button
          key={drv.drive_letter}
          type="button"
          className={variant === "cyber" ? "cyber-panel" : variant === "zen" ? "zen-drive-pill" : "footer-pill"}
          onClick={() => onOpenDrive(drv.drive_letter)}
          style={{ cursor: "pointer", textAlign: "left", width: "100%", padding: variant === "cyber" ? "9px 12px" : undefined }}
        >
          <div
            className={variant === "cyber" ? "cyber-rail-head" : "dock-label"}
            style={{ justifyContent: "space-between", width: "100%" }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "var(--accent)" }}>
              {drv.is_usb || drv.is_removable ? <Usb size={11} /> : <HardDrive size={11} />}
              {drv.label} ({drv.drive_letter})
            </span>
            <span style={{ fontSize: 9.5, color: "var(--text-muted)" }}>{drv.free_gb.toFixed(0)} GB free</span>
          </div>
        </button>
      ))}
    </section>
  );
}

/**
 * 2. G-HELPER FOCUS — REFINED PRECISION BENTO STUDIO
 * Asymmetric luxury hardware deck:
 * - Full-width precision status ribbon
 * - Left Spotlight Monolith (specular pedestal, live CPU/GPU micro-arcs, 2×3 Control Center switches)
 * - Right Sculpted Bento Studio (3 mode-tinted profile cards, live GPU signal diagram + crisp 2×2 grid,
 *   luminous filled brightness track, 10-segment battery meter, cleanly stacked Keyboard Aura bar)
 */
export function GHelperFocusHome(p: HomeLayoutSharedProps) {
  const { config, caps, tel, activeProfile, lore } = p;
  const gpuSleeping = tel.hw_gpu_eco === true || config.gpu_mode === "eco";
  const shortModel = caps.device_model.replace(/^ASUS\s+/i, "");
  const hudLabel = !config.hud.enabled ? "Off" : config.hud.game_only ? "Auto" : "On";
  const batPct = Math.max(0, Math.min(100, tel.battery_percent ?? 80));
  const activeCap = config.charge_once_to_100 ? 100 : config.charge_limit_percent;
  const maxFanRpm = Math.max(tel.cpu_fan_rpm ?? 0, tel.gpu_fan_rpm ?? 0);
  const heroArt = getCenterpieceArtBackdrop(p);

  const arcC = 150.8;
  const cpuArcFill = arcC * (1 - Math.max(0.06, Math.min(1, p.cpuPct / 100)));
  const gpuArcFill = arcC * (1 - (gpuSleeping ? 0.08 : Math.max(0.06, Math.min(1, p.gpuPct / 100))));

  const perfMeta: Record<"silent" | "balanced" | "turbo", { sub: string; watt: string }> = {
    silent: { sub: "Whisper · Battery", watt: `${config.silent_profile.spl_watts}W` },
    balanced: { sub: "Adaptive · Daily", watt: `${config.balanced_profile.spl_watts}W` },
    turbo: { sub: "Unleashed · Peak", watt: `${config.turbo_profile.spl_watts}W` },
  };

  const auraPreviewBg =
    config.aura.brightness === 0
      ? "rgba(100, 116, 139, 0.22)"
      : config.aura.accent_sync
        ? caps.windows_accent_hex
        : config.aura.mode === "colorcycle"
          ? "linear-gradient(90deg, #FF2E4C, #FACC15, #2EE59D, #00E5FF, #C892FF)"
          : `linear-gradient(90deg, ${config.aura.color1_hex}, ${config.aura.color2_hex})`;

  return (
    <div className="focus-home-root">
      {/* PRECISION STATUS RIBBON */}
      <div className="focus-ribbon">
        <div style={{ display: "flex", alignItems: "center", gap: 9, flexWrap: "wrap" }}>
          <span className="focus-live-dot" data-ac={tel.power_source !== "battery"} />
          <span style={{ fontFamily: "var(--font-display)", fontSize: 15, fontWeight: 800, color: "var(--text-primary)", letterSpacing: "-0.01em" }}>
            {shortModel}
          </span>
          <span className="focus-chip">{caps.bios_version}</span>
          <span className="focus-chip accent">{lore.badge}</span>
          <span className="focus-chip">
            {caps.display.width}×{caps.display.height} · {caps.display.current_hz} Hz
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 11, color: "var(--text-muted)", fontVariantNumeric: "tabular-nums" }}>
          <span>{tel.power_source === "battery" ? "On Battery" : tel.power_source === "usbc" ? "USB-C PD" : "AC Power"}</span>
          <span style={{ opacity: 0.35 }}>·</span>
          <span>{maxFanRpm.toLocaleString()} RPM</span>
          {p.homeActionMsg && (
            <>
              <span style={{ opacity: 0.35 }}>·</span>
              <span style={{ color: "var(--accent)", fontWeight: 700 }}>{p.homeActionMsg}</span>
            </>
          )}
        </div>
      </div>

      {/* ASYMMETRIC PRECISION BENTO DECK */}
      <section className="focus-bento-stage">
        {/* LEFT SPOTLIGHT MONOLITH */}
        <aside className="card focus-monolith">
          <div className="focus-pedestal">
            {heroArt && (
              <div className="shared-hero-art-bleed focus-art-bleed" aria-hidden="true">
                <img src={heroArt.src} alt="" draggable={false} style={{ objectPosition: heroArt.pos }} />
              </div>
            )}
            <div className="focus-pedestal-halo" />
            <div style={{ position: "relative", zIndex: 1 }}>{renderMageOrEmblem(p, 178)}</div>
            <div className="focus-pedestal-badge" style={{ position: "relative", zIndex: 2 }}>
              <span>{lore.perfLabels[config.performance_mode]}</span>
              <span style={{ opacity: 0.4 }}>·</span>
              <span>{activeProfile.spl_watts}W</span>
            </div>
          </div>

          {/* DUAL RADIAL MICRO-ARCS (CPU & GPU) */}
          <div className="focus-arc-pair">
            <button type="button" className="focus-arc-tile" onClick={() => p.onOpenPage("performance")}>
              <div className="focus-arc-ring-wrap">
                <svg viewBox="0 0 60 60" width="52" height="52">
                  <circle cx="30" cy="30" r="24" fill="none" stroke="var(--border-subtle)" strokeWidth="4" />
                  <circle
                    cx="30"
                    cy="30"
                    r="24"
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth="4.4"
                    strokeLinecap="round"
                    strokeDasharray={arcC}
                    strokeDashoffset={cpuArcFill}
                    transform="rotate(-90 30 30)"
                    style={{ transition: "stroke-dashoffset 0.5s ease" }}
                  />
                </svg>
                <span className="focus-arc-val">
                  {tel.cpu_temp_c != null ? `${Math.round(tel.cpu_temp_c)}°` : "—"}
                </span>
              </div>
              <div className="focus-arc-meta">
                <span className="focus-arc-name">CPU</span>
                <span className="focus-arc-sub">{tel.cpu_watts != null ? `${Math.round(tel.cpu_watts)}W` : "—"}</span>
              </div>
            </button>

            <button type="button" className="focus-arc-tile" onClick={() => p.onOpenPage("display")}>
              <div className="focus-arc-ring-wrap">
                <svg viewBox="0 0 60 60" width="52" height="52">
                  <circle cx="30" cy="30" r="24" fill="none" stroke="var(--border-subtle)" strokeWidth="4" />
                  <circle
                    cx="30"
                    cy="30"
                    r="24"
                    fill="none"
                    stroke="var(--accent-2)"
                    strokeWidth="4.4"
                    strokeLinecap="round"
                    strokeDasharray={arcC}
                    strokeDashoffset={gpuArcFill}
                    transform="rotate(-90 30 30)"
                    style={{ transition: "stroke-dashoffset 0.5s ease" }}
                  />
                </svg>
                <span className="focus-arc-val" style={{ fontSize: gpuSleeping ? 10 : 12.5, color: gpuSleeping ? "var(--accent-2)" : "var(--text-primary)" }}>
                  {gpuSleeping ? "ECO" : tel.gpu_temp_c != null ? `${Math.round(tel.gpu_temp_c)}°` : "IDLE"}
                </span>
              </div>
              <div className="focus-arc-meta">
                <span className="focus-arc-name">GPU</span>
                <span className="focus-arc-sub">
                  {gpuSleeping ? "0W Off" : tel.gpu_watts != null ? `${Math.round(tel.gpu_watts)}W` : "Ready"}
                </span>
              </div>
            </button>
          </div>

          {/* 2x3 CONTROL CENTER TACTILE SWITCHES */}
          <div className="focus-cc-grid">
            <button type="button" className={`focus-cc-btn ${config.touchpad_enabled ? "active" : ""}`} onClick={p.onToggleTouchpad}>
              <MousePointer size={14} />
              <span>Touchpad</span>
              <small>{config.touchpad_enabled ? "On" : "Off"}</small>
            </button>

            <button type="button" className={`focus-cc-btn ${p.micMuted ? "active-2" : ""}`} onClick={p.onToggleMic}>
              {p.micMuted ? <MicOff size={14} /> : <Mic size={14} />}
              <span>Mic</span>
              <small>{p.micMuted ? "Muted" : "Live"}</small>
            </button>

            <button type="button" className={`focus-cc-btn ${config.fn_lock ? "active" : ""}`} onClick={p.onToggleFnLock}>
              <Lock size={14} />
              <span>Fn-Lock</span>
              <small>{config.fn_lock ? "On" : "Off"}</small>
            </button>

            <button type="button" className={`focus-cc-btn ${config.hud.enabled ? "active" : ""}`} onClick={p.onToggleHud}>
              <Layers size={14} />
              <span>FPS HUD</span>
              <small>{hudLabel}</small>
            </button>

            <button type="button" className={`focus-cc-btn ${activeProfile.apply_custom_fans ? "active-2" : ""}`} onClick={p.onToggleCustomFans}>
              <Fan size={14} />
              <span>Fans</span>
              <small>{activeProfile.apply_custom_fans ? "Custom" : "Auto"}</small>
            </button>

            <button type="button" className="focus-cc-btn" onClick={() => p.onOpenPage("games")}>
              <Gamepad2 size={14} />
              <span>Games</span>
              <small>{config.automation.app_rules.length} Armed</small>
            </button>
          </div>
        </aside>

        {/* RIGHT SCULPTED BENTO COMMAND STUDIO */}
        <div className="focus-right-stack">
          {/* 1. HERO SCULPTED 3-CARD PERFORMANCE SELECTOR */}
          <div className="card focus-bento-card">
            <div className="focus-panel-head">
              <span className="dock-label">
                <Zap size={13} /> {lore.dockTitles?.power ?? "Performance Mode"}
              </span>
              <span className="focus-head-meta">
                {tel.manual_override_active
                  ? "Manual override"
                  : `${activeProfile.spl_watts}W sustained · ${activeProfile.cpu_temp_limit_c}°C cap`}
              </span>
            </div>

            <div className="focus-perf-trio">
              {(["silent", "balanced", "turbo"] as const).map((m) => {
                const active = config.performance_mode === m;
                const Icon = m === "silent" ? Moon : m === "balanced" ? Activity : Flame;
                return (
                  <button
                    key={m}
                    type="button"
                    className={`focus-perf-tile mode-${m} ${active ? "active" : ""}`}
                    onClick={() => p.onSetPerformanceMode(m)}
                  >
                    <div className="focus-perf-top">
                      <span className="focus-perf-icon">
                        <Icon size={15} />
                      </span>
                      <span className="focus-perf-watt">{perfMeta[m].watt}</span>
                    </div>
                    <div className="focus-perf-name">{lore.perfLabels[m]}</div>
                    <div className="focus-perf-sub">{perfMeta[m].sub}</div>
                    <div className="focus-perf-rail" />
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. MIDDLE ROW: LIVE GPU SIGNAL BENTO (2x2 ZERO-CLIP!) | LUMINOUS DISPLAY STUDIO */}
          <div className="focus-bento-row-a">
            <div className="card focus-bento-card">
              <div className="focus-panel-head">
                <span className="dock-label">
                  <Cpu size={13} /> {lore.dockTitles?.gpu ?? "GPU Routing"}
                </span>
                <span className="focus-head-badge secondary">
                  {p.muxRebootPending
                    ? "Restart Pending"
                    : tel.hw_gpu_eco === true
                      ? "dGPU Off · 0W"
                      : config.gpu_mode === "ultimate"
                        ? "Direct MUX"
                        : "Hybrid Optimus"}
                </span>
              </div>

              <div className="focus-gpu-flow">
                <span className={`focus-flow-node ${config.gpu_mode !== "ultimate" ? "lit" : ""}`}>iGPU</span>
                <span className={`focus-flow-wire ${config.gpu_mode !== "ultimate" ? "lit" : ""}`} />
                <span className="focus-flow-node hub">MUX</span>
                <span className={`focus-flow-wire ${!gpuSleeping ? "lit-2" : ""}`} />
                <span className={`focus-flow-node ${!gpuSleeping ? "lit-2" : "sleep"}`}>
                  {gpuSleeping ? "dGPU 0W" : "dGPU"}
                </span>
              </div>

              <div className="focus-gpu-grid-2x2">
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
                        padding: "7px 8px",
                        fontSize: 11.5,
                        opacity: unsupported ? 0.38 : 1,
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

            <div className="card focus-bento-card">
              <div className="focus-panel-head">
                <span className="dock-label">
                  <Monitor size={13} /> {lore.dockTitles?.display ?? "Display"}
                </span>
                <span className="focus-head-badge primary">
                  {caps.display.current_hz} Hz {config.screen_overdrive ? "· OD" : ""}
                </span>
              </div>

              <div className="focus-luma-track">
                <div className="focus-luma-fill" style={{ width: `${Math.max(8, config.screen_brightness)}%` }} />
                <div className="focus-luma-overlay">
                  <Sun size={14} />
                  <span>Brightness</span>
                  <strong>{config.screen_brightness}%</strong>
                </div>
                <input
                  type="range"
                  className="focus-luma-input"
                  min={5}
                  max={100}
                  value={config.screen_brightness}
                  onChange={(e) => p.onScreenBrightness(Number(e.target.value))}
                  aria-label="Screen Brightness"
                />
              </div>

              <div className="dock-pills" style={{ gap: 6 }}>
                {caps.display.available_hz.map((hz) => (
                  <button
                    key={hz}
                    type="button"
                    className={`dock-btn ${caps.display.current_hz === hz ? "active" : ""}`}
                    style={{ padding: "7px 8px", fontSize: 11.5 }}
                    onClick={() => p.onSetRefreshRate(hz)}
                  >
                    {hz} Hz
                  </button>
                ))}
                {caps.supports_overdrive && (
                  <button
                    type="button"
                    className={`dock-btn ${config.screen_overdrive ? "active-2" : ""}`}
                    style={{ padding: "7px 9px", fontSize: 11.5 }}
                    title="Panel Overdrive (3 ms response)"
                    onClick={p.onToggleOverdrive}
                  >
                    OD
                  </button>
                )}
                {caps.supports_visual && (
                  <button
                    type="button"
                    className="dock-btn"
                    style={{ padding: "7px 8px", fontSize: 11 }}
                    disabled={p.visualBusy}
                    title="Cycle ASUS GameVisual preset"
                    onClick={p.onCycleVisual}
                  >
                    {config.visual_mode[0].toUpperCase() + config.visual_mode.slice(1)}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* 3. LOWER ROW: 10-SEGMENT BATTERY CARE | CLEAN STACKED KEYBOARD AURA STUDIO */}
          <div className="focus-bento-row-b">
            <div className="card focus-bento-card">
              <div className="focus-panel-head">
                <span className="dock-label">
                  <BatteryCharging size={13} /> {lore.dockTitles?.battery ?? "Battery Care"}
                </span>
                <span className="focus-head-badge primary">
                  {batPct}% · Cap {activeCap}%
                </span>
              </div>

              <div className="focus-bat-segments">
                {Array.from({ length: 10 }, (_, idx) => {
                  const segPct = (idx + 1) * 10;
                  const filled = batPct >= segPct - 4;
                  const capped = segPct > activeCap;
                  return (
                    <span
                      key={idx}
                      className={`focus-bat-seg ${filled ? "filled" : ""} ${capped ? "capped" : ""}`}
                    />
                  );
                })}
              </div>

              <div className="dock-pills" style={{ gap: 6 }}>
                {[60, 80, 100].map((cap) => (
                  <button
                    key={cap}
                    type="button"
                    className={`dock-btn ${!config.charge_once_to_100 && config.charge_limit_percent === cap ? "active" : ""}`}
                    style={{ padding: "7px 6px", fontSize: 11.5 }}
                    onClick={() => p.onSetBatteryLimit(cap)}
                  >
                    Cap {cap}%
                  </button>
                ))}
              </div>
            </div>

            <div className="card focus-bento-card">
              <div className="focus-panel-head">
                <span className="dock-label">
                  <Keyboard size={13} /> {lore.dockTitles?.light ?? "Keyboard Light"}
                </span>
                <button
                  type="button"
                  style={{ background: "none", border: "none", color: "var(--accent)", fontSize: 10.5, fontWeight: 700, cursor: "pointer", padding: 0 }}
                  onClick={() => p.onOpenPage("lighting")}
                >
                  Open Studio →
                </button>
              </div>

              <div
                className="focus-rgb-bar"
                style={{
                  background: auraPreviewBg,
                  opacity: config.aura.brightness === 0 ? 0.28 : 0.62 + config.aura.brightness * 0.12,
                  boxShadow: config.aura.brightness === 0 ? "none" : `0 0 14px ${config.aura.color1_hex}55`,
                }}
              />

              {/* Cleanly aligned 2-row control layout (zero cramped side-by-side wrapping!) */}
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div className="dock-pills" style={{ gap: 5 }}>
                  {(
                    [
                      { id: "static", label: "Static" },
                      { id: "breathe", label: "Breathe" },
                      { id: "keypressripple", label: "Ripple" },
                      { id: "aurora", label: "Aurora" },
                    ] as { id: AuraMode; label: string }[]
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`dock-btn ${!config.aura.accent_sync && config.aura.mode === item.id ? "active" : ""}`}
                      style={{ padding: "5px 6px", fontSize: 10.5 }}
                      onClick={() => p.onQuickLightMode(item.id)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <div className="dock-pills" style={{ gap: 5 }}>
                  {[0, 1, 2, 3].map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      className={`dock-btn ${config.aura.brightness === lvl ? "active-2" : ""}`}
                      style={{ padding: "4px 6px", fontSize: 10 }}
                      onClick={() => p.onSetLightBrightness(lvl)}
                    >
                      {BRIGHTNESS_LABELS[lvl]}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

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

      <ExternalDrivesRow drives={tel.external_drives} onOpenDrive={p.onOpenDrive} />
    </div>
  );
}

function GrimoireCornerFiligree() {
  const path = "M2,19 L2,4 Q2,2 4,2 L19,2 M6.5,13.5 L6.5,6.5 L13.5,6.5";
  return (
    <>
      <svg className="grimoire-corner tl" viewBox="0 0 24 24" aria-hidden="true">
        <path d={path} fill="none" stroke="var(--accent)" strokeWidth="1.4" strokeLinecap="round" opacity="0.78" />
        <polygon points="6.5,4.2 8.8,6.5 6.5,8.8 4.2,6.5" fill="var(--accent-2)" opacity="0.88" />
      </svg>
      <svg className="grimoire-corner tr" viewBox="0 0 24 24" aria-hidden="true">
        <path d={path} fill="none" stroke="var(--accent)" strokeWidth="1.4" strokeLinecap="round" opacity="0.78" />
        <polygon points="6.5,4.2 8.8,6.5 6.5,8.8 4.2,6.5" fill="var(--accent-2)" opacity="0.88" />
      </svg>
      <svg className="grimoire-corner bl" viewBox="0 0 24 24" aria-hidden="true">
        <path d={path} fill="none" stroke="var(--accent)" strokeWidth="1.4" strokeLinecap="round" opacity="0.78" />
        <polygon points="6.5,4.2 8.8,6.5 6.5,8.8 4.2,6.5" fill="var(--accent-2)" opacity="0.88" />
      </svg>
      <svg className="grimoire-corner br" viewBox="0 0 24 24" aria-hidden="true">
        <path d={path} fill="none" stroke="var(--accent)" strokeWidth="1.4" strokeLinecap="round" opacity="0.78" />
        <polygon points="6.5,4.2 8.8,6.5 6.5,8.8 4.2,6.5" fill="var(--accent-2)" opacity="0.88" />
      </svg>
    </>
  );
}

/**
 * 3. FANTASY GRIMOIRE — ILLUMINATED TWO-PAGE ROYAL TOME
 * Reworked with authentic gilded center book-spine seam, double-line manuscript borders,
 * counter-rotating celestial astrolabe rings, sculpted crest stances, luminous gilded sliders,
 * and a seamless borderless-inset thermal chronicle.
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
  const heroArt = getCenterpieceArtBackdrop(p);
  const moodTitle =
    p.mageMood === "overdrive"
      ? "AWAKENED OVERDRIVE"
      : p.mageMood === "charging"
        ? "CHANNELING MANA"
        : p.mageMood === "active"
          ? "CASTING ACTIVE"
          : "ARCANE SANCTUARY";

  const stanceMeta: Record<"silent" | "balanced" | "turbo", { hint: string; watt: number; icon: typeof Moon }> = {
    silent: { hint: "Whisper · Battery", watt: config.silent_profile.spl_watts, icon: Moon },
    balanced: { hint: "Adaptive · Daily", watt: config.balanced_profile.spl_watts, icon: Activity },
    turbo: { hint: "Unleashed · Peak", watt: config.turbo_profile.spl_watts, icon: Flame },
  };

  return (
    <div className="grimoire-spread-root">
      <div className="grimoire-tome-shell">
        {/* LEFT FOLIO: GUARDIAN SANCTUARY */}
        <section className="card grimoire-folio grimoire-folio-left">
          {heroArt && (
            <div className="shared-hero-art-bleed grimoire-art-bleed" aria-hidden="true">
              <img src={heroArt.src} alt="" draggable={false} style={{ objectPosition: heroArt.pos }} />
            </div>
          )}
          <GrimoireCornerFiligree />

          <div className="grimoire-folio-head" style={{ position: "relative", zIndex: 2 }}>
            <span className="grimoire-chapter-tag">
              <BookOpen size={12} /> FOLIO I · GUARDIAN
            </span>
            <span className="grimoire-rank-pill">{moodTitle}</span>
          </div>

          <div className="grimoire-medallion-stage" style={{ position: "relative", zIndex: 2 }}>
            <div className="grimoire-rune-halo">
              <svg className="grimoire-halo-svg outer" viewBox="0 0 216 216" aria-hidden="true">
                <circle cx="108" cy="108" r="100" fill="none" stroke="var(--accent)" strokeWidth="1" strokeDasharray="2.5 6" opacity="0.58" />
                <polygon points="108,2 112,11 104,11" fill="var(--accent)" opacity="0.92" />
                <polygon points="108,214 112,205 104,205" fill="var(--accent-2)" opacity="0.92" />
                <polygon points="2,108 11,104 11,112" fill="var(--accent-2)" opacity="0.74" />
                <polygon points="214,108 205,104 205,112" fill="var(--accent)" opacity="0.74" />
              </svg>
              <svg className="grimoire-halo-svg inner" viewBox="0 0 216 216" aria-hidden="true">
                <circle cx="108" cy="108" r="88" fill="none" stroke="var(--accent-2)" strokeWidth="1.3" strokeDasharray="16 10 3 10" opacity="0.65" />
              </svg>
              <div className="grimoire-mage-core">{renderMageOrEmblem(p, 174)}</div>
            </div>

            <div style={{ textAlign: "center", marginTop: 10 }}>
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

          {/* ILLUMINATED RPG ATTRIBUTE BARS */}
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
                <div className="grimoire-bar-fill secondary" style={{ width: `${gpuSleeping ? 10 : Math.max(8, Math.min(100, p.gpuPct))}%` }} />
              </div>
            </button>

            <button type="button" className="grimoire-stat-row" onClick={() => p.onOpenPage("battery")}>
              <div className="grimoire-stat-top">
                <span className="grimoire-stat-name">
                  <BatteryCharging size={12} style={{ color: "var(--accent)" }} />{" "}
                  {config.theme === "alabaster-wyrm"
                    ? "Heartfire"
                    : config.theme === "crimson-nocturne"
                      ? "Blood Chalice"
                      : config.theme === "abyssal-deep"
                        ? "Pressure Cell"
                        : config.theme === "neon-ronin"
                          ? "Cell Core"
                          : "Mana Vessel"}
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
                  <Shield size={12} style={{ color: "var(--accent-2)" }} />{" "}
                  {config.theme === "alabaster-wyrm"
                    ? "Aether Reserve"
                    : config.theme === "crimson-nocturne"
                      ? "Ichor Reserve"
                      : config.theme === "abyssal-deep"
                        ? "Tidal Memory"
                        : config.theme === "neon-ronin"
                          ? "Neural RAM"
                          : "Arcane Memory"}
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

          <div className="grimoire-divider">
            <span />
            <i>◆</i>
            <span />
          </div>

          <div>
            <div className="grimoire-section-label">QUICK ENCHANTMENTS</div>
            <div className="grimoire-enchant-grid">
              <button type="button" className={`grimoire-seal-pill ${config.touchpad_enabled ? "active" : ""}`} onClick={p.onToggleTouchpad}>
                <span>Touchpad</span>
                <strong>{config.touchpad_enabled ? "On" : "Off"}</strong>
              </button>
              <button type="button" className={`grimoire-seal-pill ${p.micMuted ? "active-2" : ""}`} onClick={p.onToggleMic}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  {p.micMuted ? <MicOff size={11} /> : <Mic size={11} />} Mic
                </span>
                <strong>{p.micMuted ? "Muted" : "Live"}</strong>
              </button>
              <button type="button" className={`grimoire-seal-pill ${config.fn_lock ? "active" : ""}`} onClick={p.onToggleFnLock}>
                <span>Fn-Lock</span>
                <strong>{config.fn_lock ? "On" : "Off"}</strong>
              </button>
              <button type="button" className={`grimoire-seal-pill ${config.hud.enabled ? "active" : ""}`} onClick={p.onToggleHud}>
                <span>FPS HUD</span>
                <strong>{hudLabel}</strong>
              </button>
              <button type="button" className={`grimoire-seal-pill ${activeProfile.apply_custom_fans ? "active-2" : ""}`} onClick={p.onToggleCustomFans}>
                <span>Fans</span>
                <strong>{activeProfile.apply_custom_fans ? "Custom" : "Auto"}</strong>
              </button>
              <button type="button" className="grimoire-seal-pill" onClick={() => p.onOpenPage("games")}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <Gamepad2 size={11} /> Games
                </span>
                <strong>{config.automation.app_rules.length}</strong>
              </button>
            </div>
            {p.homeActionMsg && (
              <div style={{ fontSize: 11, color: "var(--accent)", fontWeight: 600, marginTop: 7, textAlign: "center" }}>
                {p.homeActionMsg}
              </div>
            )}
          </div>
        </section>

        {/* GILDED OPEN-TOME SPINE BINDING SEAM */}
        <div className="grimoire-spine-seam" aria-hidden="true">
          <span className="grimoire-spine-clasp" />
        </div>

        {/* RIGHT FOLIO: SPELLCASTING & SEALS */}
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

          {/* I. SCULPTED POWER STANCE CRESTS */}
          <div>
            <div className="grimoire-section-label">
              I. {lore.dockTitles?.power ?? "POWER STANCE"} · CEILING {activeProfile.spl_watts}W / {activeProfile.cpu_temp_limit_c}°C
            </div>
            <div className="grimoire-stance-grid">
              {(["silent", "balanced", "turbo"] as const).map((id) => {
                const active = config.performance_mode === id;
                const Icon = stanceMeta[id].icon;
                return (
                  <button
                    key={id}
                    type="button"
                    className={`grimoire-crest-btn ${active ? "active" : ""}`}
                    onClick={() => p.onSetPerformanceMode(id)}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", marginBottom: 4 }}>
                      <span className="grimoire-crest-icon">
                        <Icon size={13} />
                      </span>
                      <span style={{ fontSize: 10, fontFamily: "monospace", fontWeight: 800, color: active ? "var(--accent)" : "var(--text-muted)" }}>
                        {stanceMeta[id].watt}W
                      </span>
                    </div>
                    <span className="grimoire-crest-title">{lore.perfLabels[id]}</span>
                    <span className="grimoire-crest-hint">{stanceMeta[id].hint}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* II. GPU REALM SWITCHER */}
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
                const active = config.gpu_mode === g;
                return (
                  <button
                    key={g}
                    type="button"
                    className={`grimoire-realm-btn ${active ? "active" : ""}`}
                    style={{ opacity: unsupported ? 0.38 : 1, cursor: unsupported ? "not-allowed" : "pointer" }}
                    disabled={p.gpuBusy || unsupported}
                    onClick={() => p.onRequestGpuMode(g)}
                  >
                    <span className="grimoire-realm-dot" />
                    <span>{lore.gpuLabels[g]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* III. DISPLAY OPTICS & CELL/RUNE SEALS */}
          <div className="grimoire-seals-grid">
            <div className="grimoire-seal-box">
              <div className="grimoire-seal-head">
                <span>
                  <Monitor size={12} /> Display Optics
                </span>
                <span style={{ color: "var(--accent)", fontWeight: 800 }}>{config.screen_brightness}%</span>
              </div>
              <div className="focus-luma-track" style={{ height: 30, borderRadius: 8 }}>
                <div className="focus-luma-fill" style={{ width: `${Math.max(8, config.screen_brightness)}%` }} />
                <div className="focus-luma-overlay" style={{ fontSize: 10.5, padding: "0 9px" }}>
                  <Sun size={12} />
                  <span>Luminance</span>
                  <strong>{config.screen_brightness}%</strong>
                </div>
                <input
                  type="range"
                  className="focus-luma-input"
                  min={5}
                  max={100}
                  value={config.screen_brightness}
                  onChange={(e) => p.onScreenBrightness(Number(e.target.value))}
                  aria-label="Screen Brightness"
                />
              </div>
              <div className="dock-pills" style={{ gap: 5 }}>
                {caps.display.available_hz.map((hz) => (
                  <button
                    key={hz}
                    type="button"
                    className={`dock-btn ${caps.display.current_hz === hz ? "active" : ""}`}
                    style={{ padding: "6px 5px", fontSize: 11 }}
                    onClick={() => p.onSetRefreshRate(hz)}
                  >
                    {hz} Hz
                  </button>
                ))}
                {caps.supports_overdrive && (
                  <button
                    type="button"
                    className={`dock-btn ${config.screen_overdrive ? "active-2" : ""}`}
                    style={{ padding: "6px 6px", fontSize: 11 }}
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
                    style={{ padding: "5px 4px", fontSize: 11 }}
                    onClick={() => p.onSetBatteryLimit(cap)}
                  >
                    {cap}%
                  </button>
                ))}
              </div>
              <div className="dock-pills" style={{ gap: 4 }}>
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
                <button
                  type="button"
                  className="dock-btn active-2"
                  style={{ flex: "0 0 auto", padding: "5px 8px", fontSize: 10 }}
                  title="Cycle keyboard brightness (Off → Low → Med → Max)"
                  onClick={() => p.onSetLightBrightness((config.aura.brightness + 1) % 4)}
                >
                  {BRIGHTNESS_LABELS[config.aura.brightness] ?? config.aura.brightness}
                </button>
              </div>
            </div>
          </div>

          {/* SEAMLESS INSET THERMAL CHRONICLE (ZERO DOUBLE-CARD NESTING) */}
          <div className="grimoire-chart-inset">
            <TempHistoryChart
              samples={tel.temp_history}
              fpsHistory={tel.fps_history}
              liveFps={tel.fps}
              gpuSleeping={gpuSleeping}
            />
          </div>
        </section>
      </div>

      <ExternalDrivesRow drives={tel.external_drives} onOpenDrive={p.onOpenDrive} />
    </div>
  );
}

/**
 * 4. CYBER COCKPIT — REFINED PRECISION AEROSPACE HUD
 * Reworked with crisp precision corner brackets & laser top edge (no broken clipped borders!),
 * seamless oscilloscope inset, LED-pip auxiliary switch bus, cyber luminance slider, and
 * cleanly separated 2-row 04 // CELL CAP & CHASSIS RGB rail.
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
  const maxFanRpm = Math.max(tel.cpu_fan_rpm ?? 0, tel.gpu_fan_rpm ?? 0);
  const heroArt = getCenterpieceArtBackdrop(p);

  return (
    <div className="cyber-hud-root">
      {/* TOP TACTICAL VISOR STRIP */}
      <section className="cyber-panel cyber-visor-bar">
        <div className="cyber-identity-cluster">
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
              <span>·</span>
              <span>{tel.power_source === "battery" ? "BAT" : "AC"}</span>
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

      {/* MIDDLE TACTICAL MATRIX */}
      <section className="cyber-matrix-grid">
        {/* LEFT: INTEGRATED HOLO-GUARDIAN BAY + SEAMLESS SCOPE + LED-PIP AUX BUS */}
        <div className="cyber-left-col">
          <div className="cyber-panel cyber-guardian-bay">
            {heroArt && (
              <div className="shared-hero-art-bleed cyber-art-bleed" aria-hidden="true">
                <img src={heroArt.src} alt="" draggable={false} style={{ objectPosition: heroArt.pos }} />
              </div>
            )}
            <div className="cyber-holo-frame">{renderMageOrEmblem(p, 144)}</div>
            <div className="cyber-guardian-info">
              <div className="cyber-rail-head">
                <span style={{ color: "var(--accent)" }}>GUARDIAN // HOLO LINK</span>
                <span style={{ color: "var(--accent-2)" }}>{activeProfile.spl_watts}W CAP</span>
              </div>
              <div className="cyber-guardian-mode">{lore.perfLabels[config.performance_mode].toUpperCase()}</div>
              <div className="cyber-guardian-stats">
                <span>FANS {maxFanRpm.toLocaleString()} RPM</span>
                <span>·</span>
                <span>{gpuSleeping ? "DGPU ECO 0W" : lore.gpuLabels[config.gpu_mode].toUpperCase()}</span>
                <span>·</span>
                <span>{caps.display.current_hz}HZ</span>
              </div>
              {p.homeActionMsg && <div className="cyber-guardian-msg">{p.homeActionMsg}</div>}
            </div>
          </div>

          <div className="cyber-panel" style={{ padding: "12px 14px", flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
            <div className="cyber-rail-head">
              <span>
                <Activity size={12} /> SCOPE // THERMAL &amp; FRAME WAVEFORM
              </span>
              <span style={{ color: "var(--accent-2)" }}>
                {tel.fps != null && tel.fps > 0 ? `${Math.round(tel.fps)} FPS LIVE` : "TELEMETRY LOCK"}
              </span>
            </div>
            <div className="cyber-scope-inset">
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
              <span>AUX // SUBSYSTEM BUS</span>
              {p.homeActionMsg && <span style={{ color: "var(--accent)" }}>{p.homeActionMsg}</span>}
            </div>
            <div className="cyber-aux-grid">
              <button type="button" className={`cyber-key-btn led ${config.touchpad_enabled ? "active" : ""}`} onClick={p.onToggleTouchpad}>
                <i className="cyber-led-pip" /> TPAD:{config.touchpad_enabled ? "ON" : "OFF"}
              </button>
              <button type="button" className={`cyber-key-btn led ${p.micMuted ? "active-2" : ""}`} onClick={p.onToggleMic}>
                <i className="cyber-led-pip" /> MIC:{p.micMuted ? "MUTE" : "LIVE"}
              </button>
              <button type="button" className={`cyber-key-btn led ${config.fn_lock ? "active" : ""}`} onClick={p.onToggleFnLock}>
                <i className="cyber-led-pip" /> FN-LK:{config.fn_lock ? "ON" : "OFF"}
              </button>
              <button type="button" className={`cyber-key-btn led ${config.hud.enabled ? "active" : ""}`} onClick={p.onToggleHud}>
                <i className="cyber-led-pip" /> HUD:{hudLabel}
              </button>
              <button type="button" className={`cyber-key-btn led ${activeProfile.apply_custom_fans ? "active-2" : ""}`} onClick={p.onToggleCustomFans}>
                <i className="cyber-led-pip" /> FANS:{activeProfile.apply_custom_fans ? "CUST" : "BIOS"}
              </button>
              {caps.supports_visual && (
                <button type="button" className="cyber-key-btn led" disabled={p.visualBusy} onClick={p.onCycleVisual}>
                  <i className="cyber-led-pip" /> VIS:{config.visual_mode.toUpperCase()}
                </button>
              )}
              <button type="button" className="cyber-key-btn led" onClick={() => p.onOpenPage("games")}>
                <i className="cyber-led-pip" /> GAMES[{config.automation.app_rules.length}]
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT: 01..04 PRECISION COMMAND RAILS */}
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

          {/* 03 DISPLAY OPTICS WITH CUSTOM CYBER LUMINANCE BAR */}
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
              <div className="cyber-luma-bar">
                <div className="cyber-luma-fill" style={{ width: `${Math.max(8, config.screen_brightness)}%` }} />
                <span className="cyber-luma-label">LUM {config.screen_brightness}%</span>
                <input
                  type="range"
                  className="focus-luma-input"
                  min={5}
                  max={100}
                  value={config.screen_brightness}
                  onChange={(e) => p.onScreenBrightness(Number(e.target.value))}
                  aria-label="Display Luminance"
                />
              </div>
            </div>
          </div>

          {/* 04 CELL CAP & CHASSIS RGB (CLEAN 2-ROW SPLIT — ZERO WRAPPING!) */}
          <div className="cyber-panel cyber-rail">
            <div className="cyber-rail-head">
              <span>04 // CELL CAP &amp; CHASSIS RGB</span>
              <span style={{ color: "var(--accent-2)" }}>
                CAP {config.charge_once_to_100 ? 100 : config.charge_limit_percent}% · LED {BRIGHTNESS_LABELS[config.aura.brightness] ?? config.aura.brightness}
              </span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
              <div className="cyber-seg-row">
                {[60, 80, 100].map((cap) => (
                  <button
                    key={cap}
                    type="button"
                    className={`cyber-key-btn wide ${!config.charge_once_to_100 && config.charge_limit_percent === cap ? "active" : ""}`}
                    onClick={() => p.onSetBatteryLimit(cap)}
                  >
                    CAP {cap}%
                  </button>
                ))}
              </div>
              <div style={{ display: "flex", gap: 6 }}>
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
                <div className="cyber-seg-row" style={{ flex: "0 0 auto" }}>
                  {[0, 1, 2, 3].map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      className={`cyber-key-btn ${config.aura.brightness === lvl ? "active-2" : ""}`}
                      style={{ padding: "6px 7px", fontSize: 10 }}
                      onClick={() => p.onSetLightBrightness(lvl)}
                    >
                      {BRIGHTNESS_LABELS[lvl]}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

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

      <ExternalDrivesRow drives={tel.external_drives} onOpenDrive={p.onOpenDrive} variant="cyber" />
    </div>
  );
}

/**
 * 5. ZEN MINIMAL — ULTRA-CLEAN EDITORIAL ATELIER (NEW 5TH DASHBOARD!)
 * Museum-grade typographic calm: generous breathing room, hairline dividers, giant editorial
 * telemetry numerals, a single unified 4-column command bar, whisper-quiet status pills,
 * and full-width thermal horizon + sleek compact vitals strip.
 */
export function ZenMinimalHome(p: HomeLayoutSharedProps) {
  const { config, caps, tel, activeProfile, lore } = p;
  const gpuSleeping = tel.hw_gpu_eco === true || config.gpu_mode === "eco";
  const shortModel = caps.device_model.replace(/^ASUS\s+/i, "");
  const hudLabel = !config.hud.enabled ? "Off" : config.hud.game_only ? "Auto" : "On";
  const batPct = Math.max(0, Math.min(100, tel.battery_percent ?? 0));
  const activeCap = config.charge_once_to_100 ? 100 : config.charge_limit_percent;
  const maxFanRpm = Math.max(tel.cpu_fan_rpm ?? 0, tel.gpu_fan_rpm ?? 0);
  const ramUsedGb = tel.ram_used_mb / 1024;
  const ramTotalGb = tel.ram_total_mb / 1024;
  const ramPct = tel.ram_total_mb > 0 ? Math.min(100, Math.round((tel.ram_used_mb / tel.ram_total_mb) * 100)) : 0;
  const diskPct = tel.storage_total_gb > 0 ? Math.min(100, Math.round((tel.storage_used_gb / tel.storage_total_gb) * 100)) : 0;
  const diskAvailGb = Math.max(0, tel.storage_total_gb - tel.storage_used_gb).toFixed(0);
  const fanDisplay = maxFanRpm <= 80 ? "0" : maxFanRpm >= 1000 ? `${(maxFanRpm / 1000).toFixed(1)}k` : `${maxFanRpm}`;
  const heroArt = getCenterpieceArtBackdrop(p);

  return (
    <div className="zen-home-root">
      {/* 1. SERENE EDITORIAL HERO CANVAS WITH INTEGRATED PORTRAIT SHOWCASE */}
      <section className="card zen-hero-canvas">
        {heroArt && (
          <div className="shared-hero-art-bleed zen-art-bleed" aria-hidden="true">
            <img src={heroArt.src} alt="" draggable={false} style={{ objectPosition: heroArt.pos }} />
          </div>
        )}
        <div className="zen-identity">
          <div className="zen-emblem-disc">{renderMageOrEmblem(p, 130)}</div>
          <div>
            <div className="zen-kicker">
              <span className="zen-status-dot" data-ac={tel.power_source !== "battery"} />
              <span>{lore.badge}</span>
              <span style={{ opacity: 0.35 }}>·</span>
              <span>{caps.bios_version}</span>
              {p.homeActionMsg && (
                <>
                  <span style={{ opacity: 0.35 }}>·</span>
                  <span style={{ color: "var(--accent)", fontWeight: 700 }}>{p.homeActionMsg}</span>
                </>
              )}
            </div>
            <h1 className="zen-title">{shortModel}</h1>
            <div className="zen-subtitle">
              {lore.perfLabels[config.performance_mode]} · {activeProfile.spl_watts}W ceiling ·{" "}
              {tel.power_source === "battery" ? "On Battery" : tel.power_source === "usbc" ? "USB-C PD" : "AC Connected"}
            </div>
          </div>
        </div>

        {/* 4 GIANT HAIRLINE-SEPARATED EDITORIAL METRICS */}
        <div className="zen-editorial-metrics">
          <button type="button" className="zen-metric" onClick={() => p.onOpenPage("performance")}>
            <span className="zen-metric-label">CPU</span>
            <span className="zen-metric-value">
              {tel.cpu_temp_c != null ? `${Math.round(tel.cpu_temp_c)}°` : "—"}
            </span>
            <span className="zen-metric-sub">{tel.cpu_watts != null ? `${Math.round(tel.cpu_watts)}W` : "Live"}</span>
          </button>

          <button type="button" className="zen-metric" onClick={() => p.onOpenPage("display")}>
            <span className="zen-metric-label">GPU</span>
            <span className="zen-metric-value" style={{ color: gpuSleeping ? "var(--accent-2)" : "var(--text-primary)" }}>
              {gpuSleeping ? "Eco" : tel.gpu_temp_c != null ? `${Math.round(tel.gpu_temp_c)}°` : "Idle"}
            </span>
            <span className="zen-metric-sub">
              {gpuSleeping ? "0W Off" : tel.gpu_watts != null ? `${Math.round(tel.gpu_watts)}W` : "Ready"}
            </span>
          </button>

          <button type="button" className="zen-metric" onClick={() => p.onOpenPage("battery")}>
            <span className="zen-metric-label">Battery</span>
            <span className="zen-metric-value">{batPct}%</span>
            <span className="zen-metric-sub">
              {tel.power_source === "battery" ? "Discharging" : `Cap ${activeCap}%`}
            </span>
          </button>

          <button type="button" className="zen-metric" onClick={() => p.onOpenPage("performance")}>
            <span className="zen-metric-label">Fans</span>
            <span className="zen-metric-value">{fanDisplay}</span>
            <span className="zen-metric-sub">{maxFanRpm <= 80 ? "Silent" : "RPM"}</span>
          </button>
        </div>
      </section>

      {/* 2. UNIFIED 4-COLUMN HAIRLINE COMMAND BAR */}
      <section className="card zen-command-bar">
        {/* Col 1: Performance */}
        <div className="zen-cmd-col">
          <div className="zen-col-head">
            <span>{lore.dockTitles?.power ?? "Power"}</span>
            <span className="zen-col-val">{activeProfile.spl_watts}W</span>
          </div>
          <div className="zen-pill-rail">
            {(["silent", "balanced", "turbo"] as const).map((m) => (
              <button
                key={m}
                type="button"
                className={`zen-pill-btn ${config.performance_mode === m ? "active" : ""}`}
                onClick={() => p.onSetPerformanceMode(m)}
              >
                {lore.perfLabels[m]}
              </button>
            ))}
          </div>
          <div className="zen-col-foot">
            {activeProfile.apply_custom_fans ? "Custom curves active" : `Temp limit ${activeProfile.cpu_temp_limit_c}°C`}
          </div>
        </div>

        {/* Col 2: Graphics */}
        <div className="zen-cmd-col">
          <div className="zen-col-head">
            <span>{lore.dockTitles?.gpu ?? "Graphics"}</span>
            <span className="zen-col-val secondary">
              {p.muxRebootPending ? "Reboot" : gpuSleeping ? "0W Eco" : config.gpu_mode === "ultimate" ? "MUX" : "Hybrid"}
            </span>
          </div>
          <div className="zen-grid-2x2">
            {(["eco", "standard", "optimized", "ultimate"] as GpuMode[]).map((g) => {
              const unsupported =
                (g === "ultimate" && !caps.supports_gpu_mux) ||
                ((g === "eco" || g === "optimized") && !caps.supports_gpu_eco);
              return (
                <button
                  key={g}
                  type="button"
                  className={`zen-pill-btn ${config.gpu_mode === g ? "active-2" : ""}`}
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

        {/* Col 3: Display & Luminance */}
        <div className="zen-cmd-col">
          <div className="zen-col-head">
            <span>{lore.dockTitles?.display ?? "Display"}</span>
            <span className="zen-col-val">{config.screen_brightness}%</span>
          </div>
          <div className="zen-pill-rail">
            {caps.display.available_hz.map((hz) => (
              <button
                key={hz}
                type="button"
                className={`zen-pill-btn ${caps.display.current_hz === hz ? "active" : ""}`}
                onClick={() => p.onSetRefreshRate(hz)}
              >
                {hz} Hz
              </button>
            ))}
            {caps.supports_overdrive && (
              <button
                type="button"
                className={`zen-pill-btn ${config.screen_overdrive ? "active-2" : ""}`}
                onClick={p.onToggleOverdrive}
              >
                OD
              </button>
            )}
          </div>
          <div className="zen-luma-rail">
            <div className="zen-luma-fill" style={{ width: `${Math.max(6, config.screen_brightness)}%` }} />
            <input
              type="range"
              className="focus-luma-input"
              min={5}
              max={100}
              value={config.screen_brightness}
              onChange={(e) => p.onScreenBrightness(Number(e.target.value))}
              aria-label="Screen Brightness"
            />
          </div>
        </div>

        {/* Col 4: Battery Cap & Keyboard Light */}
        <div className="zen-cmd-col">
          <div className="zen-col-head">
            <span>Cap &amp; Light</span>
            <button
              type="button"
              style={{ background: "none", border: "none", color: "var(--accent)", fontSize: 10.5, fontWeight: 700, cursor: "pointer", padding: 0 }}
              onClick={() => p.onOpenPage("lighting")}
            >
              Studio →
            </button>
          </div>
          <div className="zen-pill-rail">
            {[60, 80, 100].map((cap) => (
              <button
                key={cap}
                type="button"
                className={`zen-pill-btn ${!config.charge_once_to_100 && config.charge_limit_percent === cap ? "active" : ""}`}
                onClick={() => p.onSetBatteryLimit(cap)}
              >
                {cap}%
              </button>
            ))}
          </div>
          <div className="zen-pill-rail">
            {[0, 1, 2, 3].map((lvl) => (
              <button
                key={lvl}
                type="button"
                className={`zen-pill-btn ${config.aura.brightness === lvl ? "active-2" : ""}`}
                style={{ fontSize: 10 }}
                onClick={() => p.onSetLightBrightness(lvl)}
              >
                {BRIGHTNESS_LABELS[lvl]}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 3. WHISPER-QUIET UTILITY STRIP */}
      <section className="zen-utility-strip">
        <button type="button" className={`zen-chip-toggle ${config.touchpad_enabled ? "on" : ""}`} onClick={p.onToggleTouchpad}>
          <i /> Touchpad · {config.touchpad_enabled ? "On" : "Off"}
        </button>
        <button type="button" className={`zen-chip-toggle ${p.micMuted ? "on-2" : ""}`} onClick={p.onToggleMic}>
          <i /> Mic · {p.micMuted ? "Muted" : "Live"}
        </button>
        <button type="button" className={`zen-chip-toggle ${config.fn_lock ? "on" : ""}`} onClick={p.onToggleFnLock}>
          <i /> Fn-Lock · {config.fn_lock ? "On" : "Off"}
        </button>
        <button type="button" className={`zen-chip-toggle ${config.hud.enabled ? "on" : ""}`} onClick={p.onToggleHud}>
          <i /> FPS HUD · {hudLabel}
        </button>
        <button type="button" className={`zen-chip-toggle ${activeProfile.apply_custom_fans ? "on-2" : ""}`} onClick={p.onToggleCustomFans}>
          <i /> Fans · {activeProfile.apply_custom_fans ? "Custom" : "Auto"}
        </button>
        {caps.supports_visual && (
          <button type="button" className="zen-chip-toggle" disabled={p.visualBusy} onClick={p.onCycleVisual}>
            <i /> Visual · {config.visual_mode[0].toUpperCase() + config.visual_mode.slice(1)}
          </button>
        )}
        <button type="button" className="zen-chip-toggle" onClick={() => p.onOpenPage("games")}>
          <Gamepad2 size={11} /> Games ({config.automation.app_rules.length})
        </button>
      </section>

      {/* 4. THERMAL HORIZON */}
      <TempHistoryChart
        samples={tel.temp_history}
        fpsHistory={tel.fps_history}
        liveFps={tel.fps}
        gpuSleeping={gpuSleeping}
      />

      {/* 5. MINIMAL COMPACT VITALS RAIL */}
      <section className="card zen-vitals-rail">
        <div className="zen-vital-cell">
          <div className="zen-vital-top">
            <span>Memory</span>
            <strong>{ramUsedGb.toFixed(1)} / {ramTotalGb.toFixed(0)} GB</strong>
          </div>
          <div className="zen-hairline-bar">
            <span style={{ width: `${ramPct}%`, background: "var(--accent)" }} />
          </div>
        </div>

        <div className="zen-vital-cell">
          <div className="zen-vital-top">
            <span>Storage C:</span>
            <strong>{diskAvailGb} GB free</strong>
          </div>
          <div className="zen-hairline-bar">
            <span style={{ width: `${diskPct}%`, background: "var(--accent-2)" }} />
          </div>
        </div>

        <button type="button" className="zen-vital-cell clickable" onClick={() => p.onOpenPage("battery")}>
          <div className="zen-vital-top">
            <span>Battery Health</span>
            <strong>{caps.battery_health?.health_percent ? `${caps.battery_health.health_percent.toFixed(0)}%` : `${batPct}%`}</strong>
          </div>
          <div className="zen-hairline-bar">
            <span style={{ width: `${batPct}%`, background: "var(--accent)" }} />
          </div>
        </button>

        <button type="button" className="zen-vital-cell clickable" onClick={() => p.onOpenPage("performance")}>
          <div className="zen-vital-top">
            <span>Cooling</span>
            <strong>{(tel.cpu_fan_rpm ?? 0).toLocaleString()} / {(tel.gpu_fan_rpm ?? 0).toLocaleString()} RPM</strong>
          </div>
          <div className="zen-hairline-bar">
            <span style={{ width: `${Math.min(100, Math.round((maxFanRpm / 5800) * 100))}%`, background: "var(--accent-2)" }} />
          </div>
        </button>
      </section>

      <ExternalDrivesRow drives={tel.external_drives} onOpenDrive={p.onOpenDrive} variant="zen" />
    </div>
  );
}
