import type {
  AuraMode,
  AuraSpeed,
  BgGradientStyle,
  BgPatternKind,
  BuiltinThemeId,
  CustomBatteryStyle,
  CustomCardStyle,
  CustomEmblemAnim,
  CustomEmblemShape,
  CustomFontStyle,
  CustomParticleKind,
  CustomTheme,
  HomeLayout,
  MageBackFx,
  MageExpression,
  MageFaceMark,
  MageFamiliar,
  MageHairStyle,
  MageHeadgear,
  MageVariant,
  MageWeapon,
  ThemeId,
} from "./types";

export interface ThemeDef {
  id: BuiltinThemeId;
  name: string;
  subtitle: string;
  category: "neutral" | "signature";
  previewGradient: string;
  accent: string;
  secondary: string;
  emblemPath: string;
  vars: Record<string, string>;
}

export type SurfaceAppearance = "system" | "dark" | "light";
export type StartupThemeMode = "keep" | "shuffle-saved" | "fresh-random";

const GOOGLE_SANS_STACK = "'Google Sans', 'Plus Jakarta Sans', 'Segoe UI Variable', 'Segoe UI', system-ui, sans-serif";

export const SPECIAL_THEME_IDS = [
  "alabaster-wyrm",
  "arcane",
  "crimson-nocturne",
  "abyssal-deep",
  "neon-ronin",
] as const;

export type SpecialThemeId = (typeof SPECIAL_THEME_IDS)[number];

export function isSpecialTheme(themeId: ThemeId): themeId is SpecialThemeId {
  return (SPECIAL_THEME_IDS as readonly string[]).includes(themeId);
}

export interface SpecialThemeLightDef {
  themeId: SpecialThemeId;
  themeName: string;
  effectName: string;
  desc: string;
  mode: AuraMode;
  speed: AuraSpeed;
  color1: string;
  color2: string;
  badgeColor: string;
}

export const SPECIAL_THEME_LIGHTING: Record<SpecialThemeId, SpecialThemeLightDef> = {
  "alabaster-wyrm": {
    themeId: "alabaster-wyrm",
    themeName: "Alabaster Wyrm",
    effectName: "Wyrm Frost",
    desc: "Pearl-white dragon ice flowing into glacial cyan aurora",
    mode: "aurora",
    speed: "normal",
    color1: "#E8F4FF",
    color2: "#7AD7F0",
    badgeColor: "#D4AF37",
  },
  arcane: {
    themeId: "arcane",
    themeName: "Arcane",
    effectName: "Arcane Mana",
    desc: "Enchanted deep violet base pulsing emerald mana ripples on keypress",
    mode: "keypressripple",
    speed: "normal",
    color1: "#7C3AED",
    color2: "#34D399",
    badgeColor: "#C8A4FF",
  },
  "crimson-nocturne": {
    themeId: "crimson-nocturne",
    themeName: "Crimson Nocturne",
    effectName: "Vampire Blood",
    desc: "Velvet obsidian base pulsing with a crimson blood-moon heartbeat",
    mode: "heartbeat",
    speed: "normal",
    color1: "#2A0611",
    color2: "#F43F5E",
    badgeColor: "#F43F5E",
  },
  "abyssal-deep": {
    themeId: "abyssal-deep",
    themeName: "Abyssal Deep",
    effectName: "Abyssal Tide",
    desc: "Ocean trench cobalt drifting across bioluminescent cyan caustics",
    mode: "aurora",
    speed: "normal",
    color1: "#0284C7",
    color2: "#38E8FF",
    badgeColor: "#38E8FF",
  },
  "neon-ronin": {
    themeId: "neon-ronin",
    themeName: "Neon Ronin",
    effectName: "Ronin Glitch",
    desc: "Cyber-cyan plasma edge crackling with neon magenta voltage arcs",
    mode: "cyberflicker",
    speed: "fast",
    color1: "#00F0FF",
    color2: "#FF2A85",
    badgeColor: "#00F0FF",
  },
};

export interface SpecialThemeDashboardDef {
  layout: HomeLayout;
  title: string;
  shortTag: string;
  badge: string;
  desc: string;
}

export const SPECIAL_THEME_DASHBOARD: Record<SpecialThemeId, SpecialThemeDashboardDef> = {
  "alabaster-wyrm": {
    layout: "exclusive",
    title: "Wyrm Sanctum",
    shortTag: "Wyrm Sanctum",
    badge: "Dragon Exclusive",
    desc: "Vaulted white-dragon ice cathedral with soaring crest arch, Frost-Breath core meters & gilded Hoard monoliths.",
  },
  arcane: {
    layout: "exclusive",
    title: "Arcane Conservatory",
    shortTag: "Conservatory",
    badge: "Arcane Exclusive",
    desc: "Living botanical leyline mandala framing the Sorceress with floating mana orbs, arched spell tablets & aether wave.",
  },
  "crimson-nocturne": {
    layout: "exclusive",
    title: "Vampire Citadel",
    shortTag: "Blood Citadel",
    badge: "Vampire Exclusive",
    desc: "Gothic blood-moon cathedral nave with crowned Sovereign spire, vertical crimson chalice vials & twin velvet rite wings.",
  },
  "abyssal-deep": {
    layout: "exclusive",
    title: "Leviathan Bathysphere",
    shortTag: "Bathysphere",
    badge: "Ocean Exclusive",
    desc: "Deep-trench submersible bridge with circular sonar viewport, hydrostatic depth gauge & ballast routing valves.",
  },
  "neon-ronin": {
    layout: "exclusive",
    title: "Neo-Tokyo Ronin Deck",
    shortTag: "Ronin Deck",
    badge: "Ronin Exclusive",
    desc: "Angled cyber-samurai street deck with slanted plasma katana gauges, kanji tactical header & neon trigger bus.",
  },
};

const THEME_LIGHTING_SYNC_KEY = "spellbook_theme_lighting_sync_v1";
const THEME_DASHBOARD_SYNC_KEY = "spellbook_theme_dashboard_sync_v1";

export function loadThemeDashboardSync(): boolean {
  try {
    const raw = window.localStorage.getItem(THEME_DASHBOARD_SYNC_KEY);
    if (raw === "0" || raw === "false") return false;
    if (raw === "1" || raw === "true") return true;
  } catch {
    // ignore
  }
  return true;
}

export function saveThemeDashboardSync(enabled: boolean): void {
  try {
    window.localStorage.setItem(THEME_DASHBOARD_SYNC_KEY, enabled ? "1" : "0");
  } catch {
    // ignore
  }
}

