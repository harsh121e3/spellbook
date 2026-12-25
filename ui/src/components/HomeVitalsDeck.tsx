import { useMemo } from "react";
import { BatteryCharging, Cpu, Fan, HardDrive } from "lucide-react";
import type {
  CustomTheme,
  HardwareCapabilities,
  PowerProfileConfig,
  SpellbookConfig,
  TelemetrySnapshot,
  ThemeId,
} from "../types";
import { ThemedBatteryVessel } from "./ThemedBatteryVessel";

interface HomeVitalsDeckProps {
  theme: ThemeId;
  customTheme?: CustomTheme;
  config: SpellbookConfig;
  caps: HardwareCapabilities;
  tel: TelemetrySnapshot;
  activeProfile: PowerProfileConfig;
  columns?: 2 | 4;
  onOpenBattery: () => void;
  onOpenPerformance: () => void;
}

interface VitalsLabels {
  ram: string;
  storage: string;
  battery: string;
  cooling: string;
  cornerStyle: "ornate" | "hud" | "clean";
}

function getThemeVitalsMeta(theme: ThemeId, customTheme?: CustomTheme): VitalsLabels {
  if (customTheme) {
    return {
      ram: customTheme.label_ram?.trim() || "MEMORY (RAM)",
      storage: customTheme.label_storage?.trim() || "STORAGE (C:)",
      battery: customTheme.label_battery?.trim() || "BATTERY & ETA",
      cooling: customTheme.label_cooling?.trim() || "FANS & COOLING",
      cornerStyle: customTheme.card_style === "sharp" ? "hud" : "clean",
    };
  }
  if (theme === "alabaster-wyrm") {
    return {
      ram: "AETHER",
      storage: "HOARD",
      battery: "HEARTFIRE",
      cooling: "GALE WINGS",
      cornerStyle: "ornate",
    };
  }
  if (theme === "abyssal-deep") {
    return {
      ram: "TIDE",
      storage: "VAULT",
      battery: "PRESSURE",
      cooling: "TURBINE",
      cornerStyle: "hud",
    };
  }
  if (theme === "crimson-nocturne") {
    return {
      ram: "ICHOR",
      storage: "CRYPT",
      battery: "PULSE",
      cooling: "NIGHTWINGS",
      cornerStyle: "ornate",
    };
  }
  if (theme === "neon-ronin") {
    return {
      ram: "NEURAL RAM",
      storage: "DATA VAULT",
      battery: "CELL CORE",
      cooling: "TURBO FANS",
      cornerStyle: "hud",
    };
  }
  if (theme === "arcane") {
    return {
      ram: "MANA MEMORY",
      storage: "STORAGE (C:)",
      battery: "BATTERY & ETA",
      cooling: "WARD COOLING",
      cornerStyle: "ornate",
    };
  }
  return {
    ram: "MEMORY (RAM)",
    storage: "STORAGE (C:)",
    battery: "BATTERY & ETA",
    cooling: "FANS & COOLING",
    cornerStyle: "clean",
  };
}

function fanSpinDuration(rpm: number): string | undefined {
  if (rpm <= 80) return undefined;
  const clamped = Math.min(6800, Math.max(800, rpm));
  const secs = Math.max(0.32, 2.6 - ((clamped - 800) / 6000) * 2.28);
  return `${secs.toFixed(2)}s`;
}

function CornerAccent({ style }: { style: VitalsLabels["cornerStyle"] }) {
  if (style === "clean") return null;
  if (style === "hud") {
    return (
      <svg className="vital-corner-deco" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 14 V0 H14" fill="none" stroke="var(--accent)" strokeWidth="2.4" vectorEffect="non-scaling-stroke" />
        <path d="M100 86 V100 H86" fill="none" stroke="var(--accent-2)" strokeWidth="2.4" vectorEffect="non-scaling-stroke" />
      </svg>
    );
  }
  if (style === "ornate") {
    return (
      <svg className="vital-corner-deco" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path d="M2 16 L2 2 L16 2 M6 6 L11 11" fill="none" stroke="var(--accent-2)" strokeOpacity="0.65" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        <path d="M98 84 L98 98 L84 98 M94 94 L89 89" fill="none" stroke="var(--accent)" strokeOpacity="0.65" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
    );
  }
  return (
    <svg className="vital-corner-deco" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <rect x="0" y="0" width="8" height="3" fill="var(--accent)" />
      <rect x="0" y="0" width="3" height="8" fill="var(--accent)" />
      <rect x="92" y="97" width="8" height="3" fill="var(--accent-2)" />
      <rect x="97" y="92" width="3" height="8" fill="var(--accent-2)" />
    </svg>
  );
}

