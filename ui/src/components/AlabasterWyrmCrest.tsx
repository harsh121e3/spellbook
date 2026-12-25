import { useEffect, useId, useRef, useState } from "react";
import wyrmArt from "../assets/crests/alabaster-wyrm.jpg";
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
 * Alabaster Wyrm — Realistic Painterly White Fantasy Dragon Crest
 * Layered inside a live animated antique-gold Sovereign Rune Ring, load/RPM-reactive frost-spark
 * halo, 3D cursor-tracking parallax tilt, breathing glacial aura, and click frost-nova shockwave.
 */
export function AlabasterWyrmCrest({
  mode,
  loadPct = 30,
  fanRpm = 2000,
  size = 248,
  compact = false,
  onClick,
}: AlabasterWyrmCrestProps) {
  const [roarTick, setRoarTick] = useState(0);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, near: false });
  const rootRef = useRef<HTMLDivElement | null>(null);
  const uid = `wyrm-${compact ? "m" : "h"}-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const clampedLoad = Math.max(0, Math.min(100, loadPct));
  const rpmFactor = Math.max(0, Math.min(1, (fanRpm - 1600) / 4200));
  const isApex = mode === "turbo" || (mode === "custom" && clampedLoad >= 68);
  const isSoaring = !isApex && (mode === "balanced" || mode === "custom");
  const modeClass = isApex ? "wyrm-mode-apex" : isSoaring ? "wyrm-mode-soaring" : "wyrm-mode-dormant";

  const pulseSec = isApex
    ? Math.max(0.85, 1.65 - clampedLoad * 0.0055 - rpmFactor * 0.25).toFixed(2)
    : isSoaring
      ? Math.max(1.9, 2.9 - clampedLoad * 0.006).toFixed(2)
      : "4.60";
  const ringSec = isApex
    ? Math.max(5.5, 11 - rpmFactor * 5.2).toFixed(2)
    : isSoaring
      ? "18.0"
      : "34.0";

  useEffect(() => {
    if (compact) return;
    let raf = 0;
    let rx = 0;
    let ry = 0;
    let near = false;
    const onMove = (e: MouseEvent) => {
      const el = rootRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const dx = e.clientX - (rect.left + rect.width * 0.5);
      const dy = e.clientY - (rect.top + rect.height * 0.5);
      const dist = Math.hypot(dx, dy);
      near = dist < 280;
      const k = near ? 1 - dist / 280 : 0;
      ry = Math.max(-8, Math.min(8, (dx / 180) * 8 * k));
      rx = Math.max(-7, Math.min(7, -(dy / 180) * 7 * k));
      if (!raf) {
        raf = window.requestAnimationFrame(() => {
          raf = 0;
          setTilt({ rx, ry, near });
        });
      }
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => {
      window.removeEventListener("mousemove", onMove);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [compact]);

  return (
    <div
      ref={rootRef}
      className={`wyrm-crest-root mythic-art-medallion ${modeClass} ${roarTick > 0 ? "wyrm-roar-active" : ""}`}
      style={{
        width: size,
        height: size,
        position: "relative",
        display: "grid",
        placeItems: "center",
        cursor: onClick ? "pointer" : "default",
        perspective: "650px",
        ["--wyrm-pulse-dur" as string]: `${pulseSec}s`,
        ["--wyrm-ring-dur" as string]: `${ringSec}s`,
      }}
      onClick={() => {
        setRoarTick((n) => n + 1);
        onClick?.();
      }}
    >
      {/* 1. REALISTIC PAINTERLY WHITE DRAGON ARTWORK WITH FEATHERED MEDALLION MASK */}
      <div
        className="mythic-art-disc"
        style={{
          width: compact ? "92%" : "82%",
          height: compact ? "92%" : "82%",
          borderRadius: "50%",
          overflow: "hidden",
          position: "relative",
          zIndex: 1,
          transform: tilt.near ? `rotateX(${tilt.rx.toFixed(1)}deg) rotateY(${tilt.ry.toFixed(1)}deg) scale(1.03)` : undefined,
          transition: "transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), filter 0.3s ease",
          boxShadow: isApex
            ? "0 0 38px rgba(122, 215, 240, 0.56), inset 0 0 26px rgba(10, 16, 24, 0.65)"
            : isSoaring
              ? "0 0 24px rgba(122, 215, 240, 0.34), inset 0 0 24px rgba(10, 16, 24, 0.65)"
              : "0 0 16px rgba(232, 244, 255, 0.2), inset 0 0 22px rgba(10, 16, 24, 0.68)",
          filter: isApex ? "brightness(1.12) contrast(1.06) saturate(1.15)" : "brightness(1.02) contrast(1.04)",
          WebkitMaskImage: "radial-gradient(circle, #000 58%, rgba(0,0,0,0.88) 72%, transparent 98%)",
          maskImage: "radial-gradient(circle, #000 58%, rgba(0,0,0,0.88) 72%, transparent 98%)",
        }}
      >
        <img
          src={wyrmArt}
          alt="Alabaster Wyrm White Fantasy Dragon"
          draggable={false}
          className="mythic-art-breathe"
          style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "center 44%", display: "block" }}
        />
      </div>

      {/* 2. LIVE ANIMATED SOVEREIGN GOLD RUNE RING, FROST SPARKS & CLICK NOVA OVERLAY */}
      <svg
        viewBox="0 0 280 280"
        width="100%"
        height="100%"
        style={{ position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none", zIndex: 2 }}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`${uid}-gold`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FAF0B8" />
            <stop offset="50%" stopColor="var(--wyrm-gold, #D4AF37)" />
            <stop offset="100%" stopColor="#8A6719" />
          </linearGradient>
          <filter id={`${uid}-glow`} x="-35%" y="-35%" width="170%" height="170%">
            <feGaussianBlur stdDeviation={isApex ? "3.8" : "2.2"} result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {roarTick > 0 && (
          <g key={roarTick} className="wyrm-roar-ring" style={{ transformOrigin: "140px 140px" }}>
            <polygon points="140,14 242,140 140,266 38,140" fill="none" stroke="var(--accent-2)" strokeWidth="2.6" />
            <circle cx="140" cy="140" r="114" fill="none" stroke="#FFFFFF" strokeWidth="2" />
          </g>
        )}

        {!compact && (
          <g className="wyrm-outer-ring" style={{ transformOrigin: "140px 140px" }}>
            <circle
              cx="140"
              cy="140"
              r="128"
              fill="none"
              stroke={`url(#${uid}-gold)`}
              strokeOpacity="0.72"
              strokeWidth="1.5"
              strokeDasharray="40 10 6 10"
            />
            <circle
              cx="140"
              cy="140"
              r="118"
              fill="none"
              stroke="var(--accent-2)"
              strokeOpacity={isApex ? "0.86" : "0.45"}
              strokeWidth={isApex ? "2" : "1.2"}
              strokeDasharray="76 22"
            />
            {[0, 45, 90, 135, 180, 225, 270, 315].map((deg, idx) => (
              <polygon
                key={deg}
                points={idx % 2 === 0 ? "140,2 144,15 140,21 136,15" : "140,10 142.5,18 140,21 137.5,18"}
                fill={idx % 2 === 0 ? `url(#${uid}-gold)` : "#E8F4FF"}
                fillOpacity={idx % 2 === 0 ? "0.95" : "0.7"}
                transform={`rotate(${deg} 140 140)`}
              />
            ))}
          </g>
        )}

        {(isApex || isSoaring) && !compact && (
          <g className="wyrm-spark-orbit" style={{ transformOrigin: "140px 140px" }}>
            {Array.from({ length: isApex ? 12 : 6 }, (_, i) => {
              const ang = (i / (isApex ? 12 : 6)) * Math.PI * 2;
              const rad = isApex ? 112 + (i % 2) * 10 : 114;
              const cx = 140 + Math.cos(ang) * rad;
              const cy = 140 + Math.sin(ang) * rad;
              const r = isApex ? (i % 2 === 0 ? 4.2 : 2.6) : 2.4;
              return (
                <polygon
                  key={i}
                  points={`${cx},${cy - r * 1.8} ${cx + r * 0.7},${cy} ${cx},${cy + r * 1.8} ${cx - r * 0.7},${cy}`}
                  fill={i % 3 === 0 ? "#FFFFFF" : i % 3 === 1 ? "var(--accent-2)" : "var(--wyrm-gold, #D4AF37)"}
                  fillOpacity={isApex ? 0.96 : 0.65}
                  filter={`url(#${uid}-glow)`}
                />
              );
            })}
          </g>
        )}
      </svg>
    </div>
  );
}
