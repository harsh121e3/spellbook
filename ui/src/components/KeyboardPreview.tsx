import { useCallback, useEffect, useRef, useState } from "react";
import { Sparkles, Waves } from "lucide-react";
import type { AuraConfig, GpuMode } from "../types";

interface KeyDef {
  label: string;
  code?: string;
  w?: number;
  wasd?: boolean;
}

const MACRO_ROW: KeyDef[] = [
  { label: "VOL-", w: 1.2 },
  { label: "VOL+", w: 1.2 },
  { label: "MIC", w: 1.2 },
  { label: "SPELL", w: 1.35 },
];

const MAIN_ROWS: KeyDef[][] = [
  [
    { label: "ESC", code: "Escape", w: 1.1 },
    { label: "F1", code: "F1" }, { label: "F2", code: "F2" }, { label: "F3", code: "F3" }, { label: "F4", code: "F4" },
    { label: "F5", code: "F5" }, { label: "F6", code: "F6" }, { label: "F7", code: "F7" }, { label: "F8", code: "F8" },
    { label: "F9", code: "F9" }, { label: "F10", code: "F10" }, { label: "F11", code: "F11" }, { label: "F12", code: "F12" },
    { label: "DEL", code: "Delete", w: 1.15 },
  ],
  [
    { label: "~", code: "Backquote" },
    { label: "1", code: "Digit1" }, { label: "2", code: "Digit2" }, { label: "3", code: "Digit3" }, { label: "4", code: "Digit4" },
    { label: "5", code: "Digit5" }, { label: "6", code: "Digit6" }, { label: "7", code: "Digit7" }, { label: "8", code: "Digit8" },
    { label: "9", code: "Digit9" }, { label: "0", code: "Digit0" }, { label: "-", code: "Minus" }, { label: "=", code: "Equal" },
    { label: "BKSP", code: "Backspace", w: 1.8 },
  ],
  [
    { label: "TAB", code: "Tab", w: 1.45 },
    { label: "Q", code: "KeyQ" }, { label: "W", code: "KeyW", wasd: true }, { label: "E", code: "KeyE" }, { label: "R", code: "KeyR" },
    { label: "T", code: "KeyT" }, { label: "Y", code: "KeyY" }, { label: "U", code: "KeyU" }, { label: "I", code: "KeyI" },
    { label: "O", code: "KeyO" }, { label: "P", code: "KeyP" }, { label: "[", code: "BracketLeft" }, { label: "]", code: "BracketRight" },
    { label: "\\", code: "Backslash", w: 1.35 },
  ],
  [
    { label: "CAPS", code: "CapsLock", w: 1.7 },
    { label: "A", code: "KeyA", wasd: true }, { label: "S", code: "KeyS", wasd: true }, { label: "D", code: "KeyD", wasd: true },
    { label: "F", code: "KeyF" }, { label: "G", code: "KeyG" }, { label: "H", code: "KeyH" }, { label: "J", code: "KeyJ" },
    { label: "K", code: "KeyK" }, { label: "L", code: "KeyL" }, { label: ";", code: "Semicolon" }, { label: "'", code: "Quote" },
    { label: "ENTER", code: "Enter", w: 2.1 },
  ],
  [
    { label: "SHIFT", code: "ShiftLeft", w: 2.2 },
    { label: "Z", code: "KeyZ" }, { label: "X", code: "KeyX" }, { label: "C", code: "KeyC" }, { label: "V", code: "KeyV" },
    { label: "B", code: "KeyB" }, { label: "N", code: "KeyN" }, { label: "M", code: "KeyM" }, { label: ",", code: "Comma" },
    { label: ".", code: "Period" }, { label: "/", code: "Slash" }, { label: "SHIFT", code: "ShiftRight", w: 2.1 },
  ],
  [
    { label: "CTRL", code: "ControlLeft", w: 1.25 },
    { label: "FN", w: 1.0 },
    { label: "WIN", code: "MetaLeft", w: 1.05 },
    { label: "ALT", code: "AltLeft", w: 1.15 },
    { label: "SPACE", code: "Space", w: 5.2 },
    { label: "ALT", code: "AltRight", w: 1.1 },
    { label: "CTRL", code: "ControlRight", w: 1.1 },
    { label: "←", code: "ArrowLeft", w: 0.9 },
    { label: "↑↓", code: "ArrowDown", w: 0.95 },
    { label: "→", code: "ArrowRight", w: 0.9 },
  ],
];

