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
 * G-HELPER FOCUS — TACTILE BENTO CONTROL DECK
 * Unique asymmetric Apple Control Center × G-Helper precision studio:
 * - Left Tall Spotlight Monolith (Centerpiece Pedestal, Radial Micro-Arcs, 2×3 Tactile Control Tiles)
 * - Right Sculpted Bento Command Studio (3 Tall Profile Cards, Live GPU Signal Path,
 *   Luminous Filled Brightness Track, 10-Segment Battery Cap Meter, Live RGB Aura Strip)
 */
export function GHelperFocusHome(p: HomeLayoutSharedProps) {
  const { config, caps, tel, activeProfile, lore, activeCustomTheme } = p;
  const gpuSleeping = tel.hw_gpu_eco === true || config.gpu_mode === "eco";
  const shortModel = caps.device_model.replace(/^ASUS\s+/i, "");
  const hudLabel = !config.hud.enabled ? "Off" : config.hud.game_only ? "Auto" : "On";
  const showMage = (activeCustomTheme?.centerpiece_mode ?? "mage-ring") !== "emblem";
  const batPct = Math.max(0, Math.min(100, tel.battery_percent ?? 80));
  const activeCap = config.charge_once_to_100 ? 100 : config.charge_limit_percent;
  const maxFanRpm = Math.max(tel.cpu_fan_rpm ?? 0, tel.gpu_fan_rpm ?? 0);

  // Micro SVG arc circumference for r=24 => 2 * PI * 24 = 150.8
  const arcC = 150.8;
  const cpuArcFill = arcC * (1 - Math.max(0.06, Math.min(1, p.cpuPct / 100)));
  const gpuArcFill = arcC * (1 - (gpuSleeping ? 0.08 : Math.max(0.06, Math.min(1, p.gpuPct / 100))));

  const perfMeta: Record<"silent" | "balanced" | "turbo", { sub: string; watt: string }> = {
    silent: { sub: "Whisper quiet", watt: `${config.silent_profile.spl_watts}W` },
    balanced: { sub: "Adaptive daily", watt: `${config.balanced_profile.spl_watts}W` },
    turbo: { sub: "Unleashed max", watt: `${config.turbo_profile.spl_watts}W` },
  };

  const auraPreviewBg =
    config.aura.brightness === 0
      ? "rgba(100, 116, 139, 0.25)"
      : config.aura.accent_sync
        ? caps.windows_accent_hex
        : config.aura.mode === "colorcycle"
          ? "linear-gradient(90deg, #FF2E4C, #FACC15, #2EE59D, #00E5FF, #C892FF)"
          : `linear-gradient(90deg, ${config.aura.color1_hex}, ${config.aura.color2_hex})`;

  return (
    <div className="focus-home-root">
      {/* FLOATING PRECISION STATUS RIBBON */}
      <div className="focus-ribbon">
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span className="focus-live-dot" data-ac={tel.power_source !== "battery"} />
          <span style={{ fontFamily: "var(--font-display)", fontSize: 15, fontWeight: 800, color: "var(--text-primary)" }}>
            {shortModel}
          </span>
          <span className="focus-chip">{caps.bios_version}</span>
          <span className="focus-chip accent">{lore.badge}</span>
          <span className="focus-chip">
            {caps.display.width}×{caps.display.height} · {caps.display.current_hz} Hz
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, color: "var(--text-muted)", fontVariantNumeric: "tabular-nums" }}>
          <span>{tel.power_source === "battery" ? "On Battery" : "AC Connected"}</span>
          <span style={{ opacity: 0.4 }}>·</span>
          <span>{maxFanRpm.toLocaleString()} RPM</span>
          {p.homeActionMsg && (
            <>
              <span style={{ opacity: 0.4 }}>·</span>
              <span style={{ color: "var(--accent)", fontWeight: 700 }}>{p.homeActionMsg}</span>
            </>
          )}
        </div>
      </div>

      {/* ASYMMETRIC PRECISION BENTO DECK: LEFT SPOTLIGHT MONOLITH | RIGHT COMMAND STUDIO */}
      <section className="focus-bento-stage">
        {/* LEFT TALL SPOTLIGHT MONOLITH */}
        <aside className="card focus-monolith">
          <div className="focus-pedestal">
            <div className="focus-pedestal-halo" />
            {config.theme === "alabaster-wyrm" && !activeCustomTheme ? (
              <AlabasterWyrmCrest
                mode={config.performance_mode}
                loadPct={Math.max(p.cpuPct, p.gpuPct)}
                fanRpm={maxFanRpm}
                size={134}
              />
            ) : showMage ? (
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
                loadPct={Math.max(p.cpuPct, p.gpuPct)}
                fanRpm={maxFanRpm}
                soundEnabled={config.startup_sound}
                onBattery={tel.power_source === "battery"}
                arcaneEnchanted={config.theme === "arcane" && !activeCustomTheme}
                size={132}
              />
            ) : p.activeEmblemUrl ? (
              <img
                src={p.activeEmblemUrl}
                alt=""
                style={{ width: 108, height: 108, objectFit: "cover", borderRadius: "50%", position: "relative", zIndex: 1 }}
              />
            ) : (
              <Cpu size={44} style={{ color: "var(--accent)", position: "relative", zIndex: 1 }} />
            )}
            <div className="focus-pedestal-badge">
              <span>{lore.perfLabels[config.performance_mode]}</span>
              <span style={{ opacity: 0.45 }}>·</span>
              <span>{activeProfile.spl_watts}W</span>
            </div>
          </div>

          {/* DUAL RADIAL MICRO-ARCS (CPU & GPU) */}
          <div className="focus-arc-pair">
            <button type="button" className="focus-arc-tile" onClick={() => p.onOpenPage("performance")}>
              <div className="focus-arc-ring-wrap">
                <svg viewBox="0 0 60 60" width="56" height="56">
                  <circle cx="30" cy="30" r="24" fill="none" stroke="var(--border-subtle)" strokeWidth="4" />
                  <circle
                    cx="30"
                    cy="30"
                    r="24"
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth="4.2"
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
                <svg viewBox="0 0 60 60" width="56" height="56">
                  <circle cx="30" cy="30" r="24" fill="none" stroke="var(--border-subtle)" strokeWidth="4" />
                  <circle
                    cx="30"
                    cy="30"
                    r="24"
                    fill="none"
                    stroke="var(--accent-2)"
                    strokeWidth="4.2"
                    strokeLinecap="round"
                    strokeDasharray={arcC}
                    strokeDashoffset={gpuArcFill}
                    transform="rotate(-90 30 30)"
                    style={{ transition: "stroke-dashoffset 0.5s ease" }}
                  />
                </svg>
                <span className="focus-arc-val" style={{ fontSize: gpuSleeping ? 10.5 : 13, color: gpuSleeping ? "var(--accent-2)" : "var(--text-primary)" }}>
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

          {/* 2x3 APPLE-CONTROL-CENTER TACTILE QUICK SWITCHES */}
          <div className="focus-cc-grid">
            <button
              type="button"
              className={`focus-cc-btn ${config.touchpad_enabled ? "active" : ""}`}
              onClick={p.onToggleTouchpad}
            >
              <MousePointer size={14} />
              <span>Touchpad</span>
              <small>{config.touchpad_enabled ? "On" : "Off"}</small>
            </button>

            <button
              type="button"
              className={`focus-cc-btn ${p.micMuted ? "active-2" : ""}`}
              onClick={p.onToggleMic}
            >
              {p.micMuted ? <MicOff size={14} /> : <Mic size={14} />}
              <span>Mic</span>
              <small>{p.micMuted ? "Muted" : "Live"}</small>
            </button>

            <button
              type="button"
              className={`focus-cc-btn ${config.fn_lock ? "active" : ""}`}
              onClick={p.onToggleFnLock}
            >
              <Lock size={14} />
              <span>Fn-Lock</span>
              <small>{config.fn_lock ? "On" : "Off"}</small>
            </button>

            <button
              type="button"
              className={`focus-cc-btn ${config.hud.enabled ? "active" : ""}`}
              onClick={p.onToggleHud}
            >
              <Layers size={14} />
              <span>FPS HUD</span>
              <small>{hudLabel}</small>
            </button>

            <button
              type="button"
              className={`focus-cc-btn ${activeProfile.apply_custom_fans ? "active-2" : ""}`}
              onClick={p.onToggleCustomFans}
            >
              <Fan size={14} />
              <span>Fans</span>
              <small>{activeProfile.apply_custom_fans ? "Custom" : "Auto"}</small>
            </button>

            <button
              type="button"
              className="focus-cc-btn"
              onClick={() => p.onOpenPage("games")}
            >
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
            <div className="focus-panel-head" style={{ marginBottom: 8 }}>
              <span className="dock-label">
                <Zap size={13} /> {lore.dockTitles?.power ?? "Performance Mode"}
              </span>
              <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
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

          {/* 2. ASYMMETRIC MIDDLE ROW: LIVE GPU SIGNAL BENTO | LUMINOUS DISPLAY STUDIO */}
          <div className="focus-bento-row-a">
            {/* GPU Signal Routing Tile */}
            <div className="card focus-bento-card">
              <div className="focus-panel-head">
                <span className="dock-label">
                  <Cpu size={13} /> {lore.dockTitles?.gpu ?? "GPU Routing"}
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

              {/* Micro live signal-path visual */}
              <div className="focus-gpu-flow">
                <span className={`focus-flow-node ${config.gpu_mode !== "ultimate" ? "lit" : ""}`}>iGPU</span>
                <span className={`focus-flow-wire ${config.gpu_mode !== "ultimate" ? "lit" : ""}`} />
                <span className="focus-flow-node hub">MUX</span>
                <span className={`focus-flow-wire ${!gpuSleeping ? "lit-2" : ""}`} />
                <span className={`focus-flow-node ${!gpuSleeping ? "lit-2" : "sleep"}`}>
                  {gpuSleeping ? "dGPU 0W" : "dGPU"}
                </span>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 5 }}>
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
                        padding: "7px 4px",
                        fontSize: 11,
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

            {/* Luminous Display & Brightness Tile */}
            <div className="card focus-bento-card">
              <div className="focus-panel-head">
                <span className="dock-label">
                  <Monitor size={13} /> {lore.dockTitles?.display ?? "Display"}
                </span>
                <span style={{ fontSize: 10.5, fontWeight: 700, color: "var(--accent)" }}>
                  {caps.display.current_hz} Hz {config.screen_overdrive ? "· OD" : ""}
                </span>
              </div>

              {/* Tactile filled Apple-Control-Center luminous brightness pill */}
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

              <div className="dock-pills" style={{ gap: 5 }}>
                {caps.display.available_hz.map((hz) => (
                  <button
                    key={hz}
                    type="button"
                    className={`dock-btn ${caps.display.current_hz === hz ? "active" : ""}`}
                    style={{ padding: "6px 6px", fontSize: 11.5 }}
                    onClick={() => p.onSetRefreshRate(hz)}
                  >
                    {hz} Hz
                  </button>
                ))}
                {caps.supports_overdrive && (
                  <button
                    type="button"
                    className={`dock-btn ${config.screen_overdrive ? "active-2" : ""}`}
                    style={{ padding: "6px 8px", fontSize: 11.5 }}
                    title="Panel Overdrive (3 ms response)"
                    onClick={p.onToggleOverdrive}
                  >
                    OD
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* 3. ASYMMETRIC LOWER ROW: 10-SEGMENT BATTERY CARE | LIVE KEYBOARD AURA STRIP */}
          <div className="focus-bento-row-b">
            {/* 10-Segment Battery Care Tile */}
            <div className="card focus-bento-card">
              <div className="focus-panel-head">
                <span className="dock-label">
                  <BatteryCharging size={13} /> {lore.dockTitles?.battery ?? "Battery Care"}
                </span>
                <span style={{ fontSize: 11.5, fontWeight: 800, color: "var(--text-primary)", fontVariantNumeric: "tabular-nums" }}>
                  {batPct}% · Cap {activeCap}%
                </span>
              </div>

              {/* 10-segment glowing charge meter with limit indicator */}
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

              <div className="dock-pills" style={{ gap: 5 }}>
                {[60, 80, 100].map((cap) => (
                  <button
                    key={cap}
                    type="button"
                    className={`dock-btn ${!config.charge_once_to_100 && config.charge_limit_percent === cap ? "active" : ""}`}
                    style={{ padding: "6px 6px", fontSize: 11.5 }}
                    onClick={() => p.onSetBatteryLimit(cap)}
                  >
                    {cap}%
                  </button>
                ))}
              </div>
            </div>

            {/* Live Keyboard Aura Strip Tile */}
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
                  Studio →
                </button>
              </div>

              {/* Live luminous keyboard RGB preview bar */}
              <div
                className="focus-rgb-bar"
                style={{
                  background: auraPreviewBg,
                  opacity: config.aura.brightness === 0 ? 0.35 : 0.6 + config.aura.brightness * 0.13,
                  boxShadow: config.aura.brightness === 0 ? "none" : `0 0 14px ${config.aura.color1_hex}55`,
                }}
              />

              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
                <div className="dock-pills" style={{ flex: "1 1 160px", gap: 4 }}>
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
                <div style={{ display: "inline-flex", gap: 3 }}>
                  {[0, 1, 2, 3].map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      className={`dock-btn ${config.aura.brightness === lvl ? "active-2" : ""}`}
                      style={{ flex: "none", padding: "5px 7px", fontSize: 10 }}
                      title={`Brightness: ${BRIGHTNESS_LABELS[lvl]}`}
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

      {/* LIVE THERMAL TELEMETRY & VITALS */}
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
  if (p.config.theme === "alabaster-wyrm" && !ct) {
    return (
      <AlabasterWyrmCrest
        mode={p.config.performance_mode}
        loadPct={Math.max(p.cpuPct, p.gpuPct)}
        fanRpm={Math.max(p.tel.cpu_fan_rpm ?? 0, p.tel.gpu_fan_rpm ?? 0)}
        size={size}
        compact={size < 100}
      />
    );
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
        loadPct={Math.max(p.cpuPct, p.gpuPct)}
        fanRpm={Math.max(p.tel.cpu_fan_rpm ?? 0, p.tel.gpu_fan_rpm ?? 0)}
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
                  <BatteryCharging size={12} style={{ color: "var(--accent)" }} />{" "}
                  {config.theme === "alabaster-wyrm" ? "Heartfire" : "Mana Vessel"}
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
                  {config.theme === "alabaster-wyrm" ? "Aether Reserve" : "Arcane Memory"}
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