export function loadThemeLightingSync(): boolean {
  try {
    const raw = window.localStorage.getItem(THEME_LIGHTING_SYNC_KEY);
    if (raw === "0" || raw === "false") return false;
    if (raw === "1" || raw === "true") return true;
  } catch {
    // ignore
  }
  return true;
}

export function saveThemeLightingSync(enabled: boolean): void {
  try {
    window.localStorage.setItem(THEME_LIGHTING_SYNC_KEY, enabled ? "1" : "0");
  } catch {
    // ignore
  }
}

export type VampireFontStyle = "blood" | "gothic" | "royal" | "velvet" | "sans";

const VAMPIRE_FONT_KEY = "spellbook_vampire_font_v2";

export function loadVampireFont(): VampireFontStyle {
  try {
    const raw = window.localStorage.getItem(VAMPIRE_FONT_KEY);
    if (raw === "blood" || raw === "gothic" || raw === "royal" || raw === "velvet" || raw === "sans") return raw;
  } catch {
    // ignore
  }
  return "blood";
}

export function saveVampireFont(font: VampireFontStyle) {
  try {
    window.localStorage.setItem(VAMPIRE_FONT_KEY, font);
  } catch {
    // ignore
  }
}

export function vampireFontStack(font: VampireFontStyle): string {
  switch (font) {
    case "blood":
      return "'Nosifer', 'Butcherman', 'UnifrakturMaguntia', Georgia, serif";
    case "gothic":
      return "'UnifrakturMaguntia', 'Old English Text MT', 'Cinzel Decorative', Georgia, serif";
    case "royal":
      return "'Cinzel Decorative', 'Cinzel', Georgia, serif";
    case "velvet":
      return "'Cormorant Garamond', Georgia, serif";
    case "sans":
      return GOOGLE_SANS_STACK;
  }
}

export interface WyrmOverrides {
  pearlHex: string;
  cyanHex: string;
  goldHex: string;
  rgbSyncEnabled: boolean;
}

export const DEFAULT_WYRM_OVERRIDES: WyrmOverrides = {
  pearlHex: "#E8F4FF",
  cyanHex: "#7AD7F0",
  goldHex: "#D4AF37",
  rgbSyncEnabled: false,
};

const APPEARANCE_STORAGE_KEY = "spellbook_surface_appearance";
const STARTUP_THEME_MODE_KEY = "spellbook_startup_theme_mode";
const WYRM_OVERRIDES_KEY = "spellbook_alabaster_wyrm_overrides_v1";

