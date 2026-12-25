import { useEffect, useId, useRef, useState } from "react";
import sorceressArt from "../assets/crests/arcane-sorceress.jpg";
import type { MageMood } from "./SpellbookMage";

interface ArcaneSorceressMageProps {
  mood?: MageMood;
  size?: number | string;
  interactive?: boolean;
  loadPct?: number;
  fanRpm?: number;
  soundEnabled?: boolean;
  onBattery?: boolean;
  onCast?: () => void;
}

function playEnchantedChime() {
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    [587.33, 880, 1174.66, 1567.98].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t0 = now + i * 0.05;
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.042 - i * 0.007, t0 + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.62);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.66);
    });
    window.setTimeout(() => void ctx.close().catch(() => {}), 850);
  } catch {
    // ignore audio block
  }
}

/**
 * Exclusive Arcane Sorceress — Painterly Semi-Realistic Enchantress Portrait
 * Layered inside living animated arcane vines, orbiting rune circle, 3D cursor parallax tilt,
 * click-to-cast golden-emerald spell burst + harp chime, and load/mode-reactive aura.
 */
export function ArcaneSorceressMage({
  mood = "idle",
  size = "100%",
  interactive = true,
  loadPct = 25,
  fanRpm = 2000,
  soundEnabled = false,
  onBattery = false,
  onCast,
}: ArcaneSorceressMageProps) {
  const [casting, setCasting] = useState(false);
  const [castTick, setCastTick] = useState(0);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, near: false });
  const rootRef = useRef<HTMLDivElement | null>(null);
  const uid = `sorc-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const isOverdrive = mood === "overdrive";
  const clampedLoad = Math.max(0, Math.min(100, loadPct));
  const rpmNorm = Math.max(0, Math.min(1, (fanRpm - 1800) / 4000));
  const isSerene = (onBattery || (mood === "idle" && clampedLoad < 22)) && !casting && !isOverdrive;
  const orbitSec = Math.max(1.8, 5.2 - (clampedLoad / 100) * 2.1 - rpmNorm * 1.1).toFixed(2);
  const isCompact = typeof size === "number" && size < 110;

  useEffect(() => {
    if (!interactive || isCompact) return;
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
  }, [interactive, isCompact]);

  const handleCast = () => {
    if (!interactive) return;
    setCasting(true);
    setCastTick((n) => n + 1);
    if (soundEnabled) playEnchantedChime();
    onCast?.();
    window.setTimeout(() => setCasting(false), 920);
  };

  return (
    <div
      ref={rootRef}
      className={`mythic-art-medallion ${casting ? "sorc-casting" : ""} ${isSerene ? "sorc-serene" : ""}`}
      style={{
        width: size,
        height: size,
        position: "relative",
        display: "grid",
        placeItems: "center",
        cursor: interactive ? "pointer" : "default",
        userSelect: "none",
        perspective: "650px",
        ["--sorc-orbit-dur" as string]: `${orbitSec}s`,
      }}
      onClick={handleCast}
      role={interactive ? "button" : undefined}
      aria-label="Arcane Sorceress — click to cast"
    >
      {/* 1. PAINTERLY SEMI-REALISTIC ARCANE SORCERESS MEDALLION */}
      <div
        className="mythic-art-disc"
        style={{
          width: isCompact ? "92%" : "82%",
          height: isCompact ? "92%" : "82%",
          borderRadius: "50%",
          overflow: "hidden",
          position: "relative",
          zIndex: 1,
          transform: casting
            ? "scale(1.06)"
            : tilt.near
              ? `rotateX(${tilt.rx.toFixed(1)}deg) rotateY(${tilt.ry.toFixed(1)}deg) scale(1.03)`
              : undefined,
          transition: "transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), filter 0.3s ease",
          boxShadow: casting
            ? "0 0 42px rgba(52, 211, 153, 0.65), 0 0 28px rgba(200, 164, 255, 0.55)"
            : isOverdrive
              ? "0 0 34px rgba(244, 114, 182, 0.52), 0 0 18px rgba(250, 204, 21, 0.32)"
              : "0 0 24px rgba(200, 164, 255, 0.35), 0 0 14px rgba(52, 211, 153, 0.22)",
          filter: casting ? "brightness(1.16) saturate(1.18)" : isOverdrive ? "brightness(1.08) saturate(1.12)" : "brightness(1.02)",
          WebkitMaskImage: "radial-gradient(circle, #000 60%, rgba(0,0,0,0.88) 74%, transparent 98%)",
          maskImage: "radial-gradient(circle, #000 60%, rgba(0,0,0,0.88) 74%, transparent 98%)",
        }}
      >
        <img
          src={sorceressArt}
          alt="Arcane Sorceress"
          draggable={false}
          className="mythic-art-breathe"
          style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "center 24%", display: "block" }}
        />
      </div>

      {/* 2. LIVE ANIMATED RUNE CIRCLE, CURLING VINE BUDS & CLICK SPELLCAST BURST */}
      <svg
        viewBox="0 0 280 280"
        width="100%"
        height="100%"
        style={{ position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none", zIndex: 2 }}
        aria-hidden="true"
      >
        <defs>
          <filter id={`${uid}-glow`} x="-35%" y="-35%" width="170%" height="170%">
            <feGaussianBlur stdDeviation="3" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {castTick > 0 && (
          <g key={castTick} className="wyrm-roar-ring" style={{ transformOrigin: "140px 140px" }}>
            <circle cx="140" cy="140" r="112" fill="none" stroke="#34D399" strokeWidth="2.6" />
            <polygon points="140,22 242,198 38,198" fill="none" stroke="#FACC15" strokeWidth="1.8" />
            <polygon points="140,258 38,82 242,82" fill="none" stroke="#C8A4FF" strokeWidth="1.8" />
          </g>
        )}

        {!isCompact && (
          <>
            <g className="sorc-cast-circle" style={{ transformOrigin: "140px 140px" }}>
              <circle
                cx="140"
                cy="140"
                r="124"
                fill="none"
                stroke={isOverdrive ? "#F472B6" : "#C8A4FF"}
                strokeOpacity="0.62"
                strokeWidth="1.4"
                strokeDasharray="24 10 4 10"
              />
              <circle
                cx="140"
                cy="140"
                r="116"
                fill="none"
                stroke={isOverdrive ? "#FACC15" : "#34D399"}
                strokeOpacity="0.48"
                strokeWidth="1.2"
                strokeDasharray="48 22"
              />
            </g>
            {/* Floating blinking arcane glyphs near shoulders */}
            <g className="mage-shoulder-glyph-l" fill={isOverdrive ? "#FACC15" : "#34D399"} filter={`url(#${uid}-glow)`}>
              <polygon points="24,118 28,126 24,134 20,126" />
              <circle cx="16" cy="150" r="2.6" fill="#C8A4FF" />
            </g>
            <g className="mage-shoulder-glyph-r" fill="#F472B6" filter={`url(#${uid}-glow)`}>
              <polygon points="256,114 260,122 256,130 252,122" />
              <circle cx="264" cy="148" r="2.6" fill="#34D399" />
            </g>
          </>
        )}
      </svg>
    </div>
  );
}
