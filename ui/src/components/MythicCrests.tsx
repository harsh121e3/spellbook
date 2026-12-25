import { useEffect, useId, useRef, useState } from "react";
import abyssArt from "../assets/crests/abyssal-deep.jpg";
import vampireArt from "../assets/crests/crimson-nocturne.jpg";
import roninArt from "../assets/crests/neon-ronin.jpg";
import type { PerformanceMode } from "../types";

export interface MythicCrestProps {
  mode: PerformanceMode;
  loadPct?: number;
  fanRpm?: number;
  size?: number;
  compact?: boolean;
  onClick?: () => void;
}

function useMedallionTilt(disabled: boolean) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, near: false });
  useEffect(() => {
    if (disabled) return;
    let raf = 0;
    let rx = 0;
    let ry = 0;
    let near = false;
    const onMove = (e: MouseEvent) => {
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const dx = e.clientX - (rect.left + rect.width * 0.5);
      const dy = e.clientY - (rect.top + rect.height * 0.5);
      const dist = Math.hypot(dx, dy);
      near = dist < 275;
      const k = near ? 1 - dist / 275 : 0;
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
  }, [disabled]);
  return { ref, tilt };
}

/**
 * ABYSSAL DEEP — Realistic Painterly Leviathan & Bioluminescent Ocean Trident Medallion
 */
export function AbyssalDeepCrest({
  mode,
  loadPct = 30,
  fanRpm = 2000,
  size = 244,
  compact = false,
  onClick,
}: MythicCrestProps) {
  const [surge, setSurge] = useState(0);
  const { ref, tilt } = useMedallionTilt(compact);
  const isMaelstrom = mode === "turbo" || loadPct >= 70;
  const spinSec = isMaelstrom ? Math.max(4.5, 10 - (fanRpm / 6000) * 4).toFixed(1) : mode === "balanced" ? "15" : "28";

  return (
    <div
      ref={ref}
      className="mythic-crest-root mythic-art-medallion"
      style={{ width: size, height: size, position: "relative", display: "grid", placeItems: "center", cursor: onClick ? "pointer" : "default", perspective: "650px" }}
      onClick={() => {
        setSurge((n) => n + 1);
        onClick?.();
      }}
    >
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
          transition: "transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)",
          boxShadow: isMaelstrom
            ? "0 0 38px rgba(56, 232, 255, 0.54), 0 0 18px rgba(45, 212, 191, 0.34)"
            : "0 0 24px rgba(56, 232, 255, 0.30)",
          WebkitMaskImage: "radial-gradient(circle, #000 58%, rgba(0,0,0,0.88) 72%, transparent 98%)",
          maskImage: "radial-gradient(circle, #000 58%, rgba(0,0,0,0.88) 72%, transparent 98%)",
        }}
      >
        <img
          src={abyssArt}
          alt="Abyssal Deep Leviathan & Trident"
          draggable={false}
          className="mythic-art-breathe"
          style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "center 46%", display: "block" }}
        />
      </div>

      <svg viewBox="0 0 280 280" width="100%" height="100%" style={{ position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none", zIndex: 2 }} aria-hidden="true">
        {surge > 0 && (
          <circle key={surge} cx="140" cy="140" r="112" fill="none" stroke="#38E8FF" strokeWidth="2.8" className="wyrm-roar-ring" style={{ transformOrigin: "140px 140px" }} />
        )}
        {!compact && (
          <g style={{ transformOrigin: "140px 140px", animation: `spinSlow ${spinSec}s linear infinite` }}>
            <circle cx="140" cy="140" r="126" fill="none" stroke="#38E8FF" strokeOpacity="0.62" strokeWidth="1.5" strokeDasharray="54 16 10 16" />
            <circle cx="140" cy="140" r="116" fill="none" stroke="#2DD4BF" strokeOpacity="0.46" strokeWidth="1.3" strokeDasharray="28 24" />
            <circle cx="140" cy="14" r="3.8" fill="#38E8FF" />
            <circle cx="140" cy="266" r="3.4" fill="#2DD4BF" />
          </g>
        )}
      </svg>
    </div>
  );
}

/**
 * CRIMSON NOCTURNE — Realistic Painterly Gothic Vampire Sovereign & Blood-Moon Medallion
 */