export function loadWyrmOverrides(): WyrmOverrides {
  try {
    const raw = window.localStorage.getItem(WYRM_OVERRIDES_KEY);
    if (!raw) return { ...DEFAULT_WYRM_OVERRIDES };
    const p = JSON.parse(raw) as Partial<WyrmOverrides>;
    const valid = (s?: string) => (s && /^#[0-9A-Fa-f]{6}$/.test(s.trim()) ? s.trim().toUpperCase() : null);
    return {
      pearlHex: valid(p.pearlHex) ?? DEFAULT_WYRM_OVERRIDES.pearlHex,
      cyanHex: valid(p.cyanHex) ?? DEFAULT_WYRM_OVERRIDES.cyanHex,
      goldHex: valid(p.goldHex) ?? DEFAULT_WYRM_OVERRIDES.goldHex,
      rgbSyncEnabled: Boolean(p.rgbSyncEnabled),
    };
  } catch {
    return { ...DEFAULT_WYRM_OVERRIDES };
  }
}

export function saveWyrmOverrides(next: WyrmOverrides): void {
  try {
    window.localStorage.setItem(WYRM_OVERRIDES_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export function loadStartupThemeMode(): StartupThemeMode {
  try {
    const v = window.localStorage.getItem(STARTUP_THEME_MODE_KEY);
    if (v === "keep" || v === "shuffle-saved" || v === "fresh-random") return v;
  } catch {
    // ignore
  }
  return "keep";
}

export function saveStartupThemeMode(mode: StartupThemeMode): void {
  try {
    window.localStorage.setItem(STARTUP_THEME_MODE_KEY, mode);
  } catch {
    // ignore
  }
}

export function loadSavedAppearance(): SurfaceAppearance {
  try {
    const v = window.localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (v === "system" || v === "dark" || v === "light") return v;
  } catch {
    // ignore
  }
  return "dark";
}

export function saveAppearance(mode: SurfaceAppearance): void {
  try {
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, mode);
  } catch {
    // ignore
  }
}

export const THEMES: ThemeDef[] = [
  {
    id: "dark",
    name: "Dark",
    subtitle: "Crisp high-contrast minimal dark",
    category: "neutral",
    previewGradient: "linear-gradient(135deg, #272B34, #121419 65%, #1E222B)",
    accent: "#6EA8FF",
    secondary: "#5EEAD4",
    emblemPath: "M16,4 A12,12 0 1 0 16,28 A12,12 0 1 0 16,4",
    vars: {
      "--bg-app": "#0B0D12",
      "--bg-bar": "rgba(15, 18, 25, 0.94)",
      "--bg-card": "rgba(21, 25, 34, 0.92)",
      "--bg-card-hover": "rgba(29, 34, 46, 0.96)",
      "--bg-sunken": "rgba(13, 16, 22, 0.92)",
      "--border-subtle": "rgba(255, 255, 255, 0.075)",
      "--border-strong": "rgba(255, 255, 255, 0.16)",
      "--text-primary": "#F3F5FA",
      "--text-secondary": "#B4BDCE",
      "--text-muted": "#7C8599",
      "--accent": "#60A5FA",
      "--accent-2": "#34D399",
      "--accent-glow": "0 1px 10px rgba(96, 165, 250, 0.14)",
      "--radius-card": "12px",
      "--radius-ctrl": "8px",
      "--font-display": GOOGLE_SANS_STACK,
    },
  },
  {
    id: "light",
    name: "Light",
    subtitle: "Clean daylight minimal",
    category: "neutral",
    previewGradient: "linear-gradient(135deg, #FFFFFF, #EBF0F8 65%, #D7E0EE)",
    accent: "#2563EB",
    secondary: "#0D9488",
    emblemPath: "M16,4 A12,12 0 1 0 16,28 A12,12 0 1 0 16,4",
    vars: {
      "--bg-app": "#F4F6FA",
      "--bg-bar": "rgba(255, 255, 255, 0.92)",
      "--bg-card": "rgba(255, 255, 255, 0.96)",
      "--bg-card-hover": "#FFFFFF",
      "--bg-sunken": "#ECEFF5",
      "--border-subtle": "rgba(15, 23, 42, 0.08)",
      "--border-strong": "rgba(15, 23, 42, 0.18)",
      "--text-primary": "#0F172A",
      "--text-secondary": "#475569",
      "--text-muted": "#64748B",
      "--accent": "#2563EB",
      "--accent-2": "#0D9488",
      "--accent-glow": "0 2px 10px rgba(37, 99, 235, 0.12)",
      "--radius-card": "12px",
      "--radius-ctrl": "8px",
      "--font-display": GOOGLE_SANS_STACK,
    },
  },
  {
    id: "system",
    name: "System",
    subtitle: "Follows Windows Dark/Light & accent",
    category: "neutral",
    previewGradient: "linear-gradient(135deg, #252A36, #141720 65%, #3B527A)",
    accent: "#7AAEFF",
    secondary: "#5EEAD4",
    emblemPath: "M16,4 A12,12 0 1 0 16,28 A12,12 0 1 0 16,4 M16,4 V28",
    vars: {
      "--bg-app": "#0C0F15",
      "--bg-bar": "rgba(17, 20, 28, 0.94)",
      "--bg-card": "rgba(23, 27, 36, 0.92)",
      "--bg-card-hover": "rgba(31, 36, 48, 0.96)",
      "--bg-sunken": "rgba(14, 17, 23, 0.92)",
      "--border-subtle": "rgba(255, 255, 255, 0.08)",
      "--border-strong": "rgba(122, 174, 255, 0.30)",
      "--text-primary": "#F3F5FA",
      "--text-secondary": "#B6C0D4",
      "--text-muted": "#828CA0",
      "--accent": "#7AAEFF",
      "--accent-2": "#5EEAD4",
      "--accent-glow": "0 1px 12px rgba(122, 174, 255, 0.16)",
      "--radius-card": "12px",
      "--radius-ctrl": "8px",
      "--font-display": GOOGLE_SANS_STACK,
    },
  },
  {
    id: "material",
    name: "Material",
    subtitle: "Custom accent-tinted minimal surfaces",
    category: "neutral",
    previewGradient: "linear-gradient(135deg, #2A2338, #14131A 65%, #483862)",
    accent: "#7AAEFF",
    secondary: "#7EE0C3",
    emblemPath: "M6,10 H26 V22 H6 Z M10,14 H22",
    vars: {
      "--bg-app": "#121319",
      "--bg-bar": "rgba(22, 23, 31, 0.94)",
      "--bg-card": "rgba(30, 32, 43, 0.9)",
      "--bg-card-hover": "rgba(39, 42, 56, 0.96)",
      "--bg-sunken": "rgba(18, 19, 26, 0.9)",
      "--border-subtle": "rgba(255, 255, 255, 0.09)",
      "--border-strong": "rgba(122, 174, 255, 0.42)",
      "--text-primary": "#F4F5FA",
      "--text-secondary": "#C2C7D6",
      "--text-muted": "#8A90A4",
      "--accent": "#7AAEFF",
      "--accent-2": "#7EE0C3",
      "--accent-glow": "0 0 20px rgba(122, 174, 255, 0.24)",
      "--radius-card": "16px",
      "--radius-ctrl": "12px",
      "--font-display": GOOGLE_SANS_STACK,
    },
  },
  {
    id: "liquid-glass",
    name: "Liquid Glass",
    subtitle: "Frosted obsidian glassmorphism",
    category: "neutral",
    previewGradient: "linear-gradient(135deg, rgba(168,220,255,0.6), #1A283A 52%, rgba(212,194,255,0.52))",
    accent: "#A8DCFF",
    secondary: "#D4C2FF",
    emblemPath: "M16,4 L26,12 L22,26 H10 L6,12 Z M16,4 V26",
    vars: {
      "--bg-app": "radial-gradient(circle at 18% 12%, #233B59 0%, #101A28 48%, #1C1630 100%)",
      "--bg-bar": "rgba(22, 34, 52, 0.56)",
      "--bg-card": "rgba(255, 255, 255, 0.07)",
      "--bg-card-hover": "rgba(255, 255, 255, 0.12)",
      "--bg-sunken": "rgba(12, 20, 32, 0.44)",
      "--border-subtle": "rgba(224, 242, 255, 0.16)",
      "--border-strong": "rgba(168, 220, 255, 0.55)",
      "--text-primary": "#F6FBFF",
      "--text-secondary": "#C8DDF0",
      "--text-muted": "#8FAAC4",
      "--accent": "#A8DCFF",
      "--accent-2": "#D4C2FF",
      "--accent-glow": "0 0 26px rgba(168, 220, 255, 0.3)",
      "--radius-card": "20px",
      "--radius-ctrl": "12px",
      "--font-display": GOOGLE_SANS_STACK,
    },
  },
  {
    id: "liquid-glass-light",
    name: "Liquid Glass Light",
    subtitle: "Frosted crystal light glass",
    category: "neutral",
    previewGradient: "linear-gradient(135deg, #FFFFFF 0%, #D4E8FF 52%, #E5DCFF 100%)",
    accent: "#1D6BFF",
    secondary: "#7C5CFF",
    emblemPath: "M16,4 L26,12 L22,26 H10 L6,12 Z M16,4 V26",
    vars: {
      "--bg-app": "radial-gradient(circle at 18% 12%, #DCEEFF 0%, #EFF5FC 48%, #EAE4FF 100%)",
      "--bg-bar": "rgba(255, 255, 255, 0.72)",
      "--bg-card": "rgba(255, 255, 255, 0.64)",
      "--bg-card-hover": "rgba(255, 255, 255, 0.86)",
      "--bg-sunken": "rgba(222, 236, 252, 0.56)",
      "--border-subtle": "rgba(29, 107, 255, 0.16)",
      "--border-strong": "rgba(29, 107, 255, 0.48)",
      "--text-primary": "#0F1B30",
      "--text-secondary": "#334766",
      "--text-muted": "#5C7192",
      "--accent": "#1D6BFF",
      "--accent-2": "#7C5CFF",
      "--accent-glow": "0 4px 20px rgba(29, 107, 255, 0.2)",
      "--radius-card": "20px",
      "--radius-ctrl": "12px",
      "--font-display": GOOGLE_SANS_STACK,
    },
  },
  {
    id: "arcane",
    name: "Arcane",
    subtitle: "Spellbook signature violet",
    category: "signature",
    previewGradient: "linear-gradient(135deg, #2D1B46, #110C1D 62%, #1D2948)",
    accent: "#C8A4FF",
    secondary: "#7BE6EA",
    emblemPath: "M16,3 L19,13 L29,16 L19,19 L16,29 L13,19 L3,16 L13,13 Z",
    vars: {
      "--bg-app": "radial-gradient(circle at 50% 18%, #1F1436 0%, #0D0916 58%, #090710 100%)",
      "--bg-bar": "rgba(18, 12, 31, 0.92)",
      "--bg-card": "rgba(27, 19, 44, 0.84)",
      "--bg-card-hover": "rgba(38, 28, 62, 0.92)",
      "--bg-sunken": "rgba(14, 9, 24, 0.88)",
      "--border-subtle": "rgba(200, 164, 255, 0.14)",
      "--border-strong": "rgba(200, 164, 255, 0.42)",
      "--text-primary": "#F6F0FF",
      "--text-secondary": "#C4B4DB",
      "--text-muted": "#8877A3",
      "--accent": "#C8A4FF",
      "--accent-2": "#7BE6EA",
      "--accent-glow": "0 0 22px rgba(200, 164, 255, 0.26)",
      "--radius-card": "15px",
      "--radius-ctrl": "10px",
      "--font-display": "'Cinzel', 'Georgia', 'Segoe UI', serif",
    },
  },
  {
    id: "alabaster-wyrm",
    name: "Alabaster Wyrm",
    subtitle: "White Fantasy Dragon · Frost Engine",
    category: "signature",
    previewGradient: "linear-gradient(135deg, #0A1018 0%, #152333 52%, #244058 84%, #7AD7F066 100%)",
    accent: "#E8F4FF",
    secondary: "#7AD7F0",
    emblemPath: "M16,3 L22,9 L29,7 L25,16 L28,23 L16,29 L4,23 L7,16 L3,7 L10,9 Z",
    vars: {
      "--bg-app": "radial-gradient(circle at 50% 10%, rgba(122, 215, 240, 0.16) 0%, #152333 44%, #0A1018 100%)",
      "--bg-bar": "rgba(10, 16, 24, 0.88)",
      "--bg-card": "rgba(16, 27, 41, 0.74)",
      "--bg-card-hover": "rgba(23, 38, 56, 0.86)",
      "--bg-sunken": "rgba(9, 15, 23, 0.84)",
      "--border-subtle": "rgba(232, 244, 255, 0.18)",
      "--border-strong": "rgba(122, 215, 240, 0.56)",
      "--text-primary": "#F2F8FF",
      "--text-secondary": "#BFD7EC",
      "--text-muted": "#7F9FB9",
      "--accent": "#E8F4FF",
      "--accent-2": "#7AD7F0",
      "--wyrm-gold": "#D4AF37",
      "--accent-glow": "0 0 24px rgba(122, 215, 240, 0.28), 0 0 12px rgba(232, 244, 255, 0.18)",
      "--radius-card": "12px",
      "--radius-ctrl": "8px",
      "--font-display": "'Cinzel Decorative', 'Cinzel', 'Georgia', serif",
    },
  },
  {
    id: "abyssal-deep",
    name: "Abyssal Deep",
    subtitle: "Bioluminescent Trench & Ocean Caustics",
    category: "signature",
    previewGradient: "linear-gradient(135deg, #03111E 0%, #072942 52%, #0C4A6E 85%, #38E8FF66 100%)",
    accent: "#38E8FF",
    secondary: "#2DD4BF",
    emblemPath: "M16,3 V28 M9,9 L16,3 L23,9 M6,16 Q16,22 26,16",
    vars: {
      "--bg-app": "radial-gradient(circle at 50% 6%, rgba(56, 232, 255, 0.22) 0%, #072136 45%, #030D17 100%)",
      "--bg-bar": "rgba(4, 16, 28, 0.86)",
      "--bg-card": "rgba(8, 29, 48, 0.74)",
      "--bg-card-hover": "rgba(12, 42, 68, 0.86)",
      "--bg-sunken": "rgba(3, 14, 24, 0.84)",
      "--border-subtle": "rgba(56, 232, 255, 0.18)",
      "--border-strong": "rgba(56, 232, 255, 0.54)",
      "--text-primary": "#EBFBFF",
      "--text-secondary": "#A7D8E8",
      "--text-muted": "#679EB4",
      "--accent": "#38E8FF",
      "--accent-2": "#2DD4BF",
      "--accent-glow": "0 0 24px rgba(56, 232, 255, 0.30)",
      "--radius-card": "16px",
      "--radius-ctrl": "11px",
      "--font-display": "'Syne', 'Google Sans', 'Plus Jakarta Sans', sans-serif",
    },
  },
  {
    id: "crimson-nocturne",
    name: "Crimson Nocturne",
    subtitle: "Vampire Blood Moon & Gothic Court",
    category: "signature",
    previewGradient: "linear-gradient(135deg, #100409 0%, #2A0815 52%, #520E24 85%, #F43F5E66 100%)",
    accent: "#F43F5E",
    secondary: "#EAB308",
    emblemPath: "M16,4 A10,10 0 1 0 24,22 A7,7 0 1 1 16,4 Z M10,18 L16,27 L22,18",
    vars: {
      "--bg-app": "radial-gradient(circle at 50% 10%, rgba(244, 63, 94, 0.20) 0%, #1F0710 46%, #0B0306 100%)",
      "--bg-bar": "rgba(18, 5, 11, 0.90)",
      "--bg-card": "rgba(31, 9, 18, 0.78)",
      "--bg-card-hover": "rgba(46, 14, 27, 0.90)",
      "--bg-sunken": "rgba(14, 4, 8, 0.88)",
      "--border-subtle": "rgba(244, 63, 94, 0.20)",
      "--border-strong": "rgba(244, 63, 94, 0.56)",
      "--text-primary": "#FFF1F4",
      "--text-secondary": "#E5BAC6",
      "--text-muted": "#A97585",
      "--accent": "#F43F5E",
      "--accent-2": "#EAB308",
      "--accent-glow": "0 0 26px rgba(244, 63, 94, 0.34)",
      "--radius-card": "13px",
      "--radius-ctrl": "9px",
      "--font-display": "'Nosifer', 'Butcherman', 'UnifrakturMaguntia', serif",
    },
  },
  {
    id: "neon-ronin",
    name: "Neon Ronin",
    subtitle: "Cyber-Tokyo Synthwave & Holo Blade",
    category: "signature",
    previewGradient: "linear-gradient(135deg, #070917 0%, #111834 50%, #2B1038 82%, #00F0FF66 100%)",
    accent: "#00F0FF",
    secondary: "#FF2A85",
    emblemPath: "M6,26 L26,6 M11,6 H26 V21 M6,12 L12,18",
    vars: {
      "--bg-app": "radial-gradient(circle at 22% 14%, rgba(0, 240, 255, 0.16) 0%, transparent 45%), radial-gradient(circle at 82% 84%, rgba(255, 42, 133, 0.16) 0%, transparent 48%), linear-gradient(145deg, #070915 0%, #0E1328 100%)",
      "--bg-bar": "rgba(9, 12, 26, 0.90)",
      "--bg-card": "rgba(14, 19, 38, 0.78)",
      "--bg-card-hover": "rgba(21, 28, 54, 0.90)",
      "--bg-sunken": "rgba(7, 9, 20, 0.88)",
      "--border-subtle": "rgba(0, 240, 255, 0.18)",
      "--border-strong": "rgba(0, 240, 255, 0.58)",
      "--text-primary": "#F0FAFF",
      "--text-secondary": "#B6D2EA",
      "--text-muted": "#7290B4",
      "--accent": "#00F0FF",
      "--accent-2": "#FF2A85",
      "--accent-glow": "0 0 24px rgba(0, 240, 255, 0.30)",
      "--radius-card": "10px",
      "--radius-ctrl": "7px",
      "--font-display": "'Orbitron', 'Bahnschrift', 'Google Sans', sans-serif",
    },
  },
];

export function resolveThemeIsLight(
  themeId: ThemeId,
  surfaceAppearance?: SurfaceAppearance,
  customThemes?: CustomTheme[],
): boolean {
  const ct = findCustomTheme(themeId, customThemes);
  if (ct) return ct.mode === "light";
  if (isSpecialTheme(themeId)) return false;
  if (themeId === "light" || themeId === "liquid-glass-light") return true;
  if (themeId === "dark") return false;
  if (surfaceAppearance === "light") return true;
  if (surfaceAppearance === "dark") return false;
  return resolveSystemPrefersLight();
}

export function resolveSystemPrefersLight(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: light)").matches
  );
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [110, 168, 255];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function shiftHex(hex: string, delta: number): string {
  const [r, g, b] = hexToRgb(hex);
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n + delta)));
  return `#${[clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

export function fontStackForStyle(style: CustomTheme["font_style"]): string {
  switch (style) {
    case "blood":
      return "'Nosifer', 'Butcherman', 'UnifrakturMaguntia', Georgia, serif";
    case "gothic":
      return "'UnifrakturMaguntia', 'Old English Text MT', 'Cinzel Decorative', Georgia, serif";
    case "serif":
      return "'Cinzel Decorative', 'Cinzel', 'Georgia', serif";
    case "velvet":
      return "'Cormorant Garamond', 'Georgia', serif";
    case "cyber":
      return "'Orbitron', 'Bahnschrift', 'Google Sans', sans-serif";
    case "geometric":
      return "'Syne', 'Bahnschrift', 'Google Sans', sans-serif";
    case "mono":
      return "'Cascadia Code', 'Consolas', monospace";
    default:
      return GOOGLE_SANS_STACK;
  }
}

export function buildCustomThemeVars(ct: CustomTheme): Record<string, string> {
  const isLight = ct.mode === "light";
  const isGlass = ct.card_style === "glass";
  const isSharp = ct.card_style === "sharp";
  const isValidHex = (h?: string) => Boolean(h && /^#[0-9a-fA-F]{6}$/.test(h.trim()));

  const cardOpacityPct = ct.card_opacity ?? (isGlass ? (isLight ? 64 : 44) : isLight ? 95 : 88);
  const surfaceAlpha = Math.max(0.2, Math.min(1, cardOpacityPct / 100));
  const hoverAlpha = Math.min(1, surfaceAlpha + 0.12);
  const hoverSurface = shiftHex(ct.bg_surface, isLight ? 8 : 14);
  const sunkenSurface = shiftHex(ct.bg_base, isLight ? -8 : -6);

  const bgEnd = isValidHex(ct.bg_end) ? ct.bg_end!.trim() : shiftHex(ct.bg_base, isLight ? -6 : -8);
  const angle = ct.bg_gradient_angle ?? 135;
  const gradStyle = ct.bg_gradient_style ?? "radial";

  let bgApp = ct.bg_base;
  if (gradStyle === "linear") {
    bgApp = `linear-gradient(${angle}deg, ${ct.bg_base} 0%, ${bgEnd} 100%)`;
  } else if (gradStyle === "mesh") {
    bgApp = `radial-gradient(circle at 18% 15%, ${rgba(ct.accent, isLight ? 0.22 : 0.24)} 0%, transparent 48%), radial-gradient(circle at 84% 82%, ${rgba(ct.secondary, isLight ? 0.2 : 0.22)} 0%, transparent 52%), linear-gradient(${angle}deg, ${ct.bg_base} 0%, ${bgEnd} 100%)`;
  } else if (gradStyle === "radial") {
    bgApp = `radial-gradient(circle at 50% 16%, ${rgba(ct.accent, isLight ? 0.14 : 0.18)} 0%, ${ct.bg_base} 56%, ${bgEnd} 100%)`;
  }

  const borderBase = isValidHex(ct.border_color_override) ? ct.border_color_override!.trim() : ct.accent;
  const borderOp = Math.max(0.04, Math.min(1, (ct.border_opacity ?? 22) / 100));
  const borderStrongOp = Math.min(1, borderOp + 0.34);
  const borderW = ((ct.border_width ?? 10) / 10).toFixed(1);
  const blurPx = ct.card_blur ?? (isGlass ? 22 : 14);
  const cardRadius = ct.card_radius ?? (isSharp ? 6 : isGlass ? 20 : 14);
  const ctrlRadius = ct.control_radius ?? (isSharp ? 5 : isGlass ? 12 : 10);
  const glowInt = Math.max(0, Math.min(100, ct.glow_intensity ?? (ct.card_style === "neon" ? 52 : 32)));
  const glowAlpha = ((glowInt / 100) * (isLight ? 0.42 : 0.65)).toFixed(2);
  const glowSpread = Math.round(10 + (glowInt / 100) * 28);

  const fontFam = ct.custom_font_family?.trim()
    ? `'${ct.custom_font_family.trim().replace(/'/g, "")}', ${fontStackForStyle(ct.font_style)}`
    : fontStackForStyle(ct.font_style);

  return {
    "--bg-app": bgApp,
    "--bg-bar": rgba(ct.bg_base, Math.min(0.98, surfaceAlpha + 0.08)),
    "--bg-card": rgba(ct.bg_surface, surfaceAlpha),
    "--bg-card-hover": rgba(hoverSurface, hoverAlpha),
    "--bg-sunken": rgba(sunkenSurface, Math.max(0.35, surfaceAlpha - 0.04)),
    "--border-subtle": rgba(borderBase, borderOp),
    "--border-strong": rgba(borderBase, borderStrongOp),
    "--text-primary": isValidHex(ct.text_primary_override)
      ? ct.text_primary_override!.trim()
      : isLight
        ? "#101726"
        : "#F4F6FA",
    "--text-secondary": isLight ? "#3E4C66" : "#BDC6D9",
    "--text-muted": isValidHex(ct.text_muted_override)
      ? ct.text_muted_override!.trim()
      : isLight
        ? "#64748B"
        : "#8692AA",
    "--accent": ct.accent,
    "--accent-2": ct.secondary,
    "--accent-glow": glowInt > 0 ? `0 0 ${glowSpread}px ${rgba(ct.accent, Number(glowAlpha))}` : "none",
    "--radius-card": `${cardRadius}px`,
    "--radius-ctrl": `${ctrlRadius}px`,
    "--custom-card-blur": `${blurPx}px`,
    "--custom-border-width": `${borderW}px`,
    "--font-display": fontFam,
  };
}

