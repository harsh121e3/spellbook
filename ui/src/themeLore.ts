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
    badge: "Arcane Enchantress · Living Vines",
    tagline: "High-fantasy spellcraft woven with living mana",
    perfLabels: {
      silent: "Meditation",
      balanced: "Channel",
      turbo: "Overdrive",
      custom: "Grimoire",
    },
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
  "abyssal-deep": {
    badge: "Abyssal Deep · Leviathan Tide",
    tagline: "Bioluminescent ocean trench & crystal reef acoustics",
    perfLabels: {
      silent: "Drift",
      balanced: "Current",
      turbo: "Maelstrom",
      custom: "Abyssal",
    },
    gpuLabels: {
      eco: "Calm",
      standard: "Tidal",
      optimized: "Riptide",
      ultimate: "Abyss MUX",
    },
    dockTitles: {
      power: "TIDAL CURRENT",
      gpu: "HYDRO CORE",
      display: "REEF OPTICS",
      battery: "PRESSURE CELL",
      light: "BIOLUME KEYS",
    },
  },
  "crimson-nocturne": {
    badge: "Crimson Nocturne · Blood Sovereign",
    tagline: "Aristocratic gothic blood-moon court & nocturnal fangs",
    perfLabels: {
      silent: "Slumber",
      balanced: "Prowl",
      turbo: "Bloodlust",
      custom: "Covenant",
    },
    gpuLabels: {
      eco: "Coffin",
      standard: "Dusk",
      optimized: "Eclipse",
      ultimate: "Crimson MUX",
    },
    dockTitles: {
      power: "NOCTURNE RITE",
      gpu: "VEIN ROUTING",
      display: "BLOOD MOON",
      battery: "CHALICE SEAL",
      light: "VELVET KEYS",
    },
  },
  "neon-ronin": {
    badge: "Neon Ronin · Cyber Protocol",
    tagline: "Razor holographic synthwave edge & high-precision steel",
    perfLabels: {
      silent: "Stealth",
      balanced: "Overclock",
      turbo: "Hyperdrive",
      custom: "Ronin",
    },
    gpuLabels: {
      eco: "Ghost",
      standard: "Hybrid",
      optimized: "Auto-Sync",
      ultimate: "Direct MUX",
    },
    dockTitles: {
      power: "DRIVE PROTOCOL",
      gpu: "NEURAL GPU",
      display: "OPTIC VISOR",
      battery: "CELL CORE",
      light: "NEON DECK",
    },
  },
  "liquid-glass": { badge: "Liquid Glass · Refraction" },
  "liquid-glass-light": { badge: "Liquid Glass · Crystal" },
  material: { badge: "Material You · Dynamic" },
  system: { badge: "Classic · Adaptive" },
  dark: { badge: "Classic · Obsidian" },
  light: { badge: "Classic · Daylight" },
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
