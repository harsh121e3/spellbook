import { useEffect, useState } from "react";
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

/** Ensures LED preview glow & keycap legends stay crisp and readable even when Screen Sync samples a dark colour. */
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
  row: number;
  col: number;
  ts: number;
}

export function KeyboardPreview({
  aura,
  cpuTempC,
  gpuMode = "standard",
  batteryPct = 80,
  liveLightHex = null,
  audioPeakPct = 0,
  windowsAccentHex = "#7AAEFF",
}: {
  aura: AuraConfig;
  cpuTempC?: number | null;
  gpuMode?: GpuMode;
  batteryPct?: number | null;
  liveLightHex?: string | null;
  audioPeakPct?: number;
  windowsAccentHex?: string;
}) {
  const [tick, setTick] = useState(0);
  const [ripple, setRipple] = useState<RippleOrigin | null>(null);
  const [pressedCodes, setPressedCodes] = useState<Record<string, number>>({});

  useEffect(() => {
    const needsTick =
      ripple !== null ||
      Object.keys(pressedCodes).length > 0 ||
      (aura.brightness > 0 &&
        !aura.accent_sync &&
        ["keypressripple", "dualwave", "breathe", "colorcycle", "rainbow", "strobe"].includes(aura.mode));
    if (!needsTick) return;
    const id = window.setInterval(() => {
      setTick((t) => t + 1);
      const now = performance.now();
      setPressedCodes((prev) => {
        let changed = false;
        const next: Record<string, number> = {};
        for (const [k, ts] of Object.entries(prev)) {
          if (now - ts < 380) next[k] = ts;
          else changed = true;
        }
        return changed ? next : prev;
      });
    }, 55);
    return () => window.clearInterval(id);
  }, [aura.brightness, aura.accent_sync, aura.mode, ripple, pressedCodes]);

  // Live physical keypress visualizer works across ALL modes!
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const now = performance.now();
      if (e.code) {
        setPressedCodes((prev) => ({ ...prev, [e.code]: now }));
      }
      for (let r = 0; r < MAIN_ROWS.length; r++) {
        const c = MAIN_ROWS[r].findIndex((k) => k.code === e.code);
        if (c >= 0) {
          setRipple({ row: r, col: c, ts: now });
          return;
        }
      }
      for (let r = 0; r < NUMPAD_ROWS.length; r++) {
        const c = NUMPAD_ROWS[r].findIndex((k) => k.code === e.code);
        if (c >= 0) {
          setRipple({ row: r, col: c + 14, ts: now });
          return;
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const now = performance.now();
  const speedMult = aura.speed === "fast" ? 1.8 : aura.speed === "slow" ? 0.55 : 1;
  const phase = (tick * 0.09 * speedMult) % (Math.PI * 2);

  const keyRgb = (row: number, col: number): [number, number, number] => {
    if (aura.brightness === 0) return [90, 100, 118];
    if (aura.accent_sync) return liftDisplayRgb(hexToRgb(windowsAccentHex || aura.color1_hex));
    const c1 = hexToRgb(aura.color1_hex);
    const c2 = hexToRgb(aura.color2_hex);

    switch (aura.mode) {
      case "keypressripple": {
        if (!ripple) return liftDisplayRgb(c1);
        const dt = (now - ripple.ts) / (aura.speed === "fast" ? 360 : aura.speed === "slow" ? 950 : 620);
        if (dt > 1.35) return liftDisplayRgb(c1);
        const dist = Math.hypot(row - ripple.row, (col - ripple.col) * 0.72);
        const waveFront = dt * 8.5;
        const ringHit = Math.exp(-Math.pow(dist - waveFront, 2) / 2.6) * Math.max(0, 1 - dt * 0.75);
        return liftDisplayRgb(mixRgb(c1, c2, ringHit));
      }
      case "dualwave": {
        const t = 0.5 + 0.5 * Math.sin(phase - col * 0.35 - row * 0.2);
        return liftDisplayRgb(mixRgb(c1, c2, t));
      }
      case "tempgradient": {
        const t = Math.max(0, Math.min(1, ((cpuTempC ?? 52) - 40) / 48));
        return liftDisplayRgb(mixRgb(c1, c2, t));
      }
      case "heatmap": {
        const t = Math.max(0, Math.min(1, ((cpuTempC ?? 52) - 40) / 48));
        return t <= 0.5
          ? mixRgb([0, 229, 255], [255, 184, 48], t * 2)
          : mixRgb([255, 184, 48], [255, 42, 68], (t - 0.5) * 2);
      }
      case "gpumode": {
        switch (gpuMode) {
          case "eco":
            return [46, 229, 157];
          case "optimized":
            return [178, 132, 255];
          case "ultimate":
            return [255, 46, 76];
          default:
            return [0, 229, 255];
        }
      }
      case "battery": {
        const p = Math.max(0, Math.min(100, batteryPct ?? 80)) / 100;
        return p <= 0.5
          ? mixRgb([255, 42, 68], [255, 184, 48], p * 2)
          : mixRgb([255, 184, 48], [46, 229, 157], (p - 0.5) * 2);
      }
      case "ambientsync": {
        return liftDisplayRgb(hexToRgb(liveLightHex ?? aura.color1_hex));
      }
      case "audiopulse": {
        const level = Math.max(0, Math.min(1, (audioPeakPct ?? 0) / 100));
        return liftDisplayRgb(mixRgb(c1, c2, level));
      }
      case "breathe": {
        const t = 0.28 + 0.72 * (0.5 + 0.5 * Math.sin(phase));
        const lifted = liftDisplayRgb(c1);
        return mixRgb([28, 32, 46], lifted, t);
      }
      case "colorcycle": {
        const hue = ((tick * 4 * speedMult) % 360 + 360) % 360;
        return hslToRgb(hue, 0.9, 0.64);
      }
      case "rainbow": {
        const hue = ((tick * 4 * speedMult + col * 18) % 360 + 360) % 360;
        return hslToRgb(hue, 0.9, 0.62);
      }
      case "strobe": {
        return Math.sin(phase * 3) > 0 ? liftDisplayRgb(c1) : [36, 40, 56];
      }
      default:
        return liftDisplayRgb(c1);
    }
  };

  // Sample deck ambient glow colour from center key
  const ambientRgb = keyRgb(2, 7);
  const deckGlowCss = rgbStr(ambientRgb[0], ambientRgb[1], ambientRgb[2], aura.brightness === 0 ? 0.04 : 0.14 + aura.brightness * 0.06);
  const brightFactor = aura.brightness === 0 ? 0 : 0.48 + aura.brightness * 0.18;

  const renderKey = (k: KeyDef, rIdx: number, kIdx: number, colOffset = 0) => {
    const rgb = keyRgb(rIdx, kIdx + colOffset);
    const isPressed = Boolean(k.code && pressedCodes[k.code]);
    const activeRgb: [number, number, number] = isPressed ? [255, 255, 255] : rgb;
    const borderCol = aura.brightness === 0 ? "rgba(148, 163, 184, 0.26)" : rgbStr(activeRgb[0], activeRgb[1], activeRgb[2], 0.88);
    // Keep keycap legends permanently crisp by blending light white into the RGB hue!
    const legendRgb = mixRgb([242, 246, 255], activeRgb, 0.52);
    const textCol = aura.brightness === 0 ? "rgba(203, 213, 225, 0.62)" : rgbStr(legendRgb[0], legendRgb[1], legendRgb[2], 0.98);
    const glowCol = rgbStr(activeRgb[0], activeRgb[1], activeRgb[2], aura.keycap_glow ? 0.58 * brightFactor : 0.22 * brightFactor);
    const innerTint = rgbStr(activeRgb[0], activeRgb[1], activeRgb[2], k.wasd ? 0.22 : 0.09);
    const isIsoEnter = aura.keyboard_iso && k.label === "ENTER";

    return (
      <div
        key={`${rIdx}-${kIdx}-${colOffset}`}
        onClick={() => setRipple({ row: rIdx, col: kIdx + colOffset, ts: performance.now() })}
        style={{
          flex: k.w ?? 1,
          height: 31,
          borderRadius: isIsoEnter ? "5px 5px 9px 5px" : 6,
          background: isPressed
            ? rgbStr(activeRgb[0], activeRgb[1], activeRgb[2], 0.35)
            : k.wasd
              ? `linear-gradient(180deg, rgba(255,255,255,0.22) 0%, ${innerTint} 100%)`
              : `linear-gradient(180deg, rgba(24, 28, 40, 0.96) 0%, rgba(12, 14, 22, 0.98) 100%)`,
          border: `1.25px solid ${borderCol}`,
          boxShadow:
            aura.brightness === 0
              ? "inset 0 1px 0 rgba(255,255,255,0.06)"
              : aura.keycap_glow
                ? `0 0 ${Math.round(7 * brightFactor + 4)}px ${glowCol}, inset 0 0 ${k.wasd ? 10 : 5}px ${innerTint}, inset 0 1px 0 rgba(255,255,255,0.14)`
                : `inset 0 1px 0 rgba(255,255,255,0.1)`,
          display: "grid",
          placeItems: "center",
          fontSize: 9.5,
          fontWeight: k.wasd ? 800 : 700,
          letterSpacing: "0.02em",
          color: textCol,
          textShadow: aura.brightness > 0 ? `0 0 8px ${glowCol}` : "none",
          cursor: "pointer",
          transform: isPressed ? "translateY(1px) scale(0.96)" : "none",
          transition: "border-color 0.07s linear, transform 0.06s ease",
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
        background: "linear-gradient(180deg, rgba(16, 19, 30, 0.95) 0%, rgba(9, 11, 18, 0.98) 100%)",
        border: `1.5px solid ${aura.brightness === 0 ? "var(--border-subtle)" : rgbStr(ambientRgb[0], ambientRgb[1], ambientRgb[2], 0.45)}`,
        boxShadow:
          aura.brightness === 0
            ? "none"
            : `0 10px 34px rgba(0,0,0,0.45), inset 0 0 42px ${deckGlowCss}`,
        position: "relative",
        overflow: "hidden",
        padding: "14px 18px 16px",
      }}
    >
      {/* Ambient RGB under-keycap chassis aura */}
      {aura.brightness > 0 && (
        <div
          style={{
            position: "absolute",
            inset: "30px 18px 14px",
            borderRadius: 12,
            background: `radial-gradient(ellipse at 50% 50%, ${deckGlowCss} 0%, transparent 74%)`,
            filter: "blur(14px)",
            pointerEvents: "none",
          }}
        />
      )}

      {/* Top TUF deck bar: 4 dedicated macro keys + live RGB telemetry & power LEDs */}
      <div style={{ position: "relative", zIndex: 1, display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10, gap: 10, flexWrap: "wrap" }}>
        <div style={{ display: "flex", gap: 6, width: 245 }}>
          {MACRO_ROW.map((k, idx) => renderKey(k, -1, idx))}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 10, color: "rgba(203,213,225,0.68)", letterSpacing: "0.08em", fontWeight: 700 }}>
            TUF GAMING A16 · {aura.keyboard_numpad ? "FULL + NUMPAD" : "COMPACT"} · {aura.keyboard_iso ? "ISO" : "ANSI"}
          </span>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "3px 8px", borderRadius: 999, background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)" }}>
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: 99,
                background: aura.brightness === 0 ? "#475569" : rgbStr(ambientRgb[0], ambientRgb[1], ambientRgb[2]),
                boxShadow: aura.brightness === 0 ? "none" : `0 0 10px ${rgbStr(ambientRgb[0], ambientRgb[1], ambientRgb[2])}`,
              }}
            />
            <span style={{ fontSize: 9.5, fontWeight: 700, color: "#E2E8F0" }}>
              {aura.brightness === 0 ? "LED OFF" : "TYPE OR CLICK KEYS TO TEST"}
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
