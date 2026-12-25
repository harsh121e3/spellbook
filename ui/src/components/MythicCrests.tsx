import { useId, useState } from "react";
import type { PerformanceMode } from "../types";

export interface MythicCrestProps {
  mode: PerformanceMode;
  loadPct?: number;
  fanRpm?: number;
  size?: number;
  compact?: boolean;
  onClick?: () => void;
}

/**
 * ABYSSAL DEEP — Bioluminescent Leviathan Trident & Tidal Vortex Crest
 */
export function AbyssalDeepCrest({
  mode,
  loadPct = 30,
  fanRpm = 2000,
  size = 228,
  compact = false,
  onClick,
}: MythicCrestProps) {
  const [surge, setSurge] = useState(0);
  const uid = `abyss-${compact ? "m" : "h"}-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const isMaelstrom = mode === "turbo" || loadPct >= 70;
  const isCurrent = !isMaelstrom && (mode === "balanced" || mode === "custom");
  const spinSec = isMaelstrom ? Math.max(4, 9 - (fanRpm / 6000) * 4).toFixed(1) : isCurrent ? "14" : "26";

  return (
    <div
      className="mythic-crest-root"
      style={{ width: size, height: size, position: "relative", display: "grid", placeItems: "center", cursor: onClick ? "pointer" : "default" }}
      onClick={() => {
        setSurge((n) => n + 1);
        onClick?.();
      }}
    >
      <svg viewBox="0 0 260 260" width="100%" height="100%" style={{ overflow: "visible" }} aria-label="Abyssal Deep Leviathan Trident Crest">
        <defs>
          <radialGradient id={`${uid}-aura`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity={isMaelstrom ? "0.42" : "0.24"} />
            <stop offset="60%" stopColor="var(--accent-2)" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#030D17" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${uid}-steel`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#E6FCFF" />
            <stop offset="48%" stopColor="var(--accent)" />
            <stop offset="100%" stopColor="#0369A1" />
          </linearGradient>
          <filter id={`${uid}-glow`} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="3" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <circle cx="130" cy="130" r="118" fill={`url(#${uid}-aura)`} className="wyrm-aura-breathe" style={{ transformOrigin: "130px 130px" }} />

        {surge > 0 && (
          <circle
            key={surge}
            cx="130"
            cy="130"
            r="96"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2.6"
            className="wyrm-roar-ring"
            style={{ transformOrigin: "130px 130px" }}
          />
        )}

        {/* Swirling Tidal Vortex Rings */}
        {!compact && (
          <g style={{ transformOrigin: "130px 130px", animation: `spinSlow ${spinSec}s linear infinite` }}>
            <circle cx="130" cy="130" r="108" fill="none" stroke="var(--accent)" strokeOpacity="0.48" strokeWidth="1.5" strokeDasharray="48 16 12 16" />
            <circle cx="130" cy="130" r="92" fill="none" stroke="var(--accent-2)" strokeOpacity="0.42" strokeWidth="1.3" strokeDasharray="30 22" />
            {/* Curling Wave Crests */}
            <path d="M130,22 C164,22 192,40 208,66 C188,52 162,48 140,56" fill="none" stroke="var(--accent)" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M130,238 C96,238 68,220 52,194 C72,208 98,212 120,204" fill="none" stroke="var(--accent-2)" strokeWidth="2.2" strokeLinecap="round" />
          </g>
        )}

        {/* Ornate Leviathan Trident */}
        <g filter={`url(#${uid}-glow)`} className="mythic-float">
          {/* Center Spear Shaft & Blade */}
          <path d="M130,28 L140,74 L134,82 L134,224 L130,234 L126,224 L126,82 L120,74 Z" fill={`url(#${uid}-steel)`} stroke="#FFFFFF" strokeWidth="1.1" />
          {/* Left & Right Curved Barbed Prongs */}
          <path
            d="M126,126 C96,122 76,102 72,62 C82,76 88,82 94,76 C94,98 104,110 126,114 Z"
            fill={`url(#${uid}-steel)`}
            stroke="#FFFFFF"
            strokeWidth="1.1"
          />
          <path
            d="M134,126 C164,122 184,102 188,62 C178,76 172,82 166,76 C166,98 156,110 134,114 Z"
            fill={`url(#${uid}-steel)`}
            stroke="#FFFFFF"
            strokeWidth="1.1"
          />
          {/* Crossguard Wave Fins */}
          <path d="M98,136 Q130,152 162,136 Q130,142 98,136 Z" fill="var(--accent-2)" />
          {/* Abyssal Bioluminescent Pearl Core */}
          <circle cx="130" cy="122" r={isMaelstrom ? "14" : "11"} fill="var(--accent)" fillOpacity="0.34" />
          <circle cx="130" cy="122" r="7.5" fill="#FFFFFF" stroke="var(--accent)" strokeWidth="2" />
        </g>
      </svg>
    </div>
  );
}

