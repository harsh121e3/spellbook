import { useState } from "react";
import type { PerformanceMode } from "../types";

export interface AlabasterWyrmCrestProps {
  mode: PerformanceMode;
  loadPct?: number; // 0..100 combined CPU/GPU thermal & load intensity
  fanRpm?: number;
  size?: number;
  compact?: boolean;
  onClick?: () => void;
}

/**
 * Exclusive Alabaster Wyrm White Fantasy Dragon Crest:
 * - Razor-faceted alabaster horns & regal fierce dragon crest silhouette
 * - Layered translucent frost wings with antique-gold (#D4AF37) structural veins
 * - Blazing glacial-cyan slit eyes & faceted Heartfire core sigil
 * - Dynamic mode & load reactivity:
 *   - Dormant (silent): Calm slow pearl-white breathing glow
 *   - Soaring (balanced): Steady glacial-cyan aura & wing shimmer
 *   - Apex Breath (turbo/custom high load): Bright pearl-white surge, rapid pulse & frost-spark halo scaled to load & RPM
 */
export function AlabasterWyrmCrest({
  mode,
  loadPct = 30,
  fanRpm = 2000,
  size = 228,
  compact = false,
  onClick,
}: AlabasterWyrmCrestProps) {
  const [roarTick, setRoarTick] = useState(0);

  const clampedLoad = Math.max(0, Math.min(100, loadPct));
  const rpmFactor = Math.max(0, Math.min(1, (fanRpm - 1600) / 4200));
  const isApex = mode === "turbo" || (mode === "custom" && clampedLoad >= 68);
  const isSoaring = !isApex && (mode === "balanced" || mode === "custom");
  const modeClass = isApex ? "wyrm-mode-apex" : isSoaring ? "wyrm-mode-soaring" : "wyrm-mode-dormant";

  // Scale pulse & halo animation speeds smoothly with live hardware load and fan RPM
  const pulseSec = isApex
    ? Math.max(0.75, 1.55 - clampedLoad * 0.0055 - rpmFactor * 0.25).toFixed(2)
    : isSoaring
      ? Math.max(1.8, 2.8 - clampedLoad * 0.006).toFixed(2)
      : "4.60";
  const ringSec = isApex
    ? Math.max(4.5, 10 - rpmFactor * 5.2).toFixed(2)
    : isSoaring
      ? "16.0"
      : "32.0";

  const uid = compact ? "wyrm-mini" : "wyrm-hero";

  return (
    <div
      className={`wyrm-crest-root ${modeClass} ${roarTick > 0 ? "wyrm-roar-active" : ""}`}
      style={{
        width: size,
        height: size,
        position: "relative",
        display: "grid",
        placeItems: "center",
        cursor: onClick ? "pointer" : "default",
        ["--wyrm-pulse-dur" as string]: `${pulseSec}s`,
        ["--wyrm-ring-dur" as string]: `${ringSec}s`,
      }}
      onClick={() => {
        setRoarTick((n) => n + 1);
        onClick?.();
      }}
    >
      <svg
        viewBox="0 0 260 260"
        width="100%"
        height="100%"
        style={{ overflow: "visible", display: "block" }}
        aria-label="Alabaster Wyrm White Dragon Crest"
      >
        <defs>
          {/* Glacial Frost Aura Gradient */}
          <radialGradient id={`${uid}-aura`} cx="50%" cy="48%" r="52%">
            <stop
              offset="0%"
              stopColor={isApex ? "var(--accent)" : isSoaring ? "var(--accent-2)" : "var(--accent)"}
              stopOpacity={isApex ? "0.42" : isSoaring ? "0.28" : "0.18"}
            />
            <stop offset="56%" stopColor="var(--accent-2)" stopOpacity={isApex ? "0.18" : "0.09"} />
            <stop offset="100%" stopColor="#0A1018" stopOpacity="0" />
          </radialGradient>

          {/* Pearl-White Crystalline Alabaster Gradient */}
          <linearGradient id={`${uid}-pearl`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="48%" stopColor="var(--accent)" />
            <stop offset="100%" stopColor="#9EC4E2" />
          </linearGradient>

          {/* Translucent Razor Ice Wing Membrane */}
          <linearGradient id={`${uid}-wing`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.86" />
            <stop offset="45%" stopColor="var(--accent-2)" stopOpacity="0.46" />
            <stop offset="100%" stopColor="#12283F" stopOpacity="0.18" />
          </linearGradient>

          {/* Antique-Gold Sovereign Filigree */}
          <linearGradient id={`${uid}-gold`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#F5DE8A" />
            <stop offset="50%" stopColor="var(--wyrm-gold, #D4AF37)" />
            <stop offset="100%" stopColor="#8C6D1F" />
          </linearGradient>

          {/* Core Heartfire Sigil Glow */}
          <radialGradient id={`${uid}-core`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="40%" stopColor="var(--accent-2)" />
            <stop offset="100%" stopColor="var(--accent-2)" stopOpacity="0" />
          </radialGradient>

          <filter id={`${uid}-glow`} x="-35%" y="-35%" width="170%" height="170%">
            <feGaussianBlur stdDeviation={isApex ? "4.5" : "2.8"} result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* 1. BREATHING GLACIAL BACKDROP HALO */}
        <circle className="wyrm-aura-breathe" cx="130" cy="130" r="118" fill={`url(#${uid}-aura)`} />

        {/* 2. CLICK FROST-NOVA SHOCKWAVE */}
        {roarTick > 0 && (
          <g key={roarTick} className="wyrm-roar-ring" style={{ transformOrigin: "130px 130px" }}>
            <polygon
              points="130,22 216,130 130,238 44,130"
              fill="none"
              stroke="var(--accent-2)"
              strokeWidth="2.5"
            />
            <circle cx="130" cy="130" r="96" fill="none" stroke="var(--accent)" strokeWidth="2" />
          </g>
        )}

        {/* 3. OUTER SOVEREIGN RUNE RING (ANTIQUE-GOLD + FROST FANGS) */}
        {!compact && (
          <g className="wyrm-outer-ring" style={{ transformOrigin: "130px 130px" }}>
            <circle
              cx="130"
              cy="130"
              r="112"
              fill="none"
              stroke={`url(#${uid}-gold)`}
              strokeOpacity="0.62"
              strokeWidth="1.4"
              strokeDasharray="34 10 6 10"
            />
            <circle
              cx="130"
              cy="130"
              r="102"
              fill="none"
              stroke="var(--accent-2)"
              strokeOpacity={isApex ? "0.78" : "0.38"}
              strokeWidth={isApex ? "2" : "1.2"}
              strokeDasharray="68 22"
            />
            {/* 8 Razor Ice Fang Cardinal Markers */}
            {[0, 45, 90, 135, 180, 225, 270, 315].map((deg, idx) => (
              <polygon
                key={deg}
                points={idx % 2 === 0 ? "130,6 134,19 130,25 126,19" : "130,13 132.5,21 130,24 127.5,21"}
                fill={idx % 2 === 0 ? `url(#${uid}-gold)` : "var(--accent)"}
                fillOpacity={idx % 2 === 0 ? "0.95" : "0.65"}
                transform={`rotate(${deg} 130 130)`}
              />
            ))}
          </g>
        )}

        {/* 4. APEX BREATH FROST-SPARK HALO (SCALED TO LOAD & RPM) */}
        {(isApex || isSoaring) && !compact && (
          <g className="wyrm-spark-orbit" style={{ transformOrigin: "130px 130px" }}>
            {Array.from({ length: isApex ? 12 : 6 }, (_, i) => {
              const ang = (i / (isApex ? 12 : 6)) * Math.PI * 2;
              const rad = isApex ? 94 + (i % 2) * 12 : 96;
              const cx = 130 + Math.cos(ang) * rad;
              const cy = 130 + Math.sin(ang) * rad;
              const r = isApex ? (i % 2 === 0 ? 4.2 : 2.6) : 2.4;
              return (
                <polygon
                  key={i}
                  points={`${cx},${cy - r * 1.8} ${cx + r * 0.7},${cy} ${cx},${cy + r * 1.8} ${cx - r * 0.7},${cy}`}
                  fill={i % 3 === 0 ? "#FFFFFF" : i % 3 === 1 ? "var(--accent-2)" : "var(--wyrm-gold, #D4AF37)"}
                  fillOpacity={isApex ? 0.95 : 0.6}
                  filter={`url(#${uid}-glow)`}
                />
              );
            })}
          </g>
        )}

        {/* 5. LAYERED TRANSLUCENT RAZOR FROST WINGS (LEFT + RIGHT MIRRORED) */}
        {/* Left Wing */}
        <g className="wyrm-wing-left" style={{ transformOrigin: "118px 136px" }}>
          {/* Rear translucent frost membrane */}
          <path
            d="M116,138 L66,68 L22,52 L42,96 L18,112 L52,130 L28,154 L70,152 L54,180 L102,162 Z"
            fill={`url(#${uid}-wing)`}
            stroke="var(--accent)"
            strokeWidth="1.2"
            strokeOpacity="0.8"
          />
          {/* Razor primary alabaster wing-blades */}
          <path
            d="M114,132 L68,78 L30,66 L62,102 L34,116 L76,128 L52,150 L98,148 Z"
            fill={`url(#${uid}-pearl)`}
            fillOpacity="0.34"
            stroke="var(--accent-2)"
            strokeWidth="1.35"
          />
          {/* Antique-gold leading wing spar & talons */}
          <path
            d="M118,136 L74,76 L24,52 M74,76 L62,54 M96,104 L44,96"
            fill="none"
            stroke={`url(#${uid}-gold)`}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>

        {/* Right Wing (mirrored around x=130) */}
        <g className="wyrm-wing-right" style={{ transformOrigin: "142px 136px" }}>
          <path
            d="M144,138 L194,68 L238,52 L218,96 L242,112 L208,130 L232,154 L190,152 L206,180 L158,162 Z"
            fill={`url(#${uid}-wing)`}
            stroke="var(--accent)"
            strokeWidth="1.2"
            strokeOpacity="0.8"
          />
          <path
            d="M146,132 L192,78 L230,66 L198,102 L226,116 L184,128 L208,150 L162,148 Z"
            fill={`url(#${uid}-pearl)`}
            fillOpacity="0.34"
            stroke="var(--accent-2)"
            strokeWidth="1.35"
          />
          <path
            d="M142,136 L186,76 L236,52 M186,76 L198,54 M164,104 L216,96"
            fill="none"
            stroke={`url(#${uid}-gold)`}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>

        {/* 6. FIERCE WHITE DRAGON CREST SILHOUETTE (RAZOR HORNS, SHARP JAW & CROWN) */}
        <g className="wyrm-head-core" filter={`url(#${uid}-glow)`}>
          {/* Swept-back twin alabaster dragon horns */}
          <path
            d="M114,88 L90,40 L108,66 L118,54 L122,82 Z"
            fill={`url(#${uid}-pearl)`}
            stroke="#FFFFFF"
            strokeWidth="1"
          />
          <path
            d="M146,88 L170,40 L152,66 L142,54 L138,82 Z"
            fill={`url(#${uid}-pearl)`}
            stroke="#FFFFFF"
            strokeWidth="1"
          />
          {/* Antique-gold crown crest ridge */}
          <path
            d="M130,44 L137,76 L130,86 L123,76 Z"
            fill={`url(#${uid}-gold)`}
          />
          {/* Sharp faceted alabaster dragon skull & cheeks */}
          <path
            d="M130,72 L154,94 L164,124 L147,146 L130,170 L113,146 L96,124 L106,94 Z"
            fill={`url(#${uid}-pearl)`}
            stroke="#FFFFFF"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          {/* Dark slate armor brow & cheek bevel planes for menacing depth */}
          <path
            d="M130,78 L148,96 L130,114 L112,96 Z"
            fill="#102033"
            fillOpacity="0.62"
          />
          <path
            d="M104,122 L124,132 L117,146 Z M156,122 L136,132 L143,146 Z"
            fill="#0D1928"
            fillOpacity="0.68"
          />
          {/* Razor cheek-fangs & nose bridge gold filigree */}
          <path
            d="M130,74 L130,164 M110,104 L130,118 L150,104"
            fill="none"
            stroke={`url(#${uid}-gold)`}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M96,124 L84,134 L104,136 Z M164,124 L176,134 L156,136 Z"
            fill={`url(#${uid}-pearl)`}
            stroke="var(--accent-2)"
            strokeWidth="0.9"
          />
          {/* Blazing Glacial-Cyan Dragon Slit Eyes */}
          <path
            className="wyrm-eye-blaze"
            d="M107,108 L124,116 L115,121 Z"
            fill={isApex ? "#FFFFFF" : "var(--accent-2)"}
          />
          <path
            className="wyrm-eye-blaze"
            d="M153,108 L136,116 L145,121 Z"
            fill={isApex ? "#FFFFFF" : "var(--accent-2)"}
          />
        </g>

        {/* 7. HEARTFIRE CORE SIGIL (PULSING CRYSTALLINE DIAMOND UNDER JAW) */}
        <g className="wyrm-heartfire-sigil" style={{ transformOrigin: "130px 190px" }}>
          <circle cx="130" cy="190" r={isApex ? "28" : "20"} fill={`url(#${uid}-core)`} />
          <polygon
            points="130,168 144,190 130,214 116,190"
            fill="#0B1522"
            stroke={`url(#${uid}-gold)`}
            strokeWidth="2"
          />
          <polygon
            points="130,174 139,190 130,206 121,190"
            fill={isApex ? "#FFFFFF" : "var(--accent-2)"}
            filter={`url(#${uid}-glow)`}
          />
          <line x1="112" y1="190" x2="100" y2="190" stroke="var(--wyrm-gold, #D4AF37)" strokeWidth="1.4" />
          <line x1="148" y1="190" x2="160" y2="190" stroke="var(--wyrm-gold, #D4AF37)" strokeWidth="1.4" />
        </g>
      </svg>
    </div>
  );
}