function syncCustomCssTag(cssText: string | undefined) {
  if (typeof document === "undefined") return;
  const id = "spellbook-custom-theme-css";
  let tag = document.getElementById(id) as HTMLStyleElement | null;
  const trimmed = cssText?.trim() ?? "";
  if (!trimmed) {
    tag?.remove();
    return;
  }
  if (!tag) {
    tag = document.createElement("style");
    tag.id = id;
    document.head.appendChild(tag);
  }
  tag.textContent = trimmed;
}

export function findCustomTheme(
  themeId: ThemeId,
  customThemes?: CustomTheme[],
): CustomTheme | undefined {
  return customThemes?.find((t) => t.id === themeId);
}

export function applyThemeToDocument(
  themeId: ThemeId,
  customAccentHex?: string,
  windowsAccentHex?: string,
  surfaceAppearance?: SurfaceAppearance,
  customThemes?: CustomTheme[],
) {
  const root = document.documentElement;
  const ct = findCustomTheme(themeId, customThemes);

  if (ct) {
    root.setAttribute("data-theme", "custom");
    root.setAttribute("data-surface", ct.mode === "light" ? "light" : "dark");
    root.setAttribute("data-custom-id", ct.id);
    root.setAttribute("data-card-style", ct.card_style);
    root.style.colorScheme = ct.mode === "light" ? "light" : "dark";
    const vars = buildCustomThemeVars(ct);
    for (const [k, v] of Object.entries(vars)) {
      root.style.setProperty(k, v);
    }
    syncCustomCssTag(ct.custom_css);
    return;
  }

  root.removeAttribute("data-custom-id");
  root.removeAttribute("data-card-style");
  root.style.removeProperty("--custom-card-blur");
  root.style.removeProperty("--custom-border-width");
  syncCustomCssTag(undefined);

  const def = THEMES.find((t) => t.id === themeId) ?? THEMES[0];
  const isSpecial = isSpecialTheme(def.id);
  let resolvedLight = !isSpecial && (def.id === "light" || def.id === "liquid-glass-light");
  if (!isSpecial) {
    if (def.id === "system") {
      resolvedLight =
        surfaceAppearance === "light"
          ? true
          : surfaceAppearance === "dark"
            ? false
            : resolveSystemPrefersLight();
    } else if (def.id === "dark") {
      resolvedLight = surfaceAppearance === "light" || (surfaceAppearance === "system" && resolveSystemPrefersLight());
    } else if (def.id === "light") {
      resolvedLight = surfaceAppearance !== "dark" && !(surfaceAppearance === "system" && !resolveSystemPrefersLight());
    } else if (surfaceAppearance) {
      resolvedLight =
        surfaceAppearance === "light" ||
        (surfaceAppearance === "system" && resolveSystemPrefersLight());
    }
  }

  root.setAttribute("data-theme", def.id);
  root.setAttribute("data-surface", resolvedLight ? "light" : "dark");
  root.style.colorScheme = resolvedLight ? "light" : "dark";
  if (def.id === "crimson-nocturne") {
    root.setAttribute("data-vampire-font", loadVampireFont());
  } else {
    root.removeAttribute("data-vampire-font");
  }

  const baseVars: Record<string, string> =
    (def.id === "system" || def.id === "dark") && resolvedLight
      ? { ...(THEMES.find((t) => t.id === "light") ?? def).vars }
      : def.id === "light" && !resolvedLight
        ? { ...(THEMES.find((t) => t.id === "dark") ?? def).vars }
        : def.id === "liquid-glass" && resolvedLight
          ? { ...(THEMES.find((t) => t.id === "liquid-glass-light") ?? def).vars }
          : def.id === "liquid-glass-light" && !resolvedLight
            ? { ...(THEMES.find((t) => t.id === "liquid-glass") ?? def).vars }
            : { ...def.vars };

  if (def.id === "crimson-nocturne") {
    baseVars["--font-display"] = vampireFontStack(loadVampireFont());
  }

  if (def.id === "material" && resolvedLight) {
    baseVars["--bg-app"] = "#F4F5FA";
    baseVars["--bg-bar"] = "rgba(255, 255, 255, 0.94)";
    baseVars["--bg-card"] = "rgba(255, 255, 255, 0.96)";
    baseVars["--bg-card-hover"] = "#FFFFFF";
    baseVars["--bg-sunken"] = "#E9EDF6";
    baseVars["--border-subtle"] = "rgba(18, 22, 34, 0.11)";
    baseVars["--border-strong"] = "rgba(18, 22, 34, 0.24)";
    baseVars["--text-primary"] = "#121521";
    baseVars["--text-secondary"] = "#454D62";
    baseVars["--text-muted"] = "#667085";
  }

  if (def.id === "material" && customAccentHex && /^#[0-9a-fA-F]{6}$/.test(customAccentHex)) {
    baseVars["--accent"] = customAccentHex;
    baseVars["--border-strong"] = `${customAccentHex}77`;
    baseVars["--accent-glow"] = `0 0 22px ${customAccentHex}38`;
    baseVars["--bg-app"] = resolvedLight
      ? `radial-gradient(circle at 22% 14%, ${customAccentHex}20 0%, #F5F6FB 55%, #ECEFF7 100%)`
      : `radial-gradient(circle at 22% 14%, ${customAccentHex}1E 0%, #111218 55%, #0D0E13 100%)`;
  }

  if (def.id === "system" && windowsAccentHex && /^#[0-9a-fA-F]{6}$/.test(windowsAccentHex)) {
    baseVars["--accent"] = windowsAccentHex;
    baseVars["--border-strong"] = `${windowsAccentHex}66`;
    baseVars["--accent-glow"] = `0 0 20px ${windowsAccentHex}33`;
  }

  if (def.id === "alabaster-wyrm") {
    const ov = loadWyrmOverrides();
    baseVars["--accent"] = ov.pearlHex;
    baseVars["--accent-2"] = ov.cyanHex;
    baseVars["--wyrm-gold"] = ov.goldHex;
    baseVars["--border-subtle"] = rgba(ov.pearlHex, 0.18);
    baseVars["--border-strong"] = rgba(ov.cyanHex, 0.56);
    baseVars["--accent-glow"] = `0 0 24px ${rgba(ov.cyanHex, 0.30)}, 0 0 12px ${rgba(ov.pearlHex, 0.18)}`;
    baseVars["--bg-app"] = `radial-gradient(circle at 50% 10%, ${rgba(ov.cyanHex, 0.18)} 0%, #152333 44%, #0A1018 100%)`;
  }

  for (const [k, v] of Object.entries(baseVars)) {
    root.style.setProperty(k, v);
  }
}

