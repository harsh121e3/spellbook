import { useMemo, useState } from "react";
import {
  Activity,
  Clock,
  Cpu,
  Flame,
  Gauge,
  Keyboard,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  Zap,
} from "lucide-react";
import type {
  HardwareCapabilities,
  SpellbookConfig,
  TelemetrySnapshot,
} from "../types";
import { ThemedBatteryVessel, getBatteryWorldMeta } from "./ThemedBatteryVessel";

export interface PowerSample {
  watts: number; // magnitude in W
  charging: boolean;
}

interface BatteryCareViewProps {
  config: SpellbookConfig;
  caps: HardwareCapabilities;
  tel: TelemetrySnapshot;
  powerHistory: PowerSample[];
  onSetBatteryLimit: (cap: number) => Promise<void>;
  onSetChargeOnce: (enabled: boolean) => Promise<void>;
  onRefreshHealth: () => Promise<void>;
  onSwitchGpuEco: () => Promise<void>;
  onSetRefreshHz: (hz: number) => Promise<void>;
  onSetBrightness: (pct: number) => Promise<void>;
  onDimKeyboard: () => Promise<void>;
  onActivateMaxSaver: () => Promise<void>;
}

function formatDuration(totalMinutes: number): string {
  if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) return "Calculating…";
  const clamped = Math.min(Math.max(Math.round(totalMinutes), 1), 48 * 60);
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  if (h <= 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function formatClockEta(minutesFromNow: number): string {
  if (!Number.isFinite(minutesFromNow) || minutesFromNow <= 0) return "";
  const target = new Date(Date.now() + minutesFromNow * 60_000);
  return target.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function BatteryCareView({
  config,
  caps,
  tel,
  powerHistory,
  onSetBatteryLimit,
  onSetChargeOnce,
  onRefreshHealth,
  onSwitchGpuEco,
  onSetRefreshHz,
  onSetBrightness,
  onDimKeyboard,
  onActivateMaxSaver,
}: BatteryCareViewProps) {
  const [pulseCount, setPulseCount] = useState(0);
  const activeCustomTheme = config.custom_themes?.find((t) => t.id === config.theme);
  const themeMeta = getBatteryWorldMeta(config.theme, activeCustomTheme);
  const isBlocky = activeCustomTheme?.card_style === "sharp";

  const pct = Math.max(0, Math.min(100, tel.battery_percent ?? 0));
  const effectiveCap = config.charge_once_to_100 ? 100 : config.charge_limit_percent;
  const onAc = tel.power_source !== "battery";
  const isCharging =
    onAc &&
    (tel.battery_is_charging ||
      (tel.battery_rate_watts != null && tel.battery_rate_watts > 0.8) ||
      pct < effectiveCap - 1);
  const isHoldingAtCap = onAc && !isCharging;

  const fullWh = useMemo(() => {
    if (tel.battery_max_mwh && tel.battery_max_mwh > 5000) return tel.battery_max_mwh / 1000;
    if (caps.battery_health?.full_charge_capacity_mwh && caps.battery_health.full_charge_capacity_mwh > 5000) {
      return caps.battery_health.full_charge_capacity_mwh / 1000;
    }
    return 56.0;
  }, [tel.battery_max_mwh, caps.battery_health]);

  const designWh = useMemo(() => {
    if (caps.battery_health?.design_capacity_mwh && caps.battery_health.design_capacity_mwh > 5000) {
      return caps.battery_health.design_capacity_mwh / 1000;
    }
    return fullWh;
  }, [caps.battery_health, fullWh]);

  const remainingWh = useMemo(() => {
    if (tel.battery_remaining_mwh && tel.battery_remaining_mwh > 0) {
      return Math.min(fullWh, tel.battery_remaining_mwh / 1000);
    }
    return (fullWh * pct) / 100;
  }, [tel.battery_remaining_mwh, fullWh, pct]);

  const cpuW = Math.max(0, tel.cpu_watts ?? 8);
  const gpuW = Math.max(0, tel.gpu_watts ?? 0);
  const displayAndPlatformW = useMemo(() => {
    const backlightW = 1.1 + (tel.screen_brightness / 100) * 4.2;
    const refreshW = caps.display.current_hz > 90 ? 2.6 : 0.6;
    const kbW = config.aura.brightness * 0.65;
    return Math.round((2.4 + backlightW + refreshW + kbW) * 10) / 10;
  }, [tel.screen_brightness, caps.display.current_hz, config.aura.brightness]);

  const hasRealRate = tel.battery_rate_watts != null && Math.abs(tel.battery_rate_watts) >= 0.6;

  const liveDischargeWatts = useMemo(() => {
    if (!onAc && tel.battery_rate_watts != null && Math.abs(tel.battery_rate_watts) >= 1.2) {
      return Math.abs(tel.battery_rate_watts);
    }
    if (!onAc && tel.battery_watts != null && tel.battery_watts >= 1.2) {
      return tel.battery_watts;
    }
    return Math.max(5.5, Math.round((cpuW * 0.85 + gpuW + displayAndPlatformW) * 10) / 10);
  }, [onAc, tel.battery_rate_watts, tel.battery_watts, cpuW, gpuW, displayAndPlatformW]);

  const liveChargeWatts = useMemo(() => {
    if (isCharging && tel.battery_rate_watts != null && tel.battery_rate_watts >= 1.0) {
      return tel.battery_rate_watts;
    }
    if (isCharging && tel.battery_watts != null && tel.battery_watts >= 1.0) {
      return tel.battery_watts;
    }
    return pct >= 80 ? 18.0 : 38.0;
  }, [isCharging, tel.battery_rate_watts, tel.battery_watts, pct]);

  const dischargeMinutes = useMemo(() => {
    if (onAc) return null;
    const whBasedMins = (remainingWh / Math.max(liveDischargeWatts, 4.5)) * 60;
    if (tel.battery_time_remaining_secs && tel.battery_time_remaining_secs > 120) {
      const osMins = tel.battery_time_remaining_secs / 60;
      return hasRealRate ? osMins * 0.45 + whBasedMins * 0.55 : osMins;
    }
    return whBasedMins;
  }, [onAc, remainingWh, liveDischargeWatts, tel.battery_time_remaining_secs, hasRealRate]);

  const minutesToCap = useMemo(() => {
    if (!isCharging) return null;
    const targetWh = (fullWh * effectiveCap) / 100;
    const neededWh = Math.max(0, targetWh - remainingWh);
    if (neededWh < 0.25) return 0;
    const taperFactor = effectiveCap > 80 && pct < 80 ? 1.18 : pct >= 80 ? 1.32 : 1.04;
    return (neededWh / Math.max(liveChargeWatts, 6.0)) * 60 * taperFactor;
  }, [isCharging, fullWh, effectiveCap, remainingWh, pct, liveChargeWatts]);

  const scenarioBaseWh = onAc ? (fullWh * effectiveCap) / 100 : remainingWh;
  const scenarios = useMemo(() => {
    const ecoWatts = 9.2;
    const currentWatts = onAc
      ? Math.max(11.0, cpuW * 0.8 + gpuW + displayAndPlatformW)
      : liveDischargeWatts;
    const gamingWatts = 52.0;
    return [
      {
        id: "eco",
        label: "Eco / Study",
        sub: `~${ecoWatts.toFixed(0)}W · 60Hz`,
        mins: (scenarioBaseWh / ecoWatts) * 60,
        color: "#2EE59D",
      },
      {
        id: "current",
        label: onAc ? "Current Load" : "Right Now",
        sub: `~${currentWatts.toFixed(1)}W active`,
        mins: (scenarioBaseWh / Math.max(currentWatts, 5.0)) * 60,
        color: "var(--accent)",
      },
      {
        id: "gaming",
        label: "Gaming / Turbo",
        sub: `~${gamingWatts.toFixed(0)}W · dGPU`,
        mins: (scenarioBaseWh / gamingWatts) * 60,
        color: "var(--accent-2)",
      },
    ];
  }, [onAc, scenarioBaseWh, cpuW, gpuW, displayAndPlatformW, liveDischargeWatts]);

  // Theme-reactive palette! Uses active theme's --accent & --accent-2 normally,
  // shifting dynamically to urgent amber/crimson ONLY when critically low on battery!
  const energyPalette = useMemo(() => {
    if (!onAc && pct <= 15) {
      return { top: "#FB7185", bottom: "#DC2626", badge: "#FF6B7B" };
    }
    if (!onAc && pct <= 26) {
      return { top: "#FBBF24", bottom: "#EA580C", badge: "#FBBF24" };
    }
    if (isCharging) {
      return { top: "var(--accent-2)", bottom: "var(--accent)", badge: "var(--accent-2)" };
    }
    return { top: "var(--accent)", bottom: "var(--accent-2)", badge: "var(--accent)" };
  }, [onAc, pct, isCharging]);

  // Edge-to-edge live power sparkline
  const sparkData = useMemo(() => {
    const pts =
      powerHistory.length > 1
        ? powerHistory.map((p) => Math.abs(p.watts))
        : [liveDischargeWatts, liveDischargeWatts];
    const maxW = Math.max(18, ...pts) * 1.15;
    const avgW = pts.reduce((a, b) => a + b, 0) / pts.length;
    const peakW = Math.max(...pts);
    const width = 600;
    const height = 96;
    const step = width / Math.max(1, pts.length - 1);
    const coords = pts.map((v, idx) => {
      const x = idx * step;
      const y = height - 6 - (Math.min(v, maxW) / maxW) * (height - 14);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const linePath = `M ${coords.join(" L ")}`;
    const areaPath = `${linePath} L ${width},${height} L 0,${height} Z`;
    return { linePath, areaPath, avgW, peakW, maxW };
  }, [powerHistory, liveDischargeWatts]);

  // Drain optimizer checks
  const gpuSleeping =
    tel.hw_gpu_eco === true ||
    config.gpu_mode === "eco" ||
    (config.gpu_mode === "optimized" && !onAc);
  const hzLow = caps.display.current_hz <= 65;
  const lowestHz = Math.min(...(caps.display.available_hz.length ? caps.display.available_hz : [60]));
  const kbOff = config.aura.brightness === 0;
  const brightnessEco = tel.screen_brightness <= 55;
  const isMaxSaverActive =
    config.performance_mode === "silent" && gpuSleeping && hzLow && kbOff && brightnessEco;

  const estimatedExtraMins = useMemo(() => {
    let potentialSaveW = 0;
    if (!gpuSleeping && gpuW > 2) potentialSaveW += Math.max(8, gpuW);
    else if (!gpuSleeping) potentialSaveW += 6.5;
    if (!hzLow) potentialSaveW += 2.6;
    if (!kbOff) potentialSaveW += config.aura.brightness * 0.65;
    if (!brightnessEco) potentialSaveW += ((tel.screen_brightness - 50) / 100) * 4.2;
    if (potentialSaveW < 0.8) return 0;
    const baseW = Math.max(liveDischargeWatts, 10.5);
    const newW = Math.max(7.5, baseW - potentialSaveW);
    return Math.max(0, Math.round((remainingWh / newW - remainingWh / baseW) * 60));
  }, [gpuSleeping, gpuW, hzLow, kbOff, config.aura.brightness, brightnessEco, tel.screen_brightness, liveDischargeWatts, remainingWh]);

  const totalBreakdownW = Math.max(1, cpuW + gpuW + displayAndPlatformW);
  const cpuShare = (cpuW / totalBreakdownW) * 100;
  const gpuShare = (gpuW / totalBreakdownW) * 100;
  const sysShare = Math.max(0, 100 - cpuShare - gpuShare);
  const healthPct = caps.battery_health?.health_percent ?? null;
  const wearPct = healthPct != null ? Math.max(0, 100 - healthPct) : null;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{themeMeta.title}</h1>
          <div className="page-subtitle">{themeMeta.subtitle}</div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span
            className="status-pill accent"
            style={{
              borderColor: energyPalette.badge,
              color: energyPalette.badge,
            }}
          >
            {isCharging
              ? `⚡ Charging +${liveChargeWatts.toFixed(1)} W`
              : isHoldingAtCap
                ? `🛡 AC Passthrough · ${effectiveCap}% Cap`
                : `🔋 Discharging -${liveDischargeWatts.toFixed(1)} W`}
          </span>
          <button className="seg-btn" style={{ padding: "5px 10px", fontSize: 11.5 }} onClick={() => void onRefreshHealth()}>
            <RefreshCw size={12} style={{ verticalAlign: "middle", marginRight: 5 }} />
            Refresh WMI
          </button>
        </div>
      </div>

      {/* ==================== TOP HERO ROW ==================== */}
      <div className="batt-hero-grid">
        {/* LEFT: THEME-REACTIVE ANIMATED VESSEL + LIVE RUNTIME ESTIMATOR */}
        <div
          className="card"
          style={{
            position: "relative",
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: 14,
          }}
        >
          {/* Ambient radial aura reactive to active theme */}
          <div
            style={{
              position: "absolute",
              left: -30,
              top: -30,
              width: 260,
              height: 260,
              borderRadius: "50%",
              background: `radial-gradient(circle, color-mix(in srgb, ${energyPalette.top} 34%, transparent) 0%, transparent 72%)`,
              pointerEvents: "none",
            }}
          />

          <div style={{ display: "flex", gap: 18, alignItems: "center", position: "relative", zIndex: 1, flexWrap: "wrap" }}>
            <div
              key={pulseCount}
              onClick={() => setPulseCount((c) => c + 1)}
              title="Click to pulse energy core"
              style={{
                flexShrink: 0,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                cursor: "pointer",
                animation: pulseCount > 0 ? "portalPulse 0.55s ease" : undefined,
              }}
            >
              <ThemedBatteryVessel
                theme={config.theme}
                customTheme={activeCustomTheme}
                percent={pct}
                capPercent={effectiveCap}
                isCharging={isCharging}
                onAc={onAc}
                size="lg"
              />
            </div>

            <div style={{ flex: "1 1 230px", minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
                <span
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: 44,
                    fontWeight: 800,
                    lineHeight: 1,
                    color: energyPalette.badge,
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {tel.battery_percent ?? "--"}%
                </span>
                <span style={{ fontSize: 13.5, fontWeight: 700, color: "var(--text-primary)" }}>
                  {remainingWh.toFixed(1)} <span style={{ color: "var(--text-muted)", fontWeight: 500 }}>/ {fullWh.toFixed(1)} Wh</span>
                </span>
              </div>

              <div
                style={{
                  marginTop: 12,
                  padding: "11px 13px",
                  borderRadius: isBlocky ? 2 : 12,
                  background: "var(--bg-sunken)",
                  border: `1px solid color-mix(in srgb, ${energyPalette.badge} 42%, var(--border-subtle))`,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--text-muted)", fontWeight: 700 }}>
                  <Clock size={12} style={{ color: energyPalette.badge }} />
                  {isCharging
                    ? `Estimated Time to ${effectiveCap}% Cap`
                    : isHoldingAtCap
                      ? "AC Direct Power Protection"
                      : "Estimated Time Remaining"}
                </div>

                <div
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: 24,
                    fontWeight: 800,
                    marginTop: 3,
                    color: "var(--text-primary)",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {isCharging
                    ? minutesToCap != null && minutesToCap > 0
                      ? `${formatDuration(minutesToCap)} left`
                      : "Almost at cap…"
                    : isHoldingAtCap
                      ? "Holding · Zero Battery Wear"
                      : dischargeMinutes != null
                        ? `${formatDuration(dischargeMinutes)} remaining`
                        : "Estimating…"}
                </div>

                <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 3 }}>
                  {isCharging && minutesToCap != null && minutesToCap > 0 ? (
                    <>
                      Target {effectiveCap}% reached around <strong style={{ color: "var(--text-primary)" }}>{formatClockEta(minutesToCap)}</strong>
                      {" · "}Input {liveChargeWatts.toFixed(1)} W
                    </>
                  ) : isHoldingAtCap ? (
                    <>
                      Wall adapter ({tel.power_source === "usbc" ? "USB-C PD" : "AC Barrel"}) powers laptop directly at {effectiveCap}% cap.
                    </>
                  ) : dischargeMinutes != null ? (
                    <>
                      Est. empty around <strong style={{ color: "var(--text-primary)" }}>{formatClockEta(dischargeMinutes)}</strong>
                      {" · "}Draw {liveDischargeWatts.toFixed(1)} W {hasRealRate ? "(Live EC/Kernel)" : "(Live Estimate)"}
                    </>
                  ) : (
                    <>Sampling discharge curve…</>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div style={{ position: "relative", zIndex: 1 }}>
            <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.07em", color: "var(--text-muted)", marginBottom: 7 }}>
              {onAc
                ? `Projected Unplugged Runtime (From ${effectiveCap}% Cap · ${scenarioBaseWh.toFixed(1)} Wh)`
                : `Projected Runtime by Workload (From Current ${pct}% · ${remainingWh.toFixed(1)} Wh)`}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
              {scenarios.map((s) => (
                <div
                  key={s.id}
                  style={{
                    padding: "9px 11px",
                    borderRadius: isBlocky ? 2 : 11,
                    background: "var(--bg-sunken)",
                    border: "1px solid var(--border-subtle)",
                    borderTop: `2.5px solid ${s.color}`,
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-secondary)" }}>{s.label}</div>
                  <div
                    style={{
                      fontFamily: "var(--font-display)",
                      fontSize: 18,
                      fontWeight: 800,
                      color: s.color,
                      marginTop: 2,
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {formatDuration(s.mins)}
                  </div>
                  <div style={{ fontSize: 10, color: "var(--text-muted)", marginTop: 1 }}>{s.sub}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT: CHARGE CAP, TRAVEL BOOST & CELL HEALTH */}
        <div className="card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 12 }}>
          <div>
            <div className="card-title" style={{ justifyContent: "space-between" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                <ShieldCheck size={15} /> Charge Limit & Cell Care
              </span>
              <span className="status-pill accent" style={{ fontSize: 10.5 }}>
                Active Cap: {effectiveCap}%
              </span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 6, marginBottom: 12 }}>
              {[
                { cap: 60, tag: "Max Life" },
                { cap: 80, tag: "Balanced" },
                { cap: 90, tag: "Extended" },
                { cap: 100, tag: "Travel" },
              ].map((p) => {
                const active = !config.charge_once_to_100 && config.charge_limit_percent === p.cap;
                return (
                  <button
                    key={p.cap}
                    className={`seg-btn ${active ? "active" : ""}`}
                    style={{ padding: "8px 6px", display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}
                    onClick={() => void onSetBatteryLimit(p.cap)}
                  >
                    <span style={{ fontSize: 14, fontWeight: 800 }}>{p.cap}%</span>
                    <span style={{ fontSize: 9.5, opacity: 0.78 }}>{p.tag}</span>
                  </button>
                );
              })}
            </div>

            <div className="setting-row">
              <div>
                <div className="setting-label">Custom Hardware Cap</div>
                <div className="setting-desc">Direct ASUS EC cutoff (40%–100%)</div>
              </div>
              <div className="slider-wrap">
                <input
                  type="range"
                  min={40}
                  max={100}
                  step={5}
                  value={config.charge_limit_percent}
                  onChange={(e) => void onSetBatteryLimit(Number(e.target.value))}
                />
                <span className="slider-val">{config.charge_limit_percent}%</span>
              </div>
            </div>

            <div className="setting-row">
              <div>
                <div className="setting-label">Travel Boost (Charge to 100% Once)</div>
                <div className="setting-desc">
                  {config.charge_once_to_100
                    ? `Armed — tops up to 100%, then auto-restores ${config.charge_limit_percent}%`
                    : `One-time full charge without changing your ${config.charge_limit_percent}% default`}
                </div>
              </div>
              <button
                className={`toggle ${config.charge_once_to_100 ? "on" : ""}`}
                onClick={() => void onSetChargeOnce(!config.charge_once_to_100)}
              />
            </div>
          </div>

          <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 11 }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
              <div style={{ padding: "8px 10px", borderRadius: isBlocky ? 2 : 10, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)" }}>
                <div style={{ fontSize: 10, color: "var(--text-muted)" }}>Cell Health</div>
                <div style={{ fontSize: 17, fontWeight: 800, color: "var(--accent)" }}>
                  {healthPct != null ? `${healthPct.toFixed(1)}%` : "—"}
                </div>
                <div style={{ fontSize: 10, color: "var(--text-muted)" }}>
                  {wearPct != null ? `Wear ${wearPct.toFixed(1)}%` : "WMI reading"}
                </div>
              </div>
              <div style={{ padding: "8px 10px", borderRadius: isBlocky ? 2 : 10, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)" }}>
                <div style={{ fontSize: 10, color: "var(--text-muted)" }}>Full / Design</div>
                <div style={{ fontSize: 14, fontWeight: 800, marginTop: 2 }}>
                  {fullWh.toFixed(1)} / {designWh.toFixed(1)} Wh
                </div>
                <div style={{ fontSize: 10, color: "var(--text-muted)" }}>Measured max</div>
              </div>
              <div style={{ padding: "8px 10px", borderRadius: isBlocky ? 2 : 10, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)" }}>
                <div style={{ fontSize: 10, color: "var(--text-muted)" }}>Cycle Count</div>
                <div style={{ fontSize: 17, fontWeight: 800 }}>
                  {caps.battery_health?.cycle_count != null ? caps.battery_health.cycle_count : "—"}
                </div>
                <div style={{ fontSize: 10, color: "var(--text-muted)" }}>Charge cycles</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ==================== BOTTOM DYNAMIC TELEMETRY & OPTIMIZER ROW ==================== */}
      <div className="batt-bottom-grid">
        {/* LEFT: EDGE-TO-EDGE 60s LIVE POWER FLOW SPARKLINE + COMPONENT SPLIT */}
        <div className="card">
          <div className="card-title" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
              <Activity size={15} /> Live Power Flow (60s)
            </span>
            <div style={{ display: "flex", gap: 6 }}>
              <span className="status-pill" style={{ fontSize: 10.5 }}>
                Avg {sparkData.avgW.toFixed(1)} W
              </span>
              <span className="status-pill accent" style={{ fontSize: 10.5 }}>
                Peak {sparkData.peakW.toFixed(1)} W
              </span>
            </div>
          </div>

          <div
            style={{
              background: "var(--bg-sunken)",
              borderRadius: isBlocky ? 2 : 12,
              border: "1px solid var(--border-subtle)",
              padding: "10px 12px 6px",
              marginBottom: 12,
            }}
          >
            <svg
              viewBox="0 0 600 96"
              preserveAspectRatio="none"
              style={{ width: "100%", height: 98, display: "block" }}
            >
              <defs>
                <linearGradient id="powerSparkArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={energyPalette.top} stopOpacity="0.44" />
                  <stop offset="100%" stopColor={energyPalette.bottom} stopOpacity="0.02" />
                </linearGradient>
              </defs>
              {[24, 50, 76].map((y) => (
                <line key={y} x1="0" y1={y} x2="600" y2={y} stroke="rgba(255,255,255,0.07)" strokeDasharray="4 6" vectorEffect="non-scaling-stroke" />
              ))}
              <path d={sparkData.areaPath} fill="url(#powerSparkArea)" />
              <path
                d={sparkData.linePath}
                fill="none"
                stroke={energyPalette.top}
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: "var(--text-muted)", marginTop: 4 }}>
              <span>60s ago</span>
              <span>
                {isCharging
                  ? `Charging rate: +${liveChargeWatts.toFixed(1)} W`
                  : isHoldingAtCap
                    ? `Wall bypass · System draw ~${totalBreakdownW.toFixed(1)} W`
                    : `Live battery draw: ${liveDischargeWatts.toFixed(1)} W (${hasRealRate ? "Kernel sensor" : "Est."})`}
              </span>
              <span>Now</span>
            </div>
          </div>

          <div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, fontWeight: 700, marginBottom: 6 }}>
              <span style={{ color: "var(--text-secondary)" }}>Live Power Breakdown</span>
              <span style={{ color: "var(--text-muted)", fontVariantNumeric: "tabular-nums" }}>
                Total ~{totalBreakdownW.toFixed(1)} W
              </span>
            </div>
            <div
              style={{
                height: 10,
                borderRadius: isBlocky ? 0 : 999,
                overflow: "hidden",
                display: "flex",
                background: "var(--bg-sunken)",
                border: "1px solid var(--border-subtle)",
                marginBottom: 8,
              }}
            >
              <div style={{ width: `${cpuShare}%`, background: "var(--accent)", transition: "width 0.35s ease" }} />
              <div style={{ width: `${gpuShare}%`, background: "#F59E0B", transition: "width 0.35s ease" }} />
              <div style={{ width: `${sysShare}%`, background: "var(--accent-2)", transition: "width 0.35s ease" }} />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", fontSize: 11, color: "var(--text-muted)" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <span style={{ width: 8, height: 8, borderRadius: 99, background: "var(--accent)" }} />
                <Cpu size={11} /> CPU <strong style={{ color: "var(--text-primary)" }}>{cpuW.toFixed(1)}W</strong>
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <span style={{ width: 8, height: 8, borderRadius: 99, background: "#F59E0B" }} />
                <Flame size={11} /> GPU{" "}
                <strong style={{ color: "var(--text-primary)" }}>
                  {gpuSleeping ? "Sleeping (0W)" : `${gpuW.toFixed(1)}W`}
                </strong>
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <span style={{ width: 8, height: 8, borderRadius: 99, background: "var(--accent-2)" }} />
                <Monitor size={11} /> Display & Chassis{" "}
                <strong style={{ color: "var(--text-primary)" }}>{displayAndPlatformW.toFixed(1)}W</strong>
              </span>
            </div>
          </div>
        </div>

        {/* RIGHT: LIVE BATTERY SAVER & DRAIN OPTIMIZER */}
        <div className="card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 10 }}>
          <div>
            <div className="card-title" style={{ justifyContent: "space-between" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                <Sparkles size={15} /> Battery Life Optimizer
              </span>
              <span className="status-pill" style={{ fontSize: 10.5, color: isMaxSaverActive ? "#2EE59D" : "var(--accent)" }}>
                {isMaxSaverActive ? "✓ Max Efficiency" : estimatedExtraMins > 8 ? `+${formatDuration(estimatedExtraMins)} possible` : "Optimized"}
              </span>
            </div>

            <div className="setting-row">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Gauge size={14} style={{ color: gpuSleeping ? "#2EE59D" : "#F59E0B", flexShrink: 0 }} />
                <div>
                  <div className="setting-label">Discrete GPU (RTX)</div>
                  <div className="setting-desc">
                    {gpuSleeping ? "Powered down — saving ~10–15 W" : "Awake — switch to Eco to cut ~12 W"}
                  </div>
                </div>
              </div>
              <button
                className={`seg-btn ${gpuSleeping ? "active" : ""}`}
                style={{ padding: "5px 10px", fontSize: 11 }}
                disabled={gpuSleeping}
                onClick={() => void onSwitchGpuEco()}
              >
                {gpuSleeping ? "✓ Eco" : "Set Eco"}
              </button>
            </div>

            <div className="setting-row">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Monitor size={14} style={{ color: hzLow ? "#2EE59D" : "var(--accent)", flexShrink: 0 }} />
                <div>
                  <div className="setting-label">Panel Refresh ({caps.display.current_hz} Hz)</div>
                  <div className="setting-desc">
                    {hzLow ? "Low-power refresh active (-2.6 W)" : `Drop to ${lowestHz} Hz to save ~2.6 W`}
                  </div>
                </div>
              </div>
              <button
                className={`seg-btn ${hzLow ? "active" : ""}`}
                style={{ padding: "5px 10px", fontSize: 11 }}
                disabled={hzLow}
                onClick={() => void onSetRefreshHz(lowestHz)}
              >
                {hzLow ? `✓ ${caps.display.current_hz} Hz` : `Use ${lowestHz} Hz`}
              </button>
            </div>

            <div className="setting-row">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Sun size={14} style={{ color: brightnessEco ? "#2EE59D" : "#FBBF24", flexShrink: 0 }} />
                <div>
                  <div className="setting-label">Screen Brightness</div>
                  <div className="setting-desc">~{(1.1 + (tel.screen_brightness / 100) * 4.2).toFixed(1)} W backlight draw</div>
                </div>
              </div>
              <div className="slider-wrap" style={{ minWidth: 132 }}>
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={5}
                  value={tel.screen_brightness}
                  onChange={(e) => void onSetBrightness(Number(e.target.value))}
                />
                <span className="slider-val">{tel.screen_brightness}%</span>
              </div>
            </div>

            <div className="setting-row">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Keyboard size={14} style={{ color: kbOff ? "#2EE59D" : "var(--accent)", flexShrink: 0 }} />
                <div>
                  <div className="setting-label">Keyboard Backlight</div>
                  <div className="setting-desc">
                    {kbOff ? "Off — zero LED draw" : `Level ${config.aura.brightness}/3 (~${(config.aura.brightness * 0.65).toFixed(1)} W)`}
                  </div>
                </div>
              </div>
              <button
                className={`seg-btn ${kbOff ? "active" : ""}`}
                style={{ padding: "5px 10px", fontSize: 11 }}
                disabled={kbOff}
                onClick={() => void onDimKeyboard()}
              >
                {kbOff ? "✓ Off" : "Turn Off"}
              </button>
            </div>
          </div>

          <button
            className="seg-btn active"
            style={{
              width: "100%",
              padding: "10px 14px",
              fontSize: 12.5,
              fontWeight: 800,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 7,
              opacity: isMaxSaverActive ? 0.72 : 1,
            }}
            disabled={isMaxSaverActive}
            onClick={() => void onActivateMaxSaver()}
          >
            <Zap size={14} />
            {isMaxSaverActive
              ? "Max Battery Saver Active"
              : estimatedExtraMins > 8
                ? `Activate Max Battery Saver (+${formatDuration(estimatedExtraMins)} est.)`
                : "Activate Max Battery Saver (Silent · Eco · 60 Hz)"}
          </button>
        </div>
      </div>
    </div>
  );
}
