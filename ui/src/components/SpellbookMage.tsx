import { useEffect, useId, useRef, useState } from "react";
import type {
  MageBackFx,
  MageExpression,
  MageFaceMark,
  MageFamiliar,
  MageHairStyle,
  MageHeadgear,
  MageVariant,
  MageWeapon,
} from "../types";

export type MageMood = "idle" | "active" | "overdrive" | "charging";

export interface MageAppearance {
  variant?: MageVariant;
  hairStyle?: MageHairStyle | "";
  hairHex?: string;
  headgear?: MageHeadgear | "";
  backFx?: MageBackFx | "";
  weapon?: MageWeapon | "";
  faceMark?: MageFaceMark | "";
  eyeLeftHex?: string;
  eyeRightHex?: string;
  cloakHex?: string;
  trimHex?: string;
  familiar?: MageFamiliar | "";
  expression?: MageExpression | "";
  overdriveEnabled?: boolean;
  overdriveHeadgear?: MageHeadgear | "";
  overdriveBackFx?: MageBackFx | "";
  overdriveWeapon?: MageWeapon | "";
  overdriveFaceMark?: MageFaceMark | "";
  overdriveEyeHex?: string;
}

interface SpellbookMageProps extends MageAppearance {
  mood?: MageMood;
  accent?: string;
  secondary?: string;
  size?: number | string;
  interactive?: boolean;
  loadPct?: number;
  fanRpm?: number;
  soundEnabled?: boolean;
  onBattery?: boolean;
  arcaneEnchanted?: boolean;
  onCast?: () => void;
}

function playSoftSpellChime() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    [659.25, 987.77, 1318.51].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t0 = now + i * 0.055;
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.045 - i * 0.01, t0 + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.55);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.6);
    });
    window.setTimeout(() => void ctx.close().catch(() => {}), 800);
  } catch {
    // ignore audio block
  }
}