export function createEmptyCustomTheme(index = 1): CustomTheme {
  return {
    id: `custom-${Date.now()}`,
    name: index <= 1 ? "My Theme" : `My Theme ${index}`,
    subtitle: "Custom minimal palette",
    mode: "dark",
    accent: "#6EA8FF",
    secondary: "#5EEAD4",
    bg_base: "#0B0E14",
    bg_end: "",
    bg_gradient_style: "radial",
    bg_gradient_angle: 135,
    bg_surface: "#141924",
    text_primary_override: "",
    text_muted_override: "",
    border_color_override: "",
    card_style: "minimal",
    card_opacity: 88,
    card_blur: 14,
    card_radius: 14,
    control_radius: 10,
    border_width: 10,
    border_opacity: 22,
    glow_intensity: 34,
    bg_pattern: "none",
    pattern_opacity: 10,
    particles: "none",
    particle_density: 24,
    particle_speed: 100,
    battery_style: "standard",
    font_style: "sans",
    custom_font_family: "",
    wallpaper_file: null,
    wallpaper_opacity: 22,
    wallpaper_blur: 2,
    emblem_file: null,
    emblem_shape: "ring",
    emblem_anim: "pulse",
    centerpiece_mode: "mage-ring",
    mage_variant: "classic",
    mage_hair_style: "",
    mage_hair_hex: "",
    mage_headgear: "",
    mage_back_fx: "",
    mage_weapon: "",
    mage_face_mark: "",
    mage_eye_left_hex: "",
    mage_eye_right_hex: "",
    mage_cloak_hex: "",
    mage_trim_hex: "",
    mage_familiar: "",
    mage_expression: "",
    mage_overdrive_enabled: false,
    mage_overdrive_headgear: "",
    mage_overdrive_back_fx: "",
    mage_overdrive_weapon: "",
    mage_overdrive_face_mark: "",
    mage_overdrive_eye_hex: "",
    label_silent: "",
    label_balanced: "",
    label_turbo: "",
    label_ram: "",
    label_storage: "",
    label_battery: "",
    label_cooling: "",
    custom_css: "",
    tagline: "",
    home_layout: "",
  };
}

