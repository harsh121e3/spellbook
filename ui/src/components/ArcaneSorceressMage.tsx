import { useEffect, useId, useRef, useState } from "react";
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
 * Exclusive Arcane Waifu Sorceress — distinct mature anime-styled fantasy enchantress
 * (completely separate from the chibi SpellbookMage used by custom themes).
 * - Graceful feminine portrait proportions, off-shoulder velvet corset gown with gold trim & glowing mana brooch
 * - Long cascading silver-lavender hair, tilted crescent-buckle witch hat, alluring winged violet-emerald eyes
 * - Floating crescent-moon crystal staff, hover cursor eye-tracking & gentle lean, click spellcast burst & chime
 * - Adapts seamlessly to Arcane Dark, Arcane Light, Silent Meditation, Balanced, and Overdrive states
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
  const [eyeOffset, setEyeOffset] = useState({ x: 0, y: 0 });
  const [hoverLean, setHoverLean] = useState({ tilt: 0, tx: 0, ty: 0, near: false });
  const svgRef = useRef<SVGSVGElement | null>(null);
  const uid = `sorc-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const isOverdrive = mood === "overdrive";
  const clampedLoad = Math.max(0, Math.min(100, loadPct));
  const rpmNorm = Math.max(0, Math.min(1, (fanRpm - 1800) / 4000));
  const isSerene = (onBattery || (mood === "idle" && clampedLoad < 22)) && !casting && !isOverdrive;
  const orbitSec = Math.max(1.4, 4.6 - (clampedLoad / 100) * 1.9 - rpmNorm * 1.1).toFixed(2);

  useEffect(() => {
    if (!interactive) return;
    let raf = 0;
    let tx = 0;
    let ty = 0;
    let leanTilt = 0;
    let leanX = 0;
    let leanY = 0;
    let near = false;

    const onMove = (e: MouseEvent) => {
      const el = svgRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const dx = e.clientX - (rect.left + rect.width * 0.5);
      const dy = e.clientY - (rect.top + rect.height * 0.42);
      const dist = Math.hypot(dx, dy) || 1;
      const mag = Math.min(1, dist / 240);
      tx = (dx / dist) * 2.1 * mag;
      ty = (dy / dist) * 1.4 * mag;
      near = dist < 245;
      const prox = near ? 1 - dist / 245 : 0;
      leanTilt = Math.max(-4.5, Math.min(4.5, (dx / 180) * 4.2 * (0.4 + prox * 0.6)));
      leanX = Math.max(-5, Math.min(5, (dx / 220) * 4.5 * prox));
      leanY = Math.max(-3.5, Math.min(3.5, (dy / 220) * 3.2 * prox));
      if (!raf) {
        raf = window.requestAnimationFrame(() => {
          raf = 0;
          setEyeOffset({ x: tx, y: ty });
          setHoverLean({ tilt: leanTilt, tx: leanX, ty: leanY, near });
        });
      }
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => {
      window.removeEventListener("mousemove", onMove);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [interactive]);

  const handleCast = () => {
    if (!interactive) return;
    setCasting(true);
    if (soundEnabled) playEnchantedChime();
    onCast?.();
    window.setTimeout(() => setCasting(false), 920);
  };

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 260 270"
      className={`sorceress-svg ${casting ? "sorc-casting" : ""} ${isSerene ? "sorc-serene" : ""} ${isOverdrive || clampedLoad >= 60 ? "sorc-overdrive" : ""}`}
      style={{
        width: size,
        height: size,
        overflow: "visible",
        cursor: interactive ? "pointer" : "default",
        userSelect: "none",
        ["--sorc-orbit-dur" as string]: `${orbitSec}s`,
        transform: hoverLean.near
          ? `translate(${hoverLean.tx.toFixed(1)}px, ${hoverLean.ty.toFixed(1)}px) rotate(${hoverLean.tilt.toFixed(2)}deg)`
          : undefined,
        transition: "transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)",
      }}
      onClick={handleCast}
      role={interactive ? "button" : undefined}
      aria-label="Arcane Enchantress — click to cast"
    >
      <defs>
        <radialGradient id={`${uid}-aura`} cx="50%" cy="48%" r="50%">
          <stop offset="0%" stopColor={isOverdrive ? "#F472B6" : "var(--accent)"} stopOpacity={isOverdrive ? "0.46" : "0.28"} />
          <stop offset="55%" stopColor="#34D399" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#7C3AED" stopOpacity="0" />
        </radialGradient>

        <linearGradient id={`${uid}-hair`} x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#FDF8FF" />
          <stop offset="36%" stopColor="#E4D4FF" />
          <stop offset="72%" stopColor="#A67CE8" />
          <stop offset="100%" stopColor="#5B3698" />
        </linearGradient>

        <linearGradient id={`${uid}-hair-back`} x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#B892F2" />
          <stop offset="55%" stopColor="#6D41B0" />
          <stop offset="100%" stopColor="#311A5A" />
        </linearGradient>

        <linearGradient id={`${uid}-skin`} x1="0.3" y1="0" x2="0.7" y2="1">
          <stop offset="0%" stopColor="#FFF4EE" />
          <stop offset="65%" stopColor="#FCE1D5" />
          <stop offset="100%" stopColor="#F0C3B4" />
        </linearGradient>

        <linearGradient id={`${uid}-dress`} x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#3B1A6B" />
          <stop offset="48%" stopColor="#210D40" />
          <stop offset="100%" stopColor="#120624" />
        </linearGradient>

        <linearGradient id={`${uid}-hat`} x1="0.1" y1="0" x2="0.9" y2="1">
          <stop offset="0%" stopColor="#4A2180" />
          <stop offset="58%" stopColor="#220F42" />
          <stop offset="100%" stopColor="#120726" />
        </linearGradient>

        <linearGradient id={`${uid}-gold`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="50%" stopColor="#EAB308" />
          <stop offset="100%" stopColor="#92400E" />
        </linearGradient>

        <linearGradient id={`${uid}-iris`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#4C1D95" />
          <stop offset="46%" stopColor={isOverdrive ? "#F472B6" : "#A855F7"} />
          <stop offset="100%" stopColor={isOverdrive ? "#FACC15" : "#34D399"} />
        </linearGradient>

        <filter id={`${uid}-glow`} x="-35%" y="-35%" width="170%" height="170%">
          <feGaussianBlur stdDeviation="3.2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* 1. AMBIENT ENCHANTED BACKDROP HALO & RUNES */}
      <circle cx="130" cy="136" r="112" fill={`url(#${uid}-aura)`} />

      {/* Rotating Spellcast Rune Burst Circle */}
      <g
        className="sorc-cast-circle"
        style={{
          transformOrigin: "130px 136px",
          opacity: casting ? 0.95 : isOverdrive ? 0.45 : 0.2,
          transition: "opacity 0.25s ease",
        }}
      >
        <circle cx="130" cy="136" r="94" fill="none" stroke="var(--accent)" strokeWidth="1.2" strokeDasharray="18 8 4 8" />
        <polygon
          points="130,44 210,182 50,182"
          fill="none"
          stroke={isOverdrive ? "#FACC15" : "#34D399"}
          strokeWidth="1"
          strokeOpacity="0.65"
        />
        <polygon
          points="130,228 50,90 210,90"
          fill="none"
          stroke="var(--accent)"
          strokeWidth="1"
          strokeOpacity="0.5"
        />
      </g>

      {/* Floating Shoulder Rune Glyphs */}
      <g className="mage-shoulder-glyph-l" fill={isOverdrive ? "#FACC15" : "#34D399"} filter={`url(#${uid}-glow)`}>
        <polygon points="48,116 52,124 48,132 44,124" />
        <circle cx="38" cy="142" r="2.3" fill="var(--accent)" />
      </g>
      <g className="mage-shoulder-glyph-r" fill="#F472B6" filter={`url(#${uid}-glow)`}>
        <polygon points="212,112 216,120 212,128 208,120" />
        <circle cx="222" cy="138" r="2.2" fill="#34D399" />
      </g>

      {/* FLOATING ENCHANTRESS BODY */}
      <g className="sorc-float-group">
        {/* 2. CASCADING SILKY BACK HAIR (WAIST-LENGTH WAVY LOCKS) */}
        <g className="sorc-hair-sway" style={{ transformOrigin: "130px 92px" }}>
          <path
            d="M78,94 C60,126 52,174 64,228 C76,222 86,210 92,196 C94,218 102,236 116,246 L144,246 C158,236 166,218 168,196 C174,210 184,222 196,228 C208,174 200,126 182,94 Z"
            fill={`url(#${uid}-hair-back)`}
            stroke="#C8A4FF"
            strokeOpacity="0.32"
            strokeWidth="1"
          />
          {/* Flowing glowing mana silk ribbons behind shoulders */}
          <path
            d="M84,158 C56,174 42,202 52,230 C64,212 74,196 90,184"
            fill="none"
            stroke="#34D399"
            strokeOpacity="0.45"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M176,158 C204,174 218,202 208,230 C196,212 186,196 170,184"
            fill="none"
            stroke="#F472B6"
            strokeOpacity="0.45"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </g>

        {/* 3. GRACEFUL ANIME SHOULDERS, COLLARBONES & OFF-SHOULDER ENCHANTRESS GOWN */}
        {/* Neck & Upper Décolleté */}
        <path
          d="M121,128 L121,144 C104,148 92,158 88,174 L106,184 L154,184 L172,174 C168,158 156,148 139,144 L139,128 Z"
          fill={`url(#${uid}-skin)`}
        />
        {/* Soft collarbone shading */}
        <path
          d="M107,156 Q119,161 128,158 M153,156 Q141,161 132,158"
          fill="none"
          stroke="#DBA496"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        {/* Velvet Choker with Glowing Crescent Emerald Pendant */}
        <path d="M120,141 Q130,145 140,141 L140,145 Q130,149 120,145 Z" fill="#18082E" stroke={`url(#${uid}-gold)`} strokeWidth="0.7" />
        <polygon points="130,145 133.5,151 130,156 126.5,151" fill={isOverdrive ? "#FACC15" : "#34D399"} filter={`url(#${uid}-glow)`} />

        {/* Detached Off-Shoulder Gossamer Silk Sleeves */}
        <path
          d="M88,166 C74,176 68,198 76,220 C84,214 92,202 98,188 Z"
          fill={`url(#${uid}-dress)`}
          stroke={`url(#${uid}-gold)`}
          strokeWidth="1.1"
        />
        <path
          d="M172,166 C186,176 192,198 184,220 C176,214 168,202 162,188 Z"
          fill={`url(#${uid}-dress)`}
          stroke={`url(#${uid}-gold)`}
          strokeWidth="1.1"
        />

        {/* Fitted Off-Shoulder Sweetheart Corset Bodice & Flowing Skirt */}
        <path
          d="M95,168 C108,158 122,164 130,174 C138,164 152,158 165,168 C164,186 156,198 152,212 C164,224 176,242 182,258 L78,258 C84,242 96,224 108,212 C104,198 96,186 95,168 Z"
          fill={`url(#${uid}-dress)`}
          stroke={`url(#${uid}-gold)`}
          strokeWidth="1.3"
        />
        {/* Delicate gold sweetheart neckline trim & corset lacing */}
        <path
          d="M96,169 C108,160 122,165 130,175 C138,165 152,160 164,169"
          fill="none"
          stroke={`url(#${uid}-gold)`}
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M123,182 L137,190 M137,182 L123,190 M124,193 L136,201 M136,193 L124,201 M125,204 L135,212 M135,204 L125,212"
          stroke={`url(#${uid}-gold)`}
          strokeOpacity="0.82"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        {/* Glowing Heart-Center Mana Brooch */}
        <polygon
          points="130,170 135,177 130,185 125,177"
          fill={isOverdrive ? "#F472B6" : "#C8A4FF"}
          stroke={`url(#${uid}-gold)`}
          strokeWidth="1"
          filter={`url(#${uid}-glow)`}
        />
        {/* Gold waist sash & flowing mystical hip ribbon */}
        <path
          d="M108,212 Q130,220 152,212"
          fill="none"
          stroke={`url(#${uid}-gold)`}
          strokeWidth="2.4"
          strokeLinecap="round"
        />

        {/* 4. ALLURING ANIME WAIFU HEAD & FACE */}
        {/* Graceful Oval Anime Face with Soft Tapered Chin */}
        <path
          d="M96,92 C96,68 112,56 130,56 C148,56 164,68 164,92 C164,114 148,133 130,136 C112,133 96,114 96,92 Z"
          fill={`url(#${uid}-skin)`}
          stroke="#E4B5A7"
          strokeWidth="0.9"
        />

        {/* Soft Rosy Blush on Cheekbones */}
        <ellipse cx="107" cy="112" rx="7.5" ry="3.8" fill="#F472B6" fillOpacity="0.26" />
        <ellipse cx="153" cy="112" rx="7.5" ry="3.8" fill="#F472B6" fillOpacity="0.26" />

        {/* ALLURING WINGED ANIME EYES (LEFT & RIGHT WITH CURSOR TRACKING PUPILS) */}
        {/* Left Eye */}
        <g>
          <path d="M103,100 Q113,93 122,99 Q113,109 103,100 Z" fill="#FFFFFF" />
          <g style={{ transform: `translate(${eyeOffset.x.toFixed(1)}px, ${eyeOffset.y.toFixed(1)}px)` }}>
            <ellipse cx="113.5" cy="101" rx="5.2" ry="5.6" fill={`url(#${uid}-iris)`} />
            <ellipse cx="113.5" cy="101.5" rx="2.3" ry="2.8" fill="#1A0933" />
            <circle cx="111.4" cy="98.4" r="1.9" fill="#FFFFFF" />
            <circle cx="116" cy="103.5" r="0.9" fill="#E9D5FF" />
          </g>
          {/* Thick dramatic winged upper lash */}
          <path
            d="M100,98 C106,92 117,92 123,98"
            fill="none"
            stroke="#1C0A33"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <path d="M101,97 L97,94 M104,95 L101,91" stroke="#1C0A33" strokeWidth="1.4" strokeLinecap="round" />
          {/* Delicate lower lash accent */}
          <path d="M106,106 Q113,108.5 120,106" fill="none" stroke="#5B3480" strokeWidth="0.9" strokeLinecap="round" />
          {/* Arched confident eyebrow */}
          <path d="M102,89 Q112,84 122,88" fill="none" stroke="#6E4AA8" strokeWidth="1.6" strokeLinecap="round" />
        </g>

        {/* Right Eye */}
        <g>
          <path d="M138,99 Q147,93 157,100 Q147,109 138,99 Z" fill="#FFFFFF" />
          <g style={{ transform: `translate(${eyeOffset.x.toFixed(1)}px, ${eyeOffset.y.toFixed(1)}px)` }}>
            <ellipse cx="146.5" cy="101" rx="5.2" ry="5.6" fill={`url(#${uid}-iris)`} />
            <ellipse cx="146.5" cy="101.5" rx="2.3" ry="2.8" fill="#1A0933" />
            <circle cx="144.4" cy="98.4" r="1.9" fill="#FFFFFF" />
            <circle cx="149" cy="103.5" r="0.9" fill="#E9D5FF" />
          </g>
          <path
            d="M137,98 C143,92 154,92 160,98"
            fill="none"
            stroke="#1C0A33"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <path d="M159,97 L163,94 M156,95 L159,91" stroke="#1C0A33" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M140,106 Q147,108.5 154,106" fill="none" stroke="#5B3480" strokeWidth="0.9" strokeLinecap="round" />
          <path d="M138,88 Q148,84 158,89" fill="none" stroke="#6E4AA8" strokeWidth="1.6" strokeLinecap="round" />
        </g>

        {/* Delicate Anime Nose & Confident Glossy Smile */}
        <path d="M130,108 L129,113 L131.5,113.5" fill="none" stroke="#D79E8E" strokeWidth="1.1" strokeLinecap="round" />
        <path
          d={isOverdrive ? "M123,121 Q130,126 138,120" : "M124,121 Q130,125.5 137,120.5"}
          fill="none"
          stroke="#C94C7C"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path d="M126.5,123.5 Q130,125.2 134,123.3" fill="none" stroke="#F9A8D4" strokeWidth="1.1" strokeLinecap="round" />
        {/* Enchanting tiny beauty mark under left eye */}
        <circle cx="151" cy="110" r="0.9" fill="#5B2C6F" />

        {/* 5. SILKY SIDE-SWEPT ANIME BANGS & FRAMING LOCKS */}
        <path
          d="M84,96 C84,64 106,48 130,48 C154,48 176,64 176,96 C174,126 168,158 178,194 C168,182 162,160 162,134 C162,110 158,92 150,82 C146,92 140,98 134,94 C132,84 128,78 124,74 C120,86 112,96 102,94 C98,108 98,134 98,156 C96,174 90,186 82,194 C90,162 84,126 84,96 Z"
          fill={`url(#${uid}-hair)`}
          stroke="#E9D5FF"
          strokeOpacity="0.55"
          strokeWidth="0.9"
        />
        {/* Silky anime hair specular sheen halo */}
        <path
          d="M100,72 Q115,64 128,70 M136,70 Q150,64 162,73"
          fill="none"
          stroke="#FFFFFF"
          strokeOpacity="0.72"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        {/* Gold Crescent Hairpin */}
        <path
          d="M155,78 A6,6 0 1 0 163,86 A4.2,4.2 0 1 1 155,78 Z"
          fill={`url(#${uid}-gold)`}
          filter={`url(#${uid}-glow)`}
        />

        {/* 6. JAUNTY TILTED WIDE-BRIM ENCHANTRESS WITCH HAT WITH LIVING VINE & ROSE */}
        <g transform="rotate(-7 130 62)">
          {/* Wide Sweeping Hat Brim */}
          <ellipse cx="130" cy="64" rx="64" ry="15" fill={`url(#${uid}-hat)`} stroke={`url(#${uid}-gold)`} strokeWidth="1.5" />
          {/* Curved Pointed Witch Hat Cone */}
          <path
            d="M94,62 C100,32 118,14 148,4 C140,22 146,38 164,62 C148,69 112,69 94,62 Z"
            fill={`url(#${uid}-hat)`}
            stroke={`url(#${uid}-gold)`}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          {/* Silk Hat Band + Gold Crescent Buckle + Glowing Emerald Vine Rose */}
          <path d="M97,56 Q130,66 162,56" fill="none" stroke="#34D399" strokeWidth="4.2" strokeOpacity="0.82" />
          <path d="M97,56 Q130,66 162,56" fill="none" stroke={`url(#${uid}-gold)`} strokeWidth="1.2" />
          <circle cx="152" cy="57" r="4.5" fill="#F472B6" stroke={`url(#${uid}-gold)`} strokeWidth="1" />
          <path d="M144,58 Q138,52 134,58 Q140,62 144,58 Z" fill="#34D399" />
          {/* Hanging star charm on hat tip */}
          <circle cx="148" cy="11" r="2.2" fill="#FACC15" filter={`url(#${uid}-glow)`} />
        </g>

        {/* 7. FLOATING ORNATE CRESCENT-MOON CRYSTAL STAFF (RAISES ON CLICK!) */}
        <g className="sorc-staff-group">
          {/* Ornate Gold-Trimmed Staff Shaft */}
          <line x1="0" y1="-22" x2="0" y2="86" stroke={`url(#${uid}-gold)`} strokeWidth="3.6" strokeLinecap="round" />
          <line x1="0" y1="-22" x2="0" y2="86" stroke="#FEF08A" strokeOpacity="0.45" strokeWidth="1.1" />
          {/* Crescent Moon Cradle */}
          <path
            d="M-2,-46 A16,16 0 1 0 14,-24 A11.5,11.5 0 1 1 -2,-46 Z"
            fill={`url(#${uid}-gold)`}
            filter={`url(#${uid}-glow)`}
          />
          {/* Floating Glowing Mana Crystal Orb inside Crescent */}
          <circle
            cx="4"
            cy="-34"
            r={casting ? "9.5" : isOverdrive ? "8" : "6.5"}
            fill={isOverdrive ? "#F472B6" : "#34D399"}
            fillOpacity="0.35"
            filter={`url(#${uid}-glow)`}
          />
          <polygon
            points="4,-42 10,-34 4,-26 -2,-34"
            fill={casting ? "#FFFFFF" : isOverdrive ? "#FACC15" : "#7BE6EA"}
            stroke="#FFFFFF"
            strokeWidth="1"
            filter={`url(#${uid}-glow)`}
          />
          {/* Delicate Silk Ribbon tied to staff */}
          <path
            d="M0,-14 C12,-10 16,4 8,18 M0,-14 C-10,-8 -14,6 -8,20"
            fill="none"
            stroke="#F472B6"
            strokeOpacity="0.78"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </g>
      </g>
    </svg>
  );
}
