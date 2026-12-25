import { useEffect, useRef, useState } from "react";
import type { CenterpieceMode, CustomEmblemAnim, CustomTheme, MageVariant, PerformanceMode, ThemeId } from "../types";
import { AlabasterWyrmCrest } from "./AlabasterWyrmCrest";
import { ArcaneSorceressMage } from "./ArcaneSorceressMage";
import { AbyssalDeepCrest, CrimsonNocturneCrest, NeonRoninCrest } from "./MythicCrests";
import { SpellbookMage, type MageMood } from "./SpellbookMage";

interface PortalEmblemProps {
  theme: ThemeId;
  customTheme?: CustomTheme;
  emblemUrl?: string | null;
  deviceModel: string;
  biosVersion: string;
  badge: string;
  mageMood?: MageMood;
  performanceMode?: PerformanceMode;
  loadPct?: number;
  fanRpm?: number;
  soundEnabled?: boolean;
  onBattery?: boolean;
  onClick?: () => void;
  title?: string;
}

interface MagicSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  alt: boolean;
  star: boolean;
}

/**
 * Live 60fps Canvas Magic Stardust & Spell-Burst Emitter layered inside the centerpiece halo.
 * Continuously emits delicate rising stardust from the Mage's grimoire & staff crystal,
 * and explodes into a 36-spark nova burst whenever you click her!
 */
