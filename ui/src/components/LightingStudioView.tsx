import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  BookmarkPlus,
  Dices,
  Keyboard,
  Palette,
  Plus,
  RotateCcw,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import { api } from "../api";
import { THEMES } from "../themes";
import type {
  AuraConfig,
  AuraMode,
  AuraSpeed,
  CustomTheme,
  HardwareCapabilities,
  SpellbookConfig,
  TelemetrySnapshot,
} from "../types";
import { KeyboardPreview } from "./KeyboardPreview";

const BRIGHTNESS_LEVELS = [
  { lvl: 0, label: "Off", bars: 0 },
  { lvl: 1, label: "Low", bars: 1 },
  { lvl: 2, label: "Mid", bars: 2 },
  { lvl: 3, label: "Max", bars: 3 },
] as const;

const LIGHT_MODES: { id: AuraMode; label: string; desc: string }[] = [
  { id: "static", label: "Static", desc: "Solid primary colour" },
  { id: "breathe", label: "Breathe", desc: "Smooth pulsing glow" },
  { id: "colorcycle", label: "Color Cycle", desc: "Spectrum wave transition" },
  { id: "strobe", label: "Strobe", desc: "Crisp rhythmic flash" },
  { id: "keypressripple", label: "Keypress Ripple", desc: "Base + Hit colour shockwave on typing" },
  { id: "dualwave", label: "Dual Wave", desc: "Smooth wave blending Primary & Secondary" },
  { id: "tempgradient", label: "Temp Gradient", desc: "Cool-to-warm live CPU thermal shift" },
  { id: "ambientsync", label: "Screen Sync", desc: "Live keyboard colour synced to screen" },
  { id: "audiopulse", label: "Audio Pulse", desc: "Pulses dynamically with live audio" },
  { id: "heatmap", label: "CPU Heatmap", desc: "Automatic thermal spectrum" },
  { id: "gpumode", label: "GPU Mode", desc: "Reflects Eco / Standard / Optimized / Ultimate" },
  { id: "battery", label: "Battery", desc: "Live charge-level colour gradient" },
];

const CURATED_GEMS: { name: string; hex: string }[] = [
  { name: "Pure Ice", hex: "#FFFFFF" },
  { name: "Arctic", hex: "#7DD3FC" },
  { name: "Cyber Cyan", hex: "#00F0FF" },
  { name: "Cobalt", hex: "#3B82F6" },
  { name: "Indigo", hex: "#6366F1" },
  { name: "Arcane", hex: "#C892FF" },
  { name: "Orchid", hex: "#E879F9" },
  { name: "Hot Pink", hex: "#FF2A85" },
  { name: "Crimson", hex: "#FF2E4C" },
  { name: "Ember", hex: "#FF5E3A" },
  { name: "Amber", hex: "#F59E0B" },
  { name: "Solar Gold", hex: "#FACC15" },
  { name: "Toxic Lime", hex: "#A3E635" },
  { name: "Emerald", hex: "#2EE59D" },
  { name: "Mint", hex: "#2DD4BF" },
  { name: "Sakura", hex: "#FDA4AF" },
];

const SAVED_SLOTS_KEY = "spellbook_custom_rgb_slots_v1";
const SLOT_COUNT = 7;

function loadSavedSlots(): (string | null)[] {
  try {
    const raw = window.localStorage.getItem(SAVED_SLOTS_KEY);
    if (!raw) return Array<string | null>(SLOT_COUNT).fill(null);
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return Array.from({ length: SLOT_COUNT }, (_, i) => {
        const v = parsed[i];
        return typeof v === "string" && /^#[0-9A-F]{6}$/i.test(v) ? v.toUpperCase() : null;
      });
    }
  } catch {
    // ignore
  }
  return Array<string | null>(SLOT_COUNT).fill(null);
}

