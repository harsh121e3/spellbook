import type { PerformanceMode } from "../types";

interface ArcaneVinesOverlayProps {
  mode: PerformanceMode;
  fanRpm?: number;
  bloomKey: number;
}

/**
 * Living Enchanted Vines weaving organically around the outer window frame for the Arcane theme.
 * - Silent: Slow calm violet-teal breathing rune buds
 * - Balanced: Steady emerald-violet pulse & gentle organic sway
 * - Turbo/Overdrive: Bright magenta-gold flare & faster leaf sway
 * - Mode / AC power change: Expanding radial vine-bloom ripple from center outward
 */
export function ArcaneVinesOverlay({ mode, fanRpm = 2000, bloomKey }: ArcaneVinesOverlayProps) {
  const isOverdrive = mode === "turbo" || fanRpm >= 3500;
  const isBalanced = !isOverdrive && (mode === "balanced" || mode === "custom");
  const modeClass = isOverdrive ? "vine-mode-overdrive" : isBalanced ? "vine-mode-balanced" : "vine-mode-calm";

  const stemCol = isOverdrive ? "#F472B6" : isBalanced ? "#34D399" : "#9F7AEA";
  const budCol = isOverdrive ? "#FACC15" : isBalanced ? "#C8A4FF" : "#7BE6EA";
  const swaySec = isOverdrive ? "2.4s" : isBalanced ? "4.2s" : "6.8s";

  const renderCornerVine = (posClass: string) => (
    <svg
      className={`arcane-corner-vine ${posClass}`}
      viewBox="0 0 260 220"
      aria-hidden="true"
      style={{ ["--vine-sway-dur" as string]: swaySec }}
    >
      <defs>
        <linearGradient id={`vineGrad-${posClass}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={stemCol} stopOpacity="0.82" />
          <stop offset="65%" stopColor="var(--accent)" stopOpacity="0.52" />
          <stop offset="100%" stopColor={budCol} stopOpacity="0.1" />
        </linearGradient>
      </defs>
      {/* Main organic curling vine tendril */}
      <g className="arcane-vine-sway">
        <path
          d="M-6,-4 C24,26 42,64 26,108 C14,140 34,174 12,208"
          fill="none"
          stroke={`url(#vineGrad-${posClass})`}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M-4,-6 C46,18 92,14 138,34 C176,50 206,36 244,18"
          fill="none"
          stroke={`url(#vineGrad-${posClass})`}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        {/* Secondary curling spiral tendrils */}
        <path
          d="M28,56 C52,58 68,78 58,96 C50,110 34,104 38,92"
          fill="none"
          stroke={stemCol}
          strokeOpacity="0.58"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path
          d="M94,20 C104,42 126,52 142,42 C152,35 144,24 134,28"
          fill="none"
          stroke={stemCol}
          strokeOpacity="0.54"
          strokeWidth="1.4"
          strokeLinecap="round"
        />

        {/* Delicate Enchanted Leaves */}
        <path d="M32,46 Q52,32 56,52 Q40,56 32,46 Z" fill={stemCol} fillOpacity="0.34" stroke={stemCol} strokeWidth="1" />
        <path d="M18,128 Q38,118 42,138 Q24,142 18,128 Z" fill={stemCol} fillOpacity="0.3" stroke={budCol} strokeWidth="0.9" />
        <path d="M68,14 Q84,2 92,18 Q76,24 68,14 Z" fill={stemCol} fillOpacity="0.34" stroke={stemCol} strokeWidth="1" />
        <path d="M168,38 Q186,22 194,38 Q178,46 168,38 Z" fill={stemCol} fillOpacity="0.28" stroke={budCol} strokeWidth="0.9" />

        {/* Glowing Rune Buds */}
        {[
          { x: 58, y: 94, r: 3.4 },
          { x: 142, y: 42, r: 3.2 },
          { x: 24, y: 162, r: 2.8 },
          { x: 204, y: 30, r: 2.9 },
          { x: 40, y: 26, r: 2.6 },
        ].map((b, idx) => (
          <g key={idx} className="arcane-rune-bud" style={{ animationDelay: `${idx * 0.45}s` }}>
            <circle cx={b.x} cy={b.y} r={b.r * 2.4} fill={budCol} fillOpacity="0.22" />
            <polygon
              points={`${b.x},${b.y - b.r} ${b.x + b.r * 0.78},${b.y} ${b.x},${b.y + b.r} ${b.x - b.r * 0.78},${b.y}`}
              fill={budCol}
            />
          </g>
        ))}
      </g>
    </svg>
  );

  return (
    <div className={`arcane-vines-frame ${modeClass}`} aria-hidden="true">
      {renderCornerVine("tl")}
      {renderCornerVine("tr")}
      {renderCornerVine("bl")}
      {renderCornerVine("br")}

      {/* Center-Outward Vine-Bloom Ripple on Mode Switch or AC Power Change */}
      {bloomKey > 0 && <div key={bloomKey} className="arcane-bloom-wave" />}
    </div>
  );
}