function PortalMagicCanvas({
  burstSignal,
  mood,
}: {
  burstSignal: number;
  mood: MageMood;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sparksRef = useRef<MagicSpark[]>([]);
  const moodRef = useRef(mood);
  moodRef.current = mood;

  // Trigger 36-spark nova burst when Mage is clicked
  useEffect(() => {
    if (burstSignal === 0) return;
    const cx = 140;
    const cy = 140;
    for (let i = 0; i < 36; i++) {
      const ang = (i / 36) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const spd = 1.6 + Math.random() * 3.4;
      sparksRef.current.push({
        x: cx + Math.cos(ang) * 14,
        y: cy + Math.sin(ang) * 14,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0,
        maxLife: 28 + Math.random() * 24,
        size: 1.8 + Math.random() * 2.8,
        alt: i % 2 === 0,
        star: i % 3 === 0,
      });
    }
  }, [burstSignal]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let lastDraw = 0;
    let tick = 0;

    const draw = (now: number) => {
      rafId = window.requestAnimationFrame(draw);
      if (document.hidden || now - lastDraw < 28) return;
      lastDraw = now;
      tick++;

      const styles = getComputedStyle(document.documentElement);
      const accent = styles.getPropertyValue("--accent").trim() || "#C8A4FF";
      const accent2 = styles.getPropertyValue("--accent-2").trim() || "#7BE6EA";
      const isHot = moodRef.current === "overdrive";

      // Ambient magic stardust spawned around orbital perimeter & grimoire/staff
      if (tick % (isHot ? 2 : 4) === 0 && sparksRef.current.length < 56) {
        const fromOrb = Math.random() > 0.45;
        const ang = Math.random() * Math.PI * 2;
        const rad = fromOrb ? 82 + Math.random() * 28 : 42 + Math.random() * 36;
        sparksRef.current.push({
          x: 140 + Math.cos(ang) * rad,
          y: 140 + Math.sin(ang) * rad,
          vx: (Math.random() - 0.5) * 0.45,
          vy: -(0.45 + Math.random() * (isHot ? 1.4 : 0.8)),
          life: 0,
          maxLife: 38 + Math.random() * 32,
          size: 1.2 + Math.random() * 2.2,
          alt: Math.random() > 0.45,
          star: Math.random() > 0.65,
        });
      }

      ctx.clearRect(0, 0, 280, 280);
      const next: MagicSpark[] = [];

      for (const s of sparksRef.current) {
        s.life++;
        if (s.life >= s.maxLife) continue;
        s.x += s.vx;
        s.y += s.vy;
        s.vx *= 0.985;
        s.vy *= 0.985;
        const t = s.life / s.maxLife;
        const alpha = Math.sin(t * Math.PI) * 0.92;
        const col = s.alt ? accent2 : accent;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = col;
        ctx.shadowColor = col;
        ctx.shadowBlur = 8;

        if (s.star) {
          // 4-point arcane star sparkle
          const r = s.size * (1.4 - t * 0.4);
          ctx.translate(s.x, s.y);
          ctx.beginPath();
          ctx.moveTo(0, -r * 1.8);
          ctx.lineTo(r * 0.45, -r * 0.45);
          ctx.lineTo(r * 1.8, 0);
          ctx.lineTo(r * 0.45, r * 0.45);
          ctx.lineTo(0, r * 1.8);
          ctx.lineTo(-r * 0.45, r * 0.45);
          ctx.lineTo(-r * 1.8, 0);
          ctx.lineTo(-r * 0.45, -r * 0.45);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.size * (1 - t * 0.3), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        next.push(s);
      }

      sparksRef.current = next;
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      width={280}
      height={280}
      aria-hidden="true"
      style={{
        position: "absolute",
        inset: -24,
        width: "calc(100% + 48px)",
        height: "calc(100% + 48px)",
        pointerEvents: "none",
        zIndex: 3,
      }}
    />
  );
}

export function PortalEmblem({
  theme,
  customTheme,
  emblemUrl,
  deviceModel,
  biosVersion,
  badge,
  mageMood = "idle",
  performanceMode = "balanced",
  loadPct = 30,
  fanRpm = 2000,
  soundEnabled = false,
  onBattery = false,
  onClick,
  title,
}: PortalEmblemProps) {
  const [burstCount, setBurstCount] = useState(0);
  const isWyrm = theme === "alabaster-wyrm" && !customTheme;
  const isAbyss = theme === "abyssal-deep" && !customTheme;
  const isVampire = theme === "crimson-nocturne" && !customTheme;
  const isRonin = theme === "neon-ronin" && !customTheme;
  const isMythicCrest = isWyrm || isAbyss || isVampire || isRonin;
  const isArcane = theme === "arcane" && !customTheme;

  const shape = customTheme
    ? customTheme.emblem_shape
    : theme === "arcane"
      ? "arcane"
      : theme === "liquid-glass" || theme === "liquid-glass-light"
        ? "glass"
        : "ring";

  const anim: CustomEmblemAnim = customTheme
    ? customTheme.emblem_anim ?? "pulse"
    : theme === "arcane"
      ? "aura"
      : theme === "liquid-glass" || theme === "liquid-glass-light"
        ? "float"
        : "pulse";

  const centerpiece: CenterpieceMode = customTheme
    ? customTheme.centerpiece_mode ?? (emblemUrl ? "emblem" : "mage-ring")
    : "mage-ring";

  const mageVariant: MageVariant =
    customTheme?.mage_variant ??
    (theme === "liquid-glass" || theme === "liquid-glass-light" ? "cyber" : "classic");

  const showMage = centerpiece === "mage" || centerpiece === "mage-ring";
  const showRing = centerpiece === "emblem" || centerpiece === "mage-ring";

  const shortModel = deviceModel.replace(/^ASUS\s+/i, "").replace(/\s+FA\w+$/i, "") || "TUF Gaming";
  const skuMatch = deviceModel.match(/\b([A-Z]{2}\d{3}[A-Z0-9]+)\b/);
  const sku = skuMatch ? skuMatch[1] : "";

  const handleCast = () => {
    setBurstCount((c) => c + 1);
    onClick?.();
  };

  return (
    <div
      className={`portal-emblem-wrap emblem-anim-${anim}`}
      aria-label={`${badge} centerpiece`}
      title={title || "Click Spellbook Mage to cast a spark burst"}
      style={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          position: "relative",
          display: "grid",
          placeItems: "center",
          width: "clamp(206px, 26vh, 282px)",
          height: "clamp(206px, 26vh, 282px)",
        }}
      >
        {/* LIVE 60FPS MAGIC STARDUST & BURST CANVAS */}
        <PortalMagicCanvas burstSignal={burstCount} mood={mageMood} />

        {/* Expanding Energy Aura Rings */}
        {(anim === "aura" || anim === "pulse") && showRing && (
          <>
            <div className="emblem-aura-ring" />
            <div className="emblem-aura-ring emblem-aura-ring-2" />
          </>
        )}

        {/* User-Uploaded Custom Emblem Image/GIF */}
        {emblemUrl && (
          <div
            className={`emblem-media-frame emblem-media-${anim}`}
            style={{
              position: "absolute",
              width: "clamp(150px, 18.5vh, 206px)",
              height: "clamp(150px, 18.5vh, 206px)",
              borderRadius: shape === "hex" || shape === "diamond" ? "18%" : "50%",
              overflow: "hidden",
              border: "1.5px solid color-mix(in srgb, var(--accent) 60%, transparent)",
              boxShadow: "var(--accent-glow), inset 0 0 22px rgba(0, 0, 0, 0.5)",
              pointerEvents: "none",
            }}
          >
            <img
              src={emblemUrl}
              alt={badge}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: "center 25%",
                opacity: showMage ? 0.34 : 0.84,
              }}
            />
            <div
              style={{
                position: "absolute",
                inset: 0,
                background:
                  "radial-gradient(circle at 50% 54%, rgba(6, 10, 16, 0.62) 0%, rgba(6, 10, 16, 0.24) 64%, rgba(6, 10, 16, 0.08) 100%)",
              }}
            />
          </div>
        )}

        {/* 4-LAYER COUNTER-ROTATING CELESTIAL ASTROLABE HALO (skipped for mythic crest themes with bespoke rings) */}
        {!isMythicCrest && showRing && shape !== "none" && (
          <svg
            className={`portal-emblem-svg emblem-svg-${anim}`}
            viewBox="0 0 240 240"
            aria-hidden="true"
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              zIndex: 1,
              pointerEvents: "none",
              overflow: "visible",
            }}
          >
            <defs>
              <linearGradient id="astrolabeSweep" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.95" />
                <stop offset="50%" stopColor="var(--accent-2)" stopOpacity="0.7" />
                <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.05" />
              </linearGradient>
            </defs>

            {/* Layer 1: Celestial Degree Micro-Ticks Ring (slow clockwise) */}
            <g className="spin-slow" style={{ transformOrigin: "120px 120px" }}>
              <circle cx="120" cy="120" r="112" fill="none" stroke="var(--accent)" strokeOpacity="0.18" strokeWidth="1" />
              {Array.from({ length: 24 }, (_, i) => {
                const rad = (i / 24) * Math.PI * 2;
                const major = i % 6 === 0;
                const r1 = major ? 104 : 108;
                const r2 = 113;
                return (
                  <line
                    key={i}
                    x1={120 + Math.cos(rad) * r1}
                    y1={120 + Math.sin(rad) * r1}
                    x2={120 + Math.cos(rad) * r2}
                    y2={120 + Math.sin(rad) * r2}
                    stroke={major ? "var(--accent-2)" : "var(--accent)"}
                    strokeOpacity={major ? 0.85 : 0.35}
                    strokeWidth={major ? 1.8 : 1}
                  />
                );
              })}
              {/* 4 Cardinal Diamond Markers */}
              {[0, 90, 180, 270].map((deg) => (
                <polygon
                  key={deg}
                  points="120,4 123,9 120,14 117,9"
                  fill="var(--accent-2)"
                  fillOpacity="0.85"
                  transform={`rotate(${deg} 120 120)`}
                />
              ))}
            </g>

            {/* Layer 2: Chasing Orbital Light Comet Arc */}
            <g className="astrolabe-comet" style={{ transformOrigin: "120px 120px" }}>
              <circle
                cx="120"
                cy="120"
                r="102"
                fill="none"
                stroke="url(#astrolabeSweep)"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeDasharray="95 560"
              />
              <circle cx="120" cy="18" r="3.4" fill="var(--accent-2)" />
            </g>

            {/* Layer 3: Theme-Specific Sacred Frame Geometry */}
            {(shape === "arcane" || shape === "ring") && (
              <g fill="none">
                <circle cx="120" cy="120" r="96" stroke="var(--accent)" strokeOpacity="0.48" strokeWidth="1.3" strokeDasharray="10 7" className="spin-rev" style={{ transformOrigin: "120px 120px" }} />
                {shape === "arcane" && (
                  <polygon
                    points="120,22 205,120 120,218 35,120"
                    stroke="var(--accent-2)"
                    strokeOpacity="0.28"
                    strokeWidth="1.1"
                    className="spin-rev"
                    style={{ transformOrigin: "120px 120px" }}
                  />
                )}
              </g>
            )}

            {shape === "glass" && (
              <circle cx="120" cy="120" r="98" fill="none" stroke="url(#astrolabeSweep)" strokeWidth="2.2" />
            )}

            {shape === "hex" && (
              <g fill="none">
                <polygon points="120,16 210,68 210,172 120,224 30,172 30,68" stroke="var(--accent)" strokeOpacity="0.72" strokeWidth="1.8" />
                <polygon points="120,28 199,74 199,166 120,212 41,166 41,74" stroke="var(--accent-2)" strokeOpacity="0.34" strokeWidth="1.1" strokeDasharray="8 6" className="spin-rev" style={{ transformOrigin: "120px 120px" }} />
              </g>
            )}

            {shape === "shield" && (
              <g fill="none">
                <path d="M120,16 L204,50 V122 C204,174 166,208 120,226 C74,208 36,174 36,122 V50 Z" stroke="var(--accent)" strokeOpacity="0.72" strokeWidth="1.8" />
                <path d="M120,28 L192,58 V120 C192,166 158,196 120,212 C82,196 48,166 48,120 V58 Z" stroke="var(--accent-2)" strokeOpacity="0.34" strokeWidth="1.1" />
              </g>
            )}

            {shape === "diamond" && (
              <g fill="none">
                <polygon points="120,14 226,120 120,226 14,120" stroke="var(--accent)" strokeOpacity="0.72" strokeWidth="1.8" />
                <polygon points="120,30 210,120 120,210 30,120" stroke="var(--accent-2)" strokeOpacity="0.34" strokeWidth="1.1" />
              </g>
            )}

            {shape === "star" && (
              <polygon
                points="120,16 141,89 216,89 156,133 178,206 120,162 62,206 84,133 24,89 99,89"
                fill="none"
                stroke="var(--accent)"
                strokeOpacity="0.68"
                strokeWidth="1.5"
              />
            )}

            {shape === "arcane" && (
              <g className="arcane-ring-vines" fill="none">
                {/* Curling living enchanted vines wrapping the central astrolabe ring */}
                <path
                  d="M42,72 C24,96 24,144 46,174 C58,190 78,202 102,206"
                  stroke={performanceMode === "turbo" ? "#F472B6" : "#34D399"}
                  strokeOpacity="0.65"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <path
                  d="M198,72 C216,96 216,144 194,174 C182,190 162,202 138,206"
                  stroke={performanceMode === "turbo" ? "#F472B6" : "#34D399"}
                  strokeOpacity="0.65"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <path d="M30,118 Q18,110 24,126 Q34,128 30,118 Z" fill={performanceMode === "turbo" ? "#FACC15" : "#34D399"} fillOpacity="0.55" />
                <path d="M210,118 Q222,110 216,126 Q206,128 210,118 Z" fill={performanceMode === "turbo" ? "#FACC15" : "#34D399"} fillOpacity="0.55" />
                <circle className="arcane-rune-bud" cx="44" cy="84" r="3" fill={performanceMode === "turbo" ? "#FACC15" : "#7BE6EA"} />
                <circle className="arcane-rune-bud" cx="196" cy="84" r="3" fill={performanceMode === "turbo" ? "#FACC15" : "#7BE6EA"} />
                <circle className="arcane-rune-bud" cx="62" cy="188" r="2.6" fill={performanceMode === "turbo" ? "#F472B6" : "#C8A4FF"} />
                <circle className="arcane-rune-bud" cx="178" cy="188" r="2.6" fill={performanceMode === "turbo" ? "#F472B6" : "#C8A4FF"} />
              </g>
            )}

            {anim === "orbit" && (
              <g className="emblem-orbit-group" style={{ transformOrigin: "120px 120px" }}>
                <circle cx="120" cy="14" r="5" fill="var(--accent)" />
                <circle cx="120" cy="14" r="11" fill="var(--accent)" fillOpacity="0.28" />
                <circle cx="120" cy="226" r="4.5" fill="var(--accent-2)" />
                <circle cx="120" cy="226" r="10" fill="var(--accent-2)" fillOpacity="0.26" />
              </g>
            )}
          </svg>
        )}

        {/* BESPOKE SIGNATURE CENTERPIECES: DRAGON, ABYSS, VAMPIRE, RONIN, ARCANE WAIFU SORCERESS, OR MODULAR MAGE */}
        {isWyrm ? (
          <div style={{ position: "relative", zIndex: 2, width: "100%", height: "100%", display: "grid", placeItems: "center" }}>
            <AlabasterWyrmCrest mode={performanceMode} loadPct={loadPct} fanRpm={fanRpm} size={252} onClick={handleCast} />
          </div>
        ) : isAbyss ? (
          <div style={{ position: "relative", zIndex: 2, width: "100%", height: "100%", display: "grid", placeItems: "center" }}>
            <AbyssalDeepCrest mode={performanceMode} loadPct={loadPct} fanRpm={fanRpm} size={244} onClick={handleCast} />
          </div>
        ) : isVampire ? (
          <div style={{ position: "relative", zIndex: 2, width: "100%", height: "100%", display: "grid", placeItems: "center" }}>
            <CrimsonNocturneCrest mode={performanceMode} loadPct={loadPct} fanRpm={fanRpm} size={248} onClick={handleCast} />
          </div>
        ) : isRonin ? (
          <div style={{ position: "relative", zIndex: 2, width: "100%", height: "100%", display: "grid", placeItems: "center" }}>
            <NeonRoninCrest mode={performanceMode} loadPct={loadPct} fanRpm={fanRpm} size={240} onClick={handleCast} />
          </div>
        ) : isArcane ? (
          <div style={{ position: "relative", zIndex: 2, width: "96%", height: "96%" }}>
            <ArcaneSorceressMage
              mood={mageMood}
              loadPct={loadPct}
              fanRpm={fanRpm}
              soundEnabled={soundEnabled}
              onBattery={onBattery}
              onCast={handleCast}
            />
          </div>
        ) : showMage && (
          <div style={{ position: "relative", zIndex: 2, width: "90%", height: "90%" }}>
            <SpellbookMage
              variant={mageVariant}
              hairStyle={customTheme?.mage_hair_style}
              hairHex={customTheme?.mage_hair_hex}
              headgear={customTheme?.mage_headgear}
              backFx={customTheme?.mage_back_fx}
              weapon={customTheme?.mage_weapon}
              faceMark={customTheme?.mage_face_mark}
              eyeLeftHex={customTheme?.mage_eye_left_hex}
              eyeRightHex={customTheme?.mage_eye_right_hex}
              cloakHex={customTheme?.mage_cloak_hex}
              trimHex={customTheme?.mage_trim_hex}
              familiar={customTheme?.mage_familiar}
              expression={customTheme?.mage_expression}
              overdriveEnabled={customTheme?.mage_overdrive_enabled}
              overdriveHeadgear={customTheme?.mage_overdrive_headgear}
              overdriveBackFx={customTheme?.mage_overdrive_back_fx}
              overdriveWeapon={customTheme?.mage_overdrive_weapon}
              overdriveFaceMark={customTheme?.mage_overdrive_face_mark}
              overdriveEyeHex={customTheme?.mage_overdrive_eye_hex}
              mood={mageMood}
              loadPct={loadPct}
              fanRpm={fanRpm}
              soundEnabled={soundEnabled}
              onBattery={onBattery}
              arcaneEnchanted={isArcane}
              onCast={handleCast}
            />
          </div>
        )}

        {/* Centered Device Label ONLY when in pure "emblem" mode */}
        {!showMage && (
          <div
            style={{
              position: "absolute",
              zIndex: 2,
              textAlign: "center",
              pointerEvents: "none",
              padding: "0 14px",
              textShadow: emblemUrl ? "0 2px 10px rgba(0, 0, 0, 0.9)" : undefined,
            }}
          >
            <div style={{ fontFamily: "var(--font-display)", fontSize: "clamp(16px, 2.2vh, 21px)", fontWeight: 800, color: emblemUrl ? "#FFFFFF" : "var(--text-primary)" }}>
              {shortModel}
            </div>
            <div style={{ fontSize: 10.5, fontWeight: 600, color: emblemUrl ? "rgba(240,246,255,0.85)" : "var(--text-muted)", marginTop: 2 }}>
              {sku ? `${sku} · ` : ""}{biosVersion}
            </div>
            <div style={{ fontSize: 10.5, fontWeight: 700, color: "var(--accent)", letterSpacing: "0.08em", textTransform: "uppercase", marginTop: 5 }}>
              {badge}
            </div>
          </div>
        )}
      </div>

      {/* Sleek Luminous Hardware Identity Pill beneath the Code Mage */}
      {showMage && (
        <div
          style={{
            marginTop: -4,
            padding: "4px 13px",
            borderRadius: 999,
            background: "color-mix(in srgb, var(--bg-card) 88%, transparent)",
            border: "1px solid color-mix(in srgb, var(--accent) 34%, var(--border-subtle))",
            boxShadow: "0 4px 18px rgba(0, 0, 0, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.1)",
            backdropFilter: "blur(12px)",
            display: "inline-flex",
            alignItems: "center",
            gap: 7,
            fontSize: 10.5,
            position: "relative",
            zIndex: 4,
          }}
        >
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: "50%",
              background: mageMood === "overdrive" ? "#F97316" : "var(--accent-2)",
              boxShadow: `0 0 8px ${mageMood === "overdrive" ? "#F97316" : "var(--accent-2)"}`,
            }}
          />
          <span style={{ fontWeight: 800, color: "var(--text-primary)" }}>{shortModel}</span>
          <span style={{ opacity: 0.35 }}>·</span>
          <span style={{ color: "var(--text-muted)", fontWeight: 600 }}>{biosVersion}</span>
          <span style={{ opacity: 0.35 }}>·</span>
          <span style={{ color: "var(--accent)", fontWeight: 800, letterSpacing: "0.06em", textTransform: "uppercase", fontSize: 9.5 }}>
            {badge}
          </span>
        </div>
      )}
    </div>
  );
}