function saveSlotsToStorage(slots: (string | null)[]) {
  try {
    window.localStorage.setItem(SAVED_SLOTS_KEY, JSON.stringify(slots));
  } catch {
    // ignore
  }
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, "").trim();
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [0, 240, 255];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const h = (v: number) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}`.toUpperCase();
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return [h, s, max];
}

function hsvToHex(h: number, s: number, v: number): string {
  const hue = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = v - c;
  let rp = 0, gp = 0, bp = 0;
  if (hue < 60) [rp, gp, bp] = [c, x, 0];
  else if (hue < 120) [rp, gp, bp] = [x, c, 0];
  else if (hue < 180) [rp, gp, bp] = [0, c, x];
  else if (hue < 240) [rp, gp, bp] = [0, x, c];
  else if (hue < 300) [rp, gp, bp] = [x, 0, c];
  else [rp, gp, bp] = [c, 0, x];
  return rgbToHex((rp + m) * 255, (gp + m) * 255, (bp + m) * 255);
}

interface LightingStudioViewProps {
  config: SpellbookConfig;
  caps: HardwareCapabilities;
  tel: TelemetrySnapshot;
  activeCustomTheme?: CustomTheme;
  onSetConfig: (cfg: SpellbookConfig) => void;
}

export function LightingStudioView({
  config,
  caps,
  tel,
  activeCustomTheme,
  onSetConfig,
}: LightingStudioViewProps) {
  const isAccentSync = config.aura.accent_sync;
  const mode = config.aura.mode;
  const isDualColor =
    !isAccentSync &&
    (mode === "keypressripple" || mode === "dualwave" || mode === "tempgradient" || mode === "audiopulse");
  const isAutoDriven =
    !isAccentSync && (mode === "heatmap" || mode === "gpumode" || mode === "battery" || mode === "ambientsync" || mode === "colorcycle");
  const hasSpeed =
    !isAccentSync &&
    (mode === "breathe" ||
      mode === "colorcycle" ||
      mode === "strobe" ||
      mode === "keypressripple" ||
      mode === "dualwave" ||
      mode === "ambientsync" ||
      mode === "audiopulse");

  const [activeChannel, setActiveChannel] = useState<1 | 2>(1);
  const effectiveChannel: 1 | 2 = isDualColor ? activeChannel : 1;
  const currentHex = (effectiveChannel === 1 ? config.aura.color1_hex : config.aura.color2_hex).toUpperCase();

  const [hexDraft, setHexDraft] = useState(currentHex);
  const [savedSlots, setSavedSlots] = useState<(string | null)[]>(() => loadSavedSlots());
  const [slotFeedback, setSlotFeedback] = useState<string | null>(null);
  const svPadRef = useRef<HTMLDivElement | null>(null);
  const auraTimerRef = useRef<number | null>(null);
  const auraRef = useRef<AuraConfig>(config.aura);
  auraRef.current = config.aura;

  const [r, g, b] = useMemo(() => hexToRgb(currentHex), [currentHex]);
  const [hue, sat, val] = useMemo(() => rgbToHsv(r, g, b), [r, g, b]);
  // Preserve hue even when saturation/value hits 0 so dragging white/black doesn't snap hue to red
  const lastHueRef = useRef(hue);
  if (sat > 0.02 && val > 0.02) {
    lastHueRef.current = hue;
  }
  const displayHue = sat > 0.02 && val > 0.02 ? hue : lastHueRef.current;

  useEffect(() => {
    setHexDraft(currentHex);
  }, [currentHex]);

  const commitAura = (patch: Partial<AuraConfig>, immediate = false) => {
    const nextAura: AuraConfig = { ...auraRef.current, ...patch };
    auraRef.current = nextAura;
    onSetConfig({ ...config, aura: nextAura });
    if (auraTimerRef.current) window.clearTimeout(auraTimerRef.current);
    if (immediate) {
      void api.setAura(nextAura).then(onSetConfig).catch(() => {});
    } else {
      auraTimerRef.current = window.setTimeout(() => {
        auraTimerRef.current = null;
        void api.setAura(auraRef.current).then(onSetConfig).catch(() => {});
      }, 45);
    }
  };

  const applyColorHex = (hex: string, immediate = false) => {
    const normalized = hex.toUpperCase();
    const needsSwitchToStatic = isAccentSync || isAutoDriven;
    const patch: Partial<AuraConfig> = {
      accent_sync: false,
      ...(needsSwitchToStatic ? { mode: "static" } : {}),
      ...(effectiveChannel === 1 ? { color1_hex: normalized } : { color2_hex: normalized }),
      ...(config.aura.brightness === 0 ? { brightness: 2 } : {}),
    };
    commitAura(patch, immediate);
  };

  const updateSvFromPointer = (clientX: number, clientY: number) => {
    const el = svPadRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const s = clamp((clientX - rect.left) / rect.width, 0, 1);
    const v = clamp(1 - (clientY - rect.top) / rect.height, 0, 1);
    applyColorHex(hsvToHex(displayHue, s, v), false);
  };

  const handleSvPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    updateSvFromPointer(e.clientX, e.clientY);
  };

  const handleSvPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons !== 1) return;
    updateSvFromPointer(e.clientX, e.clientY);
  };

  const handleHexInputChange = (raw: string) => {
    const cleaned = raw.toUpperCase().replace(/[^#0-9A-F]/g, "").slice(0, 7);
    setHexDraft(cleaned);
    const bare = cleaned.replace(/^#/, "");
    if (/^[0-9A-F]{6}$/.test(bare)) {
      applyColorHex(`#${bare}`, true);
    }
  };

  const handleRgbChannelChange = (idx: 0 | 1 | 2, rawVal: string) => {
    const num = clamp(parseInt(rawVal || "0", 10) || 0, 0, 255);
    const next: [number, number, number] = [r, g, b];
    next[idx] = num;
    applyColorHex(rgbToHex(next[0], next[1], next[2]), true);
  };

  const handleRandomColor = () => {
    const h1 = Math.floor(Math.random() * 360);
    const h2 = (h1 + 45 + Math.floor(Math.random() * 140)) % 360;
    const c1 = hsvToHex(h1, 0.72 + Math.random() * 0.28, 0.88 + Math.random() * 0.12);
    const c2 = hsvToHex(h2, 0.76 + Math.random() * 0.24, 0.9 + Math.random() * 0.1);
    lastHueRef.current = h1;
    commitAura(
      {
        accent_sync: false,
        mode: isAccentSync || isAutoDriven ? "static" : mode,
        color1_hex: c1,
        color2_hex: c2,
        brightness: config.aura.brightness === 0 ? 2 : config.aura.brightness,
      },
      true,
    );
    setSlotFeedback(`Rolled ${c1}${isDualColor ? ` → ${c2}` : ""}`);
  };

  const handleRandomVibe = () => {
    const modes: AuraMode[] = ["static", "breathe", "keypressripple", "dualwave", "colorcycle", "audiopulse", "tempgradient"];
    const speeds: AuraSpeed[] = ["slow", "normal", "fast"];
    const pickedMode = modes[Math.floor(Math.random() * modes.length)];
    const h1 = Math.floor(Math.random() * 360);
    const h2 = (h1 + 65 + Math.floor(Math.random() * 140)) % 360;
    const c1 = hsvToHex(h1, 0.78 + Math.random() * 0.22, 0.92 + Math.random() * 0.08);
    const c2 = hsvToHex(h2, 0.78 + Math.random() * 0.22, 0.92 + Math.random() * 0.08);
    commitAura(
      {
        accent_sync: false,
        mode: pickedMode,
        speed: speeds[Math.floor(Math.random() * speeds.length)],
        color1_hex: c1,
        color2_hex: c2,
        brightness: config.aura.brightness === 0 ? 2 : config.aura.brightness,
      },
      true,
    );
    const label = LIGHT_MODES.find((m) => m.id === pickedMode)?.label ?? pickedMode;
    setSlotFeedback(`Random Vibe: ${label} (${c1})`);
  };

  const saveColorToSlot = (index: number) => {
    const next = [...savedSlots];
    next[index] = currentHex;
    setSavedSlots(next);
    saveSlotsToStorage(next);
    setSlotFeedback(`Saved ${currentHex} to Slot ${index + 1}`);
  };

  const saveToFirstEmptySlot = () => {
    const emptyIdx = savedSlots.findIndex((s) => !s);
    const target = emptyIdx >= 0 ? emptyIdx : 0;
    saveColorToSlot(target);
  };

  const clearSlot = (index: number) => {
    const next = [...savedSlots];
    next[index] = null;
    setSavedSlots(next);
    saveSlotsToStorage(next);
    setSlotFeedback(`Cleared Slot ${index + 1}`);
  };

  const activeThemeObj = THEMES.find((t) => t.id === config.theme);
  const vibes: { name: string; c1: string; c2: string; mode: AuraMode; speed?: AuraSpeed }[] = [
    {
      name: "Match Theme",
      c1: activeCustomTheme?.accent ?? activeThemeObj?.accent ?? "#6EA8FF",
      c2: activeCustomTheme?.secondary ?? activeThemeObj?.secondary ?? "#5EEAD4",
      mode: "dualwave",
    },
    { name: "Zoro Emerald", c1: "#2EE59D", c2: "#059669", mode: "keypressripple" },
    { name: "Black Clover", c1: "#FF2E4C", c2: "#18181B", mode: "breathe" },
    { name: "Arc Cyan", c1: "#00D8FF", c2: "#FACC15", mode: "breathe" },
    { name: "Cyber Neon", c1: "#00F0FF", c2: "#FF2A85", mode: "dualwave" },
    { name: "Crimson Ripple", c1: "#FFFFFF", c2: "#FF2E4C", mode: "keypressripple" },
    { name: "Arcane Violet", c1: "#C892FF", c2: "#5AE6F0", mode: "dualwave" },
    { name: "Sakura Dusk", c1: "#FDA4AF", c2: "#C084FC", mode: "dualwave" },
    { name: "Solar Gold", c1: "#FACC15", c2: "#F97316", mode: "breathe" },
    { name: "Pure Ice", c1: "#FFFFFF", c2: "#7DD3FC", mode: "static" },
    { name: "Toxic Acid", c1: "#A3E635", c2: "#06B6D4", mode: "keypressripple" },
    { name: "Sunset Ember", c1: "#FF5E3A", c2: "#FFCC00", mode: "dualwave" },
    { name: "Deep Ocean", c1: "#2563EB", c2: "#00F0FF", mode: "dualwave" },
    { name: "Rainbow Wave", c1: "#FF2E4C", c2: "#00F0FF", mode: "colorcycle" },
  ];

  const dualLabels: Record<string, [string, string]> = {
    keypressripple: ["Base", "Hit Ripple"],
    dualwave: ["Primary", "Secondary"],
    tempgradient: ["Cool (≤40°C)", "Hot (≥88°C)"],
    audiopulse: ["Base", "Audio Beat"],
  };
  const [c1Label, c2Label] = dualLabels[mode] ?? ["Primary", "Secondary"];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 13 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Keyboard Light</h1>
          <div className="page-subtitle">
            Interactive RGB deck, custom colour studio, 7 saved slots, and hardware backlight control.
          </div>
        </div>
        <div style={{ display: "flex", gap: 7, flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="button"
            className="seg-btn"
            style={{ padding: "5px 11px", fontSize: 11.5, display: "inline-flex", alignItems: "center", gap: 5 }}
            onClick={handleRandomColor}
          >
            <Dices size={13} style={{ color: "var(--accent)" }} />
            Random Colour
          </button>
          <button
            type="button"
            className="seg-btn active"
            style={{ padding: "5px 11px", fontSize: 11.5, display: "inline-flex", alignItems: "center", gap: 5 }}
            onClick={handleRandomVibe}
          >
            <Sparkles size={12} />
            Random Vibe
          </button>
          <span className="status-pill accent">
            {caps.acpi_connected ? "TUF ATKACPI Ready" : caps.aura_hid_present ? "ASUS USB Ready" : "Preview Mode"}
          </span>
        </div>
      </div>

      {/* ULTRA-DYNAMIC INTERACTIVE KEYBOARD DECK */}
      <KeyboardPreview
        aura={config.aura}
        cpuTempC={tel.cpu_temp_c}
        gpuMode={tel.gpu_mode}
        batteryPct={tel.battery_percent}
        liveLightHex={tel.live_light_hex}
        audioPeakPct={tel.audio_peak_pct}
        windowsAccentHex={caps.windows_accent_hex}
      />

      {/* QUICK RGB VIBES BAR (14 CURATED PRESETS) */}
      <div className="card" style={{ padding: "10px 14px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 8, flexWrap: "wrap" }}>
          <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-secondary)", display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Palette size={13} style={{ color: "var(--accent)" }} /> Quick RGB Vibes ({vibes.length})
          </span>
          {slotFeedback && <span style={{ fontSize: 11, fontWeight: 700, color: "var(--accent)" }}>{slotFeedback}</span>}
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {vibes.map((v) => (
            <button
              key={v.name}
              type="button"
              className="rgb-vibe-chip"
              onClick={() =>
                commitAura(
                  {
                    accent_sync: false,
                    mode: v.mode,
                    color1_hex: v.c1,
                    color2_hex: v.c2,
                    brightness: config.aura.brightness === 0 ? 2 : config.aura.brightness,
                  },
                  true,
                )
              }
            >
              <span
                style={{
                  width: 15,
                  height: 8,
                  borderRadius: 99,
                  background:
                    v.mode === "colorcycle"
                      ? "linear-gradient(90deg, #FF2E4C, #FACC15, #2EE59D, #00E5FF, #C892FF)"
                      : `linear-gradient(90deg, ${v.c1}, ${v.c2})`,
                  border: "1px solid rgba(255,255,255,0.28)",
                }}
              />
              {v.name}
            </button>
          ))}
        </div>
      </div>

      {/* MAIN 2-COLUMN BALANCED STUDIO: LEFT EFFECTS & BRIGHTNESS / RIGHT CUSTOM COLOUR STUDIO & SLOTS */}
      <div className="grid-2" style={{ marginBottom: 0, alignItems: "stretch" }}>
        {/* LEFT COLUMN: LIGHT EFFECTS + VISUAL BRIGHTNESS + LIVE METERS + LAYOUT */}
        <div style={{ display: "flex", flexDirection: "column", gap: 13 }}>
          <div className="card">
            <div className="card-title" style={{ justifyContent: "space-between" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                <Sparkles size={15} style={{ color: "var(--accent)" }} /> Light Effect
              </span>
              <span className="status-pill" style={{ fontSize: 10.5 }}>
                {isAccentSync ? "Windows Accent" : LIGHT_MODES.find((m) => m.id === mode)?.label ?? mode}
              </span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(124px, 1fr))", gap: 6, marginBottom: 14 }}>
              {LIGHT_MODES.map((m) => {
                const active = !isAccentSync && mode === m.id;
                const dotGrad: Record<string, string> = {
                  static: config.aura.color1_hex,
                  breathe: `linear-gradient(90deg, ${config.aura.color1_hex}, #1E293B)`,
                  colorcycle: "linear-gradient(90deg, #FF2E4C, #FACC15, #2EE59D, #00E5FF, #C892FF)",
                  strobe: `linear-gradient(90deg, ${config.aura.color1_hex}, #FFFFFF)`,
                  keypressripple: `linear-gradient(90deg, ${config.aura.color1_hex}, ${config.aura.color2_hex})`,
                  dualwave: `linear-gradient(90deg, ${config.aura.color1_hex}, ${config.aura.color2_hex})`,
                  tempgradient: "linear-gradient(90deg, #00E5FF, #FACC15, #FF2E4C)",
                  ambientsync: tel.live_light_hex ?? "linear-gradient(90deg, #38BDF8, #C084FC)",
                  audiopulse: `linear-gradient(90deg, ${config.aura.color1_hex}, ${config.aura.color2_hex})`,
                  heatmap: "linear-gradient(90deg, #00E5FF, #FFB830, #FF2A44)",
                  gpumode: "linear-gradient(90deg, #2EE59D, #B284FF, #FF2E4C)",
                  battery: "linear-gradient(90deg, #FF2A44, #FFB830, #2EE59D)",
                };
                return (
                  <button
                    key={m.id}
                    type="button"
                    className={`seg-btn ${active ? "active" : ""}`}
                    style={{ padding: "7px 9px", fontSize: 11.5, display: "flex", alignItems: "center", gap: 7, textAlign: "left" }}
                    title={m.desc}
                    onClick={() => commitAura({ accent_sync: false, mode: m.id }, true)}
                  >
                    <span
                      style={{
                        width: 9,
                        height: 9,
                        borderRadius: 99,
                        flexShrink: 0,
                        background: dotGrad[m.id] ?? "var(--accent)",
                        boxShadow: active ? "0 0 8px var(--accent)" : "none",
                      }}
                    />
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.label}</span>
                  </button>
                );
              })}
              <button
                type="button"
                className={`seg-btn ${isAccentSync ? "active" : ""}`}
                style={{ padding: "7px 9px", fontSize: 11.5, display: "flex", alignItems: "center", gap: 7, textAlign: "left" }}
                onClick={() => commitAura({ accent_sync: true, mode: "static" }, true)}
              >
                <span style={{ width: 9, height: 9, borderRadius: 99, flexShrink: 0, background: caps.windows_accent_hex }} />
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Win Accent</span>
              </button>
            </div>

            {/* Visual LED Brightness Tiles */}
            <div style={{ marginBottom: hasSpeed ? 12 : 0 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, fontWeight: 700, marginBottom: 6 }}>
                <span>Backlight Brightness</span>
                <span style={{ color: "var(--text-muted)", fontWeight: 500 }}>Synced with Fn+↑ / Fn+↓</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 7 }}>
                {BRIGHTNESS_LEVELS.map((bItem) => {
                  const active = config.aura.brightness === bItem.lvl;
                  return (
                    <button
                      key={bItem.lvl}
                      type="button"
                      className={`rgb-bright-tile ${active ? "active" : ""}`}
                      onClick={() => commitAura({ brightness: bItem.lvl }, true)}
                    >
                      <div style={{ display: "flex", gap: 3, alignItems: "flex-end", height: 11 }}>
                        {[1, 2, 3].map((pip) => (
                          <span
                            key={pip}
                            style={{
                              width: 7,
                              height: 4 + pip * 2,
                              borderRadius: 2,
                              background: pip <= bItem.bars ? (active ? "var(--accent)" : "var(--text-secondary)") : "rgba(255,255,255,0.12)",
                              boxShadow: pip <= bItem.bars && active ? "0 0 8px var(--accent)" : "none",
                            }}
                          />
                        ))}
                      </div>
                      <span style={{ fontSize: 11.5, fontWeight: 700 }}>{bItem.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Animation Speed */}
            {hasSpeed && (
              <div className="setting-row" style={{ paddingBottom: 4 }}>
                <div>
                  <div className="setting-label">
                    {mode === "keypressripple"
                      ? "Ripple Decay Speed"
                      : mode === "ambientsync"
                        ? "Colour Smoothing"
                        : mode === "audiopulse"
                          ? "Beat Decay Speed"
                          : "Animation Tempo"}
                  </div>
                </div>
                <div className="seg-group">
                  {(["slow", "normal", "fast"] as AuraSpeed[]).map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      className={`seg-btn ${config.aura.speed === spd ? "active" : ""}`}
                      onClick={() => commitAura({ speed: spd }, true)}
                    >
                      {spd[0].toUpperCase() + spd.slice(1)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Live Reactive Mode Meters */}
            {!isAccentSync && mode === "audiopulse" && (
              <div className="setting-row" style={{ marginTop: 6, borderBottom: "none", paddingBottom: 0 }}>
                <div style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-secondary)" }}>
                  <Volume2 size={14} style={{ color: "var(--accent)" }} /> Live Audio Peak ({tel.audio_peak_pct}%)
                </div>
                <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 22 }}>
                  {[0.45, 0.72, 0.95, 1.0, 0.88, 0.78, 0.62, 0.4].map((scale, idx) => (
                    <span
                      key={idx}
                      style={{
                        width: 6,
                        height: Math.max(4, Math.round((tel.audio_peak_pct / 100) * 22 * scale)),
                        borderRadius: 99,
                        background: `linear-gradient(180deg, ${config.aura.color2_hex}, ${config.aura.color1_hex})`,
                        transition: "height 0.08s linear",
                      }}
                    />
                  ))}
                </div>
              </div>
            )}

            {!isAccentSync && (mode === "tempgradient" || mode === "heatmap") && (
              <div style={{ marginTop: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10.5, color: "var(--text-muted)", marginBottom: 4 }}>
                  <span>Cool (≤40°C)</span>
                  <span style={{ color: "var(--accent)", fontWeight: 700 }}>
                    CPU {tel.cpu_temp_c != null ? `${Math.round(tel.cpu_temp_c)}°C` : "—"}
                  </span>
                  <span>Hot (≥88°C)</span>
                </div>
                <div
                  style={{
                    position: "relative",
                    height: 8,
                    borderRadius: 99,
                    background:
                      mode === "tempgradient"
                        ? `linear-gradient(90deg, ${config.aura.color1_hex}, ${config.aura.color2_hex})`
                        : "linear-gradient(90deg, #00E5FF, #FFB830, #FF2A44)",
                  }}
                >
                  <span
                    style={{
                      position: "absolute",
                      top: -3,
                      left: `${clamp((((tel.cpu_temp_c ?? 50) - 40) / 48) * 100, 2, 98)}%`,
                      width: 4,
                      height: 14,
                      borderRadius: 99,
                      background: "#FFFFFF",
                      boxShadow: "0 0 8px rgba(0,0,0,0.9)",
                      transform: "translateX(-50%)",
                      transition: "left 0.35s ease",
                    }}
                  />
                </div>
              </div>
            )}

            {(isAccentSync || mode === "ambientsync") && (
              <div style={{ marginTop: 10, padding: "8px 10px", borderRadius: 10, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <span style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
                  {isAccentSync ? "Synced to Windows Accent Colour" : "Live Screen Sampled Colour"}
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontFamily: "monospace", fontSize: 11.5, color: "var(--accent)", fontWeight: 700 }}>
                  <span
                    style={{
                      width: 18,
                      height: 18,
                      borderRadius: 5,
                      background: isAccentSync ? caps.windows_accent_hex : (tel.live_light_hex ?? config.aura.color1_hex),
                      border: "1px solid rgba(255,255,255,0.3)",
                    }}
                  />
                  {isAccentSync ? caps.windows_accent_hex : (tel.live_light_hex ?? "Sampling…")}
                </span>
              </div>
            )}
          </div>

          {/* KEYBOARD LAYOUT & POWER STATES CARD */}
          <div className="card" style={{ flex: 1 }}>
            <div className="card-title">
              <Keyboard size={15} style={{ color: "var(--accent-2)" }} /> Keyboard Layout &amp; Power States
            </div>

            <div className="setting-row" style={{ paddingTop: 2 }}>
              <div>
                <div className="setting-label">Light Around Keycaps</div>
                <div className="setting-desc">Outer keycap halo glow &amp; crystal WASD caps</div>
              </div>
              <button
                type="button"
                className={`toggle ${config.aura.keycap_glow ? "on" : ""}`}
                onClick={() => commitAura({ keycap_glow: !config.aura.keycap_glow }, true)}
              />
            </div>

            <div className="setting-row">
              <div>
                <div className="setting-label">Full-Size NumPad Preview</div>
                <div className="setting-desc">Show right numeric keypad matching TUF A16 chassis</div>
              </div>
              <button
                type="button"
                className={`toggle ${config.aura.keyboard_numpad ? "on" : ""}`}
                onClick={() => commitAura({ keyboard_numpad: !config.aura.keyboard_numpad }, true)}
              />
            </div>

            <div className="setting-row">
              <div>
                <div className="setting-label">ISO Enter Key Layout</div>
                <div className="setting-desc">Switch between ANSI (US) and ISO (EU) preview</div>
              </div>
              <button
                type="button"
                className={`toggle ${config.aura.keyboard_iso ? "on" : ""}`}
                onClick={() => commitAura({ keyboard_iso: !config.aura.keyboard_iso }, true)}
              />
            </div>

            <div className="setting-row" style={{ borderBottom: "none", paddingBottom: 0 }}>
              <div>
                <div className="setting-label">Active Power States</div>
                <div className="setting-desc">When hardware keyboard lighting stays illuminated</div>
              </div>
              <div className="seg-group">
                {(
                  [
                    ["awake_keyboard", "Awake"],
                    ["boot_keyboard", "Boot"],
                    ["sleep_keyboard", "Sleep"],
                  ] as const
                ).map(([field, label]) => (
                  <button
                    key={field}
                    type="button"
                    className={`seg-btn ${config.aura[field] ? "active" : ""}`}
                    onClick={() => commitAura({ [field]: !config.aura[field] }, true)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: CUSTOM IN-APP RGB COLOUR STUDIO + MANUAL HEX/RGB + 7 SAVED CUSTOM SLOTS */}
        <div className="card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 13 }}>
          <div>
            <div className="card-title" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                <Palette size={15} style={{ color: "var(--accent)" }} /> Custom RGB Colour Studio
              </span>

              {isDualColor ? (
                <div style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <button
                    type="button"
                    className={`seg-btn ${effectiveChannel === 1 ? "active" : ""}`}
                    style={{ padding: "4px 9px", fontSize: 11, display: "inline-flex", alignItems: "center", gap: 5 }}
                    onClick={() => setActiveChannel(1)}
                  >
                    <span style={{ width: 9, height: 9, borderRadius: 99, background: config.aura.color1_hex, border: "1px solid rgba(255,255,255,0.4)" }} />
                    {c1Label}
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${effectiveChannel === 2 ? "active" : ""}`}
                    style={{ padding: "4px 9px", fontSize: 11, display: "inline-flex", alignItems: "center", gap: 5 }}
                    onClick={() => setActiveChannel(2)}
                  >
                    <span style={{ width: 9, height: 9, borderRadius: 99, background: config.aura.color2_hex, border: "1px solid rgba(255,255,255,0.4)" }} />
                    {c2Label}
                  </button>
                  <button
                    type="button"
                    className="seg-btn"
                    style={{ padding: "4px 7px", fontSize: 11 }}
                    title="Swap Primary & Secondary colours"
                    onClick={() =>
                      commitAura({ color1_hex: config.aura.color2_hex, color2_hex: config.aura.color1_hex }, true)
                    }
                  >
                    <ArrowLeftRight size={11} />
                  </button>
                </div>
              ) : (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, fontFamily: "monospace", fontWeight: 700, color: "var(--accent)" }}>
                  <span
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: 4,
                      background: currentHex,
                      border: "1px solid rgba(255,255,255,0.4)",
                      boxShadow: `0 0 10px ${currentHex}88`,
                    }}
                  />
                  {currentHex}
                </span>
              )}
            </div>

            {/* 1. CUSTOM 2D SATURATION x BRIGHTNESS PAD (REPLACES UGLY OS COLOR POPUP!) */}
            <div
              ref={svPadRef}
              className="rgb-sv-pad"
              style={{ backgroundColor: hsvToHex(displayHue, 1, 1) }}
              onPointerDown={handleSvPointerDown}
              onPointerMove={handleSvPointerMove}
            >
              <div className="rgb-sv-white" />
              <div className="rgb-sv-black" />
              <div
                className="rgb-sv-reticle"
                style={{
                  left: `${(sat * 100).toFixed(1)}%`,
                  top: `${((1 - val) * 100).toFixed(1)}%`,
                  background: currentHex,
                }}
              />
            </div>

            {/* 2. 360° RAINBOW HUE SPECTRUM SLIDER */}
            <div className="rgb-hue-wrap">
              <div className="rgb-hue-spectrum" />
              <input
                type="range"
                className="rgb-hue-range"
                min={0}
                max={359}
                value={Math.round(displayHue)}
                onChange={(e) => {
                  const h = Number(e.target.value);
                  lastHueRef.current = h;
                  applyColorHex(hsvToHex(h, Math.max(0.15, sat), Math.max(0.25, val)), false);
                }}
              />
            </div>

            {/* 3. MANUAL HEX + R / G / B CODE INPUTS + SAVE TO SLOT */}
            <div className="rgb-manual-row">
              <div className="rgb-preview-orb" style={{ background: currentHex, boxShadow: `0 0 16px ${currentHex}88` }} />
              <label className="rgb-code-field" style={{ flex: "1.4 1 100px" }}>
                <span>HEX</span>
                <input
                  className="text-input"
                  value={hexDraft}
                  onChange={(e) => handleHexInputChange(e.target.value)}
                  onBlur={() => setHexDraft(currentHex)}
                  placeholder="#00F0FF"
                  style={{ width: "100%", fontFamily: "monospace", fontWeight: 700, padding: "5px 8px", fontSize: 12 }}
                />
              </label>
              <label className="rgb-code-field">
                <span>R</span>
                <input
                  type="number"
                  min={0}
                  max={255}
                  className="text-input"
                  value={r}
                  onChange={(e) => handleRgbChannelChange(0, e.target.value)}
                  style={{ width: "100%", fontFamily: "monospace", padding: "5px 6px", fontSize: 12 }}
                />
              </label>
              <label className="rgb-code-field">
                <span>G</span>
                <input
                  type="number"
                  min={0}
                  max={255}
                  className="text-input"
                  value={g}
                  onChange={(e) => handleRgbChannelChange(1, e.target.value)}
                  style={{ width: "100%", fontFamily: "monospace", padding: "5px 6px", fontSize: 12 }}
                />
              </label>
              <label className="rgb-code-field">
                <span>B</span>
                <input
                  type="number"
                  min={0}
                  max={255}
                  className="text-input"
                  value={b}
                  onChange={(e) => handleRgbChannelChange(2, e.target.value)}
                  style={{ width: "100%", fontFamily: "monospace", padding: "5px 6px", fontSize: 12 }}
                />
              </label>
            </div>

            {/* 4. 7 SAVED CUSTOM COLOUR SLOTS */}
            <div style={{ marginTop: 12 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 7 }}>
                <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.06em", color: "var(--text-secondary)", textTransform: "uppercase" }}>
                  Saved Custom Colours (7 Slots)
                </span>
                <button
                  type="button"
                  className="seg-btn"
                  style={{ padding: "3px 9px", fontSize: 10.5, display: "inline-flex", alignItems: "center", gap: 4 }}
                  onClick={saveToFirstEmptySlot}
                >
                  <BookmarkPlus size={11} style={{ color: "var(--accent)" }} />
                  Save Current
                </button>
              </div>

              <div className="rgb-slots-grid">
                {savedSlots.map((slotHex, idx) => {
                  const isCurrent = slotHex != null && slotHex.toUpperCase() === currentHex;
                  return (
                    <div key={idx} className={`rgb-slot-wrap ${isCurrent ? "active" : ""}`}>
                      {slotHex ? (
                        <>
                          <button
                            type="button"
                            className="rgb-slot-swatch"
                            style={{
                              background: slotHex,
                              boxShadow: isCurrent ? `0 0 14px ${slotHex}AA` : `inset 0 1px 0 rgba(255,255,255,0.3)`,
                            }}
                            title={`Slot ${idx + 1}: ${slotHex} — Click to apply`}
                            onClick={() => {
                              applyColorHex(slotHex, true);
                              setSlotFeedback(`Applied Slot ${idx + 1} (${slotHex})`);
                            }}
                          >
                            <span className="rgb-slot-num">{idx + 1}</span>
                          </button>
                          <div className="rgb-slot-actions">
                            <button
                              type="button"
                              title={`Overwrite Slot ${idx + 1} with ${currentHex}`}
                              onClick={() => saveColorToSlot(idx)}
                            >
                              <RotateCcw size={9} />
                            </button>
                            <button
                              type="button"
                              title={`Clear Slot ${idx + 1}`}
                              onClick={() => clearSlot(idx)}
                            >
                              <X size={9} />
                            </button>
                          </div>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="rgb-slot-empty"
                          title={`Save ${currentHex} into Slot ${idx + 1}`}
                          onClick={() => saveColorToSlot(idx)}
                        >
                          <Plus size={13} />
                          <span>{idx + 1}</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 5. 16 CURATED STUDIO COLOUR GEMS */}
          <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 11 }}>
            <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: "0.06em", color: "var(--text-muted)", textTransform: "uppercase", marginBottom: 7 }}>
              Quick Studio Swatches
            </div>
            <div className="rgb-gems-grid">
              {CURATED_GEMS.map((gem) => {
                const active = currentHex === gem.hex;
                return (
                  <button
                    key={gem.name}
                    type="button"
                    className={`rgb-gem-btn ${active ? "active" : ""}`}
                    title={`${gem.name} (${gem.hex})`}
                    onClick={() => applyColorHex(gem.hex, true)}
                  >
                    <span
                      className="rgb-gem-dot"
                      style={{
                        background: gem.hex,
                        boxShadow: active ? `0 0 10px ${gem.hex}` : "none",
                      }}
                    />
                    <span>{gem.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