/**
 * CRIMSON NOCTURNE — Gothic Vampire Blood-Moon & Bat-Wing Crest
 */
export function CrimsonNocturneCrest({
  mode,
  loadPct = 30,
  fanRpm = 2000,
  size = 232,
  compact = false,
  onClick,
}: MythicCrestProps) {
  const [mist, setMist] = useState(0);
  const uid = `vamp-${compact ? "m" : "h"}-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const isBloodlust = mode === "turbo" || loadPct >= 70;
  const pulseSec = isBloodlust ? Math.max(0.85, 1.6 - (fanRpm / 6000) * 0.5).toFixed(2) : mode === "balanced" ? "2.6" : "4.4";

  return (
    <div
      className="mythic-crest-root"
      style={{
        width: size,
        height: size,
        position: "relative",
        display: "grid",
        placeItems: "center",
        cursor: onClick ? "pointer" : "default",
        ["--wyrm-pulse-dur" as string]: `${pulseSec}s`,
      }}
      onClick={() => {
        setMist((n) => n + 1);
        onClick?.();
      }}
    >
      <svg viewBox="0 0 260 260" width="100%" height="100%" style={{ overflow: "visible" }} aria-label="Crimson Nocturne Vampire Blood-Moon Crest">
        <defs>
          <radialGradient id={`${uid}-moon`} cx="45%" cy="42%" r="55%">
            <stop offset="0%" stopColor="#FDA4AF" />
            <stop offset="48%" stopColor="var(--accent)" />
            <stop offset="100%" stopColor="#6B071E" />
          </radialGradient>
          <linearGradient id={`${uid}-wing`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#3B0816" />
            <stop offset="52%" stopColor="#881337" />
            <stop offset="100%" stopColor="#1A040A" />
          </linearGradient>
          <linearGradient id={`${uid}-silver`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FFF5F7" />
            <stop offset="50%" stopColor="#E5C1CC" />
            <stop offset="100%" stopColor="#9F6B7A" />
          </linearGradient>
          <linearGradient id={`${uid}-gold`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FDE68A" />
            <stop offset="55%" stopColor="var(--accent-2)" />
            <stop offset="100%" stopColor="#78350F" />
          </linearGradient>
          <filter id={`${uid}-glow`} x="-35%" y="-35%" width="170%" height="170%">
            <feGaussianBlur stdDeviation="3.4" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Blood Moon Eclipse Halo */}
        <circle cx="130" cy="126" r="110" fill="var(--accent)" fillOpacity={isBloodlust ? "0.22" : "0.13"} className="wyrm-aura-breathe" style={{ transformOrigin: "130px 126px" }} />

        {mist > 0 && (
          <g key={mist} className="wyrm-roar-ring" style={{ transformOrigin: "130px 130px" }}>
            <circle cx="130" cy="130" r="96" fill="none" stroke="var(--accent)" strokeWidth="2.5" />
            <polygon points="130,28 220,130 130,232 40,130" fill="none" stroke="var(--accent-2)" strokeWidth="1.8" />
          </g>
        )}

        {/* Gothic Cathedral Arch & Rose-Thorn Ring */}
        {!compact && (
          <g style={{ transformOrigin: "130px 130px", animation: "spinSlow 36s linear infinite" }}>
            <circle cx="130" cy="130" r="112" fill="none" stroke={`url(#${uid}-gold)`} strokeOpacity="0.55" strokeWidth="1.3" strokeDasharray="24 8 4 8" />
            <circle cx="130" cy="130" r="102" fill="none" stroke="var(--accent)" strokeOpacity="0.45" strokeWidth="1.2" strokeDasharray="10 14" />
          </g>
        )}

        {/* Glowing Blood Moon Disc behind Wings */}
        <circle cx="130" cy="116" r="56" fill={`url(#${uid}-moon)`} fillOpacity="0.88" filter={`url(#${uid}-glow)`} />
        {/* Crescent Eclipse Shadow */}
        <circle cx="144" cy="108" r="46" fill="#14040A" fillOpacity="0.62" />

        {/* Sweeping Gothic Vampire Bat Wings (Left + Right) */}
        <g className="wyrm-wing-left" style={{ transformOrigin: "118px 134px" }}>
          <path
            d="M122,134 C94,104 66,76 18,74 C36,96 42,114 26,136 C52,130 68,136 58,162 C82,148 98,150 116,170 Z"
            fill={`url(#${uid}-wing)`}
            stroke="var(--accent)"
            strokeWidth="1.35"
          />
          <path
            d="M122,134 C94,102 68,78 18,74 M72,94 L66,78 M72,94 C54,108 42,122 26,136 M92,114 C78,130 68,144 58,162"
            fill="none"
            stroke={`url(#${uid}-silver)`}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </g>

        <g className="wyrm-wing-right" style={{ transformOrigin: "142px 134px" }}>
          <path
            d="M138,134 C166,104 194,76 242,74 C224,96 218,114 234,136 C208,130 192,136 202,162 C178,148 162,150 144,170 Z"
            fill={`url(#${uid}-wing)`}
            stroke="var(--accent)"
            strokeWidth="1.35"
          />
          <path
            d="M138,134 C166,102 192,78 242,74 M188,94 L194,78 M188,94 C206,108 218,122 234,136 M168,114 C182,130 192,144 202,162"
            fill="none"
            stroke={`url(#${uid}-silver)`}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </g>

        {/* Central Gothic Crown, Twin Fangs & Pulsing Blood Ruby Sigil */}
        <g filter={`url(#${uid}-glow)`} className="mythic-float">
          {/* Aristocratic Gothic Spire Crown */}
          <path
            d="M110,94 L118,72 L125,88 L130,62 L135,88 L142,72 L150,94 Z"
            fill={`url(#${uid}-gold)`}
            stroke="#FFF1F4"
            strokeWidth="0.9"
          />
          {/* Ornate Silver Crest Shield & Twin Vampire Fangs */}
          <path
            d="M112,96 L148,96 L154,136 L130,196 L106,136 Z"
            fill="#1D060F"
            stroke={`url(#${uid}-silver)`}
            strokeWidth="1.8"
          />
          {/* Razor Pearl Vampire Fangs descending inside crest */}
          <polygon points="116,102 123,102 119,134" fill="#FFFFFF" />
          <polygon points="137,102 144,102 141,134" fill="#FFFFFF" />
          {/* Pulsing Crimson Blood Ruby Core */}
          <g className="wyrm-heartfire-sigil" style={{ transformOrigin: "130px 146px" }}>
            <polygon
              points="130,118 144,146 130,178 116,146"
              fill="var(--accent)"
              stroke={`url(#${uid}-gold)`}
              strokeWidth="1.8"
            />
            <polygon points="130,126 138,146 130,166 122,146" fill="#FFE4E8" fillOpacity="0.6" />
          </g>
        </g>
      </svg>
    </div>
  );
}

