import { useState } from "react";
import { ChevronDown, ChevronUp, Cpu, Download, Flame, Settings, SlidersHorizontal, Sun, Zap } from "lucide-react";
import { api } from "../api";
import { formatPerfLabel } from "../themeLore";
import type {
  CpuBoostMode,
  CustomTheme,
  FanChannel,
  FanCurve,
  HardwareCapabilities,
  PerformanceMode,
  PowerProfileConfig,
  SpellbookConfig,
  TelemetrySnapshot,
} from "../types";
import { FanCurveEditor } from "./FanCurveEditor";

const CPU_BOOST_OPTIONS: { id: CpuBoostMode; label: string }[] = [
  { id: "disabled", label: "Disabled (Coolest, -10 to -15°C)" },
  { id: "efficient_enabled", label: "Efficient Enabled" },
  { id: "efficient_aggressive", label: "Efficient Aggressive (Recommended)" },
  { id: "enabled", label: "Enabled" },
  { id: "aggressive", label: "Aggressive (Max Boost)" },
];

const FAN_PRESETS = [
  { id: "bios", label: "ASUS Auto", desc: "Factory BIOS curve", pts: [8, 12, 22, 36, 54, 72] },
  { id: "whisper", label: "Whisper", desc: "Ultra-quiet browsing", pts: [0, 0, 8, 18, 34, 58] },
  { id: "balanced", label: "Balanced", desc: "Smooth everyday ramp", pts: [0, 12, 24, 40, 62, 85] },
  { id: "gaming_chill", label: "Cool Gaming", desc: "Earlier cooling ramp", pts: [15, 28, 46, 66, 84, 100] },
  { id: "max_cool", label: "Turbo Cool", desc: "Heavy gaming airflow", pts: [25, 42, 62, 80, 94, 100] },
  { id: "full_blast", label: "Max 100%", desc: "Instant cooldown", pts: [100, 100, 100, 100, 100, 100] },
] as const;

interface PerformanceViewProps {
  config: SpellbookConfig;
  caps: HardwareCapabilities;
  tel: TelemetrySnapshot;
  customThemes: CustomTheme[];
  activeProfile: PowerProfileConfig;
  fanStatusMsg: string | null;
  prereqBusy: string | null;
  onSetConfig: (cfg: SpellbookConfig) => void;
  onSetFanStatusMsg: (msg: string | null) => void;
  onUpdateProfileField: (patch: Partial<PowerProfileConfig>) => Promise<void>;
  onFanCurve: (channel: FanChannel, curve: FanCurve) => Promise<void>;
  onInstallPrereq: (component: "asus-driver" | "pawnio" | "ytdlp" | "ffmpeg" | "media-tools") => Promise<void>;
}

/**
 * Clean, user-friendly G-Helper-inspired Performance & Cooling page:
 * - Simple 4-mode switcher at top with live temp/watt/RPM summary
 * - Everyday Cooling & CPU Tuning side-by-side (zero slider overload)
 * - Collapsible Advanced Power Limits drawer (SPL/sPPT/fPPT & GPU Boost)
 * - No risky NVML GPU clock locking
 */
