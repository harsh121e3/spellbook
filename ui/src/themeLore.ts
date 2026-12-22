import type { CustomTheme, PerformanceMode, ThemeId } from "./types";

export interface ThemeLore {
  badge: string;
  tagline: string;
  perfLabels: { silent: string; balanced: string; turbo: string; custom: string };
  gpuLabels: { eco: string; standard: string; optimized: string; ultimate: string };
  dockTitles: { power: string; gpu: string; display: string; battery: string; light: string };
}

const MINIMAL_LORE: ThemeLore = {
  badge: "Hardware Control",
  tagline: "",
  perfLabels: { silent: "Silent", balanced: "Balanced", turbo: "Turbo", custom: "Custom" },
  gpuLabels: { eco: "Eco", standard: "Standard", optimized: "Optimized", ultimate: "Ultimate" },
  dockTitles: {
    power: "Power Profile",
    gpu: "GPU Mode",
    display: "Display Refresh",
    battery: "Battery Cap",
    light: "Keyboard Light",
  },
};

const BUILTIN_LORE: Record<string, Partial<ThemeLore>> = {
  arcane: {
    badge: "Spellbook Arcane",
    tagline: "Direct ASUS ATKACPI hardware control",
  },
  "alabaster-wyrm": {
    badge: "Alabaster Wyrm · Frost Sovereign",
    tagline: "Ancient White Dragon sovereign of cold steel & glacial breath",
    perfLabels: {
      silent: "Dormant",
      balanced: "Soaring",
      turbo: "Apex Breath",
      custom: "Wyrmforge",
    },
    gpuLabels: {
      eco: "Slumber",
      standard: "Glacial",
      optimized: "Sentinel",
      ultimate: "Apex MUX",
    },
    dockTitles: {
      power: "WYRM STANCE",
      gpu: "FROST CORE",
      display: "GLACIAL OPTICS",
      battery: "HEARTFIRE SEAL",
      light: "RUNIC KEYS",
    },
  },
  "liquid-glass": { badge: "Liquid Glass · Dark" },
  "liquid-glass-light": { badge: "Liquid Glass · Light" },
  material: { badge: "Material You" },
  system: { badge: "Windows Adaptive" },
  dark: { badge: "Minimal Dark" },
  light: { badge: "Minimal Light" },
};

export function getThemeLore(theme: ThemeId, customThemes?: CustomTheme[]): ThemeLore {
  const ct = customThemes?.find((t) => t.id === theme);
  if (ct) {
    return {
      ...MINIMAL_LORE,
      badge: ct.name,
      tagline: ct.tagline || ct.subtitle || "",
      perfLabels: {
        silent: ct.label_silent?.trim() || "Silent",
        balanced: ct.label_balanced?.trim() || "Balanced",
        turbo: ct.label_turbo?.trim() || "Turbo",
        custom: "Custom",
      },
    };
  }
  const extra = BUILTIN_LORE[theme];
  return extra ? { ...MINIMAL_LORE, ...extra } : MINIMAL_LORE;
}

export function formatPerfLabel(theme: ThemeId, mode: PerformanceMode, customThemes?: CustomTheme[]): string {
  const lore = getThemeLore(theme, customThemes);
  return lore.perfLabels[mode] ?? mode;
}