export function HomeVitalsDeck({
  theme,
  customTheme,
  config,
  caps,
  tel,
  activeProfile,
  columns = 4,
  onOpenBattery,
  onOpenPerformance,
}: HomeVitalsDeckProps) {
  const meta = getThemeVitalsMeta(theme, customTheme);
  const isBlocky = customTheme?.card_style === "sharp";

  // RAM stats — strictly theme-matched (--accent), only shifting at critical >= 92%
  const ramUsedGb = (tel.ram_used_mb / 1024).toFixed(1);
  const ramTotalGb = (tel.ram_total_mb / 1024).toFixed(1);
  const ramAvailGb = Math.max(0, (tel.ram_total_mb - tel.ram_used_mb) / 1024).toFixed(1);
  const ramPct = tel.ram_total_mb > 0 ? Math.min(100, Math.round((tel.ram_used_mb / tel.ram_total_mb) * 100)) : 0;
  const ramTone = ramPct >= 92 ? "#FB7185" : "var(--accent)";

  // Storage stats — pure clean display (no accidental C: Explorer launch!), theme-matched --accent-2
  const diskPct =
    tel.storage_total_gb > 0
      ? Math.min(100, Math.round((tel.storage_used_gb / tel.storage_total_gb) * 100))
      : 0;
  const diskAvailGb = Math.max(0, tel.storage_total_gb - tel.storage_used_gb).toFixed(0);
  const diskTone = diskPct >= 92 ? "#FB7185" : "var(--accent-2)";

  // Battery & live runtime ETA — strictly theme-matched (--accent / --accent-2), alert ONLY <= 18%
  const battPct = Math.max(0, Math.min(100, tel.battery_percent ?? 0));
  const onAc = tel.power_source !== "battery";
  const effectiveCap = config.charge_once_to_100 ? 100 : config.charge_limit_percent;
  const isCharging =
    onAc &&
    (tel.battery_is_charging ||
      (tel.battery_rate_watts != null && tel.battery_rate_watts > 0.8) ||
      battPct < effectiveCap - 1);

  const battMeta = useMemo(() => {
    const maxWh =
      (tel.battery_max_mwh ?? caps.battery_health?.full_charge_capacity_mwh ?? 56000) / 1000;
    const remWh = tel.battery_remaining_mwh
      ? tel.battery_remaining_mwh / 1000
      : (maxWh * battPct) / 100;

    if (!onAc) {
      const drawW =
        tel.battery_rate_watts && Math.abs(tel.battery_rate_watts) >= 1.2
          ? Math.abs(tel.battery_rate_watts)
          : tel.battery_watts && tel.battery_watts >= 1.2
            ? tel.battery_watts
            : Math.max(6.5, (tel.cpu_watts ?? 8) * 0.85 + (tel.gpu_watts ?? 0) + 5.5);
      const mins =
        tel.battery_time_remaining_secs && tel.battery_time_remaining_secs > 120
          ? Math.round(tel.battery_time_remaining_secs / 60)
          : Math.round((remWh / drawW) * 60);
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      const eta = h > 0 ? `~${h}h ${m}m left` : `~${Math.max(1, m)}m left`;
      const tone = battPct <= 16 ? "#FB7185" : "var(--accent)";
      return {
        headline: `${battPct}% · ${eta}`,
        sub: `Drawing ${drawW.toFixed(1)} W · Cap ${effectiveCap}%`,
        tone,
      };
    }

    if (isCharging) {
      const chargeW =
        tel.battery_rate_watts && tel.battery_rate_watts >= 1.0 ? tel.battery_rate_watts : 32.0;
      const targetWh = (maxWh * effectiveCap) / 100;
      const mins = Math.max(1, Math.round((Math.max(0, targetWh - remWh) / Math.max(6, chargeW)) * 60 * 1.1));
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      const eta = h > 0 ? `${h}h ${m}m` : `${m}m`;
      return {
        headline: `${battPct}% · Charging`,
        sub: `~${eta} to ${effectiveCap}% cap · +${chargeW.toFixed(1)} W`,
        tone: "var(--accent-2)",
      };
    }

    return {
      headline: `${battPct}% · AC Holding`,
      sub: `Passthrough at ${effectiveCap}% cap · 0 W wear`,
      tone: "var(--accent)",
    };
  }, [
    onAc,
    isCharging,
    battPct,
    effectiveCap,
    tel.battery_max_mwh,
    tel.battery_remaining_mwh,
    tel.battery_rate_watts,
    tel.battery_watts,
    tel.battery_time_remaining_secs,
    tel.cpu_watts,
    tel.gpu_watts,
    caps.battery_health,
  ]);

  // Cooling & Fans stats — strictly theme-matched (--accent / --accent-2)
  const cpuRpm = tel.cpu_fan_rpm ?? 0;
  const gpuRpm = tel.gpu_fan_rpm ?? 0;
  const maxRpm = Math.max(cpuRpm, gpuRpm);
  const cpuSpin = fanSpinDuration(cpuRpm);
  const gpuSpin = fanSpinDuration(gpuRpm);
  const fanStateLabel =
    maxRpm <= 80
      ? "Passive · Zero Noise"
      : `${cpuRpm.toLocaleString()} / ${gpuRpm.toLocaleString()} RPM`;
  const fanTone = maxRpm > 80 ? "var(--accent)" : "var(--accent-2)";

  return (
    <section
      className="vitals-deck"
      style={columns === 2 ? { gridTemplateColumns: "repeat(2, minmax(0, 1fr))" } : undefined}
    >
      {/* ==================== 1. LIVE MEMORY (RAM) CARD ==================== */}
      <div className="vital-card" title={`RAM: ${ramUsedGb} GB used of ${ramTotalGb} GB (${ramPct}%)`}>
        <CornerAccent style={meta.cornerStyle} />
        <div className="vital-card-glow" style={{ background: ramTone }} />
        <div className="vital-card-body">
          <div className="dock-label" style={{ justifyContent: "space-between", width: "100%" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <Cpu size={11} style={{ color: ramTone }} /> {meta.ram}
            </span>
            <span className="vital-live-dot" style={{ background: ramTone }} />
          </div>
          <div className="vital-main-val">
            {ramUsedGb} <span className="vital-muted">/ {ramTotalGb} GB</span>
          </div>
          <div className="dock-sub">{ramAvailGb} GB available</div>
          <div className="vital-seg-bar" style={{ marginTop: 6 }}>
            {Array.from({ length: 12 }, (_, idx) => {
              const active = ((idx + 1) / 12) * 100 <= ramPct + 4;
              return (
                <span
                  key={idx}
                  className="vital-seg-pip"
                  style={{
                    borderRadius: isBlocky ? 0 : 2,
                    background: active ? ramTone : "var(--border-subtle)",
                    opacity: active ? 0.92 : 0.25,
                    boxShadow: active && idx >= 8 ? `0 0 8px ${ramTone}` : "none",
                  }}
                />
              );
            })}
          </div>
        </div>

        <svg width="52" height="52" viewBox="0 0 52 52" className="vital-visual" aria-hidden="true">
          <circle
            cx="26"
            cy="26"
            r="23"
            fill="none"
            stroke="var(--accent-2)"
            strokeOpacity="0.32"
            strokeWidth="1"
            strokeDasharray="4 5"
            className="spin-slow"
            style={{ transformOrigin: "26px 26px" }}
          />
          <circle cx="26" cy="26" r="18.5" fill="none" stroke="var(--border-subtle)" strokeWidth="4.2" />
          <circle
            cx="26"
            cy="26"
            r="18.5"
            fill="none"
            stroke={ramTone}
            strokeWidth="4.2"
            strokeDasharray={`${2 * Math.PI * 18.5}`}
            strokeDashoffset={`${2 * Math.PI * 18.5 * (1 - ramPct / 100)}`}
            strokeLinecap={isBlocky ? "butt" : "round"}
            transform="rotate(-90 26 26)"
            style={{ transition: "stroke-dashoffset 0.5s ease" }}
          />
          <text x="26" y="29.5" textAnchor="middle" fill="var(--text-primary)" fontSize="11" fontWeight="800">
            {ramPct}%
          </text>
        </svg>
      </div>

      {/* ==================== 2. LIVE STORAGE (C:) CARD (DISPLAY ONLY — NO ACCIDENTAL C: LAUNCH) ==================== */}
      <div className="vital-card" title={`System Drive C: ${tel.storage_used_gb.toFixed(1)} GB used of ${tel.storage_total_gb.toFixed(1)} GB`}>
        <CornerAccent style={meta.cornerStyle} />
        <div className="vital-card-glow" style={{ background: diskTone }} />
        <div className="vital-card-body">
          <div className="dock-label" style={{ justifyContent: "space-between", width: "100%" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <HardDrive size={11} style={{ color: diskTone }} /> {meta.storage}
            </span>
            {tel.external_drives.length > 0 ? (
              <span
                style={{
                  fontSize: 9,
                  fontWeight: 800,
                  color: "var(--accent)",
                  background: "color-mix(in srgb, var(--accent) 18%, transparent)",
                  padding: "1px 6px",
                  borderRadius: 999,
                }}
              >
                +{tel.external_drives.length} USB
              </span>
            ) : (
              <span style={{ fontSize: 10, fontWeight: 800, color: diskTone }}>{diskPct}%</span>
            )}
          </div>
          <div className="vital-main-val">
            {tel.storage_used_gb.toFixed(0)} <span className="vital-muted">/ {tel.storage_total_gb.toFixed(0)} GB</span>
          </div>
          <div className="dock-sub">{diskAvailGb} GB free on C:</div>
          <div className="vital-shimmer-track" style={{ marginTop: 6, borderRadius: isBlocky ? 0 : 999 }}>
            <div
              className="vital-shimmer-fill"
              style={{
                width: `${diskPct}%`,
                background: `linear-gradient(90deg, var(--accent), ${diskTone})`,
                borderRadius: isBlocky ? 0 : 999,
              }}
            />
          </div>
        </div>

        <svg width="48" height="50" viewBox="0 0 48 50" className="vital-visual" aria-hidden="true">
          <rect
            x="6"
            y="6"
            width="36"
            height="38"
            rx={isBlocky ? 2 : 8}
            fill="var(--bg-sunken)"
            stroke={diskTone}
            strokeOpacity="0.55"
            strokeWidth="1.5"
          />
          <g className="spin-slow" style={{ transformOrigin: "24px 23px" }}>
            <circle cx="24" cy="23" r="11" fill="none" stroke={diskTone} strokeOpacity="0.4" strokeWidth="1.4" strokeDasharray="6 4" />
            <circle cx="24" cy="12" r="1.8" fill="var(--accent)" />
          </g>
          <circle cx="24" cy="23" r="4" fill="none" stroke={diskTone} strokeWidth="1.8" />
          <circle cx="24" cy="23" r="1.5" fill="var(--accent)" />
          <rect x="13" y="38" width="14" height="2.4" rx="1.2" fill="var(--border-subtle)" />
          <circle cx="33" cy="39.2" r="2" fill="var(--accent)" className="vital-led-blink" />
        </svg>
      </div>

      {/* ==================== 3. THEME-REACTIVE BATTERY & ETA CARD ==================== */}
      <div
        className="vital-card clickable"
        onClick={onOpenBattery}
        title="Open Battery Care & Runtime Estimations"
      >
        <CornerAccent style={meta.cornerStyle} />
        <div className="vital-card-glow" style={{ background: battMeta.tone }} />
        <div className="vital-card-body">
          <div className="dock-label" style={{ justifyContent: "space-between", width: "100%" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <BatteryCharging size={11} style={{ color: battMeta.tone }} /> {meta.battery}
            </span>
            <span style={{ fontSize: 9.5, fontWeight: 800, color: battMeta.tone }}>
              {isCharging ? "⚡ CHG" : onAc ? "AC" : "BAT"}
            </span>
          </div>
          <div className="vital-main-val" style={{ color: "var(--text-primary)" }}>
            {battMeta.headline}
          </div>
          <div className="dock-sub">{battMeta.sub}</div>
          <div
            style={{
              position: "relative",
              height: 6,
              marginTop: 6,
              borderRadius: isBlocky ? 0 : 999,
              background: "var(--bg-sunken)",
              border: "1px solid var(--border-subtle)",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                height: "100%",
                width: `${battPct}%`,
                background: `linear-gradient(90deg, ${battMeta.tone}, var(--accent-2))`,
                transition: "width 0.45s ease",
              }}
            />
            {effectiveCap < 100 && (
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  left: `${effectiveCap}%`,
                  width: 2,
                  background: "#FFFFFF",
                  opacity: 0.88,
                }}
              />
            )}
          </div>
        </div>

        <div className="vital-visual">
          <ThemedBatteryVessel
            theme={theme}
            customTheme={customTheme}
            percent={battPct}
            capPercent={effectiveCap}
            isCharging={isCharging}
            onAc={onAc}
            size="sm"
          />
        </div>
      </div>

      {/* ==================== 4. THEME-REACTIVE FANS & COOLING CARD ==================== */}
      <div
        className="vital-card clickable"
        onClick={onOpenPerformance}
        title="Open Performance & Fan Curves"
      >
        <CornerAccent style={meta.cornerStyle} />
        <div className="vital-card-glow" style={{ background: fanTone }} />
        <div className="vital-card-body">
          <div className="dock-label" style={{ justifyContent: "space-between", width: "100%" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <Fan size={11} style={{ color: fanTone }} /> {meta.cooling}
            </span>
            <span style={{ fontSize: 9.5, fontWeight: 800, color: fanTone }}>
              {activeProfile.apply_custom_fans ? "CUSTOM" : "AUTO"}
            </span>
          </div>
          <div className="vital-main-val">{fanStateLabel}</div>
          <div className="dock-sub">
            Power ceiling {activeProfile.fppt_watts}W · {config.performance_mode[0].toUpperCase() + config.performance_mode.slice(1)} mode
          </div>
          <div className="vital-seg-bar" style={{ marginTop: 6 }}>
            {Array.from({ length: 10 }, (_, idx) => {
              const pct = Math.min(100, (maxRpm / 5800) * 100);
              const lit = maxRpm > 80 && ((idx + 1) / 10) * 100 <= pct + 6;
              return (
                <span
                  key={idx}
                  className="vital-seg-pip"
                  style={{
                    borderRadius: isBlocky ? 0 : 2,
                    background: lit ? (idx >= 7 ? "var(--accent-2)" : "var(--accent)") : "var(--border-subtle)",
                    opacity: lit ? 0.92 : 0.22,
                  }}
                />
              );
            })}
          </div>
        </div>

        <div className="vital-fans-pair" aria-hidden="true">
          {[
            { tag: "C", rpm: cpuRpm, dur: cpuSpin, color: "var(--accent)" },
            { tag: "G", rpm: gpuRpm, dur: gpuSpin, color: "var(--accent-2)" },
          ].map((f) => (
            <div key={f.tag} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
              <svg width="30" height="30" viewBox="0 0 36 36">
                <circle
                  cx="18"
                  cy="18"
                  r="16"
                  fill="var(--bg-sunken)"
                  stroke={f.rpm > 80 ? f.color : "var(--border-subtle)"}
                  strokeWidth="1.6"
                  strokeOpacity={f.rpm > 80 ? 0.85 : 0.6}
                />
                <g
                  style={{
                    transformOrigin: "18px 18px",
                    animation: f.dur ? `spinSlow ${f.dur} linear infinite` : undefined,
                  }}
                >
                  {[0, 60, 120, 180, 240, 300].map((deg) => (
                    <path
                      key={deg}
                      d="M18 18 C20 12, 24 9, 27 11 C25 14, 22 17, 18 18 Z"
                      fill={f.rpm > 80 ? f.color : "var(--text-muted)"}
                      fillOpacity={f.rpm > 80 ? 0.9 : 0.42}
                      transform={`rotate(${deg} 18 18)`}
                    />
                  ))}
                  <circle cx="18" cy="18" r="3.4" fill="var(--bg-card)" stroke={f.color} strokeWidth="1.4" />
                </g>
              </svg>
              <span style={{ fontSize: 8.5, fontWeight: 800, color: "var(--text-muted)", lineHeight: 1 }}>
                {f.tag}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