export function PerformanceView({
  config,
  caps,
  tel,
  customThemes,
  activeProfile,
  fanStatusMsg,
  prereqBusy,
  onSetConfig,
  onSetFanStatusMsg,
  onUpdateProfileField,
  onFanCurve,
  onInstallPrereq,
}: PerformanceViewProps) {
  const [showAdvanced, setShowAdvanced] = useState(false);

  const cpuTemp = tel.cpu_temp_c != null ? `${Math.round(tel.cpu_temp_c)}°C` : "—";
  const cpuW = tel.cpu_watts != null ? `${Math.round(tel.cpu_watts)}W` : "—";
  const cpuRpm = tel.cpu_fan_rpm ?? 0;
  const gpuRpm = tel.gpu_fan_rpm ?? 0;

  const modeCards: {
    id: PerformanceMode;
    label: string;
    loreTag: string;
    desc: string;
    prof: PowerProfileConfig;
    badgeColor: string;
  }[] = [
    {
      id: "silent",
      label: "Silent",
      loreTag: formatPerfLabel(config.theme, "silent", customThemes),
      desc: "Quiet fans & longest battery life",
      prof: config.silent_profile,
      badgeColor: "#38BDF8",
    },
    {
      id: "balanced",
      label: "Balanced",
      loreTag: formatPerfLabel(config.theme, "balanced", customThemes),
      desc: "Everyday speed & cool thermals",
      prof: config.balanced_profile,
      badgeColor: "var(--accent)",
    },
    {
      id: "turbo",
      label: "Turbo",
      loreTag: formatPerfLabel(config.theme, "turbo", customThemes),
      desc: "Full gaming wattage & cooling",
      prof: config.turbo_profile,
      badgeColor: "#F97316",
    },
    {
      id: "custom",
      label: "Custom",
      loreTag: "Manual",
      desc: "Your own limits & fan curves",
      prof: config.custom_profile,
      badgeColor: "var(--accent-2)",
    },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Performance &amp; Cooling</h1>
          <div className="page-subtitle">
            Simple ASUS power profiles &amp; quiet fan curves — open Advanced Limits only when you want fine wattage control.
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
          <span className="status-pill accent">CPU {cpuTemp} · {cpuW}</span>
          <span className="status-pill">Fans {cpuRpm.toLocaleString()} / {gpuRpm.toLocaleString()} RPM</span>
        </div>
      </div>

      {/* CLEAN 4-MODE SELECTOR */}
      <div className="perf-mode-deck" style={{ marginBottom: 0 }}>
        {modeCards.map((mc) => {
          const isActive = config.performance_mode === mc.id;
          return (
            <button
              key={mc.id}
              type="button"
              className={`perf-mode-tile ${isActive ? "active" : ""}`}
              style={{ "--mode-accent": mc.badgeColor } as React.CSSProperties}
              onClick={async () => onSetConfig(await api.setPerformanceMode(mc.id))}
            >
              <div className="perf-mode-top">
                <span className="perf-mode-icon">
                  {mc.id === "silent" ? (
                    <Sun size={15} />
                  ) : mc.id === "balanced" ? (
                    <Zap size={15} />
                  ) : mc.id === "turbo" ? (
                    <Flame size={15} />
                  ) : (
                    <Settings size={15} />
                  )}
                </span>
                <span className="perf-mode-pill">
                  {mc.prof.spl_watts}W · {mc.prof.cpu_temp_limit_c}°C
                </span>
              </div>
              <div className="perf-mode-name">
                {mc.label}
                {mc.loreTag.toLowerCase() !== mc.label.toLowerCase() && (
                  <span className="perf-mode-lore"> · {mc.loreTag}</span>
                )}
              </div>
              <div className="perf-mode-desc">{mc.desc}</div>
            </button>
          );
        })}
      </div>

      {/* EVERYDAY SIMPLE 2-COLUMN CONTROLS */}
      <div className="grid-2" style={{ marginBottom: 0 }}>
        {/* LEFT: EVERYDAY CPU & THERMALS + COLLAPSIBLE ADVANCED LIMITS */}
        <div className="card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 6 }}>
          <div>
            <div className="card-title" style={{ justifyContent: "space-between" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                <Cpu size={15} style={{ color: "var(--accent)" }} /> CPU &amp; Thermals
              </span>
              <span className="status-pill accent" style={{ fontSize: 10.5, textTransform: "uppercase" }}>
                {config.performance_mode}
              </span>
            </div>

            <div className="setting-row">
              <div>
                <div className="setting-label">CPU Turbo Boost</div>
                <div className="setting-desc">Disabling boost drops laptop temps by 10–15°C</div>
              </div>
              <select
                className="select-input"
                value={activeProfile.cpu_boost ?? "efficient_aggressive"}
                onChange={(e) => void onUpdateProfileField({ cpu_boost: e.target.value as CpuBoostMode })}
              >
                {CPU_BOOST_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>{opt.label}</option>
                ))}
              </select>
            </div>

            <div className="setting-row">
              <div>
                <div className="setting-label">CPU Temp Ceiling</div>
                <div className="setting-desc">Firmware temperature target via ATKACPI</div>
              </div>
              <div className="slider-wrap">
                <input
                  type="range"
                  min={70}
                  max={98}
                  value={activeProfile.cpu_temp_limit_c}
                  onChange={(e) => void onUpdateProfileField({ cpu_temp_limit_c: Number(e.target.value) })}
                />
                <span className="perf-val-badge">{activeProfile.cpu_temp_limit_c}°C</span>
              </div>
            </div>

            {caps.is_amd_cpu && (
              <div className="setting-row" style={{ borderBottom: "none" }}>
                <div>
                  <div className="setting-label">Ryzen Undervolt</div>
                  <div className="setting-desc">
                    {caps.pawn_status === "available"
                      ? "Cooler clocks via PawnIO (-5 to -20 recommended)"
                      : "Optional: install PawnIO driver to enable"}
                  </div>
                </div>
                <div className="slider-wrap" style={{ gap: 8 }}>
                  {caps.pawn_status !== "available" && (
                    <button
                      type="button"
                      className="seg-btn active"
                      style={{ padding: "4px 9px", fontSize: 11, whiteSpace: "nowrap" }}
                      disabled={prereqBusy !== null}
                      onClick={() => void onInstallPrereq("pawnio")}
                    >
                      <Download size={11} style={{ verticalAlign: "middle", marginRight: 4 }} />
                      {prereqBusy === "pawnio" ? "Installing…" : "Install PawnIO"}
                    </button>
                  )}
                  <input
                    type="range"
                    min={-30}
                    max={0}
                    step={5}
                    value={activeProfile.cpu_undervolt_mv}
                    disabled={caps.pawn_status !== "available"}
                    onChange={(e) => void onUpdateProfileField({ cpu_undervolt_mv: Number(e.target.value) })}
                  />
                  <span className="perf-val-badge">
                    {activeProfile.cpu_undervolt_mv === 0 ? "Stock" : `${activeProfile.cpu_undervolt_mv}`}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* COLLAPSIBLE ADVANCED WATTAGE LIMITS DRAWER */}
          <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 10 }}>
            <button
              type="button"
              className="seg-btn"
              style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "7px 11px", fontSize: 11.5 }}
              onClick={() => setShowAdvanced((v) => !v)}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <SlidersHorizontal size={12} style={{ color: "var(--accent)" }} />
                Advanced Wattage Limits ({activeProfile.spl_watts}W / {activeProfile.sppt_watts}W)
              </span>
              {showAdvanced ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>

            {showAdvanced && (
              <div style={{ marginTop: 8, display: "flex", flexDirection: "column" }}>
                <div className="setting-row">
                  <div>
                    <div className="setting-label">{caps.is_amd_cpu ? "Sustained Power (SPL)" : "Sustained Power (PL1)"}</div>
                    <div className="setting-desc">Continuous CPU wattage limit</div>
                  </div>
                  <div className="slider-wrap">
                    <input
                      type="range"
                      min={15}
                      max={120}
                      value={activeProfile.spl_watts}
                      onChange={(e) => void onUpdateProfileField({ spl_watts: Number(e.target.value) })}
                    />
                    <span className="perf-val-badge">{activeProfile.spl_watts} W</span>
                  </div>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">{caps.is_amd_cpu ? "Short Boost (sPPT)" : "Short Boost (PL2)"}</div>
                    <div className="setting-desc">2-minute boost ceiling</div>
                  </div>
                  <div className="slider-wrap">
                    <input
                      type="range"
                      min={20}
                      max={140}
                      value={activeProfile.sppt_watts}
                      onChange={(e) => void onUpdateProfileField({ sppt_watts: Number(e.target.value) })}
                    />
                    <span className="perf-val-badge">{activeProfile.sppt_watts} W</span>
                  </div>
                </div>

                {caps.is_amd_cpu && (
                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Peak Burst (fPPT)</div>
                      <div className="setting-desc">10-second burst power limit</div>
                    </div>
                    <div className="slider-wrap">
                      <input
                        type="range"
                        min={25}
                        max={160}
                        value={activeProfile.fppt_watts}
                        onChange={(e) => void onUpdateProfileField({ fppt_watts: Number(e.target.value) })}
                      />
                      <span className="perf-val-badge">{activeProfile.fppt_watts} W</span>
                    </div>
                  </div>
                )}

                <div className="setting-row">
                  <div>
                    <div className="setting-label">GPU Dynamic Boost</div>
                    <div className="setting-desc">Firmware dGPU boost headroom (ATKACPI)</div>
                  </div>
                  <div className="slider-wrap">
                    <input
                      type="range"
                      min={0}
                      max={25}
                      value={activeProfile.gpu_boost_watts}
                      onChange={(e) => void onUpdateProfileField({ gpu_boost_watts: Number(e.target.value) })}
                    />
                    <span className="perf-val-badge">+{activeProfile.gpu_boost_watts} W</span>
                  </div>
                </div>

                <div className="setting-row" style={{ borderBottom: "none", paddingBottom: 2 }}>
                  <div>
                    <div className="setting-label">GPU Temp Target</div>
                    <div className="setting-desc">Firmware GPU thermal ceiling (ATKACPI)</div>
                  </div>
                  <div className="slider-wrap">
                    <input
                      type="range"
                      min={70}
                      max={87}
                      value={activeProfile.gpu_temp_target_c}
                      onChange={(e) => void onUpdateProfileField({ gpu_temp_target_c: Number(e.target.value) })}
                    />
                    <span className="perf-val-badge">{activeProfile.gpu_temp_target_c}°C</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: SIMPLE 1-CLICK COOLING & FAN CONTROL */}
        <div className="card">
          <div className="card-title" style={{ justifyContent: "space-between" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
              <Flame size={15} style={{ color: "var(--accent-2)" }} /> Cooling &amp; Fan Presets
            </span>
            <span className="status-pill" style={{ fontSize: 10.5 }}>
              {activeProfile.apply_custom_fans ? "Custom Curves On" : "ASUS BIOS Auto"}
            </span>
          </div>

          <div className="setting-row" style={{ paddingTop: 2 }}>
            <div>
              <div className="setting-label">Use Custom Fan Curves</div>
              <div className="setting-desc">
                {activeProfile.apply_custom_fans
                  ? "Following your custom CPU & GPU fan curves below"
                  : "Using factory ASUS BIOS automatic fan control"}
              </div>
            </div>
            <button
              type="button"
              className={`toggle ${activeProfile.apply_custom_fans ? "on" : ""}`}
              onClick={async () => {
                const nextOn = !activeProfile.apply_custom_fans;
                await onUpdateProfileField({ apply_custom_fans: nextOn });
                onSetFanStatusMsg(
                  nextOn
                    ? "Custom fan curves pushed live to ASUS BIOS"
                    : "Restored factory ASUS BIOS Auto fan control",
                );
              }}
            />
          </div>

          <div style={{ marginTop: 10 }}>
            <div className="perf-presets-grid">
              {FAN_PRESETS.map((p) => {
                const pathPts = p.pts
                  .map((v, idx) => `${idx === 0 ? "M" : "L"} ${(idx * 14).toFixed(0)} ${(24 - (v / 100) * 20).toFixed(1)}`)
                  .join(" ");
                const isBiosActive = p.id === "bios" && !activeProfile.apply_custom_fans;
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`perf-preset-card ${isBiosActive ? "active" : ""}`}
                    onClick={async () => {
                      onSetConfig(await api.applyFanPreset(p.id));
                      onSetFanStatusMsg(`Applied "${p.label}" fans to ${config.performance_mode.toUpperCase()} mode`);
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                      <div style={{ fontWeight: 700, fontSize: 11.5 }}>{p.label}</div>
                      <svg width="64" height="24" viewBox="0 0 72 26" style={{ flexShrink: 0 }}>
                        <path d={`${pathPts} L 70 25 L 0 25 Z`} fill="var(--accent)" fillOpacity="0.16" />
                        <path
                          d={pathPts}
                          fill="none"
                          stroke={p.id === "full_blast" ? "#F97316" : "var(--accent)"}
                          strokeWidth="1.9"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </div>
                    <div style={{ fontSize: 10, color: "var(--text-muted)", marginTop: 2 }}>{p.desc}</div>
                  </button>
                );
              })}
            </div>
            {fanStatusMsg && (
              <div style={{ fontSize: 11.5, color: "var(--accent)", marginTop: 9, fontWeight: 600 }}>
                {fanStatusMsg}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* CLEAN INTERACTIVE FAN CURVE EDITORS */}
      <div className="grid-2" style={{ marginBottom: 0 }}>
        <FanCurveEditor
          title="CPU Fan Curve"
          subtitle="Drag points or tap − / + · Controls left processor fan"
          curve={activeProfile.cpu_fan}
          currentTempC={tel.cpu_temp_c}
          currentRpm={tel.cpu_fan_rpm}
          accentVar="var(--accent)"
          onChange={(c) => void onFanCurve("cpu", c)}
        />
        <FanCurveEditor
          title="GPU Fan Curve"
          subtitle="Drag points or tap − / + · Controls right graphics fan"
          curve={activeProfile.gpu_fan}
          currentTempC={tel.gpu_temp_c}
          currentRpm={tel.gpu_fan_rpm}
          accentVar="var(--accent-2)"
          onChange={(c) => void onFanCurve("gpu", c)}
        />
      </div>
    </div>
  );
}
