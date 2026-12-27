import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  BookmarkPlus,
  Dices,
  Palette,
  Plus,
  RotateCcw,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import { api } from "../api";
import abyssArt from "../assets/crests/abyssal-deep.jpg";
import wyrmArt from "../assets/crests/alabaster-wyrm.jpg";
import sorceressArt from "../assets/crests/arcane-sorceress.jpg";
import vampireArt from "../assets/crests/crimson-nocturne.jpg";
import roninArt from "../assets/crests/neon-ronin.jpg";
import {
  SPECIAL_THEME_LIGHTING,
  THEMES,
  isSpecialTheme,
  loadWyrmOverrides,
  type SpecialThemeId,
} from "../themes";

const SPECIAL_CREST_THUMB: Record<SpecialThemeId, string> = {
  "alabaster-wyrm": wyrmArt,
  arcane: sorceressArt,
  "crimson-nocturne": vampireArt,
  "abyssal-deep": abyssArt,
  "neon-ronin": roninArt,
};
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
  { lvl: 0, label: "Off" },
  { lvl: 1, label: "Low" },
  { lvl: 2, label: "Mid" },
  { lvl: 3, label: "Max" },
] as const;

type EffectGroupId = "classic" | "animated" | "reactive";

interface LightModeItem {
  id: AuraMode | "winaccent";
  label: string;
  desc: string;
  group: EffectGroupId;
}

const EFFECT_GROUPS: { id: EffectGroupId; title: string; cols: number }[] = [
  { id: "classic", title: "Classic", cols: 4 },
  { id: "animated", title: "Animated · Dual Colour", cols: 3 },
  { id: "reactive", title: "Live & Reactive", cols: 4 },
];

const LIGHT_MODES: LightModeItem[] = [
  // Classic (4)
  { id: "static", label: "Static", desc: "Solid primary colour", group: "classic" },
  { id: "breathe", label: "Breathe", desc: "Smooth pulsing glow", group: "classic" },
  { id: "colorcycle", label: "Color Cycle", desc: "Spectrum wave transition", group: "classic" },
  { id: "strobe", label: "Strobe", desc: "Crisp rhythmic flash", group: "classic" },
  // Animated & Dual-Colour (6)
  { id: "dualwave", label: "Dual Wave", desc: "Smooth wave blending both colours", group: "animated" },
  { id: "aurora", label: "Aurora Drift", desc: "Northern-lights silk shimmer between colours", group: "animated" },
  { id: "heartbeat", label: "Heartbeat", desc: "Rhythmic lub-dub double pulse", group: "animated" },
  { id: "ember", label: "Ember Glow", desc: "Organic flickering hearth & dragonflame", group: "animated" },
  { id: "cyberflicker", label: "Neon Glitch", desc: "Cyberpunk neon base with electric arcs", group: "animated" },
  { id: "keypressripple", label: "Key Ripple", desc: "Base + Hit colour shockwave on typing", group: "animated" },
  // Live & Reactive (8)
  { id: "typingheat", label: "Typing Heat", desc: "Heats up smoothly the faster you type", group: "reactive" },
  { id: "audiopulse", label: "Audio Pulse", desc: "Pulses live with system music & game audio", group: "reactive" },
  { id: "ambientsync", label: "Screen Sync", desc: "Vibrant live colour synced to your display", group: "reactive" },
  { id: "tempgradient", label: "Temp Shift", desc: "Custom cool-to-hot CPU thermal blend", group: "reactive" },
  { id: "heatmap", label: "CPU Heat", desc: "Automatic cyan → amber → red thermal map", group: "reactive" },
  { id: "gpumode", label: "GPU Mode", desc: "Reflects Eco / Standard / Optimized / Ultimate", group: "reactive" },
  { id: "battery", label: "Battery", desc: "Live charge-level colour gradient", group: "reactive" },
  { id: "winaccent", label: "Win Accent", desc: "Mirrors your Windows accent colour", group: "reactive" },
];

const QUICK_DOTS: { name: string; hex: string }[] = [
  { name: "Pure Ice", hex: "#FFFFFF" },
  { name: "Glacial Cyan", hex: "#7AD7F0" },
  { name: "Cyber Cyan", hex: "#00F0FF" },
  { name: "Cobalt", hex: "#3B82F6" },
  { name: "Indigo", hex: "#6366F1" },
  { name: "Arcane", hex: "#C892FF" },
  { name: "Orchid", hex: "#E879F9" },
  { name: "Hot Pink", hex: "#FF2A85" },
  { name: "Crimson", hex: "#FF2E4C" },
  { name: "Ember", hex: "#FF5E3A" },
  { name: "Solar Gold", hex: "#FACC15" },
  { name: "Toxic Lime", hex: "#A3E635" },
  { name: "Emerald", hex: "#2EE59D" },
  { name: "Sakura", hex: "#FDA4AF" },
];

