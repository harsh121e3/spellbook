import { useEffect, useRef } from "react";
import { listen } from "@tauri-apps/api/event";
import { isTauri } from "../api";
import type { CustomParticleKind, CustomTheme, PerformanceMode, ThemeId } from "../types";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  rot: number;
  vRot: number;
  kindIdx: number; // 0 = frost scale diamond, 1 = 6-point astral snow, 2 = gold glint shard
  alt: boolean;
}

function resolveParticleKind(theme: ThemeId, customTheme?: CustomTheme): CustomParticleKind {
  if (customTheme) return customTheme.particles || "none";
  if (theme === "alabaster-wyrm") return "frost-scales";
  if (theme === "abyssal-deep") return "bubbles";
  if (theme === "crimson-nocturne") return "petals";
  if (theme === "neon-ronin") return "data";
  if (theme === "arcane") return "arcane";
  if (theme === "liquid-glass" || theme === "liquid-glass-light") return "glass";
  return "none";
}

export function WorldParticles({
  theme,
  customTheme,
  performanceMode = "balanced",
  fanRpm = 2000,
}: {
  theme: ThemeId;
  customTheme?: CustomTheme;
  performanceMode?: PerformanceMode;
  fanRpm?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const perfRef = useRef<PerformanceMode>(performanceMode);
  const fanRef = useRef<number>(fanRpm);
  perfRef.current = performanceMode;
  fanRef.current = fanRpm;

  const kind = resolveParticleKind(theme, customTheme);
  const density =
    customTheme?.particle_density ??
    (kind === "frost-scales"
      ? 42
      : kind === "bubbles"
        ? 34
        : kind === "petals"
          ? 28
          : kind === "rain" || kind === "data"
            ? 32
            : kind === "glass"
              ? 12
              : 24);
  const speedMul = Math.max(0.2, Math.min(3, (customTheme?.particle_speed ?? 100) / 100));

  useEffect(() => {
    if (kind === "none") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let lastDraw = 0;
    let windowVisible = true;
    let windowFocused = typeof document !== "undefined" ? document.hasFocus() : true;
    let disposed = false;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let drawFrame: (now: number) => void = () => {};

    // Cache CSS theme variables instead of calling getComputedStyle() 33x/sec inside rAF!
    const readThemeColors = () => {
      const styles = getComputedStyle(document.documentElement);
      return {
        accent: styles.getPropertyValue("--accent").trim() || "#E8F4FF",
        accent2: styles.getPropertyValue("--accent-2").trim() || "#7AD7F0",
        gold: styles.getPropertyValue("--wyrm-gold").trim() || "#D4AF37",
      };
    };
    let cachedColors = readThemeColors();

    const shouldRun = () => !disposed && windowVisible && windowFocused && !document.hidden;
    const stopLoop = () => {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };
    const syncLoop = () => {
      document.documentElement.classList.toggle("window-hidden", !windowVisible || document.hidden);
      if (shouldRun()) {
        cachedColors = readThemeColors();
        if (rafId === 0) {
          lastDraw = 0;
          rafId = window.requestAnimationFrame(drawFrame);
        }
      } else {
        stopLoop();
      }
    };

    const onBlur = () => {
      windowFocused = false;
      syncLoop();
    };
    const onFocus = () => {
      windowFocused = true;
      windowVisible = true;
      syncLoop();
    };
    const onVis = () => {
      syncLoop();
    };
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVis);

    let unlistenVis: (() => void) | null = null;
    if (isTauri()) {
      listen<boolean>("window-visibility", (ev) => {
        windowVisible = Boolean(ev.payload);
        if (windowVisible) windowFocused = true;
        syncLoop();
      })
        .then((fn) => {
          if (disposed) {
            fn();
          } else {
            unlistenVis = fn;
          }
        })
        .catch(() => {});
    }

    const SCALE = 0.5; // 50% backing resolution cuts canvas GPU/RAM by 75% with identical soft glow
    const resize = () => {
      width = Math.max(320, window.innerWidth);
      height = Math.max(240, window.innerHeight);
      canvas.width = Math.max(160, Math.round(width * SCALE));
      canvas.height = Math.max(120, Math.round(height * SCALE));
      ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const count = Math.max(6, Math.min(80, Math.round(density)));
    const particles: Particle[] = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (kind === "rain" ? -0.9 : (Math.random() - 0.5) * 0.5) * speedMul,
      vy:
        (kind === "rain"
          ? 7.5 + Math.random() * 4.5
          : kind === "bubbles"
            ? -(0.55 + Math.random() * 1.15)
            : kind === "petals"
              ? 0.45 + Math.random() * 0.75
              : kind === "embers" || kind === "sparks" || kind === "arcane"
                ? -(0.4 + Math.random() * 1.1)
                : kind === "ash"
                  ? 0.35 + Math.random() * 0.7
                  : 0.4 + Math.random() * 0.7) * speedMul,
      size:
        kind === "glass"
          ? 18 + Math.random() * 28
          : kind === "bubbles"
            ? 2.8 + Math.random() * 6.5
            : kind === "petals"
              ? 3.8 + Math.random() * 4.5
              : kind === "rain"
                ? 14 + Math.random() * 14
                : kind === "frost-scales"
                  ? 2.2 + Math.random() * 4.2
                  : 1.5 + Math.random() * 2.8,
      alpha:
        kind === "glass"
          ? 0.06 + Math.random() * 0.06
          : kind === "frost-scales"
            ? 0.28 + Math.random() * 0.52
            : 0.2 + Math.random() * 0.45,
      phase: Math.random() * Math.PI * 2,
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.035,
      kindIdx: i % 7 === 0 ? 2 : i % 2 === 0 ? 0 : 1,
      alt: i % 3 === 0,
    }));

    drawFrame = (now: number) => {
      rafId = 0;
      if (!shouldRun()) return;
      rafId = window.requestAnimationFrame(drawFrame);
      if (now - lastDraw < 42) return;
      lastDraw = now;

      const { accent, accent2, gold } = cachedColors;

      ctx.clearRect(0, 0, width, height);

      const mode = perfRef.current;
      const rpm = fanRef.current;
      const isApexSurge = mode === "turbo" || rpm >= 3200;
      const isSoaringSwirl = !isApexSurge && (mode === "balanced" || mode === "custom");
      const surgeBoost = Math.max(1, Math.min(2.6, 1 + Math.max(0, rpm - 2400) / 2600));

      for (const p of particles) {
        p.phase += isApexSurge ? 0.065 : isSoaringSwirl ? 0.045 : 0.025;
        p.rot += p.vRot * (isApexSurge ? 2.4 : isSoaringSwirl ? 1.4 : 0.7);

        if (kind === "frost-scales") {
          if (isApexSurge) {
            // APEX BREATH / HIGH FAN SPEED: razor frost-scales surge rapidly upward!
            const targetVx = Math.sin(p.phase * 1.4) * 1.15 * surgeBoost;
            const targetVy = -(2.4 + (p.size / 6) * 2.2) * surgeBoost * speedMul;
            p.vx += (targetVx - p.vx) * 0.12;
            p.vy += (targetVy - p.vy) * 0.12;
          } else if (isSoaringSwirl) {
            // SOARING (BALANCED): sweeping glacial wind swirling laterally
            const targetVx = (1.55 + Math.cos(p.phase * 0.7) * 0.65) * speedMul;
            const targetVy = Math.sin(p.phase * 1.1) * 0.95 * speedMul;
            p.vx += (targetVx - p.vx) * 0.09;
            p.vy += (targetVy - p.vy) * 0.09;
          } else {
            // DORMANT (SILENT): calm, gentle downward astral snow drift
            const targetVx = Math.sin(p.phase * 0.8) * 0.42 * speedMul;
            const targetVy = (0.38 + (p.size / 7) * 0.45) * speedMul;
            p.vx += (targetVx - p.vx) * 0.08;
            p.vy += (targetVy - p.vy) * 0.08;
          }
          p.x += p.vx;
          p.y += p.vy;
        } else if (kind === "bubbles") {
          const tideBoost = isApexSurge ? 2.1 : isSoaringSwirl ? 1.25 : 0.75;
          p.x += Math.sin(p.phase * 1.2) * 0.65 * speedMul;
          p.y += p.vy * tideBoost;
        } else if (kind === "petals") {
          const wind = isApexSurge ? 1.8 : isSoaringSwirl ? 1.1 : 0.65;
          p.x += (Math.sin(p.phase) * 0.95 + 0.35) * wind * speedMul;
          p.y += p.vy * wind;
        } else {
          p.x += p.vx + (kind === "fireflies" || kind === "ash" ? Math.sin(p.phase) * 0.4 : 0);
          p.y += p.vy;
        }

        if (p.y < -40) {
          p.y = height + 30;
          p.x = Math.random() * width;
        } else if (p.y > height + 40) {
          p.y = -30;
          p.x = Math.random() * width;
        }
        if (p.x < -40) p.x = width + 30;
        if (p.x > width + 40) p.x = -30;

        ctx.save();

        if (kind === "frost-scales") {
          const twinkle = 0.55 + 0.45 * Math.sin(p.phase * 1.8);
          ctx.globalAlpha = Math.min(0.95, p.alpha * (isApexSurge ? 1.18 : 0.92) * twinkle);
          const col = p.kindIdx === 2 ? gold : p.alt ? accent2 : accent;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = col;
          ctx.strokeStyle = col;
          ctx.shadowColor = col;
          ctx.shadowBlur = isApexSurge ? 9 : 5;

          if (p.kindIdx === 0) {
            // Faceted razor crystalline dragon frost-scale diamond
            const s = p.size;
            ctx.beginPath();
            ctx.moveTo(0, -s * 1.45);
            ctx.lineTo(s * 0.72, 0);
            ctx.lineTo(0, s * 1.45);
            ctx.lineTo(-s * 0.72, 0);
            ctx.closePath();
            ctx.fill();
            ctx.lineWidth = 0.7;
            ctx.strokeStyle = "#FFFFFF";
            ctx.stroke();
          } else if (p.kindIdx === 1) {
            // 6-ray astral frost crystal star
            const s = p.size * 1.1;
            ctx.lineWidth = 1.05;
            for (let ray = 0; ray < 3; ray++) {
              const a = (ray * Math.PI) / 3;
              ctx.beginPath();
              ctx.moveTo(Math.cos(a) * -s, Math.sin(a) * -s);
              ctx.lineTo(Math.cos(a) * s, Math.sin(a) * s);
              ctx.stroke();
            }
          } else {
            // Antique-gold astral shard glint
            const s = p.size * 0.9;
            ctx.beginPath();
            ctx.moveTo(0, -s * 1.6);
            ctx.lineTo(s * 0.4, -s * 0.4);
            ctx.lineTo(s * 1.6, 0);
            ctx.lineTo(s * 0.4, s * 0.4);
            ctx.lineTo(0, s * 1.6);
            ctx.lineTo(-s * 0.4, s * 0.4);
            ctx.lineTo(-s * 1.6, 0);
            ctx.lineTo(-s * 0.4, -s * 0.4);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();
          continue;
        }

        const color = p.alt ? accent2 : accent;
        ctx.globalAlpha =
          kind === "fireflies" || kind === "arcane"
            ? p.alpha * (0.55 + 0.45 * Math.sin(p.phase * 1.6))
            : p.alpha;

        if (kind === "rain") {
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - 2, p.y + p.size);
          ctx.stroke();
        } else if (kind === "data") {
          ctx.fillStyle = color;
          ctx.fillRect(p.x, p.y, 2, p.size * 5);
        } else if (kind === "glass") {
          const grad = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, p.size);
          grad.addColorStop(0, color);
          grad.addColorStop(1, "transparent");
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else if (kind === "bubbles") {
          // Glossy bioluminescent deep-sea bubbles with specular droplet crescent
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.1;
          ctx.shadowColor = color;
          ctx.shadowBlur = 6;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = color;
          ctx.globalAlpha *= 0.25;
          ctx.fill();
          ctx.globalAlpha = Math.min(0.95, p.alpha * 1.4);
          ctx.fillStyle = "#FFFFFF";
          ctx.beginPath();
          ctx.arc(p.x - p.size * 0.32, p.y - p.size * 0.32, Math.max(0.8, p.size * 0.22), 0, Math.PI * 2);
          ctx.fill();
        } else if (kind === "petals") {
          // Fluttering gothic crimson rose petals & moonlit gold dust
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.scale(1, 0.55 + 0.45 * Math.abs(Math.sin(p.phase)));
          const petalCol = p.kindIdx === 2 ? accent2 : accent;
          ctx.fillStyle = petalCol;
          ctx.shadowColor = petalCol;
          ctx.shadowBlur = 6;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size * 1.15, p.size * 0.62, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (kind === "arcane") {
          // Living enchanted spore/mana motes + rotating glyph diamonds reacting to mode!
          const arcaneCol = isApexSurge
            ? p.kindIdx === 2
              ? "#FACC15"
              : "#F472B6"
            : isSoaringSwirl
              ? p.alt
                ? "#34D399"
                : accent
              : p.alt
                ? accent2
                : accent;
          ctx.translate(p.x, p.y);
          ctx.fillStyle = arcaneCol;
          ctx.strokeStyle = arcaneCol;
          ctx.shadowColor = arcaneCol;
          ctx.shadowBlur = isApexSurge ? 9 : 5;
          if (p.kindIdx === 0) {
            ctx.beginPath();
            ctx.arc(0, 0, p.size * (isApexSurge ? 1.15 : 0.9), 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.lineWidth = 1.1;
            ctx.rotate(p.phase * (isApexSurge ? 0.9 : 0.4));
            ctx.strokeRect(-p.size, -p.size, p.size * 2, p.size * 2);
          }
        } else {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    };

    syncLoop();
    return () => {
      disposed = true;
      stopLoop();
      if (unlistenVis) unlistenVis();
      window.removeEventListener("resize", resize);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [kind, theme, density, speedMul]);

  if (kind === "none") return null;
  return (
    <canvas
      ref={canvasRef}
      className="world-particles-canvas"
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        width: "100vw",
        height: "100vh",
        pointerEvents: "none",
        zIndex: 1,
      }}
    />
  );
}
