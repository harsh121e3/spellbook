import { useRef, useState } from "react";
import type { FanCurve } from "../types";

interface FanCurveEditorProps {
  title: string;
  subtitle?: string;
  curve: FanCurve;
  currentTempC?: number | null;
  currentRpm?: number | null;
  accentVar?: string;
  onChange: (next: FanCurve) => void;
}

const W = 460;
const H = 204;
const PAD_L = 38;
const PAD_R = 18;
const PAD_T = 22;
const PAD_B = 28;

export function FanCurveEditor({
  title,
  subtitle,
  curve,
  currentTempC,
  currentRpm,
  accentVar = "var(--accent)",
  onChange,
}: FanCurveEditorProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const gradId = `fc_${title.replace(/[^a-z0-9]/gi, "").toLowerCase()}`;

  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  const toX = (temp: number) => PAD_L + ((Math.max(20, Math.min(100, temp)) - 20) / 80) * plotW;
  const toY = (speed: number) => PAD_T + ((100 - Math.max(0, Math.min(100, speed))) / 100) * plotH;

  const pathD = curve.points
    .map((pt, i) => `${i === 0 ? "M" : "L"} ${toX(pt.temp_c).toFixed(1)} ${toY(pt.speed_pct).toFixed(1)}`)
    .join(" ");

  const areaD = `${pathD} L ${toX(curve.points[curve.points.length - 1].temp_c).toFixed(1)} ${(PAD_T + plotH).toFixed(1)} L ${toX(curve.points[0].temp_c).toFixed(1)} ${(PAD_T + plotH).toFixed(1)} Z`;

  const applySpeedAt = (index: number, newPct: number) => {
    const snapped = Math.max(0, Math.min(100, Math.round(newPct / 5) * 5));
    const next = curve.points.map((p) => ({ ...p }));
    if (next[index].speed_pct === snapped) return;
    next[index].speed_pct = snapped;
    // Enforce smooth monotonic curve (warmer temps never drop below cooler speeds)
    for (let i = index + 1; i < next.length; i++) {
      if (next[i].speed_pct < next[i - 1].speed_pct) next[i].speed_pct = next[i - 1].speed_pct;
    }
    for (let i = index - 1; i >= 0; i--) {
      if (next[i].speed_pct > next[i + 1].speed_pct) next[i].speed_pct = next[i + 1].speed_pct;
    }
    onChange({ points: next });
  };

  const shiftAll = (delta: number) => {
    const next = curve.points.map((p) => ({
      ...p,
      speed_pct: Math.max(0, Math.min(100, Math.round((p.speed_pct + delta) / 5) * 5)),
    }));
    onChange({ points: next });
  };

  const pctFromPointer = (clientY: number): number => {
    const svg = svgRef.current;
    if (!svg) return 50;
    const rect = svg.getBoundingClientRect();
    const relY = ((clientY - rect.top) / rect.height) * H;
    return ((PAD_T + plotH - relY) / plotH) * 100;
  };

  // Compute interpolated target speed % for current live temperature
  const liveMarker = (() => {
    if (currentTempC == null || currentTempC < 15) return null;
    const clampedT = Math.max(20, Math.min(100, currentTempC));
    const pts = curve.points;
    let speed = pts[0].speed_pct;
    if (clampedT >= pts[pts.length - 1].temp_c) {
      speed = pts[pts.length - 1].speed_pct;
    } else {
      for (let i = 0; i < pts.length - 1; i++) {
        if (clampedT >= pts[i].temp_c && clampedT <= pts[i + 1].temp_c) {
          const span = Math.max(1, pts[i + 1].temp_c - pts[i].temp_c);
          const frac = (clampedT - pts[i].temp_c) / span;
          speed = pts[i].speed_pct + frac * (pts[i + 1].speed_pct - pts[i].speed_pct);
          break;
        }
      }
    }
    return { x: toX(clampedT), y: toY(speed), temp: Math.round(currentTempC), speed: Math.round(speed) };
  })();

  return (
    <div className="card">
      <div className="card-title" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
        <div>
          <div>{title}</div>
          {subtitle && (
            <div style={{ fontSize: 11, fontWeight: 400, color: "var(--text-muted)", marginTop: 2 }}>
              {subtitle}
            </div>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {currentTempC != null && (
            <span className="status-pill accent" style={{ fontSize: 10.5 }}>
              Now: {Math.round(currentTempC)}°C · {(currentRpm ?? 0).toLocaleString()} RPM
            </span>
          )}
          <button
            type="button"
            className="seg-btn"
            style={{ padding: "3px 8px", fontSize: 10.5 }}
            title="Lower all 8 curve points by 10% (quieter)"
            onClick={() => shiftAll(-10)}
          >
            -10% All
          </button>
          <button
            type="button"
            className="seg-btn"
            style={{ padding: "3px 8px", fontSize: 10.5 }}
            title="Raise all 8 curve points by 10% (cooler)"
            onClick={() => shiftAll(10)}
          >
            +10% All
          </button>
        </div>
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        style={{ width: "100%", height: "auto", display: "block", touchAction: "none", userSelect: "none" }}
        onPointerMove={(e) => {
          if (dragIdx === null) return;
          applySpeedAt(dragIdx, pctFromPointer(e.clientY));
        }}
        onPointerUp={() => setDragIdx(null)}
        onPointerCancel={() => setDragIdx(null)}
      >
        <defs>
          <linearGradient id={`${gradId}_fill`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accentVar} stopOpacity="0.34" />
            <stop offset="72%" stopColor={accentVar} stopOpacity="0.11" />
            <stop offset="100%" stopColor={accentVar} stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id={`${gradId}_stroke`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={accentVar} />
            <stop offset="72%" stopColor={accentVar} />
            <stop offset="100%" stopColor="#F97316" />
          </linearGradient>
          <filter id={`${gradId}_glow`} x="-10%" y="-20%" width="120%" height="140%">
            <feGaussianBlur stdDeviation="2.6" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Soft thermal zone bands (Cool / Active / Hot) */}
        <rect x={toX(80)} y={PAD_T} width={toX(100) - toX(80)} height={plotH} fill="rgba(249,115,22,0.05)" rx="4" />

        {[0, 25, 50, 75, 100].map((pct) => (
          <g key={pct}>
            <line
              x1={PAD_L}
              x2={W - PAD_R}
              y1={toY(pct)}
              y2={toY(pct)}
              stroke="var(--border-subtle)"
              strokeDasharray="3 4"
            />
            <text x={PAD_L - 6} y={toY(pct) + 4} textAnchor="end" fontSize="10" fill="var(--text-muted)">
              {pct}%
            </text>
          </g>
        ))}

        {[20, 40, 60, 80, 100].map((temp) => (
          <g key={temp}>
            <line
              x1={toX(temp)}
              x2={toX(temp)}
              y1={PAD_T}
              y2={PAD_T + plotH}
              stroke="var(--border-subtle)"
              strokeOpacity="0.35"
              strokeDasharray="2 5"
            />
            <text x={toX(temp)} y={H - 8} textAnchor="middle" fontSize="10" fill="var(--text-muted)">
              {temp}°C
            </text>
          </g>
        ))}

        {/* Live current temperature vertical marker with pulsing halo */}
        {liveMarker && (
          <g>
            <line
              x1={liveMarker.x}
              x2={liveMarker.x}
              y1={PAD_T}
              y2={PAD_T + plotH}
              stroke={accentVar}
              strokeWidth="1.5"
              strokeDasharray="4 3"
              strokeOpacity="0.72"
            />
            <circle cx={liveMarker.x} cy={liveMarker.y} r="9" fill={accentVar} fillOpacity="0.18">
              <animate attributeName="r" values="6;11;6" dur="2.1s" repeatCount="indefinite" />
              <animate attributeName="fill-opacity" values="0.32;0.08;0.32" dur="2.1s" repeatCount="indefinite" />
            </circle>
            <circle cx={liveMarker.x} cy={liveMarker.y} r="4.5" fill={accentVar} stroke="#FFFFFF" strokeWidth="1.2" />
          </g>
        )}

        <path d={areaD} fill={`url(#${gradId}_fill)`} />
        <path
          d={pathD}
          fill="none"
          stroke={`url(#${gradId}_stroke)`}
          strokeWidth="2.8"
          strokeLinejoin="round"
          strokeLinecap="round"
          filter={`url(#${gradId}_glow)`}
        />

        {curve.points.map((pt, i) => {
          const cx = toX(pt.temp_c);
          const cy = toY(pt.speed_pct);
          const active = dragIdx === i || selectedIdx === i;
          return (
            <g key={i}>
              {/* Always-visible compact % label above each point */}
              <text
                x={cx}
                y={Math.max(12, cy - 10)}
                textAnchor="middle"
                fontSize="9.5"
                fontWeight={active ? "800" : "600"}
                fill={active ? "var(--text-primary)" : "var(--text-secondary)"}
                style={{ pointerEvents: "none" }}
              >
                {pt.speed_pct}%
              </text>
              {/* Generous invisible hit area for effortless drag */}
              <circle
                cx={cx}
                cy={cy}
                r="14"
                fill="transparent"
                style={{ cursor: "ns-resize" }}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDragIdx(i);
                  setSelectedIdx(i);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  applySpeedAt(i, pt.speed_pct - 10);
                }}
              >
                <title>{`${pt.temp_c}°C → ${pt.speed_pct}% fan speed (drag vertically to adjust)`}</title>
              </circle>
              <circle
                cx={cx}
                cy={cy}
                r={active ? "7.5" : "5.8"}
                fill={active ? accentVar : "var(--bg-sunken)"}
                stroke={accentVar}
                strokeWidth="2.4"
                style={{ pointerEvents: "none", transition: "r 0.1s ease" }}
              />
            </g>
          );
        })}
      </svg>

      {/* Precision 8-Point Stepper Chips so users can also click - / + directly */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(8, minmax(0, 1fr))",
          gap: 4,
          marginTop: 8,
        }}
      >
        {curve.points.map((pt, i) => (
          <div
            key={i}
            onClick={() => setSelectedIdx(i)}
            style={{
              position: "relative",
              overflow: "hidden",
              padding: "5px 2px 4px",
              borderRadius: 8,
              background: selectedIdx === i ? "color-mix(in srgb, var(--accent) 18%, var(--bg-sunken))" : "var(--bg-sunken)",
              border: `1px solid ${selectedIdx === i ? "var(--border-strong)" : "var(--border-subtle)"}`,
              textAlign: "center",
              fontSize: 10,
            }}
          >
            <div
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                bottom: 0,
                height: `${Math.max(4, pt.speed_pct)}%`,
                background: accentVar,
                opacity: 0.1,
                pointerEvents: "none",
                transition: "height 0.15s ease",
              }}
            />
            <div style={{ position: "relative", zIndex: 1, color: "var(--text-muted)", fontWeight: 600 }}>{pt.temp_c}°</div>
            <div style={{ position: "relative", zIndex: 1, fontWeight: 800, color: "var(--text-primary)", margin: "1px 0" }}>{pt.speed_pct}%</div>
            <div style={{ position: "relative", zIndex: 1, display: "flex", justifyContent: "center", gap: 2 }}>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  applySpeedAt(i, pt.speed_pct - 5);
                }}
                style={{
                  width: 17,
                  height: 16,
                  borderRadius: 4,
                  border: "1px solid var(--border-subtle)",
                  background: "var(--bg-card)",
                  color: "var(--text-secondary)",
                  cursor: "pointer",
                  fontSize: 11,
                  lineHeight: "14px",
                  padding: 0,
                }}
                title={`Decrease ${pt.temp_c}°C fan speed by 5%`}
              >
                -
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  applySpeedAt(i, pt.speed_pct + 5);
                }}
                style={{
                  width: 17,
                  height: 16,
                  borderRadius: 4,
                  border: "1px solid var(--border-subtle)",
                  background: "var(--bg-card)",
                  color: "var(--text-secondary)",
                  cursor: "pointer",
                  fontSize: 11,
                  lineHeight: "14px",
                  padding: 0,
                }}
                title={`Increase ${pt.temp_c}°C fan speed by 5%`}
              >
                +
              </button>
            </div>
          </div>
        ))}
      </div>

      <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 7 }}>
        Drag any dot up/down or tap <strong style={{ color: "var(--text-secondary)" }}>-/+</strong> below. The dashed vertical line marks your live temperature right now.
      </div>
    </div>
  );
}