const SAVED_SLOTS_KEY = "spellbook_custom_rgb_slots_v1";
const SLOT_COUNT = 7;

/** Supports both single hex ("#00F0FF") and dual-colour pair ("#E8F4FF|#7AD7F0") */
function parseSlotValue(raw: string | null): { c1: string; c2: string | null } | null {
  if (!raw) return null;
  const parts = raw.split("|").map((p) => p.trim().toUpperCase());
  if (parts.length === 2 && /^#[0-9A-F]{6}$/.test(parts[0]) && /^#[0-9A-F]{6}$/.test(parts[1])) {
    return { c1: parts[0], c2: parts[1] };
  }
  if (/^#[0-9A-F]{6}$/.test(parts[0])) {
    return { c1: parts[0], c2: null };
  }
  return null;
}

function loadSavedSlots(): (string | null)[] {
  try {
    const raw = window.localStorage.getItem(SAVED_SLOTS_KEY);
    if (!raw) return Array<string | null>(SLOT_COUNT).fill(null);
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return Array.from({ length: SLOT_COUNT }, (_, i) => {
        const v = parsed[i];
        return typeof v === "string" && parseSlotValue(v) ? v.toUpperCase() : null;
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
    (mode === "keypressripple" ||
      mode === "dualwave" ||
      mode === "aurora" ||
      mode === "heartbeat" ||
      mode === "ember" ||
      mode === "cyberflicker" ||
      mode === "typingheat" ||
      mode === "tempgradient" ||
      mode === "audiopulse");
  const isAutoDriven =
    !isAccentSync && (mode === "heatmap" || mode === "gpumode" || mode === "battery" || mode === "ambientsync" || mode === "colorcycle");
  const hasSpeed =
    !isAccentSync &&
    (mode === "breathe" ||
      mode === "colorcycle" ||
      mode === "strobe" ||
      mode === "keypressripple" ||
      mode === "dualwave" ||
      mode === "aurora" ||
      mode === "heartbeat" ||
      mode === "ember" ||
      mode === "cyberflicker" ||
      mode === "typingheat" ||
      mode === "ambientsync" ||
      mode === "audiopulse");

  const [activeChannel, setActiveChannel] = useState<1 | 2>(1);
  const effectiveChannel: 1 | 2 = isDualColor ? activeChannel : 1;
  const color1 = config.aura.color1_hex.toUpperCase();
  const color2 = config.aura.color2_hex.toUpperCase();
  const currentHex = effectiveChannel === 1 ? color1 : color2;

  const [hexDraft, setHexDraft] = useState(currentHex);
  const [savedSlots, setSavedSlots] = useState<(string | null)[]>(() => loadSavedSlots());
  const [slotFeedback, setSlotFeedback] = useState<string | null>(null);
  const svPadRef = useRef<HTMLDivElement | null>(null);
  const auraTimerRef = useRef<number | null>(null);
  const auraRef = useRef<AuraConfig>(config.aura);
  auraRef.current = config.aura;

  const [r, g, b] = useMemo(() => hexToRgb(currentHex), [currentHex]);
  const [hue, sat, val] = useMemo(() => rgbToHsv(r, g, b), [r, g, b]);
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

  const applyColorPair = (c1: string, c2: string) => {
    commitAura(
      {
        accent_sync: false,
        color1_hex: c1.toUpperCase(),
        color2_hex: c2.toUpperCase(),
        ...(config.aura.brightness === 0 ? { brightness: 2 } : {}),
      },
      true,
    );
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
    const h2 = (h1 + 55 + Math.floor(Math.random() * 130)) % 360;
    const c1 = hsvToHex(h1, 0.74 + Math.random() * 0.26, 0.9 + Math.random() * 0.1);
    const c2 = hsvToHex(h2, 0.78 + Math.random() * 0.22, 0.9 + Math.random() * 0.1);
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
    setSlotFeedback(isDualColor ? `Rolled ${c1} + ${c2}` : `Rolled ${c1}`);
  };

  const handleRandomVibe = () => {
    const modes: AuraMode[] = [
      "static",
      "breathe",
      "keypressripple",
      "dualwave",
      "aurora",
      "heartbeat",
      "ember",
      "cyberflicker",
      "typingheat",
      "colorcycle",
      "audiopulse",
    ];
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
    setSlotFeedback(`Random Vibe: ${label}`);
  };

  const saveCurrentToSlot = (index: number) => {
    const next = [...savedSlots];
    const encoded = isDualColor ? `${color1}|${color2}` : currentHex;
    next[index] = encoded;
    setSavedSlots(next);
    saveSlotsToStorage(next);
    setSlotFeedback(isDualColor ? `Saved pair to Slot ${index + 1}` : `Saved ${currentHex} to Slot ${index + 1}`);
  };

  const saveToFirstEmptySlot = () => {
    const emptyIdx = savedSlots.findIndex((s) => !s);
    saveCurrentToSlot(emptyIdx >= 0 ? emptyIdx : 0);
  };

  const clearSlot = (index: number) => {
    const next = [...savedSlots];
    next[index] = null;
    setSavedSlots(next);
    saveSlotsToStorage(next);
    setSlotFeedback(`Cleared Slot ${index + 1}`);
  };

  const activeThemeObj = THEMES.find((t) => t.id === config.theme);
  const specialLightBase = !activeCustomTheme && isSpecialTheme(config.theme) ? SPECIAL_THEME_LIGHTING[config.theme] : null;
  const specialLight = useMemo(() => {
    if (!specialLightBase) return null;
    if (specialLightBase.themeId === "alabaster-wyrm") {
      const ov = loadWyrmOverrides();
      return { ...specialLightBase, color1: ov.pearlHex, color2: ov.cyanHex };
    }
    return specialLightBase;
  }, [specialLightBase]);
  const isSpecialLightActive = Boolean(
    specialLight &&
      !isAccentSync &&
      mode === specialLight.mode &&
      color1 === specialLight.color1.toUpperCase() &&
      color2 === specialLight.color2.toUpperCase(),
  );

  const vibes: { name: string; c1: string; c2: string; mode: AuraMode }[] = [
    {
      name: "Match Theme",
      c1: activeCustomTheme?.accent ?? activeThemeObj?.accent ?? "#6EA8FF",
      c2: activeCustomTheme?.secondary ?? activeThemeObj?.secondary ?? "#5EEAD4",
      mode: "dualwave",
    },
    { name: "Arctic Ice", c1: "#E0F2FE", c2: "#38BDF8", mode: "aurora" },
    { name: "Solar Ember", c1: "#7F1D1D", c2: "#FF6B1A", mode: "ember" },
    { name: "Neon Pulse", c1: "#38BDF8", c2: "#C084FC", mode: "dualwave" },
    { name: "Velocity WPM", c1: "#1D4ED8", c2: "#00F0FF", mode: "typingheat" },
    { name: "Screen Sync", c1: "#00F0FF", c2: "#C892FF", mode: "ambientsync" },
    { name: "Rainbow", c1: "#FF2E4C", c2: "#00F0FF", mode: "colorcycle" },
  ];

  const dualLabels: Record<string, [string, string]> = {
    keypressripple: ["Base", "Hit Ripple"],
    dualwave: ["Primary", "Secondary"],
    aurora: ["Horizon", "Aurora Crest"],
    heartbeat: ["Rest Glow", "Pulse Peak"],
    ember: ["Deep Coal", "Flame"],
    cyberflicker: ["Neon Base", "Voltage Arc"],
    typingheat: ["Calm", "Max WPM"],
    tempgradient: ["Cool", "Hot"],
    audiopulse: ["Base", "Beat"],
  };
  const [c1Label, c2Label] = dualLabels[mode] ?? ["Primary", "Secondary"];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
      {/* CLEAN COMPACT PAGE HEADER */}
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Keyboard Light</h1>
          <div className="page-subtitle">Live interactive RGB preview, paired colours &amp; hardware lighting.</div>
        </div>
        <div style={{ display: "flex", gap: 7, alignItems: "center", flexWrap: "wrap" }}>
          <button
            type="button"
            className="seg-btn"
            style={{ padding: "5px 10px", fontSize: 11.5, display: "inline-flex", alignItems: "center", gap: 5 }}
            onClick={handleRandomColor}
            title={isDualColor ? "Roll a matching random colour pair" : "Roll a random colour"}
          >
            <Dices size={13} style={{ color: "var(--accent)" }} />
            {isDualColor ? "Random Pair" : "Random Colour"}
          </button>
          <button
            type="button"
            className="seg-btn active"
            style={{ padding: "5px 10px", fontSize: 11.5, display: "inline-flex", alignItems: "center", gap: 5 }}
            onClick={handleRandomVibe}
          >
            <Sparkles size={12} />
            Random Vibe
          </button>
          <span className="status-pill accent">
            {caps.acpi_connected ? "TUF Ready" : caps.aura_hid_present ? "ASUS USB" : "Preview"}
          </span>
        </div>
      </div>

      {/* HERO INTERACTIVE KEYBOARD WITH INTEGRATED HALO / NUMPAD / ISO / WAVE / TRAIL */}
      <KeyboardPreview
        aura={config.aura}
        cpuTempC={tel.cpu_temp_c}
        gpuMode={tel.gpu_mode}
        batteryPct={tel.battery_percent}
        liveLightHex={tel.live_light_hex}
        audioPeakPct={tel.audio_peak_pct}
        windowsAccentHex={caps.windows_accent_hex}
        onToggleOption={(field) => commitAura({ [field]: !config.aura[field] }, true)}
      />

      {/* SINGLE-LINE QUICK VIBES RAIL (NO MULTI-ROW CLUTTER) */}
      <div className="rgb-vibes-rail">
        <span style={{ fontSize: 11, fontWeight: 700, color: "var(--text-muted)", whiteSpace: "nowrap", marginRight: 2 }}>
          Presets
        </span>
        {vibes.map((v) => (
          <button
            key={v.name}
            type="button"
            className="rgb-vibe-chip"
            style={{ flexShrink: 0 }}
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
                width: 14,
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

      {/* BALANCED 2-CARD WORKSPACE (EFFECT & POWER | COLOUR STUDIO) */}
      <div className="grid-2" style={{ marginBottom: 0, alignItems: "stretch" }}>
        {/* LEFT CARD: UNIFIED EFFECT + BRIGHTNESS + SPEED + POWER STATES */}
        <div className="card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 12 }}>
          <div>
            <div className="card-title" style={{ justifyContent: "space-between", marginBottom: 10 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                <Sparkles size={15} style={{ color: "var(--accent)" }} /> Effect &amp; Hardware
              </span>
              <span className="status-pill" style={{ fontSize: 10.5 }}>
                {isSpecialLightActive && specialLight
                  ? `✦ ${specialLight.effectName}`
                  : isAccentSync
                    ? "Windows Accent"
                    : LIGHT_MODES.find((m) => m.id === mode)?.label ?? mode}
              </span>
            </div>

            {/* DYNAMIC THEME-EXCLUSIVE EFFECT — ONLY POPS UP WHEN ONE OF THE 5 SPECIAL THEMES IS ACTIVE */}
            {specialLight && (
              <button
                type="button"
                className={`theme-exclusive-light-card ${isSpecialLightActive ? "active" : ""}`}
                onClick={() => {
                  commitAura(
                    {
                      accent_sync: false,
                      mode: specialLight.mode,
                      speed: specialLight.speed,
                      color1_hex: specialLight.color1,
                      color2_hex: specialLight.color2,
                      brightness: config.aura.brightness === 0 ? 2 : config.aura.brightness,
                    },
                    true,
                  );
                  setSlotFeedback(`Applied ${specialLight.effectName}`);
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                  <img
                    src={SPECIAL_CREST_THUMB[specialLight.themeId]}
                    alt={specialLight.themeName}
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: "50%",
                      objectFit: "cover",
                      border: `1.5px solid ${specialLight.badgeColor}`,
                      boxShadow: `0 0 12px ${specialLight.color2}66`,
                      flexShrink: 0,
                    }}
                  />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 12.5, fontWeight: 800, color: "var(--text-primary)" }}>
                        ✦ {specialLight.effectName}
                      </span>
                      <span
                        style={{
                          fontSize: 9,
                          fontWeight: 800,
                          letterSpacing: "0.08em",
                          textTransform: "uppercase",
                          padding: "1.5px 6px",
                          borderRadius: 999,
                          background: `color-mix(in srgb, ${specialLight.badgeColor} 22%, rgba(0,0,0,0.45))`,
                          border: `1px solid ${specialLight.badgeColor}88`,
                          color: specialLight.badgeColor,
                        }}
                      >
                        {specialLight.themeName} Exclusive
                      </span>
                    </div>
                    <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {specialLight.desc}
                    </div>
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 7, flexShrink: 0 }}>
                  <span
                    style={{
                      width: 24,
                      height: 11,
                      borderRadius: 99,
                      background: `linear-gradient(90deg, ${specialLight.color1}, ${specialLight.color2})`,
                      border: "1px solid rgba(255,255,255,0.34)",
                      boxShadow: `0 0 10px ${specialLight.color2}66`,
                    }}
                  />
                  <span
                    className={`status-pill ${isSpecialLightActive ? "accent" : ""}`}
                    style={{ fontSize: 10, padding: "2px 8px" }}
                  >
                    {isSpecialLightActive ? "Active" : "Apply"}
                  </span>
                </div>
              </button>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
              {EFFECT_GROUPS.map((grp) => {
                const items = LIGHT_MODES.filter((m) => m.group === grp.id);
                const dotGrad: Record<string, string> = {
                  static: color1,
                  breathe: `linear-gradient(90deg, ${color1}, #1E293B)`,
                  colorcycle: "linear-gradient(90deg, #FF2E4C, #FACC15, #2EE59D, #00E5FF, #C892FF)",
                  strobe: `linear-gradient(90deg, ${color1}, #FFFFFF)`,
                  keypressripple: `linear-gradient(90deg, ${color1}, ${color2})`,
                  dualwave: `linear-gradient(90deg, ${color1}, ${color2})`,
                  aurora: `linear-gradient(90deg, ${color1}, #7AEBE0, ${color2})`,
                  heartbeat: `linear-gradient(90deg, ${color1}, ${color2})`,
                  ember: `linear-gradient(90deg, ${color1}, #FF6B1A, ${color2})`,
                  cyberflicker: `linear-gradient(90deg, ${color1}, ${color2})`,
                  typingheat: `linear-gradient(90deg, ${color1}, ${color2})`,
                  tempgradient: "linear-gradient(90deg, #00E5FF, #FACC15, #FF2E4C)",
                  ambientsync: tel.live_light_hex ?? "linear-gradient(90deg, #38BDF8, #C084FC)",
                  audiopulse: `linear-gradient(90deg, ${color1}, ${color2})`,
                  heatmap: "linear-gradient(90deg, #00E5FF, #FFB830, #FF2A44)",
                  gpumode: "linear-gradient(90deg, #2EE59D, #B284FF, #FF2E4C)",
                  battery: "linear-gradient(90deg, #FF2A44, #FFB830, #2EE59D)",
                  winaccent: caps.windows_accent_hex,
                };
                return (
                  <div key={grp.id}>
                    <div
                      style={{
                        fontSize: 9.5,
                        fontWeight: 800,
                        letterSpacing: "0.08em",
                        textTransform: "uppercase",
                        color: "var(--text-muted)",
                        marginBottom: 5,
                      }}
                    >
                      {grp.title}
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: `repeat(${grp.cols}, minmax(0, 1fr))`, gap: 5 }}>
                      {items.map((m) => {
                        const isWin = m.id === "winaccent";
                        const active = isWin ? isAccentSync : !isAccentSync && mode === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            className={`seg-btn ${active ? "active" : ""}`}
                            style={{ padding: "6px 7px", fontSize: 11, display: "flex", alignItems: "center", gap: 6, textAlign: "left" }}
                            title={m.desc}
                            onClick={() =>
                              isWin
                                ? commitAura({ accent_sync: true, mode: "static" }, true)
                                : commitAura({ accent_sync: false, mode: m.id as AuraMode }, true)
                            }
                          >
                            <span
                              style={{
                                width: 8,
                                height: 8,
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
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* LIVE REACTIVE METER (ONLY WHEN ACTIVE) */}
          {!isAccentSync && mode === "audiopulse" && (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "7px 10px", borderRadius: 9, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--text-secondary)" }}>
                <Volume2 size={13} style={{ color: "var(--accent)" }} /> Audio Peak {tel.audio_peak_pct}%
              </span>
              <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 18 }}>
                {[0.45, 0.72, 0.95, 1.0, 0.85, 0.65, 0.45].map((scale, idx) => (
                  <span
                    key={idx}
                    style={{
                      width: 5,
                      height: Math.max(4, Math.round((tel.audio_peak_pct / 100) * 18 * scale)),
                      borderRadius: 99,
                      background: `linear-gradient(180deg, ${color2}, ${color1})`,
                      transition: "height 0.08s linear",
                    }}
                  />
                ))}
              </div>
            </div>
          )}

          {!isAccentSync && (mode === "tempgradient" || mode === "heatmap") && (
            <div style={{ padding: "7px 10px", borderRadius: 9, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10.5, color: "var(--text-muted)", marginBottom: 4 }}>
                <span>40°C</span>
                <span style={{ color: "var(--accent)", fontWeight: 700 }}>
                  CPU {tel.cpu_temp_c != null ? `${Math.round(tel.cpu_temp_c)}°C` : "—"}
                </span>
                <span>88°C</span>
              </div>
              <div
                style={{
                  position: "relative",
                  height: 7,
                  borderRadius: 99,
                  background:
                    mode === "tempgradient"
                      ? `linear-gradient(90deg, ${color1}, ${color2})`
                      : "linear-gradient(90deg, #00E5FF, #FFB830, #FF2A44)",
                }}
              >
                <span
                  style={{
                    position: "absolute",
                    top: -3,
                    left: `${clamp((((tel.cpu_temp_c ?? 50) - 40) / 48) * 100, 2, 98)}%`,
                    width: 4,
                    height: 13,
                    borderRadius: 99,
                    background: "#FFFFFF",
                    transform: "translateX(-50%)",
                    transition: "left 0.35s ease",
                  }}
                />
              </div>
            </div>
          )}

          {(isAccentSync || mode === "ambientsync") && (
            <div style={{ padding: "7px 10px", borderRadius: 9, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
                {isAccentSync ? "Windows Accent Sync" : "Live Screen Colour"}
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: "monospace", fontSize: 11.5, fontWeight: 700, color: "var(--accent)" }}>
                <span
                  style={{
                    width: 14,
                    height: 14,
                    borderRadius: 4,
                    background: isAccentSync ? caps.windows_accent_hex : (tel.live_light_hex ?? color1),
                    border: "1px solid rgba(255,255,255,0.3)",
                  }}
                />
                {isAccentSync ? caps.windows_accent_hex : (tel.live_light_hex ?? "Sampling…")}
              </span>
            </div>
          )}

          {/* COMPACT HARDWARE CONTROLS FOOTER: BRIGHTNESS + SPEED + POWER STATES */}
          <div style={{ display: "flex", flexDirection: "column", gap: 9, borderTop: "1px solid var(--border-subtle)", paddingTop: 10 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700 }}>Brightness</div>
                <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>Synced with Fn+↑ / Fn+↓</div>
              </div>
              <div className="seg-group">
                {BRIGHTNESS_LEVELS.map((bItem) => (
                  <button
                    key={bItem.lvl}
                    type="button"
                    className={`seg-btn ${config.aura.brightness === bItem.lvl ? "active" : ""}`}
                    style={{ padding: "5px 11px", fontSize: 11.5 }}
                    onClick={() => commitAura({ brightness: bItem.lvl }, true)}
                  >
                    {bItem.label}
                  </button>
                ))}
              </div>
            </div>

            {hasSpeed && (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <span style={{ fontSize: 12, fontWeight: 700 }}>
                  {mode === "keypressripple" ? "Ripple Speed" : mode === "ambientsync" ? "Smoothing" : "Speed"}
                </span>
                <div className="seg-group">
                  {(["slow", "normal", "fast"] as AuraSpeed[]).map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      className={`seg-btn ${config.aura.speed === spd ? "active" : ""}`}
                      style={{ padding: "4px 11px", fontSize: 11.5 }}
                      onClick={() => commitAura({ speed: spd }, true)}
                    >
                      {spd[0].toUpperCase() + spd.slice(1)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <span style={{ fontSize: 12, fontWeight: 700 }}>Power States</span>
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
                    style={{ padding: "4px 11px", fontSize: 11.5 }}
                    onClick={() => commitAura({ [field]: !config.aura[field] }, true)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* G-Helper style Keyboard Backlight Auto-Timeout on Idle */}
            <div style={{ display: "flex", flexDirection: "column", gap: 6, paddingTop: 4, borderTop: "1px dashed var(--border-subtle)" }}>
              {(
                [
                  { label: "Auto-Off Idle (Battery)", key: "kbTimeoutBatterySecs" as const, cur: config.kb_timeout_battery_secs ?? 0 },
                  { label: "Auto-Off Idle (AC)", key: "kbTimeoutAcSecs" as const, cur: config.kb_timeout_ac_secs ?? 0 },
                ] as const
              ).map((row) => (
                <div key={row.key} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-secondary)" }}>{row.label}</span>
                  <div className="seg-group">
                    {(
                      [
                        [0, "Off"],
                        [30, "30s"],
                        [60, "60s"],
                        [120, "2m"],
                        [300, "5m"],
                      ] as const
                    ).map(([secs, lbl]) => (
                      <button
                        key={secs}
                        type="button"
                        className={`seg-btn ${row.cur === secs ? "active" : ""}`}
                        style={{ padding: "3px 8px", fontSize: 10.5 }}
                        onClick={async () => {
                          try {
                            onSetConfig(await api.setGhelperExtras({ [row.key]: secs }));
                          } catch {
                            // ignore
                          }
                        }}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT CARD: STREAMLINED COLOUR STUDIO (KEEPS MULTI-COLOUR PAIRS TOGETHER!) */}
        <div className="card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 10 }}>
          <div>
            <div className="card-title" style={{ justifyContent: "space-between", marginBottom: 9 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                <Palette size={15} style={{ color: "var(--accent)" }} /> Colour Studio
              </span>
              {slotFeedback ? (
                <span style={{ fontSize: 11, fontWeight: 700, color: "var(--accent)" }}>{slotFeedback}</span>
              ) : (
                <span style={{ fontSize: 11, fontFamily: "monospace", color: "var(--text-muted)", fontWeight: 700 }}>
                  {isDualColor ? `${color1} → ${color2}` : currentHex}
                </span>
              )}
            </div>

            {/* UNIFIED DUAL-COLOUR PAIR BAR: KEEPS BOTH COLOURS VISIBLE & CONNECTED TOGETHER */}
            {isDualColor && (
              <div className="rgb-pair-dock">
                <button
                  type="button"
                  className={`rgb-pair-half ${effectiveChannel === 1 ? "active" : ""}`}
                  onClick={() => setActiveChannel(1)}
                >
                  <span className="rgb-pair-swatch" style={{ background: color1, boxShadow: `0 0 10px ${color1}88` }} />
                  <div style={{ textAlign: "left", minWidth: 0 }}>
                    <div style={{ fontSize: 10.5, fontWeight: 800, color: "var(--text-primary)" }}>{c1Label}</div>
                    <div style={{ fontSize: 10, fontFamily: "monospace", color: "var(--text-muted)" }}>{color1}</div>
                  </div>
                </button>

                <button
                  type="button"
                  className="rgb-pair-swap"
                  style={{ background: `linear-gradient(90deg, ${color1}, ${color2})` }}
                  title="Swap colours"
                  onClick={() => applyColorPair(color2, color1)}
                >
                  <span className="rgb-pair-swap-pill">
                    <ArrowLeftRight size={11} />
                  </span>
                </button>

                <button
                  type="button"
                  className={`rgb-pair-half ${effectiveChannel === 2 ? "active" : ""}`}
                  onClick={() => setActiveChannel(2)}
                >
                  <span className="rgb-pair-swatch" style={{ background: color2, boxShadow: `0 0 10px ${color2}88` }} />
                  <div style={{ textAlign: "left", minWidth: 0 }}>
                    <div style={{ fontSize: 10.5, fontWeight: 800, color: "var(--text-primary)" }}>{c2Label}</div>
                    <div style={{ fontSize: 10, fontFamily: "monospace", color: "var(--text-muted)" }}>{color2}</div>
                  </div>
                </button>
              </div>
            )}

            {/* COMPACT 2D SATURATION x BRIGHTNESS PAD */}
            <div
              ref={svPadRef}
              className="rgb-sv-pad"
              style={{ backgroundColor: hsvToHex(displayHue, 1, 1), height: isDualColor ? 104 : 124 }}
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

            {/* RAINBOW HUE SPECTRUM */}
            <div className="rgb-hue-wrap" style={{ marginTop: 8 }}>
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

            {/* MANUAL HEX + R / G / B INPUT ROW */}
            <div className="rgb-manual-row" style={{ marginTop: 8 }}>
              <div className="rgb-preview-orb" style={{ background: currentHex, boxShadow: `0 0 14px ${currentHex}88`, width: 30, height: 30 }} />
              <label className="rgb-code-field" style={{ flex: "1.4 1 92px" }}>
                <span>{isDualColor ? `${effectiveChannel === 1 ? c1Label : c2Label} HEX` : "HEX"}</span>
                <input
                  className="text-input"
                  value={hexDraft}
                  onChange={(e) => handleHexInputChange(e.target.value)}
                  onBlur={() => setHexDraft(currentHex)}
                  placeholder="#00F0FF"
                  style={{ width: "100%", fontFamily: "monospace", fontWeight: 700, padding: "4px 7px", fontSize: 11.5 }}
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
                  style={{ width: "100%", fontFamily: "monospace", padding: "4px 5px", fontSize: 11.5 }}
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
                  style={{ width: "100%", fontFamily: "monospace", padding: "4px 5px", fontSize: 11.5 }}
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
                  style={{ width: "100%", fontFamily: "monospace", padding: "4px 5px", fontSize: 11.5 }}
                />
              </label>
            </div>
          </div>

          {/* 7 SAVED CUSTOM SLOTS (SUPPORTS BOTH SINGLE COLOURS & DUAL-COLOUR PAIRS TOGETHER!) */}
          <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 9 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
              <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: "0.06em", color: "var(--text-muted)", textTransform: "uppercase" }}>
                Saved Slots (7)
              </span>
              <button
                type="button"
                className="seg-btn"
                style={{ padding: "2px 8px", fontSize: 10.5, display: "inline-flex", alignItems: "center", gap: 4 }}
                onClick={saveToFirstEmptySlot}
              >
                <BookmarkPlus size={11} style={{ color: "var(--accent)" }} />
                {isDualColor ? "Save Pair" : "Save Colour"}
              </button>
            </div>

            <div className="rgb-slots-grid">
              {savedSlots.map((rawSlot, idx) => {
                const parsed = parseSlotValue(rawSlot);
                const isPair = Boolean(parsed?.c2);
                const isCurrent =
                  parsed != null &&
                  (isPair
                    ? parsed.c1 === color1 && parsed.c2 === color2
                    : parsed.c1 === currentHex);
                return (
                  <div key={idx} className={`rgb-slot-wrap ${isCurrent ? "active" : ""}`}>
                    {parsed ? (
                      <>
                        <button
                          type="button"
                          className="rgb-slot-swatch"
                          style={{
                            height: 30,
                            background: parsed.c2
                              ? `linear-gradient(135deg, ${parsed.c1} 50%, ${parsed.c2} 50%)`
                              : parsed.c1,
                            boxShadow: isCurrent ? `0 0 12px ${parsed.c1}99` : "inset 0 1px 0 rgba(255,255,255,0.28)",
                          }}
                          title={
                            parsed.c2
                              ? `Slot ${idx + 1}: Pair ${parsed.c1} + ${parsed.c2} — Click to apply both`
                              : `Slot ${idx + 1}: ${parsed.c1} — Click to apply`
                          }
                          onClick={() => {
                            if (parsed.c2) {
                              applyColorPair(parsed.c1, parsed.c2);
                              setSlotFeedback(`Applied Pair #${idx + 1}`);
                            } else {
                              applyColorHex(parsed.c1, true);
                              setSlotFeedback(`Applied Slot ${idx + 1} (${parsed.c1})`);
                            }
                          }}
                        >
                          <span className="rgb-slot-num">{idx + 1}</span>
                        </button>
                        <div className="rgb-slot-actions">
                          <button type="button" title={`Overwrite Slot ${idx + 1}`} onClick={() => saveCurrentToSlot(idx)}>
                            <RotateCcw size={9} />
                          </button>
                          <button type="button" title={`Clear Slot ${idx + 1}`} onClick={() => clearSlot(idx)}>
                            <X size={9} />
                          </button>
                        </div>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="rgb-slot-empty"
                        style={{ height: 49 }}
                        title={isDualColor ? `Save ${color1} + ${color2} into Slot ${idx + 1}` : `Save ${currentHex} into Slot ${idx + 1}`}
                        onClick={() => saveCurrentToSlot(idx)}
                      >
                        <Plus size={12} />
                        <span>{idx + 1}</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* CLEAN SINGLE ROW OF GLOWING QUICK COLOUR DOTS */}
          <div className="rgb-dots-row">
            {QUICK_DOTS.map((dot) => {
              const active = currentHex === dot.hex;
              return (
                <button
                  key={dot.name}
                  type="button"
                  className={`rgb-quick-dot ${active ? "active" : ""}`}
                  style={{
                    background: dot.hex,
                    boxShadow: active ? `0 0 12px ${dot.hex}, 0 0 0 2px var(--bg-card), 0 0 0 3.5px ${dot.hex}` : "none",
                  }}
                  title={`${dot.name} (${dot.hex})`}
                  onClick={() => applyColorHex(dot.hex, true)}
                />
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
