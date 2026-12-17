import { useEffect, useRef, useState } from "react";
import type { TempSample } from "../types";

type VizMode = "wave" | "bars" | "fps";

interface TempHistoryChartProps {
  samples: TempSample[];
  fpsHistory?: number[];
  liveFps?: number | null;
  gpuSleeping?: boolean;
}

function buildSmoothCurve(points: { x: number; y: number }[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const mx = ((p0.x + p1.x) / 2).toFixed(1);
    const my = ((p0.y + p1.y) / 2).toFixed(1);
    d += ` Q ${p0.x.toFixed(1)} ${p0.y.toFixed(1)}, ${mx} ${my}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

export function TempHistoryChart({
  samples,
  fpsHistory = [],
  liveFps = null,
  gpuSleeping = false,
}: TempHistoryChartProps) {
  const [viz, setViz] = useState<VizMode>("wave");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const plotWrapRef = useRef<HTMLDivElement | null>(null);
  const [box, setBox] = useState({ w: 960, h: 120 });

  useEffect(() => {
    const el = plotWrapRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      const nw = Math.max(420, Math.round(rect.width));
      const nh = Math.max(106, Math.round(rect.height));
      setBox((prev) => (Math.abs(prev.w - nw) > 4 || Math.abs(prev.h - nh) > 4 ? { w: nw, h: nh } : prev));
    };
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const data = samples.length >= 2 ? samples : [{ cpu_c: 42, gpu_c: 0 }, { cpu_c: 43, gpu_c: 0 }];
  const W = box.w;
  const H = box.h;
  const padL = 42;
  const padR = 18;
  const padT = 16;
  const padB = 18;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const cpuVals = data.map((s) => (s.cpu_c > 0 ? s.cpu_c : 35));
  const gpuActiveVals = data.filter((s) => s.gpu_c > 0).map((s) => s.gpu_c);
  const allActive = gpuActiveVals.length > 0 ? [...cpuVals, ...gpuActiveVals] : cpuVals;

  const minRaw = Math.min(...allActive);
  const maxRaw = Math.max(...allActive);
  // Smart auto-scaling Y window (always at least 26°C wide so flat idle lines look crisp & legible!)
  const yMin = Math.max(20, Math.floor((minRaw - 8) / 5) * 5);
  const yMax = Math.min(100, Math.max(yMin + 26, Math.ceil((maxRaw + 10) / 5) * 5));
  const yMid = Math.round((yMin + yMax) / 2);

  const toX = (i: number, len = data.length) => padL + (i / Math.max(1, len - 1)) * plotW;
  const toY = (temp: number) =>
    padT + ((yMax - Math.max(yMin, Math.min(yMax, temp))) / Math.max(1, yMax - yMin)) * plotH;

  const cpuPts = data.map((s, i) => ({ x: toX(i), y: toY(s.cpu_c > 0 ? s.cpu_c : yMin) }));
  const hasGpuData = gpuActiveVals.length > 0 && !gpuSleeping;
  const gpuPts = data.map((s, i) => ({ x: toX(i), y: toY(s.gpu_c > 0 ? s.gpu_c : yMin) }));

  const cpuLine = buildSmoothCurve(cpuPts);
  const gpuLine = buildSmoothCurve(gpuPts);
  const baseY = (padT + plotH).toFixed(1);
  const cpuArea = `${cpuLine} L ${toX(data.length - 1).toFixed(1)} ${baseY} L ${toX(0).toFixed(1)} ${baseY} Z`;
  const gpuArea = `${gpuLine} L ${toX(data.length - 1).toFixed(1)} ${baseY} L ${toX(0).toFixed(1)} ${baseY} Z`;

  const latestCpu = Math.round(cpuVals[cpuVals.length - 1] ?? 0);
  const peakCpu = Math.round(Math.max(...cpuVals));
  const latestGpu = data[data.length - 1]?.gpu_c ?? 0;
  const peakGpu = gpuActiveVals.length > 0 ? Math.round(Math.max(...gpuActiveVals)) : 0;

  // FPS mode stats
  const fpsSeries = fpsHistory.length >= 2 ? fpsHistory : [liveFps ?? 0, liveFps ?? 0];
  const fpsMax = Math.max(60, Math.ceil((Math.max(...fpsSeries, liveFps ?? 0) + 15) / 30) * 30);
  const fpsNonZero = fpsSeries.filter((v) => v > 0);
  const fpsAvg = fpsNonZero.length > 0 ? Math.round(fpsNonZero.reduce((a, b) => a + b, 0) / fpsNonZero.length) : 0;
  const fpsPeak = fpsNonZero.length > 0 ? Math.max(...fpsNonZero) : 0;
  const toFpsY = (v: number) => padT + ((fpsMax - Math.max(0, Math.min(fpsMax, v))) / fpsMax) * plotH;

  // Bar spectrum uses the most recent 32 samples
  const barData = data.slice(-32);
  const barW = plotW / Math.max(1, barData.length);

  const hoverSample = hoverIdx !== null && data[hoverIdx] ? data[hoverIdx] : null;
  const hoverSecAgo = hoverIdx !== null ? Math.max(0, data.length - 1 - hoverIdx) : 0;

  return (
    <div
      className="card telemetry-chart-card"
      style={{ padding: "12px 18px 11px", display: "flex", flexDirection: "column", flex: 1, minHeight: 162 }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 8,
          marginBottom: 6,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--text-primary)" }}>
            {viz === "fps" ? "Live Frame Pace (FPS)" : "Thermal Telemetry (60s)"}
          </div>
          {viz !== "fps" ? (
            <div style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 11 }}>
              <span
                style={{
                  padding: "2px 8px",
                  borderRadius: 999,
                  background: "color-mix(in srgb, var(--accent) 16%, var(--bg-sunken))",
                  border: "1px solid var(--border-subtle)",
                  color: "var(--text-primary)",
                  fontWeight: 700,
                }}
              >
                <span style={{ color: "var(--accent)" }}>CPU</span> {latestCpu}°C
                <span style={{ color: "var(--text-muted)", fontWeight: 500 }}> · Peak {peakCpu}°C</span>
              </span>
              <span
                style={{
                  padding: "2px 8px",
                  borderRadius: 999,
                  background: "color-mix(in srgb, var(--accent-2) 14%, var(--bg-sunken))",
                  border: "1px solid var(--border-subtle)",
                  color: "var(--text-primary)",
                  fontWeight: 700,
                }}
              >
                <span style={{ color: "var(--accent-2)" }}>GPU</span>{" "}
                {latestGpu > 0 && !gpuSleeping ? `${Math.round(latestGpu)}°C` : "Sleeping"}
                {peakGpu > 0 && !gpuSleeping && (
                  <span style={{ color: "var(--text-muted)", fontWeight: 500 }}> · Peak {peakGpu}°C</span>
                )}
              </span>
              {hoverSample && (
                <span style={{ color: "var(--accent)", fontWeight: 700 }}>
                  -{hoverSecAgo}s: CPU {Math.round(hoverSample.cpu_c)}°C
                  {hoverSample.gpu_c > 0 ? ` · GPU ${Math.round(hoverSample.gpu_c)}°C` : ""}
                </span>
              )}
            </div>
          ) : (
            <div style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 11 }}>
              <span
                style={{
                  padding: "2px 8px",
                  borderRadius: 999,
                  background: "color-mix(in srgb, var(--accent) 16%, var(--bg-sunken))",
                  border: "1px solid var(--border-subtle)",
                  color: "var(--text-primary)",
                  fontWeight: 700,
                }}
              >
                Now: {liveFps ?? 0} FPS · Avg {fpsAvg} · Peak {fpsPeak}
              </span>
            </div>
          )}
        </div>

        {/* Interactive Visualizer Style Switcher */}
        <div
          style={{
            display: "inline-flex",
            gap: 3,
            padding: 2,
            borderRadius: 999,
            background: "var(--bg-sunken)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          {(
            [
              { id: "wave", label: "Glow Wave" },
              { id: "bars", label: "Spectrum" },
              { id: "fps", label: "FPS Pace" },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setViz(m.id);
                setHoverIdx(null);
              }}
              style={{
                padding: "3px 9px",
                borderRadius: 999,
                border: "none",
                cursor: "pointer",
                fontSize: 10.5,
                fontWeight: 700,
                background: viz === m.id ? "color-mix(in srgb, var(--accent) 26%, var(--bg-card))" : "transparent",
                color: viz === m.id ? "var(--text-primary)" : "var(--text-muted)",
                transition: "all 0.14s ease",
              }}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <div ref={plotWrapRef} style={{ flex: 1, minHeight: 108, width: "100%", position: "relative" }}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        style={{ width: "100%", height: "100%", minHeight: 108, display: "block", cursor: viz === "wave" ? "crosshair" : "default" }}
        onMouseMove={(e) => {
          if (viz !== "wave") return;
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * W;
          const frac = Math.max(0, Math.min(1, (relX - padL) / plotW));
          setHoverIdx(Math.round(frac * (data.length - 1)));
        }}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id="cpuHistFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.42" />
            <stop offset="75%" stopColor="var(--accent)" stopOpacity="0.09" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id="gpuHistFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent-2)" stopOpacity="0.34" />
            <stop offset="100%" stopColor="var(--accent-2)" stopOpacity="0.02" />
          </linearGradient>
          <filter id="neonStrokeGlow" x="-10%" y="-30%" width="120%" height="160%">
            <feGaussianBlur stdDeviation="2.4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Subtle vertical radar gridlines */}
        {[0.2, 0.4, 0.6, 0.8].map((f) => (
          <line
            key={f}
            x1={padL + plotW * f}
            x2={padL + plotW * f}
            y1={padT}
            y2={padT + plotH}
            stroke="var(--border-subtle)"
            strokeOpacity="0.28"
            strokeDasharray="2 6"
          />
        ))}

        {/* Horizontal Y-axis scale */}
        {viz !== "fps"
          ? [yMin, yMid, yMax].map((t) => (
              <g key={t}>
                <line
                  x1={padL}
                  x2={W - padR}
                  y1={toY(t)}
                  y2={toY(t)}
                  stroke="var(--border-subtle)"
                  strokeOpacity="0.55"
                  strokeDasharray="3 5"
                />
                <text x={padL - 7} y={toY(t) + 3.5} textAnchor="end" fontSize="9.5" fill="var(--text-muted)">
                  {t}°C
                </text>
              </g>
            ))
          : [0, Math.round(fpsMax / 2), fpsMax].map((f) => (
              <g key={f}>
                <line
                  x1={padL}
                  x2={W - padR}
                  y1={toFpsY(f)}
                  y2={toFpsY(f)}
                  stroke="var(--border-subtle)"
                  strokeOpacity="0.55"
                  strokeDasharray="3 5"
                />
                <text x={padL - 7} y={toFpsY(f) + 3.5} textAnchor="end" fontSize="9.5" fill="var(--text-muted)">
                  {f}
                </text>
              </g>
            ))}

        {/* MODE 1: AUTO-SCALED GLOWING BEZIER WAVE */}
        {viz === "wave" && (
          <>
            <path d={cpuArea} fill="url(#cpuHistFill)" />
            {hasGpuData && <path d={gpuArea} fill="url(#gpuHistFill)" />}
            <path
              d={cpuLine}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="2.5"
              strokeLinejoin="round"
              filter="url(#neonStrokeGlow)"
            />
            {hasGpuData && (
              <path
                d={gpuLine}
                fill="none"
                stroke="var(--accent-2)"
                strokeWidth="2.1"
                strokeLinejoin="round"
                filter="url(#neonStrokeGlow)"
              />
            )}

            {/* Animated luminous energy flow pulse riding along the thermal wave */}
            <path
              d={cpuLine}
              fill="none"
              stroke="#FFFFFF"
              strokeOpacity="0.48"
              strokeWidth="1.5"
              strokeDasharray="18 220"
              className="telemetry-wave-sweep"
            />

            {/* Leading live radar ping beacon dots */}
            {cpuPts.length > 0 && (
              <g>
                <circle
                  cx={cpuPts[cpuPts.length - 1].x}
                  cy={cpuPts[cpuPts.length - 1].y}
                  r="6"
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="1.5"
                  className="telemetry-live-ping"
                  style={{
                    transformOrigin: `${cpuPts[cpuPts.length - 1].x}px ${cpuPts[cpuPts.length - 1].y}px`,
                  }}
                />
                <circle
                  cx={cpuPts[cpuPts.length - 1].x}
                  cy={cpuPts[cpuPts.length - 1].y}
                  r="7.5"
                  fill="var(--accent)"
                  fillOpacity="0.24"
                />
                <circle
                  cx={cpuPts[cpuPts.length - 1].x}
                  cy={cpuPts[cpuPts.length - 1].y}
                  r="3.8"
                  fill="#FFFFFF"
                  stroke="var(--accent)"
                  strokeWidth="2"
                />
              </g>
            )}
            {hasGpuData && gpuPts.length > 0 && (
              <g>
                <circle
                  cx={gpuPts[gpuPts.length - 1].x}
                  cy={gpuPts[gpuPts.length - 1].y}
                  r="6"
                  fill="none"
                  stroke="var(--accent-2)"
                  strokeWidth="1.4"
                  className="telemetry-live-ping"
                  style={{
                    transformOrigin: `${gpuPts[gpuPts.length - 1].x}px ${gpuPts[gpuPts.length - 1].y}px`,
                  }}
                />
                <circle
                  cx={gpuPts[gpuPts.length - 1].x}
                  cy={gpuPts[gpuPts.length - 1].y}
                  r="3.4"
                  fill="#FFFFFF"
                  stroke="var(--accent-2)"
                  strokeWidth="1.8"
                />
              </g>
            )}

            {/* Hover crosshair */}
            {hoverIdx !== null && cpuPts[hoverIdx] && (
              <g>
                <line
                  x1={cpuPts[hoverIdx].x}
                  x2={cpuPts[hoverIdx].x}
                  y1={padT}
                  y2={padT + plotH}
                  stroke="var(--accent)"
                  strokeWidth="1.2"
                  strokeDasharray="3 3"
                  strokeOpacity="0.8"
                />
                <circle cx={cpuPts[hoverIdx].x} cy={cpuPts[hoverIdx].y} r="4.5" fill="var(--text-primary)" stroke="var(--accent)" strokeWidth="2" />
                {hasGpuData && gpuPts[hoverIdx] && (
                  <circle cx={gpuPts[hoverIdx].x} cy={gpuPts[hoverIdx].y} r="4" fill="var(--text-primary)" stroke="var(--accent-2)" strokeWidth="2" />
                )}
              </g>
            )}
          </>
        )}

        {/* MODE 2: FUTURISTIC SPECTRUM EQUALIZER BARS */}
        {viz === "bars" &&
          barData.map((s, i) => {
            const bx = padL + i * barW + 2;
            const bw = Math.max(4, barW - 5);
            const cpuH = Math.max(4, padT + plotH - toY(s.cpu_c > 0 ? s.cpu_c : yMin));
            const gpuH = hasGpuData && s.gpu_c > 0 ? Math.max(3, padT + plotH - toY(s.gpu_c)) : 0;
            const isRecent = i >= barData.length - 3;
            return (
              <g key={i}>
                <rect
                  x={bx}
                  y={padT + plotH - cpuH}
                  width={hasGpuData ? bw * 0.56 : bw}
                  height={cpuH}
                  rx={3}
                  fill="var(--accent)"
                  fillOpacity={isRecent ? 0.92 : 0.42 + (i / barData.length) * 0.4}
                />
                {hasGpuData && gpuH > 0 && (
                  <rect
                    x={bx + bw * 0.6}
                    y={padT + plotH - gpuH}
                    width={bw * 0.4}
                    height={gpuH}
                    rx={3}
                    fill="var(--accent-2)"
                    fillOpacity={isRecent ? 0.9 : 0.4 + (i / barData.length) * 0.35}
                  />
                )}
              </g>
            );
          })}

        {/* MODE 3: LIVE FPS FRAME PACE BARS */}
        {viz === "fps" &&
          fpsSeries.map((val, i) => {
            const fw = plotW / Math.max(1, fpsSeries.length);
            const bx = padL + i * fw + 3;
            const bw = Math.max(6, fw - 6);
            const bh = Math.max(3, padT + plotH - toFpsY(val));
            return (
              <rect
                key={i}
                x={bx}
                y={padT + plotH - bh}
                width={bw}
                height={bh}
                rx={4}
                fill={val >= 100 ? "var(--accent)" : val >= 55 ? "var(--accent-2)" : "var(--text-muted)"}
                fillOpacity={0.38 + (i / fpsSeries.length) * 0.56}
              />
            );
          })}
      </svg>
      </div>
    </div>
  );
}
