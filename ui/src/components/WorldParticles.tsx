import { useEffect, useRef } from "react";
import type { CustomParticleKind, CustomTheme, ThemeId } from "../types";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  alt: boolean;
}

function resolveParticleKind(theme: ThemeId, customTheme?: CustomTheme): CustomParticleKind {
  if (customTheme) return customTheme.particles || "none";
  if (theme === "arcane") return "arcane";
  if (theme === "liquid-glass" || theme === "liquid-glass-light") return "glass";
  return "none";
}

export function WorldParticles({ theme, customTheme }: { theme: ThemeId; customTheme?: CustomTheme }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const kind = resolveParticleKind(theme, customTheme);
  const density = customTheme?.particle_density ?? (kind === "rain" ? 36 : kind === "glass" ? 10 : 22);
  const speedMul = Math.max(0.2, Math.min(3, (customTheme?.particle_speed ?? 100) / 100));

  useEffect(() => {
    if (kind === "none") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let lastDraw = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;

    const resize = () => {
      width = Math.max(320, window.innerWidth);
      height = Math.max(240, window.innerHeight);
      canvas.width = width;
      canvas.height = height;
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
          : kind === "embers" || kind === "sparks" || kind === "arcane"
            ? -(0.4 + Math.random() * 1.1)
            : kind === "ash"
              ? 0.35 + Math.random() * 0.7
              : (Math.random() - 0.5) * 0.45) * speedMul,
      size:
        kind === "glass"
          ? 18 + Math.random() * 28
          : kind === "rain"
            ? 14 + Math.random() * 14
            : 1.5 + Math.random() * 2.8,
      alpha: kind === "glass" ? 0.06 + Math.random() * 0.06 : 0.2 + Math.random() * 0.45,
      phase: Math.random() * Math.PI * 2,
      alt: i % 3 === 0,
    }));

    const draw = (now: number) => {
      rafId = window.requestAnimationFrame(draw);
      if (document.hidden || now - lastDraw < 33) return;
      lastDraw = now;

      const styles = getComputedStyle(document.documentElement);
      const accent = styles.getPropertyValue("--accent").trim() || "#6EA8FF";
      const accent2 = styles.getPropertyValue("--accent-2").trim() || "#5EEAD4";

      ctx.clearRect(0, 0, width, height);

      for (const p of particles) {
        p.phase += 0.035;
        p.x += p.vx + (kind === "fireflies" || kind === "ash" ? Math.sin(p.phase) * 0.4 : 0);
        p.y += p.vy;

        if (p.y < -40) {
          p.y = height + 30;
          p.x = Math.random() * width;
        } else if (p.y > height + 40) {
          p.y = -30;
          p.x = Math.random() * width;
        }
        if (p.x < -40) p.x = width + 30;
        if (p.x > width + 40) p.x = -30;

        const color = p.alt ? accent2 : accent;
        ctx.save();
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
        } else if (kind === "arcane") {
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.1;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.phase * 0.4);
          ctx.strokeRect(-p.size, -p.size, p.size * 2, p.size * 2);
        } else {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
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
