import type { ThemeId } from "../types";

interface GrimoireGaugeProps {
  label: string;
  tempC: number | null;
  statusSub?: string;
  watts: number | null;
  rpm: number | null;
  percent: number;
  theme: ThemeId;
  secondary?: boolean;
  sparkline?: number[];
}

export function GrimoireGauge({
  label,
  tempC,
  statusSub,
  watts,
  rpm,
  percent,
  secondary = false,
  sparkline,
}: GrimoireGaugeProps) {
  const clamped = Math.max(0, Math.min(100, percent));
  const color = secondary ? "var(--accent-2)" : "var(--accent)";
  const altColor = secondary ? "var(--accent)" : "var(--accent-2)";
  const isSleeping = tempC == null && secondary;
  const r = 74;
  const c = 2 * Math.PI * r;
  const arcLen = c * 0.74;
  const offset = arcLen - (arcLen * clamped) / 100;

  // Exact tip coordinate of the active progress arc for the glowing live beacon dot
  const startDeg = 137;
  const tipDeg = startDeg + (clamped / 100) * 266.4;
  const tipRad = (tipDeg * Math.PI) / 180;
  const tipX = 100 + Math.cos(tipRad) * r;
  const tipY = 100 + Math.sin(tipRad) * r;

  const fanRpm = rpm ?? 0;
  const fanSpinSecs = fanRpm > 80 ? Math.max(0.35, 2.4 - (Math.min(6000, fanRpm) / 6000) * 2.0) : 0;

  const sparkD =
    sparkline && sparkline.length > 2 && !isSleeping
      ? sparkline
          .slice(-16)
          .map((v, i, arr) => {
            const x = 68 + (i / (arr.length - 1)) * 64;
            const y = 172 - (Math.max(0, Math.min(100, v)) / 100) * 14;
            return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(" ")
      : "";

  return (
    <div
      className="hero-gauge-wrap"
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        position: "relative",
        zIndex: 2,
      }}
    >
      <svg viewBox="0 0 200 200" className="hero-gauge-svg" style={{ overflow: "visible" }}>
        <defs>
          <radialGradient id={`dialBg-${label}`} cx="50%" cy="46%" r="54%">
            <stop offset="0%" stopColor={color} stopOpacity={isSleeping ? "0.04" : "0.14"} />
            <stop offset="68%" stopColor="var(--bg-sunken)" stopOpacity="0.62" />
            <stop offset="100%" stopColor="var(--bg-sunken)" stopOpacity="0.82" />
          </radialGradient>
          <linearGradient id={`arcGrad-${label}`} x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor={color} />
            <stop offset="100%" stopColor={altColor} />
          </linearGradient>
          <filter id={`glow-${label}`} x="-35%" y="-35%" width="170%" height="170%">
            <feGaussianBlur stdDeviation="3.4" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Outer Slowly Rotating Telemetry Scanner Ring */}
        <circle
          cx="100"
          cy="100"
          r="95"
          fill="none"
          stroke={color}
          strokeOpacity={isSleeping ? "0.14" : "0.34"}
          strokeWidth="1.2"
          strokeDasharray="18 14 4 14"
          className={secondary ? "spin-rev" : "spin-slow"}
          style={{ transformOrigin: "100px 100px" }}
        />

        {/* Dial Inner Glass Backing */}
        <circle
          cx="100"
          cy="100"
          r="89"
          fill={`url(#dialBg-${label})`}
          stroke={color}
          strokeOpacity="0.24"
          strokeWidth="1.3"
        />

        {/* Fine Precision Perimeter Ticks */}
        {Array.from({ length: 36 }, (_, i) => {
          const deg = 135 + (i / 35) * 270;
          const rad = (deg * Math.PI) / 180;
          const major = i % 5 === 0;
          const lit = !isSleeping && (i / 35) * 100 <= clamped;
          const r1 = major ? 80 : 83;
          const r2 = 88;
          return (
            <line
              key={i}
              x1={100 + Math.cos(rad) * r1}
              y1={100 + Math.sin(rad) * r1}
              x2={100 + Math.cos(rad) * r2}
              y2={100 + Math.sin(rad) * r2}
              stroke={lit ? altColor : color}
              strokeOpacity={lit ? 0.92 : major ? 0.5 : 0.2}
              strokeWidth={major ? "1.6" : "1"}
            />
          );
        })}

        {/* Track Arc */}
        <circle
          cx="100"
          cy="100"
          r={r}
          fill="none"
          stroke="var(--border-subtle)"
          strokeWidth="8.5"
          strokeDasharray={`${arcLen} ${c}`}
          strokeLinecap="round"
          transform="rotate(137 100 100)"
        />

        {/* Glowing Live Progress Arc */}
        {clamped > 0 && !isSleeping && (
          <circle
            cx="100"
            cy="100"
            r={r}
            fill="none"
            stroke={`url(#arcGrad-${label})`}
            strokeWidth="8.5"
            strokeDasharray={`${arcLen} ${c}`}
            strokeDashoffset={offset}
            strokeLinecap="round"
            transform="rotate(137 100 100)"
            filter={`url(#glow-${label})`}
            style={{ transition: "stroke-dashoffset 0.45s cubic-bezier(0.22, 1, 0.36, 1)" }}
          />
        )}

        {/* Glowing Live Tip Beacon Dot riding at Arc Endpoint */}
        {clamped > 2 && !isSleeping && (
          <g>
            <circle cx={tipX} cy={tipY} r="7.5" fill={altColor} fillOpacity="0.3" className="gauge-tip-pulse" style={{ transformOrigin: `${tipX}px ${tipY}px` }} />
            <circle cx={tipX} cy={tipY} r="3.4" fill="#FFFFFF" filter={`url(#glow-${label})`} />
          </g>
        )}

        {/* Channel Label + Subtle Status Dot */}
        <g>
          <circle cx="80" cy="59" r="2.6" fill={isSleeping ? "var(--text-muted)" : color} opacity={isSleeping ? "0.45" : "0.95"} />
          <text
            x="104"
            y="63"
            textAnchor="middle"
            fill="var(--text-muted)"
            fontSize="11.5"
            fontWeight="700"
            letterSpacing="2.2"
          >
            {label}
          </text>
        </g>

        {/* Primary Temperature / ECO Readout */}
        <text
          x="100"
          y="108"
          textAnchor="middle"
          fill={isSleeping ? "var(--text-secondary)" : "var(--text-primary)"}
          fontSize={isSleeping ? "30" : "37"}
          fontWeight="800"
          style={{ fontFamily: "var(--font-display)", letterSpacing: isSleeping ? "0.06em" : undefined }}
        >
          {tempC != null ? `${Math.round(tempC)}°C` : isSleeping ? "ECO" : "—"}
        </text>

        {statusSub && (
          <text x="100" y="126" textAnchor="middle" fill={color} fontSize="10.5" fontWeight="700">
            {statusSub}
          </text>
        )}

        {/* Wattage Readout */}
        <text x="100" y={statusSub ? "142" : "132"} textAnchor="middle" fill="var(--text-secondary)" fontSize="12" fontWeight="700">
          {watts != null ? `${Math.round(watts)} W` : "— W"}
        </text>

        {/* RPM Readout + Live Rotating Micro-Fan */}
        <g transform={`translate(100, ${statusSub ? 156 : 148})`}>
          <g
            transform="translate(-38, -4)"
            style={
              fanSpinSecs > 0
                ? { animation: `emblemFullSpin ${fanSpinSecs.toFixed(2)}s linear infinite`, transformBox: "fill-box", transformOrigin: "center" }
                : undefined
            }
          >
            <circle cx="0" cy="0" r="1.5" fill={color} />
            <path d="M0,-1 C2,-5 5,-4 4,-1 M1,0 C5,2 4,5 1,4 M0,1 C-2,5 -5,4 -4,1 M-1,0 C-5,-2 -4,-5 -1,-4" fill="none" stroke={color} strokeOpacity="0.82" strokeWidth="1.2" strokeLinecap="round" />
          </g>
          <text x="5" y="0" textAnchor="middle" fill="var(--text-muted)" fontSize="11" fontWeight="600">
            {fanRpm.toLocaleString()} RPM
          </text>
        </g>

        {/* Mini Inline Thermal Sparkline */}
        {sparkD && (
          <path d={sparkD} fill="none" stroke={color} strokeWidth="1.5" strokeOpacity="0.85" strokeLinecap="round" />
        )}
      </svg>
    </div>
  );
}
