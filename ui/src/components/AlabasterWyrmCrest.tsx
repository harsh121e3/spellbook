import { useId, useState } from "react";
import type { PerformanceMode } from "../types";

export interface AlabasterWyrmCrestProps {
  mode: PerformanceMode;
  loadPct?: number;
  fanRpm?: number;
  size?: number;
  compact?: boolean;
  onClick?: () => void;
}

/**
 * Reworked Alabaster Wyrm — Fierce Heraldic White Fantasy Dragon Crest
 * - Unmistakable anatomical roaring White Dragon head in heroic profile atop a sinuous scaled neck
 * - Swept serrated alabaster horns ringed in antique gold (#D4AF37), bared crystal fangs & blazing glacial eye
 * - Expansive layered anatomical dragon wings with curved golden wing-arms, clawed thumb-spurs & translucent frost membranes
 * - Blazing glacial-cyan frost breath plume scaling dynamically from Dormant -> Soaring -> Apex Breath
 * - Pulsing Heartfire diamond core sigil + expanding frost-nova shockwave on click
 */
export function AlabasterWyrmCrest({
  mode,
  loadPct = 30,
  fanRpm = 2000,
  size = 236,
  compact = false,
  onClick,
}: AlabasterWyrmCrestProps) {
  const [roarTick, setRoarTick] = useState(0);
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const uid = `wyrm-${compact ? "m" : "h"}-${reactId}`;

  const clampedLoad = Math.max(0, Math.min(100, loadPct));
  const rpmFactor = Math.max(0, Math.min(1, (fanRpm - 1600) / 4200));
  const isApex = mode === "turbo" || (mode === "custom" && clampedLoad >= 68);
  const isSoaring = !isApex && (mode === "balanced" || mode === "custom");
  const modeClass = isApex ? "wyrm-mode-apex" : isSoaring ? "wyrm-mode-soaring" : "wyrm-mode-dormant";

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
        viewBox="0 0 280 280"
        width="100%"
        height="100%"
        style={{ overflow: "visible", display: "block" }}
        aria-label="Alabaster Wyrm White Fantasy Dragon Crest"
      >
        <defs>
          <radialGradient id={`${uid}-aura`} cx="50%" cy="48%" r="52%">
            <stop
              offset="0%"
              stopColor={isApex ? "#E8F4FF" : "var(--accent-2)"}
              stopOpacity={isApex ? "0.42" : isSoaring ? "0.26" : "0.16"}
            />
            <stop offset="56%" stopColor="var(--accent-2)" stopOpacity={isApex ? "0.18" : "0.08"} />
            <stop offset="100%" stopColor="#0A1018" stopOpacity="0" />
          </radialGradient>

          <linearGradient id={`${uid}-scale`} x1="10%" y1="0%" x2="90%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="46%" stopColor="#DCEEFB" />
            <stop offset="82%" stopColor="#90BAD8" />
            <stop offset="100%" stopColor="#4F7796" />
          </linearGradient>

          <linearGradient id={`${uid}-scale-dark`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#B9D7EC" />
            <stop offset="55%" stopColor="#5D84A3" />
            <stop offset="100%" stopColor="#264059" />
          </linearGradient>

          <linearGradient id={`${uid}-wing`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F2F9FF" stopOpacity="0.88" />
            <stop offset="42%" stopColor="#7AD7F0" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#163554" stopOpacity="0.18" />
          </linearGradient>

          <linearGradient id={`${uid}-gold`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#F8E39A" />
            <stop offset="52%" stopColor="var(--wyrm-gold, #D4AF37)" />
            <stop offset="100%" stopColor="#856318" />
          </linearGradient>

          <linearGradient id={`${uid}-breath`} x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
            <stop offset="35%" stopColor="#7AD7F0" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
          </linearGradient>

          <radialGradient id={`${uid}-core`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="42%" stopColor="#7AD7F0" />
            <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
          </radialGradient>

          <filter id={`${uid}-glow`} x="-35%" y="-35%" width="170%" height="170%">
            <feGaussianBlur stdDeviation={isApex ? "4.2" : "2.4"} result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* 1. BREATHING GLACIAL BACKDROP HALO */}
        <circle className="wyrm-aura-breathe" cx="140" cy="140" r="126" fill={`url(#${uid}-aura)`} style={{ transformOrigin: "140px 140px" }} />

        {/* 2. CLICK FROST-NOVA SHOCKWAVE */}
        {roarTick > 0 && (
          <g key={roarTick} className="wyrm-roar-ring" style={{ transformOrigin: "140px 140px" }}>
            <polygon points="140,20 236,140 140,260 44,140" fill="none" stroke="var(--accent-2)" strokeWidth="2.5" />
            <circle cx="140" cy="140" r="108" fill="none" stroke="#FFFFFF" strokeWidth="2" />
          </g>
        )}

        {/* 3. OUTER SOVEREIGN RUNE RING */}
        {!compact && (
          <g className="wyrm-outer-ring" style={{ transformOrigin: "140px 140px" }}>
            <circle
              cx="140"
              cy="140"
              r="122"
              fill="none"
              stroke={`url(#${uid}-gold)`}
              strokeOpacity="0.64"
              strokeWidth="1.5"
              strokeDasharray="36 10 6 10"
            />
            <circle
              cx="140"
              cy="140"
              r="112"
              fill="none"
              stroke="var(--accent-2)"
              strokeOpacity={isApex ? "0.78" : "0.38"}
              strokeWidth={isApex ? "2" : "1.2"}
              strokeDasharray="72 24"
            />
            {[0, 45, 90, 135, 180, 225, 270, 315].map((deg, idx) => (
              <polygon
                key={deg}
                points={idx % 2 === 0 ? "140,6 144,20 140,26 136,20" : "140,14 142.5,22 140,25 137.5,22"}
                fill={idx % 2 === 0 ? `url(#${uid}-gold)` : "#E8F4FF"}
                fillOpacity={idx % 2 === 0 ? "0.95" : "0.7"}
                transform={`rotate(${deg} 140 140)`}
              />
            ))}
          </g>
        )}

        {/* 4. FROST-SPARK HALO ORBIT */}
        {(isApex || isSoaring) && !compact && (
          <g className="wyrm-spark-orbit" style={{ transformOrigin: "140px 140px" }}>
            {Array.from({ length: isApex ? 12 : 6 }, (_, i) => {
              const ang = (i / (isApex ? 12 : 6)) * Math.PI * 2;
              const rad = isApex ? 104 + (i % 2) * 11 : 106;
              const cx = 140 + Math.cos(ang) * rad;
              const cy = 140 + Math.sin(ang) * rad;
              const r = isApex ? (i % 2 === 0 ? 4.2 : 2.5) : 2.4;
              return (
                <polygon
                  key={i}
                  points={`${cx},${cy - r * 1.8} ${cx + r * 0.7},${cy} ${cx},${cy + r * 1.8} ${cx - r * 0.7},${cy}`}
                  fill={i % 3 === 0 ? "#FFFFFF" : i % 3 === 1 ? "var(--accent-2)" : "var(--wyrm-gold, #D4AF37)"}
                  fillOpacity={isApex ? 0.95 : 0.62}
                  filter={`url(#${uid}-glow)`}
                />
              );
            })}
          </g>
        )}

        {/* 5. MAJESTIC ANATOMICAL DRAGON WINGS (CURVED BONE ARMS + CLAW SPURS + SCALLOPED FROST MEMBRANES) */}
        {/* Left Wing */}
        <g className="wyrm-wing-left" style={{ transformOrigin: "126px 150px" }}>
          <path
            d="M126,154 C104,116 74,78 24,56 C38,84 44,98 20,114 C46,118 58,126 30,148 C58,148 70,154 48,178 C78,168 98,170 118,186 Z"
            fill={`url(#${uid}-wing)`}
            stroke="#E8F4FF"
            strokeWidth="1.2"
            strokeOpacity="0.85"
          />
          {/* Inner wing membrane highlights */}
          <path
            d="M122,150 C96,118 70,92 38,76 C52,98 56,108 38,122 C64,126 76,136 58,154 C84,150 100,154 116,170 Z"
            fill={`url(#${uid}-scale)`}
            fillOpacity="0.28"
            stroke="#7AD7F0"
            strokeWidth="1"
            strokeOpacity="0.7"
          />
          {/* Wing bone fingers & antique-gold leading arm + curved thumb talon */}
          <path
            d="M126,154 C102,118 78,86 24,56 M76,84 L68,62 L82,76 M76,84 C58,96 42,104 20,114 M92,108 C70,122 52,134 30,148 M108,132 C88,148 70,162 48,178"
            fill="none"
            stroke={`url(#${uid}-gold)`}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>

        {/* Right Wing */}
        <g className="wyrm-wing-right" style={{ transformOrigin: "154px 150px" }}>
          <path
            d="M154,154 C176,116 206,78 256,56 C242,84 236,98 260,114 C234,118 222,126 250,148 C222,148 210,154 232,178 C202,168 182,170 162,186 Z"
            fill={`url(#${uid}-wing)`}
            stroke="#E8F4FF"
            strokeWidth="1.2"
            strokeOpacity="0.85"
          />
          <path
            d="M158,150 C184,118 210,92 242,76 C228,98 224,108 242,122 C216,126 204,136 222,154 C196,150 180,154 164,170 Z"
            fill={`url(#${uid}-scale)`}
            fillOpacity="0.28"
            stroke="#7AD7F0"
            strokeWidth="1"
            strokeOpacity="0.7"
          />
          <path
            d="M154,154 C178,118 202,86 256,56 M204,84 L212,62 L198,76 M204,84 C222,96 238,104 260,114 M188,108 C210,122 228,134 250,148 M172,132 C192,148 210,162 232,178"
            fill="none"
            stroke={`url(#${uid}-gold)`}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>

        {/* 6. FIERCE ANATOMICAL WHITE DRAGON NECK & ROARING DRAGON HEAD */}
        <g className="wyrm-head-core" filter={`url(#${uid}-glow)`}>
          {/* Glacial Breath Stream pouring from roaring jaws */}
          {(isApex || isSoaring) && (
            <g opacity={isApex ? 0.95 : 0.52}>
              <path
                d="M174,110 C196,104 218,100 246,92 C226,108 214,114 242,122 C214,122 194,120 174,118 Z"
                fill={`url(#${uid}-breath)`}
              />
              <path
                d="M176,113 C198,110 218,108 238,105"
                stroke="#FFFFFF"
                strokeWidth={isApex ? "2.4" : "1.4"}
                strokeLinecap="round"
                fill="none"
              />
            </g>
          )}

          {/* Dorsal Frost Neck Spines along the back of the arched neck */}
          <path
            d="M114,88 L96,76 L112,96 L92,94 L110,112 L90,114 L111,130 L92,136 L114,148 L98,158 L120,168"
            fill={`url(#${uid}-gold)`}
            stroke="#FFFFFF"
            strokeWidth="0.7"
            strokeLinejoin="round"
          />

          {/* Sinuous Muscular Alabaster Dragon Neck & Armored Chest */}
          <path
            d="M118,200 C108,176 106,144 114,114 C118,98 124,84 134,76 L154,84 C146,100 144,120 148,140 C152,162 158,180 162,200 C152,212 128,212 118,200 Z"
            fill={`url(#${uid}-scale)`}
            stroke="#FFFFFF"
            strokeWidth="1.25"
          />
          {/* Segmented dragon belly armor plates */}
          <path
            d="M148,118 C139,122 132,121 126,118 M149,134 C139,139 131,138 123,134 M152,150 C141,156 132,155 122,150 M156,166 C143,172 134,172 121,166 M158,182 C145,188 135,188 122,182"
            fill="none"
            stroke={`url(#${uid}-scale-dark)`}
            strokeWidth="1.8"
            strokeLinecap="round"
          />

          {/* Back Elder Horn (sweeping curved alabaster horn) */}
          <path
            d="M134,74 C122,58 108,42 86,34 C104,50 116,64 124,80 Z"
            fill={`url(#${uid}-scale-dark)`}
            stroke="#E8F4FF"
            strokeWidth="1"
          />
          {/* Main Foreground Elder Horn with Antique-Gold Bands */}
          <path
            d="M142,76 C132,54 118,36 94,22 C110,44 122,60 130,82 Z"
            fill={`url(#${uid}-scale)`}
            stroke="#FFFFFF"
            strokeWidth="1.2"
          />
          <path
            d="M126,56 L118,62 M116,44 L109,50"
            stroke={`url(#${uid}-gold)`}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          {/* Secondary Cheek Horn / Ear Fin */}
          <path
            d="M126,88 L104,78 L118,98 L104,102 L128,104 Z"
            fill={`url(#${uid}-scale)`}
            stroke="#7AD7F0"
            strokeWidth="0.9"
          />

          {/* Upper Sculpted Dragon Skull, Fierce Brow Ridge & Flared Snout */}
          <path
            d="M124,84 C132,72 148,70 162,78 C174,84 188,88 202,94 C196,102 188,106 178,106 L168,104 L162,108 L152,104 L142,108 L128,102 Z"
            fill={`url(#${uid}-scale)`}
            stroke="#FFFFFF"
            strokeWidth="1.35"
            strokeLinejoin="round"
          />
          {/* Sculpted Brow Armor & Snout Crest Gold Ridge */}
          <path
            d="M138,76 C150,74 162,78 176,86 L196,93"
            fill="none"
            stroke={`url(#${uid}-gold)`}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          {/* Dark nostril & upper mouth shadow */}
          <ellipse cx="192" cy="94" rx="2.6" ry="1.4" transform="rotate(-14 192 94)" fill="#10253A" />
          {/* Roaring Open Maw Inner Glow */}
          <path
            d="M144,104 L188,103 L178,120 L146,118 Z"
            fill={isApex ? "#38BDF8" : "#0F2942"}
            stroke="#7AD7F0"
            strokeWidth="0.8"
          />
          {/* Razor Upper Fangs */}
          <path
            d="M188,103 L184,113 L180,104 L175,110 L170,104 L164,109 L159,104"
            fill="#FFFFFF"
            stroke="#7AD7F0"
            strokeWidth="0.6"
          />
          {/* Hinged Fierce Lower Jaw + Chin Spike + Lower Fangs */}
          <path
            d="M136,108 L156,118 L186,121 C180,129 166,132 150,128 L138,136 L142,124 L132,118 Z"
            fill={`url(#${uid}-scale)`}
            stroke="#FFFFFF"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M180,120 L176,113 L172,119 L166,114 L161,118"
            fill="#FFFFFF"
          />
          {/* Blazing Predatory Glacial-Cyan Dragon Eye */}
          <path
            d="M148,86 L165,89 L156,95 L146,92 Z"
            fill="#0C1C2E"
          />
          <path
            className="wyrm-eye-blaze"
            d="M150,87.5 L163,89.5 L155.5,93.5 Z"
            fill={isApex ? "#FFFFFF" : "#7AD7F0"}
          />
          {/* Vertical slit pupil */}
          <line x1="156" y1="88" x2="155" y2="93" stroke="#081422" strokeWidth="1.1" />
        </g>

        {/* 7. HEARTFIRE CORE SIGIL AT DRAGON CHEST */}
        <g className="wyrm-heartfire-sigil" style={{ transformOrigin: "140px 212px" }}>
          <circle cx="140" cy="212" r={isApex ? "28" : "20"} fill={`url(#${uid}-core)`} />
          <polygon
            points="140,188 155,212 140,236 125,212"
            fill="#0A1626"
            stroke={`url(#${uid}-gold)`}
            strokeWidth="2.1"
          />
          <polygon
            points="140,195 149,212 140,229 131,212"
            fill={isApex ? "#FFFFFF" : "#7AD7F0"}
            filter={`url(#${uid}-glow)`}
          />
          <line x1="120" y1="212" x2="104" y2="212" stroke={`url(#${uid}-gold)`} strokeWidth="1.6" />
          <line x1="160" y1="212" x2="176" y2="212" stroke={`url(#${uid}-gold)`} strokeWidth="1.6" />
        </g>
      </svg>
    </div>
  );
}