export function CrimsonNocturneCrest({
  mode,
  loadPct = 30,
  fanRpm = 2000,
  size = 248,
  compact = false,
  onClick,
}: MythicCrestProps) {
  const [mist, setMist] = useState(0);
  const { ref, tilt } = useMedallionTilt(compact);
  const uid = `vamp-${compact ? "m" : "h"}-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const isBloodlust = mode === "turbo" || loadPct >= 70;
  const pulseSec = isBloodlust ? Math.max(0.85, 1.6 - (fanRpm / 6000) * 0.5).toFixed(2) : mode === "balanced" ? "2.6" : "4.4";

  return (
    <div
      ref={ref}
      className="mythic-crest-root mythic-art-medallion"
      style={{
        width: size,
        height: size,
        position: "relative",
        display: "grid",
        placeItems: "center",
        cursor: onClick ? "pointer" : "default",
        perspective: "650px",
        ["--wyrm-pulse-dur" as string]: `${pulseSec}s`,
      }}
      onClick={() => {
        setMist((n) => n + 1);
        onClick?.();
      }}
    >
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
          transition: "transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)",
          boxShadow: isBloodlust
            ? "0 0 42px rgba(244, 63, 94, 0.62), 0 0 18px rgba(234, 179, 8, 0.3)"
            : "0 0 26px rgba(244, 63, 94, 0.36)",
          WebkitMaskImage: "radial-gradient(circle, #000 58%, rgba(0,0,0,0.88) 72%, transparent 98%)",
          maskImage: "radial-gradient(circle, #000 58%, rgba(0,0,0,0.88) 72%, transparent 98%)",
        }}
      >
        <img
          src={vampireArt}
          alt="Crimson Nocturne Vampire Sovereign"
          draggable={false}
          className="mythic-art-breathe"
          style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "center 34%", display: "block" }}
        />
      </div>

      <svg viewBox="0 0 280 280" width="100%" height="100%" style={{ position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none", zIndex: 2 }} aria-hidden="true">
        <defs>
          <linearGradient id={`${uid}-gold`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FDE68A" />
            <stop offset="55%" stopColor="#EAB308" />
            <stop offset="100%" stopColor="#78350F" />
          </linearGradient>
        </defs>
        {mist > 0 && (
          <g key={mist} className="wyrm-roar-ring" style={{ transformOrigin: "140px 140px" }}>
            <circle cx="140" cy="140" r="112" fill="none" stroke="#F43F5E" strokeWidth="2.8" />
            <polygon points="140,20 240,140 140,260 40,140" fill="none" stroke="#EAB308" strokeWidth="1.8" />
          </g>
        )}
        {!compact && (
          <g style={{ transformOrigin: "140px 140px", animation: "spinSlow 34s linear infinite" }}>
            <circle cx="140" cy="140" r="127" fill="none" stroke={`url(#${uid}-gold)`} strokeOpacity="0.65" strokeWidth="1.4" strokeDasharray="30 10 5 10" />
            <circle cx="140" cy="140" r="117" fill="none" stroke="#F43F5E" strokeOpacity={isBloodlust ? "0.85" : "0.52"} strokeWidth={isBloodlust ? "2" : "1.3"} strokeDasharray="16 14" />
            {[0, 90, 180, 270].map((deg) => (
              <polygon key={deg} points="140,4 144,16 140,22 136,16" fill="#F43F5E" transform={`rotate(${deg} 140 140)`} />
            ))}
          </g>
        )}
      </svg>
    </div>
  );
}

/**
 * NEON RONIN — Realistic Painterly Cyberpunk Samurai & Twin Plasma Katanas Medallion
 */
export function NeonRoninCrest({
  mode,
  loadPct = 30,
  fanRpm = 2000,
  size = 240,
  compact = false,
  onClick,
}: MythicCrestProps) {
  const [pulse, setPulse] = useState(0);
  const { ref, tilt } = useMedallionTilt(compact);
  const isHyper = mode === "turbo" || loadPct >= 68;
  const ringDur = isHyper ? Math.max(4.5, 9.5 - (fanRpm / 6000) * 4).toFixed(1) : "14";

  return (
    <div
      ref={ref}
      className="mythic-crest-root mythic-art-medallion"
      style={{ width: size, height: size, position: "relative", display: "grid", placeItems: "center", cursor: onClick ? "pointer" : "default", perspective: "650px" }}
      onClick={() => {
        setPulse((n) => n + 1);
        onClick?.();
      }}
    >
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
          transition: "transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)",
          boxShadow: isHyper
            ? "0 0 38px rgba(0, 240, 255, 0.54), 0 0 22px rgba(255, 42, 133, 0.42)"
            : "0 0 24px rgba(0, 240, 255, 0.32), 0 0 14px rgba(255, 42, 133, 0.22)",
          WebkitMaskImage: "radial-gradient(circle, #000 58%, rgba(0,0,0,0.88) 72%, transparent 98%)",
          maskImage: "radial-gradient(circle, #000 58%, rgba(0,0,0,0.88) 72%, transparent 98%)",
        }}
      >
        <img
          src={roninArt}
          alt="Neon Ronin Cyber Samurai"
          draggable={false}
          className="mythic-art-breathe"
          style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "center 38%", display: "block" }}
        />
      </div>

      <svg viewBox="0 0 280 280" width="100%" height="100%" style={{ position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none", zIndex: 2 }} aria-hidden="true">
        {pulse > 0 && (
          <polygon
            key={pulse}
            points="140,14 246,76 246,204 140,266 34,204 34,76"
            fill="none"
            stroke="#00F0FF"
            strokeWidth="2.6"
            className="wyrm-roar-ring"
            style={{ transformOrigin: "140px 140px" }}
          />
        )}
        {!compact && (
          <g style={{ transformOrigin: "140px 140px", animation: `spinSlow ${ringDur}s linear infinite` }}>
            <circle cx="140" cy="140" r="126" fill="none" stroke="#00F0FF" strokeOpacity="0.62" strokeWidth="1.6" strokeDasharray="48 16 8 16" />
            <circle cx="140" cy="140" r="116" fill="none" stroke="#FF2A85" strokeOpacity="0.58" strokeWidth="1.4" strokeDasharray="24 30" />
          </g>
        )}
      </svg>
    </div>
  );
}