function hslToHex(h: number, sPct: number, lPct: number): string {
  const hue = ((h % 360) + 360) % 360;
  const s = Math.max(0, Math.min(100, sPct)) / 100;
  const l = Math.max(0, Math.min(100, lPct)) / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) [r, g, b] = [c, x, 0];
  else if (hue < 120) [r, g, b] = [x, c, 0];
  else if (hue < 180) [r, g, b] = [0, c, x];
  else if (hue < 240) [r, g, b] = [0, x, c];
  else if (hue < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const toHex = (v: number) =>
    Math.max(0, Math.min(255, Math.round((v + m) * 255)))
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

const RANDOM_PREFIXES = [
  "Astral",
  "Obsidian",
  "Velvet",
  "Crimson",
  "Cobalt",
  "Solar",
  "Phantom",
  "Sunken",
  "Gilded",
  "Aether",
  "Frost",
  "Ember",
  "Neon",
  "Twilight",
  "Verdant",
  "Prism",
  "Nocturne",
  "Celestial",
] as const;

const RANDOM_NOUNS = [
  "Grimoire",
  "Eclipse",
  "Sanctum",
  "Nova",
  "Horizon",
  "Relic",
  "Aegis",
  "Vortex",
  "Citadel",
  "Mirage",
  "Pulse",
  "Crown",
  "Bloom",
  "Beacon",
  "Drift",
  "Rift",
] as const;

/**
 * Procedurally synthesizes a harmonious, high-contrast CustomTheme utilizing
 * Spellbook's full token, particle, surface, battery vessel, and pure-code SVG Mage engine.
 */
export function generateRandomCustomTheme(existingId?: string): CustomTheme {
  const isLight = Math.random() < 0.16;
  const baseHue = Math.floor(Math.random() * 360);
  const harmonyOffsets = [34, 48, 125, 165, 195, 225, 315];
  const secHue = (baseHue + pick(harmonyOffsets) + Math.floor(randRange(-10, 10))) % 360;

  const accent = isLight
    ? hslToHex(baseHue, randRange(66, 86), randRange(40, 50))
    : hslToHex(baseHue, randRange(74, 96), randRange(62, 74));
  const secondary = isLight
    ? hslToHex(secHue, randRange(60, 82), randRange(38, 48))
    : hslToHex(secHue, randRange(72, 94), randRange(60, 74));

  const bgBase = isLight
    ? hslToHex(baseHue, randRange(22, 36), randRange(95, 97))
    : hslToHex(baseHue, randRange(22, 38), randRange(5.5, 8.5));
  const bgEnd = isLight
    ? hslToHex(secHue, randRange(20, 34), randRange(90, 93))
    : hslToHex(secHue, randRange(24, 40), randRange(3.5, 6.0));
  const bgSurface = isLight
    ? hslToHex(baseHue, randRange(16, 28), 99)
    : hslToHex(baseHue, randRange(20, 34), randRange(10.5, 14.5));

  const cardStyle = pick<CustomCardStyle>(["minimal", "glass", "bordered", "neon", "sharp"]);
  const isGlass = cardStyle === "glass";
  const isSharp = cardStyle === "sharp";
  const isNeon = cardStyle === "neon";

  const bgGradientStyle = pick<BgGradientStyle>(["radial", "mesh", "linear"]);
  const bgPattern = pick<BgPatternKind>(["none", "none", "dots", "grid", "hexgrid", "diagonal"]);
  const particles = pick<CustomParticleKind>([
    "sparks",
    "embers",
    "rain",
    "arcane",
    "fireflies",
    "data",
    "glass",
    "none",
  ]);
  const batteryStyle = pick<CustomBatteryStyle>(["standard", "potion", "core", "minimal"]);
  const fontStyle = pick<CustomFontStyle>(["sans", "geometric", "serif", "velvet", "cyber", "mono"]);
  const emblemShape = pick<CustomEmblemShape>(["ring", "hex", "shield", "diamond", "star"]);
  const emblemAnim = pick<CustomEmblemAnim>(["pulse", "float", "orbit", "aura"]);

  const mageVariant = pick<MageVariant>(["classic", "cyber", "hooded", "royal"]);
  const mageHairStyle = pick<MageHairStyle>(["long", "spiky", "bob", "hood"]);
  const hairPalette = [
    "#E2E8F0",
    "#181825",
    "#F5E6CA",
    hslToHex(baseHue, 42, isLight ? 36 : 78),
    hslToHex(secHue, 52, isLight ? 34 : 74),
    "#CBD5E1",
  ];
  const mageHairHex = pick(hairPalette);
  const mageHeadgear = pick<MageHeadgear>([
    "witch-hat",
    "headband",
    "horns",
    "horns-headband",
    "crown",
    "visor",
    "hood",
    "none",
  ]);
  const mageBackFx = pick<MageBackFx>(["ribbons", "devil-wings", "halo", "none"]);
  const mageWeapon = pick<MageWeapon>(["staff", "greatsword", "katana", "orb"]);
  const mageFaceMark = pick<MageFaceMark>(["none", "none", "rune", "scar", "anti-magic"]);
  const mageFamiliar = pick<MageFamiliar>(["wisp", "dragon", "fox", "drone", "slime", "none"]);
  const mageExpression = pick<MageExpression>(["auto", "calm", "fierce", "smug"]);
  const heterochromia = Math.random() < 0.35;
  const mageCloakHex = isLight
    ? hslToHex(baseHue, 32, 24)
    : hslToHex(baseHue, 30, 13);

  const overdriveHeadgear = pick<MageHeadgear>(["horns", "horns-headband", "crown", "visor"]);
  const overdriveBackFx = pick<MageBackFx>(["devil-wings", "halo", "ribbons"]);
  const overdriveWeapon = pick<MageWeapon>(["greatsword", "katana", "staff", "orb"]);

  const name = `${pick(RANDOM_PREFIXES)} ${pick(RANDOM_NOUNS)}`;
  const styleLabel = cardStyle[0].toUpperCase() + cardStyle.slice(1);
  const particleLabel = particles === "none" ? "Clean" : particles[0].toUpperCase() + particles.slice(1);

  const matchedLayout: HomeLayout =
    isSharp || fontStyle === "cyber" || fontStyle === "mono"
      ? "cyber"
      : fontStyle === "serif" || fontStyle === "velvet"
        ? "grimoire"
        : isGlass || cardStyle === "minimal"
          ? pick<HomeLayout>(["zen", "focus"])
          : pick<HomeLayout>(["classic", "focus", "grimoire", "zen"]);

  return {
    ...createEmptyCustomTheme(),
    id: existingId ?? `custom-rand-${Date.now()}-${Math.floor(Math.random() * 999)}`,
    name,
    subtitle: `${isLight ? "Light" : "Dark"} · ${styleLabel} · ${particleLabel}`,
    mode: isLight ? "light" : "dark",
    home_layout: matchedLayout,
    accent,
    secondary,
    bg_base: bgBase,
    bg_end: bgEnd,
    bg_gradient_style: bgGradientStyle,
    bg_gradient_angle: Math.round(randRange(115, 245)),
    bg_surface: bgSurface,
    card_style: cardStyle,
    card_opacity: isGlass ? (isLight ? 62 : 46) : isLight ? 95 : 86,
    card_blur: isGlass ? 24 : 14,
    card_radius: isSharp ? 6 : isGlass ? 20 : 14,
    control_radius: isSharp ? 5 : isGlass ? 12 : 10,
    border_width: isNeon || cardStyle === "bordered" ? 13 : 10,
    border_opacity: isNeon ? 42 : cardStyle === "bordered" ? 34 : 20,
    glow_intensity: isNeon ? 58 : isGlass ? 38 : 28,
    bg_pattern: bgPattern,
    pattern_opacity: Math.round(randRange(7, 13)),
    particles,
    particle_density: Math.round(randRange(18, 34)),
    particle_speed: Math.round(randRange(80, 120)),
    battery_style: batteryStyle,
    font_style: fontStyle,
    emblem_shape: emblemShape,
    emblem_anim: emblemAnim,
    centerpiece_mode: "mage-ring",
    mage_variant: mageVariant,
    mage_hair_style: mageHairStyle,
    mage_hair_hex: mageHairHex,
    mage_headgear: mageHeadgear,
    mage_back_fx: mageBackFx,
    mage_weapon: mageWeapon,
    mage_face_mark: mageFaceMark,
    mage_eye_left_hex: accent,
    mage_eye_right_hex: heterochromia ? secondary : accent,
    mage_cloak_hex: mageCloakHex,
    mage_trim_hex: secondary,
    mage_familiar: mageFamiliar,
    mage_expression: mageExpression,
    mage_overdrive_enabled: true,
    mage_overdrive_headgear: overdriveHeadgear,
    mage_overdrive_back_fx: overdriveBackFx,
    mage_overdrive_weapon: overdriveWeapon,
    mage_overdrive_face_mark: mageFaceMark === "none" ? "rune" : mageFaceMark,
    mage_overdrive_eye_hex: secondary,
    tagline: `${name.toUpperCase()} · ${styleLabel.toUpperCase()}`,
  };
}
