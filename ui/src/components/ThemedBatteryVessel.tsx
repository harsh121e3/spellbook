import type { CustomBatteryStyle, CustomTheme, ThemeId } from "../types";

export interface ThemedBatteryVesselProps {
  theme: ThemeId;
  customTheme?: CustomTheme;
  percent: number;
  capPercent: number;
  isCharging: boolean;
  onAc: boolean;
  size?: "sm" | "lg";
}

export function getBatteryWorldMeta(
  theme: ThemeId,
  customTheme?: CustomTheme,
): { title: string; subtitle: string; capLabel: string } {
  if (customTheme) {
    return {
      title: `${customTheme.name} Battery`,
      subtitle: "Live runtime projections, kernel power telemetry & EC charge limit.",
      capLabel: "CAP",
    };
  }
  if (theme === "alabaster-wyrm") {
    return {
      title: "Heartfire Reserve & Battery Care",
      subtitle: "Live Heartfire discharge telemetry, runtime projections & ASUS EC seal.",
      capLabel: "SEAL",
    };
  }
  if (theme === "arcane") {
    return {
      title: "Mana Reserve & Battery Care",
      subtitle: "Live runtime projections, discharge telemetry & ASUS EC charge guard.",
      capLabel: "WARD",
    };
  }
  if (theme === "crimson-nocturne") {
    return {
      title: "Blood Chalice & Battery Care",
      subtitle: "Nocturnal crimson power reserve, drain telemetry & ASUS EC covenant cap.",
      capLabel: "COVENANT",
    };
  }
  if (theme === "abyssal-deep") {
    return {
      title: "Pressure Cell & Battery Care",
      subtitle: "Deep-trench hydro power telemetry, endurance curve & ASUS EC depth cap.",
      capLabel: "DEPTH",
    };
  }
  if (theme === "neon-ronin") {
    return {
      title: "Neural Cell & Battery Care",
      subtitle: "Live wattage draw, runtime projection & ASUS EC overcharge limiter.",
      capLabel: "LIMIT",
    };
  }
  return {
    title: "Battery Care & Power Telemetry",
    subtitle: "Live runtime projections, kernel discharge tracking, and ASUS EC charge protection.",
    capLabel: "CAP",
  };
}

function resolveBatteryStyle(theme: ThemeId, customTheme?: CustomTheme): CustomBatteryStyle {
  if (customTheme) return customTheme.battery_style || "standard";
  if (theme === "alabaster-wyrm" || theme === "abyssal-deep" || theme === "neon-ronin") return "core";
  if (theme === "arcane" || theme === "crimson-nocturne") return "potion";
  return "standard";
}