const isHex = (v?: string): v is string => Boolean(v && /^#[0-9a-fA-F]{6}$/.test(v.trim()));

function shiftHexLight(hex: string, delta: number): string {
  const s = hex.trim().replace(/^#/, "");
  const r = Math.max(0, Math.min(255, parseInt(s.slice(0, 2), 16) + delta));
  const g = Math.max(0, Math.min(255, parseInt(s.slice(2, 4), 16) + delta));
  const b = Math.max(0, Math.min(255, parseInt(s.slice(4, 6), 16) + delta));
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * 100% Pure-Code Modular Animated SVG Spellbook Mage (Zero Gen-AI, Zero Hardcoded Characters).
 * Every visual layer — Hair Style & Color, Headgear, Back FX (Ribbons / Devil Wings / Halo),
 * Weapon (Staff / Greatsword / Katana / Orb), Dual Eye Colors, Face Mark, Cloak & Trim —
 * is driven directly by Theme tokens so ANY Custom Theme can transform the Mage without code changes!
 */
export function SpellbookMage({
  variant = "classic",
  hairStyle,
  hairHex,
  headgear,
  backFx,
  weapon,
  faceMark,
  eyeLeftHex,
  eyeRightHex,
  cloakHex,
  trimHex,
  familiar,
  expression,
  overdriveEnabled = false,
  overdriveHeadgear,
  overdriveBackFx,
  overdriveWeapon,
  overdriveFaceMark,
  overdriveEyeHex,
  mood = "idle",
  accent,
  secondary,
  size = "100%",
  interactive = true,
  loadPct = 25,
  fanRpm = 2000,
  soundEnabled = false,
  onBattery = false,
  arcaneEnchanted = false,
  onCast,
}: SpellbookMageProps) {
  const [casting, setCasting] = useState(false);
  const [awakeningBurst, setAwakeningBurst] = useState(false);
  const [eyeOffset, setEyeOffset] = useState({ x: 0, y: 0 });
  const [hoverLean, setHoverLean] = useState({ tilt: 0, tx: 0, ty: 0, near: false });
  const svgRef = useRef<SVGSVGElement | null>(null);
  const prevAwakenedRef = useRef(false);

  const isOverdrive = mood === "overdrive";
  const isCharging = mood === "charging";
  const isAwakened = isOverdrive && Boolean(overdriveEnabled);
  const clampedLoad = Math.max(0, Math.min(100, loadPct));
  const rpmNorm = Math.max(0, Math.min(1, (fanRpm - 1800) / 4000));
  const isSereneMeditation = (onBattery || (mood === "idle" && clampedLoad < 22)) && !casting && !isOverdrive;
  const orbitSec = Math.max(1.2, 4.4 - (clampedLoad / 100) * 1.9 - rpmNorm * 1.1).toFixed(2);

  useEffect(() => {
    if (isAwakened && !prevAwakenedRef.current) {
      setAwakeningBurst(true);
      const t = window.setTimeout(() => setAwakeningBurst(false), 820);
      prevAwakenedRef.current = true;
      return () => window.clearTimeout(t);
    }
    prevAwakenedRef.current = isAwakened;
  }, [isAwakened]);

  // Resolve modular defaults cleanly from base `variant`, then apply Awakened / Overdrive overrides
  const resolvedHair: MageHairStyle =
    (hairStyle as MageHairStyle) || (variant === "hooded" ? "hood" : "long");
  const baseHeadgear: MageHeadgear =
    (headgear as MageHeadgear) ||
    (variant === "hooded"
      ? "hood"
      : variant === "royal"
        ? "crown"
        : variant === "cyber"
          ? "visor"
          : "witch-hat");
  const baseBack: MageBackFx =
    (backFx as MageBackFx) || (variant === "royal" ? "halo" : "ribbons");
  const baseWeapon: MageWeapon = (weapon as MageWeapon) || "staff";
  const baseMark: MageFaceMark = (faceMark as MageFaceMark) || "none";

  const resolvedHeadgear: MageHeadgear =
    isAwakened && overdriveHeadgear ? (overdriveHeadgear as MageHeadgear) : baseHeadgear;
  const resolvedBack: MageBackFx =
    isAwakened && overdriveBackFx ? (overdriveBackFx as MageBackFx) : baseBack;
  const resolvedWeapon: MageWeapon =
    isAwakened && overdriveWeapon ? (overdriveWeapon as MageWeapon) : baseWeapon;
  const resolvedMark: MageFaceMark =
    isAwakened && overdriveFaceMark ? (overdriveFaceMark as MageFaceMark) : baseMark;
  const resolvedFamiliar: MageFamiliar = (familiar as MageFamiliar) || "none";

  const primaryCol = accent || "var(--accent)";
  const secondCol = secondary || "var(--accent-2)";
  const trimCol = isHex(trimHex) ? trimHex.trim() : secondCol;
  const robeBase = isHex(cloakHex) ? cloakHex.trim() : "#1C1632";
  const isHooded = resolvedHair === "hood" || resolvedHeadgear === "hood";
  const isDarkMark = resolvedMark === "anti-magic";

  const resolvedExpr: "calm" | "fierce" | "smug" | "sleepy" =
    expression === "calm" || expression === "fierce" || expression === "smug" || expression === "sleepy"
      ? expression
      : isOverdrive || isDarkMark
        ? "fierce"
        : "calm";
  const isSleepy = resolvedExpr === "sleepy" && !casting && !isOverdrive;
  const isFierce = resolvedExpr === "fierce" || isAwakened;
  const isSmug = resolvedExpr === "smug" && !isAwakened;

  const awakenedEye = isAwakened && isHex(overdriveEyeHex) ? overdriveEyeHex.trim() : null;
  const leftEyeCol = awakenedEye
    ? awakenedEye
    : isHex(eyeLeftHex)
      ? eyeLeftHex.trim()
      : isOverdrive
        ? secondCol
        : primaryCol;
  const rightEyeCol = awakenedEye
    ? awakenedEye
    : isOverdrive && isDarkMark
      ? leftEyeCol
      : isHex(eyeRightHex)
        ? eyeRightHex.trim()
        : isOverdrive
          ? secondCol
          : primaryCol;

  const hairTop = isHex(hairHex) ? shiftHexLight(hairHex, 24) : "#F5F3FF";
  const hairMid = isHex(hairHex) ? hairHex.trim() : "#D9D2F6";
  const hairBot = isHex(hairHex) ? shiftHexLight(hairHex, -52) : "#776CA8";

  // Subtle cursor-tracking pupils + hover head/staff/aura lean when near centerpiece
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
      const dy = e.clientY - (rect.top + rect.height * 0.45);
      const dist = Math.hypot(dx, dy) || 1;
      const mag = Math.min(1, dist / 260);
      tx = (dx / dist) * 2.1 * mag;
      ty = (dy / dist) * 1.5 * mag;
      near = dist < 240;
      const prox = near ? 1 - dist / 240 : 0;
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

  const triggerCast = () => {
    if (!interactive) return;
    setCasting(true);
    if (soundEnabled) playSoftSpellChime();
    onCast?.();
    window.setTimeout(() => setCasting(false), 920);
  };

  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const uid = `m-${reactId}`;

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 240 240"
      className={`code-mage-svg mage-mood-${mood} ${casting ? "mage-casting" : ""} ${isSereneMeditation ? "mage-serene" : ""} ${clampedLoad >= 60 || rpmNorm >= 0.45 ? "mage-highload" : ""}`}
      style={{
        width: size,
        height: size,
        overflow: "visible",
        cursor: interactive ? "pointer" : "default",
        userSelect: "none",
        ["--mage-orbit-dur" as string]: `${orbitSec}s`,
        transform: hoverLean.near
          ? `translate(${hoverLean.tx.toFixed(1)}px, ${hoverLean.ty.toFixed(1)}px) rotate(${hoverLean.tilt.toFixed(2)}deg)`
          : undefined,
        transition: "transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)",
      }}
      onClick={triggerCast}
      role={interactive ? "button" : undefined}
      aria-label="Spellbook Code Mage — click to cast"
    >
      <defs>
        <radialGradient id={`${uid}-aura`} cx="50%" cy="52%" r="50%">
          <stop offset="0%" stopColor={primaryCol} stopOpacity={isOverdrive ? "0.48" : "0.28"} />
          <stop offset="52%" stopColor={secondCol} stopOpacity={isOverdrive ? "0.22" : "0.1"} />
          <stop offset="100%" stopColor={primaryCol} stopOpacity="0" />
        </radialGradient>

        <linearGradient id={`${uid}-robe`} x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0%" stopColor={robeBase} />
          <stop offset="55%" stopColor="#120E24" />
          <stop offset="100%" stopColor="#07060F" />
        </linearGradient>

        <linearGradient id={`${uid}-hat`} x1="0.1" y1="0" x2="0.9" y2="1">
          <stop offset="0%" stopColor={isHex(cloakHex) ? shiftHexLight(cloakHex, 18) : "#2B224C"} />
          <stop offset="48%" stopColor={robeBase} />
          <stop offset="100%" stopColor="#090713" />
        </linearGradient>

        <radialGradient id={`${uid}-skin`} cx="45%" cy="38%" r="65%">
          <stop offset="0%" stopColor="#FFF5EE" />
          <stop offset="68%" stopColor="#FDE4D6" />
          <stop offset="100%" stopColor="#EAC0B2" />
        </radialGradient>

        <linearGradient id={`${uid}-hair`} x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor={hairTop} />
          <stop offset="52%" stopColor={hairMid} />
          <stop offset="100%" stopColor={hairBot} />
        </linearGradient>

        <linearGradient id={`${uid}-crystal`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="32%" stopColor={secondCol} />
          <stop offset="78%" stopColor={primaryCol} />
          <stop offset="100%" stopColor="#1E1338" />
        </linearGradient>

        <linearGradient id={`${uid}-trim`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="48%" stopColor={trimCol} />
          <stop offset="100%" stopColor={primaryCol} />
        </linearGradient>

        <filter id={`${uid}-glow`} x="-45%" y="-45%" width="190%" height="190%">
          <feGaussianBlur stdDeviation="3.2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* 1. AMBIENT BREATHING AURA */}
      <circle cx="120" cy="124" r="88" fill={`url(#${uid}-aura)`} className="mage-aura-breathe" />

      {/* 1B. FLOATING SHOULDER RUNE GLYPHS (IDLE LIFE + LOAD REACTIVE ORBIT) */}
      {(arcaneEnchanted || isOverdrive || clampedLoad >= 40) && (
        <g aria-hidden="true" opacity={isSereneMeditation ? "0.48" : "0.86"}>
          <g className="mage-shoulder-glyph-l" filter={`url(#${uid}-glow)`}>
            <polygon points="58,108 63,100 68,108 63,116" fill="none" stroke={secondCol} strokeWidth="1.3" />
            <circle cx="63" cy="108" r="1.8" fill={primaryCol} />
          </g>
          <g className="mage-shoulder-glyph-r" filter={`url(#${uid}-glow)`}>
            <polygon points="172,96 177,88 182,96 177,104" fill="none" stroke={primaryCol} strokeWidth="1.3" />
            <circle cx="177" cy="96" r="1.8" fill={secondCol} />
          </g>
          {arcaneEnchanted && (
            <g className="mage-shoulder-glyph-top" filter={`url(#${uid}-glow)`}>
              <path d="M120,24 L123,31 L130,34 L123,37 L120,44 L117,37 L110,34 L117,31 Z" fill={isOverdrive ? "#FACC15" : "#34D399"} fillOpacity="0.82" />
            </g>
          )}
        </g>
      )}

      {/* 2. CLICK-TO-CAST & AWAKENING TRANSFORMATION SHOCKWAVES (ROTATING SACRED RUNE CIRCLE) */}
      {(casting || awakeningBurst) && (
        <g>
          <circle
            cx="120"
            cy="120"
            r={awakeningBurst ? "64" : "60"}
            fill="none"
            stroke={awakeningBurst ? primaryCol : secondCol}
            strokeWidth={awakeningBurst ? "3" : "2.4"}
            strokeDasharray="16 8 4 8"
            className={awakeningBurst ? "mage-awaken-ring" : "mage-cast-shockwave"}
            filter={`url(#${uid}-glow)`}
          />
          <polygon
            points="120,52 178,120 120,188 62,120"
            fill="none"
            stroke={awakeningBurst ? secondCol : primaryCol}
            strokeWidth={awakeningBurst ? "2.1" : "1.8"}
            className={awakeningBurst ? "mage-awaken-ring" : "mage-cast-shockwave"}
          />
        </g>
      )}

      {/* 2B. FLOATING SIDEKICK FAMILIAR (UPPER-LEFT ORBIT) */}
      {resolvedFamiliar !== "none" && (
        <g className="mage-familiar-bob" filter={`url(#${uid}-glow)`}>
          {resolvedFamiliar === "wisp" && (
            <g>
              <circle cx="0" cy="0" r="14" fill={primaryCol} fillOpacity={isOverdrive ? "0.34" : "0.2"} />
              <path d="M0,-14 C9,-6 11,6 0,12 C-11,6 -9,-6 0,-14 Z" fill={`url(#${uid}-crystal)`} stroke="#FFFFFF" strokeOpacity="0.65" strokeWidth="1" />
              <circle cx="-3" cy="1" r="1.4" fill="#0D0818" />
              <circle cx="3" cy="1" r="1.4" fill="#0D0818" />
              <circle cx="11" cy="-9" r="2" fill={secondCol} />
            </g>
          )}
          {resolvedFamiliar === "dragon" && (
            <g>
              {/* Mini shadow dragon with wings, horns & glowing eye */}
              <path d="M-4,1 C-14,-8 -18,-10 -22,-3 C-16,-1 -14,3 -9,5 Z" fill="#0A070D" stroke={primaryCol} strokeWidth="1.2" />
              <path d="M4,1 C14,-8 18,-10 22,-3 C16,-1 14,3 9,5 Z" fill="#0A070D" stroke={primaryCol} strokeWidth="1.2" />
              <path d="M2,8 C10,12 15,8 17,3 C13,7 9,7 4,5 Z" fill="#0A070D" stroke={primaryCol} strokeWidth="1" />
              <ellipse cx="0" cy="2" rx="8.5" ry="7" fill="#0D0912" stroke={primaryCol} strokeWidth="1.5" />
              <path d="M-5,-4 L-8,-12 L-2,-6 M5,-4 L8,-12 L2,-6" fill="#0A070D" stroke={primaryCol} strokeWidth="1.2" />
              <ellipse cx="-3" cy="1.5" rx="1.6" ry="2" fill={isOverdrive ? "#FF3B5C" : primaryCol} />
              <ellipse cx="3" cy="1.5" rx="1.6" ry="2" fill={isOverdrive ? "#FF3B5C" : primaryCol} />
            </g>
          )}
          {resolvedFamiliar === "fox" && (
            <g>
              {/* Luminous spirit fox with kitsune tail */}
              <path d="M5,5 C18,5 21,-8 12,-13 C14,-5 12,-1 5,1 Z" fill="#F8FAFC" stroke={secondCol} strokeWidth="1.2" />
              <path d="M-6,-3 L-9,-13 L-1,-7 Z M6,-3 L9,-13 L1,-7 Z" fill="#F8FAFC" stroke={primaryCol} strokeWidth="1.2" />
              <ellipse cx="0" cy="2" rx="9" ry="7.2" fill="#FFFDF9" stroke={primaryCol} strokeWidth="1.3" />
              <polygon points="0,-3 2,0 0,3 -2,0" fill={primaryCol} />
              <path d="M-5.5,2.5 Q-3.5,0.5 -1.5,2.5 M1.5,2.5 Q3.5,0.5 5.5,2.5" fill="none" stroke="#1E1432" strokeWidth="1.4" strokeLinecap="round" />
            </g>
          )}
          {resolvedFamiliar === "drone" && (
            <g>
              {/* Tactical cyber holo-drone */}
              <line x1="-5" y1="-8" x2="-8" y2="-15" stroke={secondCol} strokeWidth="1.3" />
              <circle cx="-8" cy="-15" r="1.8" fill={secondCol} />
              <line x1="5" y1="-8" x2="8" y2="-15" stroke={primaryCol} strokeWidth="1.3" />
              <circle cx="8" cy="-15" r="1.8" fill={primaryCol} />
              <polygon points="-14,-1 -9,-4 -9,4 -14,2" fill="#131926" stroke={secondCol} strokeWidth="1" />
              <polygon points="14,-1 9,-4 9,4 14,2" fill="#131926" stroke={secondCol} strokeWidth="1" />
              <polygon points="0,-9 9,-4 9,5 0,10 -9,5 -9,-4" fill="#111622" stroke={secondCol} strokeWidth="1.4" />
              <circle cx="0" cy="0.5" r="4.2" fill={isOverdrive ? "#FF3B5C" : primaryCol} />
              <circle cx="-1.2" cy="-0.8" r="1.4" fill="#FFFFFF" />
            </g>
          )}
          {resolvedFamiliar === "slime" && (
            <g>
              {/* Bouncy translucent mana slime */}
              <path d="M-11,6 C-12,-4 -6,-12 0,-12 C6,-12 12,-4 11,6 C9,10 -9,10 -11,6 Z" fill={`url(#${uid}-crystal)`} fillOpacity="0.88" stroke="#FFFFFF" strokeOpacity="0.65" strokeWidth="1.2" />
              <path d="M-6,-5 Q-3,-9 1,-8" fill="none" stroke="#FFFFFF" strokeOpacity="0.75" strokeWidth="1.5" strokeLinecap="round" />
              <circle cx="-3.8" cy="1.5" r="1.5" fill="#140E24" />
              <circle cx="3.8" cy="1.5" r="1.5" fill="#140E24" />
              <path d={isOverdrive ? "M-2.5,5 Q0,3.5 2.5,5" : "M-2.5,4.2 Q0,6.2 2.5,4.2"} fill="none" stroke="#140E24" strokeWidth="1.2" strokeLinecap="round" />
            </g>
          )}
        </g>
      )}

      {/* 3. MAIN MODULAR LEVITATING MAGE */}
      <g className="mage-float-group">
        {/* ==================== LAYER A: BACK FX (RIBBONS / DEVIL WINGS / HALO) ==================== */}
        {resolvedBack === "devil-wings" && (
          <g>
            <g className="mage-wing-flap" style={{ transformOrigin: "102px 136px" }}>
              <path
                d="M96,134 C72,114 48,88 20,76 C28,96 34,108 44,116 C30,118 22,124 14,134 C30,138 42,138 52,136 C40,146 34,154 28,164 C48,162 66,154 88,148 Z"
                fill="#070508"
                stroke={primaryCol}
                strokeWidth="2.1"
                strokeLinejoin="round"
                filter={`url(#${uid}-glow)`}
              />
              <path d="M90,136 L44,96 M84,140 L38,128 M82,145 L46,154" fill="none" stroke={primaryCol} strokeOpacity="0.68" strokeWidth="1.2" />
            </g>
            <g className="mage-wing-flap-r" style={{ transformOrigin: "138px 136px" }} opacity={isOverdrive || casting ? "1" : "0.78"}>
              <path
                d="M144,134 C166,116 188,94 214,82 C206,100 198,112 188,120 C200,124 208,130 214,140 C198,142 186,142 176,140 C186,148 192,156 196,164 C178,162 162,154 148,148 Z"
                fill="#070508"
                stroke={primaryCol}
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
            </g>
          </g>
        )}

        {resolvedBack === "ribbons" && (
          <g>
            <path
              className="mage-ribbon-left"
              d="M90,148 C68,158 58,176 48,196 C62,191 74,183 88,168 Z"
              fill={primaryCol}
              fillOpacity="0.34"
              stroke={primaryCol}
              strokeOpacity="0.72"
              strokeWidth="1.2"
            />
            <path
              className="mage-ribbon-right"
              d="M150,148 C172,158 182,176 192,196 C178,191 166,183 152,168 Z"
              fill={secondCol}
              fillOpacity="0.28"
              stroke={secondCol}
              strokeOpacity="0.68"
              strokeWidth="1.2"
            />
          </g>
        )}

        {resolvedBack === "halo" && (
          <g className="spin-slow" style={{ transformOrigin: "120px 104px" }}>
            <circle cx="120" cy="104" r="56" fill="none" stroke={trimCol} strokeWidth="2" strokeOpacity="0.7" strokeDasharray="16 8" filter={`url(#${uid}-glow)`} />
            {[0, 60, 120, 180, 240, 300].map((deg) => (
              <polygon key={deg} points="120,42 123.5,48 120,54 116.5,48" fill={primaryCol} transform={`rotate(${deg} 120 104)`} />
            ))}
          </g>
        )}

        {/* Headband Rear Tails when using Headband or Horns+Headband */}
        {(resolvedHeadgear === "headband" || resolvedHeadgear === "horns-headband") && (
          <g>
            <path className="mage-ribbon-left" d="M92,76 C74,78 60,88 46,102 C60,99 74,95 92,88 Z" fill={robeBase} stroke={trimCol} strokeOpacity="0.7" strokeWidth="1.1" />
            <path className="mage-ribbon-right" d="M148,76 C166,78 180,88 194,102 C180,99 166,95 148,88 Z" fill={robeBase} stroke={trimCol} strokeOpacity="0.7" strokeWidth="1.1" />
          </g>
        )}

        {/* ==================== LAYER B: BACK HAIR ==================== */}
        {resolvedHair === "long" && (
          <g>
            <path className="mage-hair-left" d="M92,102 C74,118 68,148 73,176 C84,172 92,161 98,148 Z" fill={`url(#${uid}-hair)`} stroke="rgba(40,30,72,0.32)" strokeWidth="1" />
            <path className="mage-hair-right" d="M148,102 C166,118 172,148 167,176 C156,172 148,161 142,148 Z" fill={`url(#${uid}-hair)`} stroke="rgba(40,30,72,0.32)" strokeWidth="1" />
          </g>
        )}

        {resolvedHair === "bob" && (
          <path d="M88,96 C80,112 82,130 92,140 H148 C158,130 160,112 152,96 Z" fill={`url(#${uid}-hair)`} />
        )}

        {/* ==================== LAYER C: ROBE, MANTLE & CLOAK ==================== */}
        <path
          d="M84,136 C91,126 105,123 120,123 C135,123 149,126 156,136 L172,190 C152,199 136,202 120,202 C104,202 88,199 68,190 Z"
          fill={`url(#${uid}-robe)`}
          stroke={trimCol}
          strokeOpacity="0.78"
          strokeWidth="1.6"
        />

        {isDarkMark ? (
          /* Open-Front Combat Cloak with Bold Trim & Chest Star-Crest */
          <g>
            <path d="M82,135 C95,146 106,151 114,151 L108,176 C92,172 80,166 72,158 Z" fill={robeBase} stroke={trimCol} strokeWidth="1.7" />
            <path d="M158,135 C145,146 134,151 126,151 L132,176 C148,172 160,166 168,158 Z" fill={robeBase} stroke={trimCol} strokeWidth="1.7" />
            <polygon points="120,142 125,155 138,158 126,166 130,180 120,171 110,180 114,166 102,158 115,155" fill={primaryCol} filter={`url(#${uid}-glow)`} />
            <path d="M104,136 Q120,143 136,136" fill="none" stroke={trimCol} strokeWidth="2.3" strokeLinecap="round" />
            <circle cx="104" cy="136" r="2.8" fill={trimCol} />
            <circle cx="136" cy="136" r="2.8" fill={trimCol} />
          </g>
        ) : (
          /* Classic Layered Scalloped Arcane Mantle & Brooch */
          <g>
            <path d="M111,148 L104,201 L120,196 L136,201 L129,148 Z" fill={robeBase} stroke={trimCol} strokeOpacity="0.58" strokeWidth="1.1" />
            <path d="M80,137 C94,148 106,152 120,152 C134,152 146,148 160,137 L168,158 C153,167 137,164 120,170 C103,164 87,167 72,158 Z" fill={robeBase} stroke={`url(#${uid}-trim)`} strokeWidth="1.6" strokeLinejoin="round" />
            <path d="M104,126 Q112,135 120,132 Q128,135 136,126 L132,138 Q120,143 108,138 Z" fill="#F8FAFC" fillOpacity="0.9" />
            <polygon points="120,134 127,143 120,152 113,143" fill={`url(#${uid}-crystal)`} stroke="#FFFFFF" strokeOpacity="0.65" strokeWidth="0.9" filter={`url(#${uid}-glow)`} />
          </g>
        )}

        {/* Casting Sleeve & Hand */}
        <g className="mage-hand-cast">
          <path d="M86,146 C76,149 69,153 66,158 C73,163 82,163 91,158 Z" fill={robeBase} stroke={primaryCol} strokeOpacity="0.72" strokeWidth="1.3" />
          <circle cx="65" cy="156" r="4" fill={isDarkMark ? "#0A070D" : `url(#${uid}-skin)`} stroke={isDarkMark ? primaryCol : "none"} strokeWidth="1" />
          <circle cx="61" cy="151" r="2.5" fill={secondCol} filter={`url(#${uid}-glow)`} />
        </g>

        {/* Neck */}
        <rect x="114" y="118" width="12" height="11" rx="5" fill="#E8BEAF" />

        {/* Hood Back Layer */}
        {isHooded && (
          <path d="M74,132 C71,84 91,58 120,58 C149,58 169,84 166,132 C154,146 138,150 120,150 C102,150 86,146 74,132 Z" fill={`url(#${uid}-hat)`} stroke={trimCol} strokeWidth="1.8" />
        )}

        {/* ==================== LAYER D: FACE, MARKS & DUAL CURSOR-TRACKING EYES ==================== */}
        <path
          d="M93,97 C93,78 104,70 120,70 C136,70 147,78 147,97 C147,114 136,125 120,127 C104,125 93,114 93,97 Z"
          fill={isHooded ? "#151126" : `url(#${uid}-skin)`}
          stroke={isHooded ? primaryCol : "rgba(120,80,95,0.18)"}
          strokeOpacity={isHooded ? "0.45" : "1"}
          strokeWidth="1.1"
        />

        {/* Face Marks */}
        {resolvedMark === "anti-magic" && (
          <g>
            <path d="M93,86 C97,92 103,95 107,102 L102,107 L107,114 L98,116 C94,109 92,99 93,86 Z" fill="#0A070D" opacity="0.92" />
            <path d="M95,94 L103,101 L98,108 L104,113" fill="none" stroke={primaryCol} strokeWidth="1.5" filter={`url(#${uid}-glow)`} />
          </g>
        )}
        {resolvedMark === "scar" && (
          <path d="M104,92 L111,116 M103,104 L112,102" fill="none" stroke="#9F1239" strokeWidth="1.6" strokeLinecap="round" opacity="0.85" />
        )}
        {resolvedMark === "rune" && (
          <path d="M98,112 L102,108 L106,112 M134,112 L138,108 L142,112" fill="none" stroke={primaryCol} strokeWidth="1.3" filter={`url(#${uid}-glow)`} />
        )}

        {!isHooded && resolvedMark !== "anti-magic" && (
          <>
            <ellipse cx="101" cy="111" rx="5" ry="2.4" fill="#FB7185" opacity="0.26" />
            <ellipse cx="139" cy="111" rx="5" ry="2.4" fill="#FB7185" opacity="0.26" />
          </>
        )}

        {/* Dual Independent Cursor-Tracking Eyes */}
        <g className="mage-eyes-group">
          {/* VIEWER LEFT EYE */}
          <g>
            {casting && !isDarkMark ? (
              <path d="M101,106 Q107,100 113,106" fill="none" stroke="#221738" strokeWidth="2.5" strokeLinecap="round" />
            ) : (
              <>
                <ellipse cx="107" cy="104.5" rx="6.5" ry={isSleepy ? "3.8" : isDarkMark ? "5.4" : "7.2"} fill={isDarkMark ? "#18060B" : "#FFFFFF"} opacity={isHooded ? "0.12" : "0.96"} />
                <g transform={`translate(${eyeOffset.x.toFixed(2)}, ${eyeOffset.y.toFixed(2)})`}>
                  <ellipse cx="107" cy="105" rx="4.9" ry={isSleepy ? "3.2" : isDarkMark ? "4.6" : "6"} fill={leftEyeCol} filter={isDarkMark || isOverdrive ? `url(#${uid}-glow)` : undefined} />
                  <ellipse cx="107" cy="105.4" rx={isDarkMark ? "1.4" : "2.2"} ry={isSleepy ? "2" : "3.2"} fill="#0D0818" />
                  <circle cx="105.2" cy="102.6" r="1.7" fill="#FFFFFF" />
                </g>
                {isSleepy && <path d="M99.5,103.5 H114.5" stroke="#18112B" strokeWidth="2.2" strokeLinecap="round" />}
                <path d={isSleepy ? "M99.5,102.5 Q107,100.5 114.5,102.5" : "M99,101.5 Q107,95.5 114.5,101"} fill="none" stroke="#18112B" strokeWidth="2.4" strokeLinecap="round" />
                {(isDarkMark || isAwakened) && <path d="M98,104 L85,100" stroke={leftEyeCol} strokeWidth="2" strokeLinecap="round" filter={`url(#${uid}-glow)`} />}
              </>
            )}
          </g>

          {/* VIEWER RIGHT EYE */}
          <g>
            <ellipse cx="133" cy="104.5" rx="6.5" ry={isSleepy ? "3.8" : isDarkMark ? "5.4" : "7.2"} fill={isDarkMark && isOverdrive ? "#18060B" : "#FFFFFF"} opacity={isHooded ? "0.12" : "0.96"} />
            <g transform={`translate(${eyeOffset.x.toFixed(2)}, ${eyeOffset.y.toFixed(2)})`}>
              <ellipse cx="133" cy="105" rx="4.9" ry={isSleepy ? "3.2" : isDarkMark ? "4.6" : "6"} fill={rightEyeCol} filter={isOverdrive ? `url(#${uid}-glow)` : undefined} />
              <ellipse cx="133" cy="105.4" rx={isDarkMark && isOverdrive ? "1.4" : "2.2"} ry={isSleepy ? "2" : "3.2"} fill="#0D0818" />
              <circle cx="131.2" cy="102.6" r="1.7" fill="#FFFFFF" />
            </g>
            {isSleepy && <path d="M125.5,103.5 H140.5" stroke="#18112B" strokeWidth="2.2" strokeLinecap="round" />}
            <path d={isSleepy ? "M125.5,102.5 Q133,100.5 140.5,102.5" : "M125.5,101 Q133,95.5 141,101.5"} fill="none" stroke="#18112B" strokeWidth="2.4" strokeLinecap="round" />
          </g>

          {!isHooded && (
            <g stroke="#5B5478" strokeWidth={isDarkMark || isFierce ? "2.1" : "1.5"} strokeLinecap="round" fill="none">
              <path
                d={
                  isFierce
                    ? "M99,94 L113,98"
                    : isSmug
                      ? "M100,95.5 L112.5,97"
                      : isSleepy
                        ? "M100,96.5 Q107,95 112.5,96"
                        : "M101,95 Q107,92.5 112,95"
                }
              />
              <path
                d={
                  isFierce
                    ? "M141,94 L127,98"
                    : isSmug
                      ? "M127,94.5 Q133,90.5 140,93.5"
                      : isSleepy
                        ? "M127.5,96 Q133,95 140,96.5"
                        : "M128,95 Q133,92.5 139,95"
                }
              />
            </g>
          )}
        </g>

        {/* Sleepy Floating Zs */}
        {isSleepy && !isHooded && (
          <g fill={secondCol} fontWeight="800" fontFamily="monospace" opacity="0.85">
            <text x="150" y="88" fontSize="11" className="mage-sleepy-z-1">z</text>
            <text x="160" y="76" fontSize="8.5" className="mage-sleepy-z-2">z</text>
          </g>
        )}

        {/* Mouth Expression */}
        {!isHooded && (
          casting && (isDarkMark || isFierce) ? (
            <path d="M111,114 Q120,112 129,114 Q126,122 120,122 Q114,122 111,114 Z" fill="#FFFFFF" stroke="#3B1A24" strokeWidth="1.4" />
          ) : (
            <path
              d={
                casting
                  ? "M114,116 Q120,122 126,116"
                  : isSmug
                    ? "M114,117 Q121,119.5 127,114.5"
                    : isSleepy
                      ? "M117.5,117.5 Q120,118.8 122.5,117.5"
                      : isFierce
                        ? "M115,118 Q120,115.5 125,118"
                        : "M115,116.5 Q120,120.5 125,116.5"
              }
              fill="none"
              stroke="#8B5E6D"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          )
        )}

        {/* ==================== LAYER E: FRONT HAIR (LONG / SPIKY / BOB) ==================== */}
        {resolvedHair === "spiky" && (
          <g>
            <path
              d="M86,92 L76,78 L87,73 L74,56 L92,58 L88,36 L106,50 L116,28 L124,48 L138,32 L136,54 L156,42 L148,62 L166,62 L151,76 L160,88 L147,94 C146,81 136,75 120,75 C104,75 94,81 93,94 Z"
              fill={`url(#${uid}-hair)`}
              stroke="rgba(30,35,50,0.45)"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            {isDarkMark && (
              <path d="M74,56 L92,58 L88,36 L106,50 L102,68 L84,72 Z" fill="#0A070D" opacity="0.88" />
            )}
            <path
              d="M95,77 L102,92 L109,77 L116,90 L121,76 L128,91 L135,77 L142,89 L146,77"
              fill={`url(#${uid}-hair)`}
              stroke="rgba(45,55,75,0.4)"
              strokeWidth="0.9"
              strokeLinejoin="round"
            />
          </g>
        )}

        {(resolvedHair === "long" || resolvedHair === "bob") && (
          <g>
            <path d="M93,86 C86,98 85,118 92,134 C96,124 96,112 95,98 Z" fill={`url(#${uid}-hair)`} />
            <path d="M147,86 C154,98 155,118 148,134 C144,124 144,112 145,98 Z" fill={`url(#${uid}-hair)`} />
            <path
              d="M90,94 C91,74 104,67 120,67 C136,67 149,74 150,94 C145,84 140,82 135,92 C131,80 125,79 120,93 C115,79 109,80 105,92 C100,82 95,84 90,94 Z"
              fill={`url(#${uid}-hair)`}
            />
            <path d="M101,80 Q110,75 118,79 M123,79 Q131,75 139,80" fill="none" stroke="#FFFFFF" strokeOpacity="0.58" strokeWidth="1.6" strokeLinecap="round" />
          </g>
        )}

        {/* ==================== LAYER F: HEADGEAR ==================== */}
        {/* Devil Horns */}
        {(resolvedHeadgear === "horns" || resolvedHeadgear === "horns-headband") && (
          <g filter={`url(#${uid}-glow)`}>
            <path d="M95,62 C82,46 80,32 90,22 C89,34 95,43 104,54 Z" fill="#08050A" stroke={primaryCol} strokeWidth="1.6" />
            <path d="M145,62 C158,46 160,32 150,22 C151,34 145,43 136,54 Z" fill="#08050A" stroke={primaryCol} strokeWidth="1.6" />
            <path d="M108,52 L103,24 L115,48 Z" fill="#08050A" stroke={primaryCol} strokeWidth="1.4" />
            <path d="M132,52 L137,24 L125,48 Z" fill="#08050A" stroke={primaryCol} strokeWidth="1.4" />
          </g>
        )}

        {/* Cloth Headband + Emblem Crest */}
        {(resolvedHeadgear === "headband" || resolvedHeadgear === "horns-headband") && (
          <g>
            <path d="M89,78 Q120,71 151,78 L150,87 Q120,80 90,87 Z" fill="#0B080F" stroke={trimCol} strokeWidth="1.4" />
            <path d="M111,76 C113,80 116,81 120,81 C124,81 127,80 129,76" fill="none" stroke={trimCol} strokeWidth="2" strokeLinecap="round" />
            <polygon points="120,75 123,80 120,84 117,80" fill={primaryCol} filter={`url(#${uid}-glow)`} />
          </g>
        )}

        {/* Sculpted Velvet Wizard Hat (for witch-hat, crown, visor) */}
        {(resolvedHeadgear === "witch-hat" || resolvedHeadgear === "crown" || resolvedHeadgear === "visor") && (
          <g>
            <ellipse cx="120" cy="81" rx="53" ry="13.5" fill="#090714" opacity="0.92" />
            <path d="M64,79 C76,68 164,68 176,79 C166,91 74,91 64,79 Z" fill={`url(#${uid}-hat)`} stroke={`url(#${uid}-trim)`} strokeWidth="1.8" />
            <path d="M84,78 C88,52 100,32 124,18 C138,10 154,14 162,28 C150,24 141,28 137,39 C145,52 151,64 156,78 Z" fill={`url(#${uid}-hat)`} stroke={primaryCol} strokeWidth="1.7" strokeLinejoin="round" />
            <path d="M92,70 C97,49 108,33 128,21" fill="none" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M88,73 Q120,83 152,73" fill="none" stroke={trimCol} strokeWidth="4.8" strokeLinecap="round" />
            <rect x="112" y="69" width="16" height="12" rx="3" fill="#0D0A1A" stroke={`url(#${uid}-trim)`} strokeWidth="1.8" />
            <polygon points="120,71.5 123.5,75 120,78.5 116.5,75" fill={secondCol} filter={`url(#${uid}-glow)`} />
            <g className="mage-charm-swing" style={{ transformOrigin: "161px 28px" }}>
              <line x1="161" y1="28" x2="164" y2="46" stroke={primaryCol} strokeWidth="1.3" />
              <polygon points="164,44 166.4,49.5 172,50 167.8,53.6 169,59 164,56 159,59 160.2,53.6 156,50 161.6,49.5" fill={`url(#${uid}-trim)`} filter={`url(#${uid}-glow)`} />
            </g>
            {resolvedHeadgear === "crown" && (
              <path d="M97,65 L103,47 L112,59 L120,41 L128,59 L137,47 L143,65" fill="none" stroke="#FACC15" strokeWidth="2.4" strokeLinejoin="round" filter={`url(#${uid}-glow)`} />
            )}
            {resolvedHeadgear === "visor" && (
              <g>
                <path d="M91,99 L106,96 H134 L149,99 L147,111 L133,113 H107 L93,111 Z" fill={secondCol} fillOpacity="0.16" stroke={secondCol} strokeWidth="1.4" filter={`url(#${uid}-glow)`} />
                <g stroke={secondCol} strokeWidth="1.7" strokeLinecap="round" filter={`url(#${uid}-glow)`}>
                  <line x1="80" y1="74" x2="68" y2="52" />
                  <circle cx="68" cy="51" r="3" fill={secondCol} />
                  <line x1="160" y1="74" x2="172" y2="56" />
                  <circle cx="172" cy="55" r="3" fill={primaryCol} />
                </g>
              </g>
            )}
          </g>
        )}

        {/* Hood Rim & Floating Crystal */}
        {isHooded && (
          <g>
            <path d="M80,124 C80,82 95,63 120,63 C145,63 160,82 160,124" fill="none" stroke={`url(#${uid}-trim)`} strokeWidth="2.2" />
            <polygon points="120,38 128,49 120,58 112,49" fill={`url(#${uid}-crystal)`} filter={`url(#${uid}-glow)`} />
          </g>
        )}

        {/* ==================== LAYER G: FLOATING OPEN GRIMOIRE (LEFT) ==================== */}
        <g className="mage-book-group">
          <polygon points="-22,6 22,6 30,-26 -30,-26" fill={isDarkMark ? primaryCol : secondCol} fillOpacity="0.14" />
          <path d="M-27,5 L0,12 L27,5 L24,25 L0,32 L-24,25 Z" fill={robeBase} stroke={isDarkMark ? primaryCol : `url(#${uid}-trim)`} strokeWidth="1.7" />
          <path d="M-23,3 Q-11,-4 0,7 V26 Q-11,17 -21,21 Z" fill={isDarkMark ? "#1F1720" : "#F8FAFC"} fillOpacity="0.94" />
          <path d="M23,3 Q11,-4 0,7 V26 Q11,17 21,21 Z" fill={isDarkMark ? "#17111A" : "#E2E8F0"} fillOpacity="0.94" />
          <path className="mage-page-flutter" d="M0,7 Q12,-7 21,1 V19 Q11,14 0,24 Z" fill={isDarkMark ? primaryCol : secondCol} fillOpacity="0.3" stroke={isDarkMark ? primaryCol : secondCol} strokeOpacity="0.7" strokeWidth="0.9" />
          <path d="M-15,9 H-5 M-14,15 H-6 M5,9 H15 M6,15 H14" stroke={primaryCol} strokeWidth="1.4" strokeLinecap="round" />
          <g className="mage-glyph-rise-1" filter={`url(#${uid}-glow)`}>
            <polygon points="0,-10 3.5,-6 0,-2 -3.5,-6" fill={isDarkMark ? primaryCol : secondCol} />
          </g>
          <g className="mage-glyph-rise-2" filter={`url(#${uid}-glow)`}>
            <circle cx="-11" cy="-14" r="2.2" fill={primaryCol} />
          </g>
          <g className="mage-glyph-rise-3" filter={`url(#${uid}-glow)`}>
            <polygon points="10,-16 12,-12 10,-8 8,-12" fill={trimCol} />
          </g>
        </g>

        {/* ==================== LAYER H: WEAPON / RELIC (RIGHT) ==================== */}
        {resolvedWeapon === "staff" && (
          <g className="mage-staff-group">
            <line x1="0" y1="-16" x2="0" y2="70" stroke={`url(#${uid}-trim)`} strokeWidth="3.6" strokeLinecap="round" />
            <line x1="0" y1="-16" x2="0" y2="70" stroke="#FFFFFF" strokeOpacity="0.38" strokeWidth="1" />
            <rect x="-4.5" y="-4" width="9" height="4" rx="2" fill={secondCol} />
            <path d="M-14,-28 C-17,-10 -8,0 0,0 C8,0 17,-10 14,-28 C9,-15 4,-12 0,-12 C-4,-12 -9,-15 -14,-28 Z" fill={`url(#${uid}-trim)`} />
            <g transform="translate(0, -30)">
              <ellipse cx="0" cy="0" rx="18" ry="6.5" fill="none" stroke={secondCol} strokeWidth="1.2" strokeOpacity="0.82" className="mage-gyro-1" />
              <ellipse cx="0" cy="0" rx="16" ry="5.5" fill="none" stroke={primaryCol} strokeWidth="1.1" strokeOpacity="0.72" className="mage-gyro-2" />
            </g>
            <g className={isOverdrive || casting || isCharging ? "mage-crystal-surge" : "mage-crystal-bob"}>
              <polygon points="0,-48 10.5,-30 0,-13 -10.5,-30" fill={`url(#${uid}-crystal)`} stroke="#FFFFFF" strokeOpacity="0.82" strokeWidth="1.1" filter={`url(#${uid}-glow)`} />
            </g>
            {(isOverdrive || casting) && (
              <path d="M-20,-38 L-12,-30 L-18,-20 M20,-38 L12,-30 L18,-20" fill="none" stroke={secondCol} strokeWidth="1.7" strokeLinecap="round" filter={`url(#${uid}-glow)`} />
            )}
          </g>
        )}

        {resolvedWeapon === "greatsword" && (
          <g className="mage-blade-group">
            <polygon points="0,-58 13,-40 12,26 -12,26 -13,-40" fill="#0B070C" stroke={primaryCol} strokeWidth="2.1" strokeLinejoin="round" filter={`url(#${uid}-glow)`} />
            <line x1="0" y1="-48" x2="0" y2="22" stroke={primaryCol} strokeWidth="2.2" />
            <polygon points="-9,-34 -13,-30 -9,-26" fill={primaryCol} />
            <polygon points="9,-12 13,-8 9,-4" fill={primaryCol} />
            <rect x="-18" y="25" width="36" height="7.5" rx="2" fill="#151018" stroke={trimCol} strokeWidth="1.8" />
            <circle cx="0" cy="28.7" r="2.8" fill={primaryCol} />
            <rect x="-4.5" y="32.5" width="9" height="26" rx="2" fill="#1D141C" stroke={trimCol} strokeWidth="1.2" />
            <path d="M-4,38 L4,42 M-4,45 L4,49 M-4,52 L4,56" stroke={primaryCol} strokeWidth="1.2" />
            <circle cx="0" cy="61" r="5.5" fill="#140E17" stroke={trimCol} strokeWidth="1.8" />
            <path d="M-19,-36 L-12,-24 L-20,-12 L-13,4 M19,-42 L13,-28 L21,-14 L14,6" fill="none" stroke={primaryCol} strokeWidth={isOverdrive || casting ? "2.2" : "1.5"} strokeLinecap="round" filter={`url(#${uid}-glow)`} />
          </g>
        )}

        {resolvedWeapon === "katana" && (
          <g className="mage-blade-group">
            <path d="M-2,-60 C2,-32 3,0 1,28 L-4,28 C-3,0 -4,-30 -5,-54 Z" fill="#181C26" stroke={primaryCol} strokeWidth="1.7" filter={`url(#${uid}-glow)`} />
            <path d="M0,-58 C3,-32 3,0 1,26" fill="none" stroke="#FFFFFF" strokeOpacity="0.65" strokeWidth="1" />
            <ellipse cx="-1" cy="28" rx="11" ry="3.5" fill="#12141E" stroke={trimCol} strokeWidth="1.8" />
            <rect x="-3.5" y="31" width="6" height="28" rx="1.5" fill="#14101C" stroke={trimCol} strokeWidth="1.1" />
            <path d="M-3,36 L2.5,40 M-3,43 L2.5,47 M-3,50 L2.5,54" stroke={primaryCol} strokeWidth="1.2" />
          </g>
        )}

        {resolvedWeapon === "orb" && (
          <g className="mage-staff-group">
            <circle cx="0" cy="-14" r="18" fill={primaryCol} fillOpacity="0.22" filter={`url(#${uid}-glow)`} />
            <circle cx="0" cy="-14" r="12" fill={`url(#${uid}-crystal)`} stroke="#FFFFFF" strokeOpacity="0.7" strokeWidth="1.2" className="mage-crystal-bob" />
            <g transform="translate(0, -14)">
              <ellipse cx="0" cy="0" rx="24" ry="8" fill="none" stroke={secondCol} strokeWidth="1.4" className="mage-gyro-1" />
              <ellipse cx="0" cy="0" rx="22" ry="7" fill="none" stroke={primaryCol} strokeWidth="1.2" className="mage-gyro-2" />
            </g>
          </g>
        )}
      </g>
    </svg>
  );
}