const NUMPAD_ROWS: KeyDef[][] = [
  [{ label: "PGU" }, { label: "PGD" }, { label: "HOM" }, { label: "END" }],
  [{ label: "NUM", code: "NumLock" }, { label: "/", code: "NumpadDivide" }, { label: "*", code: "NumpadMultiply" }, { label: "-", code: "NumpadSubtract" }],
  [{ label: "7", code: "Numpad7" }, { label: "8", code: "Numpad8" }, { label: "9", code: "Numpad9" }, { label: "+", code: "NumpadAdd" }],
  [{ label: "4", code: "Numpad4" }, { label: "5", code: "Numpad5" }, { label: "6", code: "Numpad6" }, { label: "+", code: "NumpadAdd" }],
  [{ label: "1", code: "Numpad1" }, { label: "2", code: "Numpad2" }, { label: "3", code: "Numpad3" }, { label: "ENT", code: "NumpadEnter" }],
  [{ label: "0", code: "Numpad0", w: 2.08 }, { label: ".", code: "NumpadDecimal" }, { label: "ENT", code: "NumpadEnter" }],
];

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6) return [120, 210, 255];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return [120, 210, 255];
  return [r, g, b];
}

function rgbStr(r: number, g: number, b: number, a = 1): string {
  const rr = Math.round(Math.max(0, Math.min(255, r)));
  const gg = Math.round(Math.max(0, Math.min(255, g)));
  const bb = Math.round(Math.max(0, Math.min(255, b)));
  return a >= 0.999 ? `rgb(${rr}, ${gg}, ${bb})` : `rgba(${rr}, ${gg}, ${bb}, ${a.toFixed(2)})`;
}

function mixRgb(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  const k = Math.max(0, Math.min(1, t));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let rp = 0, gp = 0, bp = 0;
  if (h < 60) [rp, gp, bp] = [c, x, 0];
  else if (h < 120) [rp, gp, bp] = [x, c, 0];
  else if (h < 180) [rp, gp, bp] = [0, c, x];
  else if (h < 240) [rp, gp, bp] = [0, x, c];
  else if (h < 300) [rp, gp, bp] = [x, 0, c];
  else [rp, gp, bp] = [c, 0, x];
  return [(rp + m) * 255, (gp + m) * 255, (bp + m) * 255];
}

function liftDisplayRgb([r, g, b]: [number, number, number]): [number, number, number] {
  const peak = Math.max(r, g, b);
  if (peak < 16) return [120, 190, 240];
  if (peak < 185) {
    const scale = Math.min(4.2, 185 / peak);
    return [Math.min(255, r * scale), Math.min(255, g * scale), Math.min(255, b * scale)];
  }
  return [r, g, b];
}

interface RippleOrigin {
  id: number;
  row: number;
  col: number;
  ts: number;
  sweep?: boolean;
}