export function ThemedBatteryVessel({
  theme,
  customTheme,
  percent,
  capPercent,
  isCharging,
  onAc,
  size = "lg",
}: ThemedBatteryVesselProps) {
  const pct = Math.max(0, Math.min(100, Math.round(percent)));
  const cap = Math.max(40, Math.min(100, Math.round(capPercent)));
  const style = resolveBatteryStyle(theme, customTheme);
  const meta = getBatteryWorldMeta(theme, customTheme);
  const w = size === "lg" ? 112 : 44;
  const h = size === "lg" ? 142 : 54;
  const uid = `bv-${style}-${size}`;
  const isLow = !onAc && pct <= 16;
  const fillColor = isLow ? "#FB7185" : isCharging ? "var(--accent-2)" : "var(--accent)";

  if (style === "potion") {
    const fillH = Math.round((pct / 100) * 76);
    const fillY = 122 - fillH;
    const capY = 122 - Math.round((cap / 100) * 76);
    return (
      <svg width={w} height={h} viewBox="0 0 112 142" aria-label={`Battery ${pct}%`}>
        <defs>
          <clipPath id={`${uid}-flask`}>
            <path d="M44,34 V52 L22,82 C16,90 16,124 38,128 H74 C96,124 96,90 90,82 L68,52 V34 Z" />
          </clipPath>
          <linearGradient id={`${uid}-grad`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent-2)" stopOpacity="0.92" />
            <stop offset="100%" stopColor={fillColor} stopOpacity="0.88" />
          </linearGradient>
        </defs>
        <rect x="42" y="16" width="28" height="14" rx="4" fill="var(--bg-sunken)" stroke="var(--border-strong)" strokeWidth="2" />
        <g clipPath={`url(#${uid}-flask)`}>
          <rect x="14" y="34" width="84" height="98" fill="var(--bg-sunken)" />
          <rect x="14" y={fillY} width="84" height={fillH + 10} fill={`url(#${uid}-grad)`} style={{ transition: "y 0.4s ease, height 0.4s ease" }} />
          <line x1="18" y1={capY} x2="94" y2={capY} stroke="var(--text-primary)" strokeOpacity="0.5" strokeDasharray="4 3" strokeWidth="1.4" />
        </g>
        <path d="M44,34 V52 L22,82 C16,90 16,124 38,128 H74 C96,124 96,90 90,82 L68,52 V34 Z" fill="none" stroke="var(--border-strong)" strokeWidth="2.4" />
        {size === "lg" && (
          <text x="56" y="102" textAnchor="middle" fill="#FFFFFF" fontSize="18" fontWeight="800" style={{ textShadow: "0 1px 6px rgba(0,0,0,0.8)" }}>
            {pct}%
          </text>
        )}
      </svg>
    );
  }

  if (style === "core") {
    const r = 42;
    const circ = 2 * Math.PI * r;
    const dashOff = circ - (circ * pct) / 100;
    return (
      <svg width={w} height={h} viewBox="0 0 112 142" aria-label={`Battery ${pct}%`}>
        <circle cx="56" cy="72" r="50" fill="var(--bg-sunken)" stroke="var(--border-subtle)" strokeWidth="1.5" />
        <circle cx="56" cy="72" r={r} fill="none" stroke="var(--border-subtle)" strokeWidth="7" />
        <circle
          cx="56"
          cy="72"
          r={r}
          fill="none"
          stroke={fillColor}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={dashOff}
          transform="rotate(-90 56 72)"
          style={{ transition: "stroke-dashoffset 0.45s ease" }}
        />
        {size === "lg" && (
          <>
            <text x="56" y="76" textAnchor="middle" fill="var(--text-primary)" fontSize="20" fontWeight="800">
              {pct}%
            </text>
            <text x="56" y="93" textAnchor="middle" fill="var(--text-muted)" fontSize="9.5" fontWeight="700">
              {meta.capLabel} {cap}%
            </text>
          </>
        )}
      </svg>
    );
  }

  // Standard / Minimal clean sleek vertical battery capsule
  const innerH = 100;
  const fillH = Math.round((pct / 100) * innerH);
  const fillY = 26 + (innerH - fillH);
  const capY = 26 + (innerH - Math.round((cap / 100) * innerH));

  return (
    <svg width={w} height={h} viewBox="0 0 112 142" aria-label={`Battery ${pct}%`}>
      <defs>
        <linearGradient id={`${uid}-std`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={isLow ? "#FB7185" : "var(--accent-2)"} />
          <stop offset="100%" stopColor={fillColor} />
        </linearGradient>
        <clipPath id={`${uid}-body`}>
          <rect x="24" y="24" width="64" height="104" rx={style === "minimal" ? "10" : "14"} />
        </clipPath>
      </defs>
      <rect x="42" y="12" width="28" height="9" rx="4" fill="var(--border-strong)" />
      <rect x="22" y="22" width="68" height="108" rx={style === "minimal" ? "12" : "16"} fill="var(--bg-sunken)" stroke="var(--border-strong)" strokeWidth="2.2" />
      <g clipPath={`url(#${uid}-body)`}>
        <rect x="26" y={fillY} width="60" height={fillH + 4} rx="4" fill={`url(#${uid}-std)`} style={{ transition: "y 0.4s ease, height 0.4s ease" }} />
        <line x1="24" y1={capY} x2="88" y2={capY} stroke="var(--text-primary)" strokeOpacity="0.65" strokeDasharray="4 3" strokeWidth="1.4" />
      </g>
      {size === "lg" && (
        <>
          <text x="56" y="82" textAnchor="middle" fill="#FFFFFF" fontSize="19" fontWeight="800" style={{ textShadow: "0 1px 6px rgba(0,0,0,0.75)" }}>
            {pct}%
          </text>
          <text x="56" y="42" textAnchor="middle" fill="var(--text-secondary)" fontSize="8.5" fontWeight="700">
            {meta.capLabel} {cap}%
          </text>
        </>
      )}
    </svg>
  );
}