/**
 * NEON RONIN — Futuristic Crossed Plasma Katanas & Cyber HUD Reticle Crest
 */
export function NeonRoninCrest({
  mode,
  loadPct = 30,
  fanRpm = 2000,
  size = 224,
  compact = false,
  onClick,
}: MythicCrestProps) {
  const [pulse, setPulse] = useState(0);
  const uid = `ronin-${compact ? "m" : "h"}-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const isHyper = mode === "turbo" || loadPct >= 68;
  const ringDur = isHyper ? Math.max(4, 9 - (fanRpm / 6000) * 4).toFixed(1) : "14";

  return (
    <div
      className="mythic-crest-root"
      style={{ width: size, height: size, position: "relative", display: "grid", placeItems: "center", cursor: onClick ? "pointer" : "default" }}
      onClick={() => {
        setPulse((n) => n + 1);
        onClick?.();
      }}
    >
      <svg viewBox="0 0 260 260" width="100%" height="100%" style={{ overflow: "visible" }} aria-label="Neon Ronin Cyber Blade Crest">
        <defs>
          <linearGradient id={`${uid}-cyan`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="45%" stopColor="var(--accent)" />
            <stop offset="100%" stopColor="#0284C7" />
          </linearGradient>
          <linearGradient id={`${uid}-pink`} x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="45%" stopColor="var(--accent-2)" />
            <stop offset="100%" stopColor="#9D174D" />
          </linearGradient>
          <filter id={`${uid}-glow`} x="-35%" y="-35%" width="170%" height="170%">
            <feGaussianBlur stdDeviation="3.2" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {pulse > 0 && (
          <polygon
            key={pulse}
            points="130,18 228,74 228,186 130,242 32,186 32,74"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2.5"
            className="wyrm-roar-ring"
            style={{ transformOrigin: "130px 130px" }}
          />
        )}

        {/* Segmented Cyber HUD Targeting Ring */}
        {!compact && (
          <g style={{ transformOrigin: "130px 130px", animation: `spinSlow ${ringDur}s linear infinite` }}>
            <circle cx="130" cy="130" r="110" fill="none" stroke="var(--accent)" strokeOpacity="0.48" strokeWidth="1.6" strokeDasharray="44 14 8 14" />
            <circle cx="130" cy="130" r="96" fill="none" stroke="var(--accent-2)" strokeOpacity="0.46" strokeWidth="1.4" strokeDasharray="20 30" />
          </g>
        )}

        {/* Crossed Plasma Katanas */}
        <g filter={`url(#${uid}-glow)`}>
          {/* Blade 1 (Cyan) */}
          <path d="M46,214 L196,52 L212,44 L204,64 L58,218 Z" fill={`url(#${uid}-cyan)`} />
          <line x1="50" y1="194" x2="74" y2="218" stroke="var(--accent-2)" strokeWidth="4" strokeLinecap="round" />
          {/* Blade 2 (Hot Magenta) */}
          <path d="M214,214 L64,52 L48,44 L56,64 L202,218 Z" fill={`url(#${uid}-pink)`} />
          <line x1="210" y1="194" x2="186" y2="218" stroke="var(--accent)" strokeWidth="4" strokeLinecap="round" />

          {/* Center Cyber Ronin Hex Helmet & Glowing Visor */}
          <polygon
            points="130,68 176,96 176,162 130,194 84,162 84,96"
            fill="#0A1022"
            stroke="var(--accent)"
            strokeWidth="2.2"
          />
          {/* Cyber Horns */}
          <polygon points="104,84 82,52 114,76" fill="var(--accent-2)" />
          <polygon points="156,84 178,52 146,76" fill="var(--accent)" />
          {/* Blazing Neon Visor Slit */}
          <polygon
            points="96,118 130,128 164,118 158,136 130,144 102,136"
            fill={isHyper ? "#FFFFFF" : "var(--accent)"}
            stroke="var(--accent-2)"
            strokeWidth="1.4"
          />
          <polygon points="116,158 130,168 144,158 130,178" fill="var(--accent-2)" />
        </g>
      </svg>
    </div>
  );
}