export function KeyboardPreview({
  aura,
  cpuTempC,
  gpuMode = "standard",
  batteryPct = 80,
  liveLightHex = null,
  audioPeakPct = 0,
  windowsAccentHex = "#7AAEFF",
  onToggleOption,
}: {
  aura: AuraConfig;
  cpuTempC?: number | null;
  gpuMode?: GpuMode;
  batteryPct?: number | null;
  liveLightHex?: string | null;
  audioPeakPct?: number;
  windowsAccentHex?: string;
  onToggleOption?: (field: "keycap_glow" | "keyboard_numpad" | "keyboard_iso") => void;
}) {
  const [tick, setTick] = useState(0);
  const [ripples, setRipples] = useState<RippleOrigin[]>([]);
  const [pressedCodes, setPressedCodes] = useState<Record<string, number>>({});
  const [hoverTrails, setHoverTrails] = useState<Record<string, number>>({});
  const [hoverTrailEnabled, setHoverTrailEnabled] = useState(true);
  const [lastKeyLabel, setLastKeyLabel] = useState<string | null>(null);
  const isPointerDownRef = useRef(false);
  const nextRippleIdRef = useRef(1);

  const spawnRipple = useCallback((row: number, col: number, label?: string, sweep = false) => {
    const now = performance.now();
    const id = nextRippleIdRef.current++;
    if (label) setLastKeyLabel(label);
    setRipples((prev) => [...prev.filter((r) => now - r.ts < 1200).slice(-5), { id, row, col, ts: now, sweep }]);
  }, []);

  const triggerSweepWave = useCallback(() => {
    spawnRipple(2.5, -1, "WAVE PULSE", true);
  }, [spawnRipple]);

  // Smooth 24-30 FPS animation tick when any dynamic effect, ripple, or hover trail is active
  useEffect(() => {
    const hasActivity =
      ripples.length > 0 ||
      Object.keys(pressedCodes).length > 0 ||
      Object.keys(hoverTrails).length > 0 ||
      (aura.brightness > 0 &&
        !aura.accent_sync &&
        ["keypressripple", "dualwave", "breathe", "colorcycle", "rainbow", "strobe", "audiopulse", "tempgradient", "heatmap", "aurora", "heartbeat", "ember", "cyberflicker", "typingheat"].includes(aura.mode));
    if (!hasActivity) return;
    const id = window.setInterval(() => {
      setTick((t) => t + 1);
      const now = performance.now();
      setPressedCodes((prev) => {
        let changed = false;
        const next: Record<string, number> = {};
        for (const [k, ts] of Object.entries(prev)) {
          if (now - ts < 360) next[k] = ts;
          else changed = true;
        }
        return changed ? next : prev;
      });
      setHoverTrails((prev) => {
        let changed = false;
        const next: Record<string, number> = {};
        for (const [k, ts] of Object.entries(prev)) {
          if (now - ts < 480) next[k] = ts;
          else changed = true;
        }
        return changed ? next : prev;
      });
      setRipples((prev) => {
        const filtered = prev.filter((r) => now - r.ts < (r.sweep ? 1450 : 1050));
        return filtered.length === prev.length ? prev : filtered;
      });
    }, 42);
    return () => window.clearInterval(id);
  }, [aura.brightness, aura.accent_sync, aura.mode, ripples.length, pressedCodes, hoverTrails]);

  // Global pointer release tracking for drag-paint waves
  useEffect(() => {
    const onUp = () => {
      isPointerDownRef.current = false;
    };
    window.addEventListener("pointerup", onUp);
    return () => window.removeEventListener("pointerup", onUp);
  }, []);

  // Physical keyboard live visualizer works across ALL modes!
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      const now = performance.now();
      if (e.code) {
        setPressedCodes((prev) => ({ ...prev, [e.code]: now }));
      }
      for (let r = 0; r < MAIN_ROWS.length; r++) {
        const c = MAIN_ROWS[r].findIndex((k) => k.code === e.code);
        if (c >= 0) {
          spawnRipple(r, c, MAIN_ROWS[r][c].label);
          return;
        }
      }
      for (let r = 0; r < NUMPAD_ROWS.length; r++) {
        const c = NUMPAD_ROWS[r].findIndex((k) => k.code === e.code);
        if (c >= 0) {
          spawnRipple(r, c + 14, NUMPAD_ROWS[r][c].label);
          return;
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [spawnRipple]);

  const now = performance.now();
  const speedMult = aura.speed === "fast" ? 1.85 : aura.speed === "slow" ? 0.55 : 1;
  const phase = (tick * 0.095 * speedMult) % (Math.PI * 2);

  // Computes expanding multi-ripple energy intensity at (row, col)
  const rippleEnergyAt = (row: number, col: number): number => {
    if (ripples.length === 0) return 0;
    const duration = aura.speed === "fast" ? 420 : aura.speed === "slow" ? 960 : 660;
    let peak = 0;
    for (const rp of ripples) {
      const dur = rp.sweep ? 1100 : duration;
      const dt = (now - rp.ts) / dur;
      if (dt < 0 || dt > 1.35) continue;
      const dist = rp.sweep ? Math.abs(col - (dt * 20 - 1)) : Math.hypot(row - rp.row, (col - rp.col) * 0.68);
      const waveFront = rp.sweep ? 0 : dt * 9.8;
      const spread = rp.sweep ? 3.2 : 2.3;
      const energy = Math.exp(-Math.pow(dist - waveFront, 2) / spread) * Math.max(0, 1 - dt * 0.72);
      if (energy > peak) peak = energy;
    }
    return peak;
  };

  const keyRgb = (row: number, col: number, keyId: string): { rgb: [number, number, number]; boost: number } => {
    if (aura.brightness === 0) return { rgb: [90, 100, 118], boost: 0 };
    const c1 = hexToRgb(aura.color1_hex);
    const c2 = hexToRgb(aura.color2_hex);
    const rpEnergy = rippleEnergyAt(row, col);
    const hoverTs = hoverTrails[keyId];
    const hoverEnergy = hoverTs ? Math.max(0, 1 - (now - hoverTs) / 480) : 0;

    let base: [number, number, number];
    if (aura.accent_sync) {
      base = liftDisplayRgb(hexToRgb(windowsAccentHex || aura.color1_hex));
    } else {
      switch (aura.mode) {
        case "keypressripple": {
          base = liftDisplayRgb(mixRgb(c1, c2, Math.min(1, rpEnergy * 1.15)));
          break;
        }
        case "dualwave": {
          const t = 0.5 + 0.5 * Math.sin(phase - col * 0.34 - row * 0.22);
          base = liftDisplayRgb(mixRgb(c1, c2, t));
          break;
        }
        case "aurora": {
          const w1 = 0.5 + 0.5 * Math.sin(phase * 0.72 + col * 0.28 + Math.sin(row * 0.65));
          const w2 = 0.5 + 0.5 * Math.cos(phase * 1.08 - col * 0.19 + row * 0.42);
          const mid = mixRgb(c1, c2, w1 * 0.7 + w2 * 0.3);
          const crest = Math.max(0, Math.sin(phase * 1.4 + col * 0.45 - row * 0.5)) * 0.26;
          base = liftDisplayRgb(mixRgb(mid, [122, 235, 224], crest));
          break;
        }
        case "heartbeat": {
          const p = ((now * (aura.speed === "fast" ? 1.55 : aura.speed === "slow" ? 0.65 : 1) % 1250) / 1250);
          const lub = Math.exp(-Math.pow((p - 0.14) / 0.055, 2));
          const dub = Math.exp(-Math.pow((p - 0.30) / 0.065, 2)) * 0.82;
          const distCenter = Math.hypot(row - 2.5, (col - 7) * 0.48) / 8;
          const beat = Math.max(0, Math.min(1, (lub + dub) * (1.12 - distCenter * 0.35)));
          base = liftDisplayRgb(mixRgb(c1, c2, beat));
          break;
        }
        case "ember": {
          const s = now / (aura.speed === "fast" ? 320 : aura.speed === "slow" ? 900 : 540);
          const flame =
            0.48 +
            0.26 * Math.sin(s * 1.8 + col * 0.7 + row * 1.1) +
            0.16 * Math.cos(s * 3.7 - col * 1.3 + row * 0.9) +
            0.10 * Math.sin(s * 6.1 + col * 2.1);
          base = liftDisplayRgb(mixRgb(c1, c2, Math.max(0, Math.min(1, flame))));
          break;
        }
        case "cyberflicker": {
          const step = Math.floor(now / (aura.speed === "fast" ? 65 : aura.speed === "slow" ? 185 : 110));
          const hash = ((step * 37 + row * 17 + col * 13) * 2654435761) >>> 24;
          const arc = hash > 234 ? 1 : hash > 212 ? 0.55 : 0;
          base = liftDisplayRgb(mixRgb(c1, c2, arc));
          break;
        }
        case "typingheat": {
          const heat = Math.min(1, ripples.length * 0.24 + Object.keys(pressedCodes).length * 0.35 + rpEnergy * 0.55);
          base = liftDisplayRgb(mixRgb(c1, c2, heat));
          break;
        }
        case "tempgradient": {
          const t = Math.max(0, Math.min(1, ((cpuTempC ?? 52) - 40) / 48));
          const shimmer = 0.06 * Math.sin(phase + col * 0.4);
          base = liftDisplayRgb(mixRgb(c1, c2, Math.max(0, Math.min(1, t + shimmer))));
          break;
        }
        case "heatmap": {
          const t = Math.max(0, Math.min(1, ((cpuTempC ?? 52) - 40) / 48));
          base =
            t <= 0.5
              ? mixRgb([0, 229, 255], [255, 184, 48], t * 2)
              : mixRgb([255, 184, 48], [255, 42, 68], (t - 0.5) * 2);
          break;
        }
        case "gpumode": {
          base =
            gpuMode === "eco"
              ? [46, 229, 157]
              : gpuMode === "optimized"
                ? [178, 132, 255]
                : gpuMode === "ultimate"
                  ? [255, 46, 76]
                  : [0, 229, 255];
          break;
        }
        case "battery": {
          const p = Math.max(0, Math.min(100, batteryPct ?? 80)) / 100;
          base =
            p <= 0.5
              ? mixRgb([255, 42, 68], [255, 184, 48], p * 2)
              : mixRgb([255, 184, 48], [46, 229, 157], (p - 0.5) * 2);
          break;
        }
        case "ambientsync": {
          base = liftDisplayRgb(hexToRgb(liveLightHex ?? aura.color1_hex));
          break;
        }
        case "audiopulse": {
          const peak = Math.max(0.08, Math.min(1, (audioPeakPct ?? 0) / 100));
          const distCenter = Math.abs(col - 7.5) / 8.5;
          const wave = Math.max(0, Math.min(1, peak * 1.25 - distCenter * 0.55 + 0.1 * Math.sin(phase + col * 0.5)));
          base = liftDisplayRgb(mixRgb(c1, c2, wave));
          break;
        }
        case "breathe": {
          const t = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(phase));
          base = mixRgb([26, 30, 44], liftDisplayRgb(c1), t);
          break;
        }
        case "colorcycle":
        case "rainbow": {
          const hue = ((tick * 4.5 * speedMult + col * 14 + row * 8) % 360 + 360) % 360;
          base = hslToRgb(hue, 0.92, 0.63);
          break;
        }
        case "strobe": {
          base = Math.sin(phase * 3) > 0 ? liftDisplayRgb(c1) : [36, 40, 56];
          break;
        }
        default: {
          base = liftDisplayRgb(c1);
          break;
        }
      }
    }

    // Reactive shockwave & hover plasma overlay works interactively across EVERY mode!
    const flareColor: [number, number, number] =
      aura.mode === "keypressripple" ? liftDisplayRgb(c2) : mixRgb(liftDisplayRgb(c2), [255, 255, 255], 0.45);
    const interactiveBoost = Math.min(1, rpEnergy * 0.9 + hoverEnergy * 0.65);
    const finalRgb = interactiveBoost > 0.03 ? mixRgb(base, flareColor, interactiveBoost * 0.72) : base;
    return { rgb: finalRgb, boost: interactiveBoost };
  };

  const ambientRgb = keyRgb(2, 7, "center").rgb;
  const ambientRightRgb = keyRgb(2, 14, "right").rgb;
  const deckGlowCss = rgbStr(
    ambientRgb[0],
    ambientRgb[1],
    ambientRgb[2],
    aura.brightness === 0 ? 0.04 : 0.18 + aura.brightness * 0.08,
  );
  const deckGlowRightCss = rgbStr(
    ambientRightRgb[0],
    ambientRightRgb[1],
    ambientRightRgb[2],
    aura.brightness === 0 ? 0.02 : 0.14 + aura.brightness * 0.07,
  );
  const brightFactor = aura.brightness === 0 ? 0 : 0.5 + aura.brightness * 0.2;

  const renderKey = (k: KeyDef, rIdx: number, kIdx: number, colOffset = 0) => {
    const keyId = `${rIdx}-${kIdx}-${colOffset}`;
    const { rgb, boost } = keyRgb(rIdx, kIdx + colOffset, keyId);
    const isPressed = Boolean(k.code && pressedCodes[k.code]);
    const activeRgb: [number, number, number] = isPressed ? [255, 255, 255] : rgb;
    const borderCol =
      aura.brightness === 0
        ? "rgba(148, 163, 184, 0.25)"
        : rgbStr(activeRgb[0], activeRgb[1], activeRgb[2], Math.min(1, 0.78 + boost * 0.22));
    const legendRgb = mixRgb([245, 248, 255], activeRgb, 0.48);
    const textCol =
      aura.brightness === 0
        ? "rgba(203, 213, 225, 0.62)"
        : rgbStr(legendRgb[0], legendRgb[1], legendRgb[2], 0.99);
    const glowStrength = (aura.keycap_glow ? 0.62 : 0.24) * brightFactor + boost * 0.42;
    const glowCol = rgbStr(activeRgb[0], activeRgb[1], activeRgb[2], Math.min(0.95, glowStrength));
    const innerTint = rgbStr(activeRgb[0], activeRgb[1], activeRgb[2], (k.wasd ? 0.26 : 0.1) + boost * 0.26);
    const isIsoEnter = aura.keyboard_iso && k.label === "ENTER";

    return (
      <div
        key={keyId}
        onPointerDown={() => {
          isPointerDownRef.current = true;
          spawnRipple(rIdx, kIdx + colOffset, k.label);
        }}
        onPointerEnter={() => {
          if (hoverTrailEnabled) {
            setHoverTrails((prev) => ({ ...prev, [keyId]: performance.now() }));
          }
          if (isPointerDownRef.current) {
            spawnRipple(rIdx, kIdx + colOffset, k.label);
          }
        }}
        style={{
          flex: k.w ?? 1,
          height: 32,
          borderRadius: isIsoEnter ? "5px 5px 10px 5px" : 6,
          background: isPressed
            ? rgbStr(activeRgb[0], activeRgb[1], activeRgb[2], 0.42)
            : k.wasd
              ? `linear-gradient(180deg, rgba(255,255,255,0.24) 0%, ${innerTint} 100%)`
              : `linear-gradient(180deg, rgba(25, 30, 44, 0.96) 0%, ${innerTint} 100%)`,
          border: `1.25px solid ${borderCol}`,
          boxShadow:
            aura.brightness === 0
              ? "inset 0 1px 0 rgba(255,255,255,0.06)"
              : aura.keycap_glow || boost > 0.15
                ? `0 0 ${Math.round(8 * brightFactor + 5 + boost * 10)}px ${glowCol}, inset 0 0 ${k.wasd ? 11 : 6}px ${innerTint}, inset 0 1px 0 rgba(255,255,255,0.16)`
                : `inset 0 1px 0 rgba(255,255,255,0.1)`,
          display: "grid",
          placeItems: "center",
          fontSize: 9.5,
          fontWeight: k.wasd ? 800 : 700,
          letterSpacing: "0.02em",
          color: textCol,
          textShadow: aura.brightness > 0 ? `0 0 9px ${glowCol}` : "none",
          cursor: "pointer",
          transform: isPressed
            ? "translateY(2px) scale(0.94)"
            : boost > 0.45
              ? "translateY(-1px) scale(1.02)"
              : "none",
          transition: "transform 0.08s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.06s linear",
          userSelect: "none",
        }}
      >
        {k.label}
      </div>
    );
  };

  return (
    <div
      className="card"
      style={{
        background: "linear-gradient(180deg, rgba(14, 17, 27, 0.96) 0%, rgba(8, 10, 17, 0.99) 100%)",
        border: `1.5px solid ${aura.brightness === 0 ? "var(--border-subtle)" : rgbStr(ambientRgb[0], ambientRgb[1], ambientRgb[2], 0.5)}`,
        boxShadow:
          aura.brightness === 0
            ? "none"
            : `0 12px 38px rgba(0,0,0,0.48), inset 0 0 48px ${deckGlowCss}`,
        position: "relative",
        overflow: "hidden",
        padding: "14px 18px 16px",
      }}
    >
      {/* Dual-zone dynamic RGB chassis underglow aura */}
      {aura.brightness > 0 && (
        <div
          style={{
            position: "absolute",
            inset: "28px 16px 12px",
            borderRadius: 14,
            background: `radial-gradient(ellipse at 32% 52%, ${deckGlowCss} 0%, transparent 66%), radial-gradient(ellipse at 72% 52%, ${deckGlowRightCss} 0%, transparent 66%)`,
            filter: "blur(16px)",
            pointerEvents: "none",
            transition: "background 0.14s linear",
          }}
        />
      )}

      {/* Top interactive TUF deck bar */}
      <div
        style={{
          position: "relative",
          zIndex: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 10,
          gap: 10,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", gap: 6, width: 245 }}>
          {MACRO_ROW.map((k, idx) => renderKey(k, -1, idx))}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          {onToggleOption && (
            <div style={{ display: "inline-flex", alignItems: "center", gap: 4, marginRight: 2 }}>
              {(
                [
                  ["keycap_glow", "Halo", "Outer keycap halo glow & crystal WASD caps"],
                  ["keyboard_numpad", "NumPad", "Show right numeric keypad"],
                  ["keyboard_iso", "ISO", "Switch between ANSI (US) and ISO (EU) Enter"],
                ] as const
              ).map(([field, label, tip]) => (
                <button
                  key={field}
                  type="button"
                  className={`seg-btn ${aura[field] ? "active" : ""}`}
                  style={{ padding: "3px 8px", fontSize: 10 }}
                  title={tip}
                  onClick={() => onToggleOption(field)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            className="seg-btn"
            style={{ padding: "3px 8px", fontSize: 10, display: "inline-flex", alignItems: "center", gap: 4 }}
            onClick={triggerSweepWave}
            title="Send an interactive shockwave across the keyboard preview"
          >
            <Waves size={11} style={{ color: "var(--accent)" }} />
            Wave
          </button>
          <button
            type="button"
            className={`seg-btn ${hoverTrailEnabled ? "active" : ""}`}
            style={{ padding: "3px 8px", fontSize: 10, display: "inline-flex", alignItems: "center", gap: 4 }}
            onClick={() => setHoverTrailEnabled((v) => !v)}
            title="Light up keys smoothly as your cursor glides across the keyboard"
          >
            <Sparkles size={10} />
            Trail
          </button>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "3px 9px",
              borderRadius: 999,
              background: "rgba(255,255,255,0.06)",
              border: "1px solid rgba(255,255,255,0.14)",
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: 99,
                background: aura.brightness === 0 ? "#475569" : rgbStr(ambientRgb[0], ambientRgb[1], ambientRgb[2]),
                boxShadow: aura.brightness === 0 ? "none" : `0 0 10px ${rgbStr(ambientRgb[0], ambientRgb[1], ambientRgb[2])}`,
              }}
            />
            <span style={{ fontSize: 9.5, fontWeight: 700, color: "#E2E8F0", letterSpacing: "0.04em" }}>
              {aura.brightness === 0
                ? "LED OFF"
                : lastKeyLabel
                  ? `LIVE: ${lastKeyLabel}`
                  : "TYPE OR CLICK KEYS"}
            </span>
          </div>
        </div>
      </div>

      {/* Main keyboard + optional NumPad */}
      <div style={{ position: "relative", zIndex: 1, display: "flex", gap: 11 }}>
        <div style={{ flex: 3.4, display: "flex", flexDirection: "column", gap: 5.5 }}>
          {MAIN_ROWS.map((row, rIdx) => (
            <div key={rIdx} style={{ display: "flex", gap: 5 }}>
              {row.map((k, kIdx) => renderKey(k, rIdx, kIdx, 0))}
            </div>
          ))}
        </div>

        {aura.keyboard_numpad && (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 5.5 }}>
            {NUMPAD_ROWS.map((row, rIdx) => (
              <div key={rIdx} style={{ display: "flex", gap: 5 }}>
                {row.map((k, kIdx) => renderKey(k, rIdx, kIdx, 14))}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
