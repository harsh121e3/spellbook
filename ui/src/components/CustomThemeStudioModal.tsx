import { useEffect, useState } from "react";
import {
  Code2,
  Copy,
  Dices,
  Film,
  Image as ImageIcon,
  Layers,
  Palette,
  Play,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import { api } from "../api";
import { buildCustomThemeVars, fontStackForStyle, generateRandomCustomTheme } from "../themes";
import type {
  BgGradientStyle,
  BgPatternKind,
  CenterpieceMode,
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
} from "../types";
import { SpellbookMage, type MageMood } from "./SpellbookMage";

interface CustomThemeStudioModalProps {
  initialTheme: CustomTheme;
  isEditing: boolean;
  onClose: () => void;
  onSaved: (theme: CustomTheme) => Promise<void>;
  onPreviewVideo: (themeId: string) => void;
}

type PowerTab = "colors" | "mage" | "layout" | "media" | "code";

const STARTER_PALETTES: {
  label: string;
  mode: "dark" | "light";
  accent: string;
  secondary: string;
  bg_base: string;
  bg_end: string;
  bg_surface: string;
}[] = [
  { label: "Obsidian", mode: "dark", accent: "#6EA8FF", secondary: "#5EEAD4", bg_base: "#0B0E14", bg_end: "#07090E", bg_surface: "#141924" },
  { label: "Arcane", mode: "dark", accent: "#C8A4FF", secondary: "#7BE6EA", bg_base: "#130D22", bg_end: "#090710", bg_surface: "#1E1533" },
  { label: "Emerald", mode: "dark", accent: "#34D399", secondary: "#38BDF8", bg_base: "#091210", bg_end: "#060B0A", bg_surface: "#111E1A" },
  { label: "Nord", mode: "dark", accent: "#88C0D0", secondary: "#81A1C1", bg_base: "#1B202B", bg_end: "#141820", bg_surface: "#242B38" },
  { label: "Rose Pine", mode: "dark", accent: "#EBBCBA", secondary: "#C4A7E7", bg_base: "#191724", bg_end: "#111019", bg_surface: "#232136" },
  { label: "Crimson", mode: "dark", accent: "#F43F5E", secondary: "#E2E8F0", bg_base: "#120B0E", bg_end: "#0A0608", bg_surface: "#1F1317" },
  { label: "Amber", mode: "dark", accent: "#F59E0B", secondary: "#FB7185", bg_base: "#120F0C", bg_end: "#0B0907", bg_surface: "#1E1914" },
  { label: "Paper Light", mode: "light", accent: "#2563EB", secondary: "#0D9488", bg_base: "#F3F5FA", bg_end: "#E7ECF6", bg_surface: "#FFFFFF" },
];

const BUILDER_FONTS: { id: CustomFontStyle; label: string; sample: string }[] = [
  { id: "sans", label: "Google Sans", sample: "Spellbook" },
  { id: "blood", label: "Blood Drip", sample: "CRIMSON" },
  { id: "gothic", label: "Gothic", sample: "Nocturne" },
  { id: "serif", label: "Royal Serif", sample: "Arcane" },
  { id: "velvet", label: "Velvet", sample: "Grimoire" },
  { id: "cyber", label: "Cyber Tech", sample: "RONIN" },
  { id: "geometric", label: "Geometric", sample: "Abyssal" },
  { id: "mono", label: "Monospace", sample: "0xFF" },
];

const CSS_SNIPPETS: { label: string; css: string }[] = [
  {
    label: "Hover Lift Cards",
    css: ".card:hover, .dock-card:hover { transform: translateY(-2px); transition: transform 0.18s ease; }\n",
  },
  {
    label: "Accent Topbar Line",
    css: ".topbar { border-bottom: 1.5px solid var(--accent); box-shadow: 0 4px 20px color-mix(in srgb, var(--accent) 22%, transparent); }\n",
  },
  {
    label: "Neon Headings",
    css: ".page-title, .topbar-title { text-shadow: 0 0 16px color-mix(in srgb, var(--accent) 55%, transparent); }\n",
  },
  {
    label: "Pill Buttons",
    css: ".seg-btn, .dock-btn { border-radius: 999px !important; }\n",
  },
];

function rgbToHex(r: number, g: number, b: number): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

async function extractPaletteFromUrl(
  url: string,
  mode: "dark" | "light",
): Promise<{ accent: string; secondary: string; bg_base: string; bg_surface: string } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 48;
        canvas.height = 48;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, 48, 48);
        const data = ctx.getImageData(0, 0, 48, 48).data;

        const buckets: { r: number; g: number; b: number; h: number; score: number }[] = [];
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let count = 0;

        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 180) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          sumR += r;
          sumG += g;
          sumB += b;
          count++;
          const [h, s, l] = rgbToHsl(r, g, b);
          if (s > 0.24 && l > 0.2 && l < 0.82) {
            buckets.push({ r, g, b, h, score: s * (1 - Math.abs(l - 0.56)) });
          }
        }

        buckets.sort((a, b) => b.score - a.score);
        const primary = buckets[0] ?? { r: 110, g: 168, b: 255, h: 215, score: 1 };
        const secondary =
          buckets.find((c) => Math.min(Math.abs(c.h - primary.h), 360 - Math.abs(c.h - primary.h)) >= 38) ??
          buckets[Math.min(buckets.length - 1, 12)] ??
          { r: 94, g: 234, b: 212, h: 170, score: 0.8 };

        const avgR = count ? sumR / count : 16;
        const avgG = count ? sumG / count : 20;
        const avgB = count ? sumB / count : 28;

        const bg_base =
          mode === "light"
            ? rgbToHex(240 + (avgR - 128) * 0.06, 242 + (avgG - 128) * 0.06, 248 + (avgB - 128) * 0.06)
            : rgbToHex(10 + avgR * 0.08, 11 + avgG * 0.08, 16 + avgB * 0.08);
        const bg_surface =
          mode === "light"
            ? "#FFFFFF"
            : rgbToHex(18 + avgR * 0.12, 20 + avgG * 0.12, 27 + avgB * 0.12);

        resolve({
          accent: rgbToHex(primary.r, primary.g, primary.b),
          secondary: rgbToHex(secondary.r, secondary.g, secondary.b),
          bg_base,
          bg_surface,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function parseTimestampToSecs(raw: string): number {
  const s = raw.trim().toLowerCase();
  if (!s) return 0;
  const hms = s.match(/^(\d+):(\d{1,2})(?::(\d{1,2}(?:\.\d+)?))?$/);
  if (hms) {
    if (hms[3] != null) return Number(hms[1]) * 3600 + Number(hms[2]) * 60 + Number(hms[3]);
    return Number(hms[1]) * 60 + Number(hms[2]);
  }
  const mSec = s.match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s?)?/);
  if (mSec && (mSec[1] || mSec[2] || mSec[3])) {
    return Number(mSec[1] || 0) * 3600 + Number(mSec[2] || 0) * 60 + Number(mSec[3] || 0);
  }
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function formatSecsToTs(secs: number): string {
  const total = Math.max(0, Math.round(secs));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function CustomThemeStudioModal({
  initialTheme,
  isEditing,
  onClose,
  onSaved,
  onPreviewVideo,
}: CustomThemeStudioModalProps) {
  const [draft, setDraft] = useState<CustomTheme>({
    bg_end: "",
    bg_gradient_style: "radial",
    bg_gradient_angle: 135,
    text_primary_override: "",
    text_muted_override: "",
    border_color_override: "",
    card_opacity: 88,
    card_blur: 14,
    card_radius: 14,
    control_radius: 10,
    border_width: 10,
    border_opacity: 22,
    glow_intensity: 34,
    bg_pattern: "none",
    pattern_opacity: 10,
    particle_density: 24,
    particle_speed: 100,
    custom_font_family: "",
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
    label_silent: "",
    label_balanced: "",
    label_turbo: "",
    label_ram: "",
    label_storage: "",
    label_battery: "",
    label_cooling: "",
    custom_css: "",
    ...initialTheme,
  });

  const [studioMode, setStudioMode] = useState<"simple" | "power">("simple");
  const [powerTab, setPowerTab] = useState<PowerTab>("colors");
  const [previewMood, setPreviewMood] = useState<MageMood>("idle");
  const [wallpaperUrl, setWallpaperUrl] = useState<string | null>(null);
  const [emblemUrl, setEmblemUrl] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Raw JSON editor state
  const [jsonDraft, setJsonDraft] = useState("");

  // Optional Startup Video state (never bundled out of box)
  const [videoInfo, setVideoInfo] = useState<{ exists: boolean; size_kb: number; has_ytdlp: boolean; has_ffmpeg: boolean } | null>(null);
  const [ytUrl, setYtUrl] = useState("");
  const [startStr, setStartStr] = useState("0:00");
  const [endStr, setEndStr] = useState("0:06");
  const [videoBusy, setVideoBusy] = useState(false);

  useEffect(() => {
    if (studioMode === "power" && powerTab === "code") {
      setJsonDraft(JSON.stringify(draft, null, 2));
    }
  }, [studioMode, powerTab, draft]);

  useEffect(() => {
    let active = true;
    let prevWall: string | null = null;
    if (draft.wallpaper_file) {
      api.getThemeAssetUrl(draft.id, draft.wallpaper_file).then((u) => {
        if (!active) {
          if (u) URL.revokeObjectURL(u);
          return;
        }
        prevWall = u;
        setWallpaperUrl(u);
      });
    } else {
      setWallpaperUrl(null);
    }
    return () => {
      active = false;
      if (prevWall) URL.revokeObjectURL(prevWall);
    };
  }, [draft.id, draft.wallpaper_file]);

  useEffect(() => {
    let active = true;
    let prevEmb: string | null = null;
    if (draft.emblem_file) {
      api.getThemeAssetUrl(draft.id, draft.emblem_file).then((u) => {
        if (!active) {
          if (u) URL.revokeObjectURL(u);
          return;
        }
        prevEmb = u;
        setEmblemUrl(u);
      });
    } else {
      setEmblemUrl(null);
    }
    return () => {
      active = false;
      if (prevEmb) URL.revokeObjectURL(prevEmb);
    };
  }, [draft.id, draft.emblem_file]);

  useEffect(() => {
    api.getStartupVideoInfo(draft.id).then(setVideoInfo).catch(() => {});
  }, [draft.id]);

  const handlePickAsset = async (kind: "wallpaper" | "emblem") => {
    try {
      const fname = await api.pickThemeAsset(draft.id, kind);
      if (!fname) return;
      if (kind === "wallpaper") {
        setDraft((d) => ({ ...d, wallpaper_file: fname }));
        const url = await api.getThemeAssetUrl(draft.id, fname);
        if (url) {
          const pal = await extractPaletteFromUrl(url, draft.mode);
          URL.revokeObjectURL(url);
          if (pal) {
            setDraft((d) => ({
              ...d,
              wallpaper_file: fname,
              accent: pal.accent,
              secondary: pal.secondary,
              bg_base: pal.bg_base,
              bg_surface: pal.bg_surface,
            }));
            setStatusMsg("Wallpaper loaded & matching palette extracted automatically.");
            return;
          }
        }
        setStatusMsg("Wallpaper attached.");
      } else {
        setDraft((d) => ({ ...d, emblem_file: fname }));
        setStatusMsg("Custom image/GIF emblem attached.");
      }
    } catch (e) {
      setStatusMsg(String(e));
    }
  };

  const handleExtractPalette = async () => {
    if (!wallpaperUrl) return;
    const pal = await extractPaletteFromUrl(wallpaperUrl, draft.mode);
    if (pal) {
      setDraft((d) => ({ ...d, ...pal }));
      setStatusMsg("Extracted matching colors from wallpaper.");
    }
  };

  const handleClearAsset = async (kind: "wallpaper" | "emblem") => {
    const fname = kind === "wallpaper" ? draft.wallpaper_file : draft.emblem_file;
    if (fname) {
      await api.clearThemeAsset(draft.id, fname).catch(() => {});
    }
    setDraft((d) =>
      kind === "wallpaper" ? { ...d, wallpaper_file: null } : { ...d, emblem_file: null },
    );
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaved({
        ...draft,
        name: draft.name.trim() || "Custom Theme",
        subtitle: draft.subtitle.trim() || "Personal theme",
      });
    } finally {
      setSaving(false);
    }
  };

  const previewVars = buildCustomThemeVars(draft);
  const previewFont = draft.custom_font_family?.trim()
    ? `'${draft.custom_font_family.trim().replace(/'/g, "")}', ${fontStackForStyle(draft.font_style)}`
    : fontStackForStyle(draft.font_style);
  const showPreviewMage = (draft.centerpiece_mode ?? "mage-ring") !== "emblem";

  const fromSec = parseTimestampToSecs(startStr);
  const toSec = parseTimestampToSecs(endStr);
  const rawLen = toSec - fromSec;
  const clipDur = Math.max(1.5, Math.min(20, rawLen > 0 ? rawLen : 6));
  const nudgeFrom = (delta: number) => {
    const nextFrom = Math.max(0, fromSec + delta);
    setStartStr(formatSecsToTs(nextFrom));
    if (toSec <= nextFrom + 1) setEndStr(formatSecsToTs(nextFrom + 6));
  };
  const nudgeTo = (delta: number) => {
    const nextTo = Math.max(fromSec + 2, toSec + delta);
    setEndStr(formatSecsToTs(nextTo));
  };

  const renderVideoSection = () => (
    <div style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
        <span style={{ fontSize: 12, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Film size={14} style={{ color: "var(--accent)" }} /> Optional Startup Video (From → To)
        </span>
        <span className={`status-pill ${videoInfo?.exists ? "accent" : ""}`} style={{ fontSize: 10.5 }}>
          {videoInfo?.exists ? `Attached · ${videoInfo.size_kb} KB` : "None (Instant Launch)"}
        </span>
      </div>

      <div className="grid-2" style={{ gap: 8 }}>
        <div>
          <div style={{ fontSize: 11, color: "var(--text-secondary)", marginBottom: 4, display: "flex", justifyContent: "space-between" }}>
            <span>From (Start)</span>
            <span style={{ display: "inline-flex", gap: 4 }}>
              <button type="button" className="seg-btn" style={{ padding: "1px 6px", fontSize: 10 }} onClick={() => nudgeFrom(-1)}>-1s</button>
              <button type="button" className="seg-btn" style={{ padding: "1px 6px", fontSize: 10 }} onClick={() => nudgeFrom(1)}>+1s</button>
            </span>
          </div>
          <input
            className="text-input"
            style={{ width: "100%", fontFamily: "monospace" }}
            value={startStr}
            onChange={(e) => setStartStr(e.target.value)}
            placeholder="0:42"
          />
        </div>
        <div>
          <div style={{ fontSize: 11, color: "var(--text-secondary)", marginBottom: 4, display: "flex", justifyContent: "space-between" }}>
            <span>To (End)</span>
            <span style={{ display: "inline-flex", gap: 4 }}>
              <button type="button" className="seg-btn" style={{ padding: "1px 6px", fontSize: 10 }} onClick={() => nudgeTo(-1)}>-1s</button>
              <button type="button" className="seg-btn" style={{ padding: "1px 6px", fontSize: 10 }} onClick={() => nudgeTo(1)}>+1s</button>
            </span>
          </div>
          <input
            className="text-input"
            style={{ width: "100%", fontFamily: "monospace" }}
            value={endStr}
            onChange={(e) => setEndStr(e.target.value)}
            placeholder="0:50"
          />
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, flexWrap: "wrap", gap: 6 }}>
        <span style={{ color: rawLen >= 1.5 && rawLen <= 20 ? "var(--accent)" : "#FB7185", fontWeight: 700 }}>
          {rawLen <= 0
            ? "End time must be after Start time"
            : rawLen > 20
              ? `Range is ${rawLen.toFixed(1)}s (clamped to 20s max)`
              : `Selected clip: ${formatSecsToTs(fromSec)} → ${formatSecsToTs(toSec)} (${rawLen.toFixed(1)}s)`}
        </span>
        <div style={{ display: "inline-flex", gap: 4 }}>
          {[4, 6, 10, 15].map((len) => (
            <button
              key={len}
              type="button"
              className="seg-btn"
              style={{ padding: "2px 7px", fontSize: 10 }}
              onClick={() => setEndStr(formatSecsToTs(fromSec + len))}
            >
              +{len}s
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <input
          className="text-input"
          style={{ flex: "1 1 220px" }}
          placeholder="Paste YouTube URL (auto-reads ?t= timestamp)"
          value={ytUrl}
          onChange={(e) => {
            const v = e.target.value;
            setYtUrl(v);
            const tm = v.match(/[?&](?:t|start)=([0-9hms]+)/i);
            if (tm) {
              const s = parseTimestampToSecs(tm[1]);
              setStartStr(formatSecsToTs(s));
              setEndStr(formatSecsToTs(s + 6));
            }
          }}
        />
        <button
          type="button"
          className="seg-btn active"
          disabled={videoBusy || !ytUrl.trim() || !videoInfo?.has_ytdlp || rawLen <= 0}
          style={{ fontSize: 11, padding: "6px 10px" }}
          onClick={async () => {
            setVideoBusy(true);
            setStatusMsg(`Downloading & trimming ${formatSecsToTs(fromSec)} → ${formatSecsToTs(fromSec + clipDur)}…`);
            try {
              const msg = await api.importStartupVideoYoutube(draft.id, ytUrl.trim(), fromSec, clipDur);
              setStatusMsg(msg);
              setVideoInfo(await api.getStartupVideoInfo(draft.id));
            } catch (e) {
              setStatusMsg(String(e));
            } finally {
              setVideoBusy(false);
            }
          }}
        >
          {videoBusy ? "Trimming…" : "Download YT Clip"}
        </button>
      </div>

      <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
        <button
          type="button"
          className="seg-btn"
          disabled={videoBusy || rawLen <= 0}
          style={{ fontSize: 11, padding: "5px 10px" }}
          onClick={async () => {
            setVideoBusy(true);
            try {
              const msg = await api.importStartupVideo(draft.id, fromSec, clipDur);
              if (msg) {
                setStatusMsg(msg);
                setVideoInfo(await api.getStartupVideoInfo(draft.id));
              }
            } catch (e) {
              setStatusMsg(String(e));
            } finally {
              setVideoBusy(false);
            }
          }}
        >
          <Upload size={12} style={{ verticalAlign: "middle", marginRight: 4 }} /> Pick Local Video
        </button>

        {videoInfo?.exists && (
          <>
            <button
              type="button"
              className="seg-btn active"
              style={{ fontSize: 11, padding: "5px 10px" }}
              onClick={() => onPreviewVideo(draft.id)}
            >
              <Play size={12} style={{ verticalAlign: "middle", marginRight: 4 }} /> Preview Video
            </button>
            <button
              type="button"
              className="seg-btn"
              style={{ fontSize: 11, padding: "5px 10px", color: "#FF7D75" }}
              onClick={async () => {
                await api.clearStartupVideo(draft.id);
                setVideoInfo(await api.getStartupVideoInfo(draft.id));
                setStatusMsg("Removed startup video.");
              }}
            >
              <Trash2 size={12} style={{ verticalAlign: "middle", marginRight: 4 }} /> Remove
            </button>
          </>
        )}
      </div>
    </div>
  );

  return (
    <div className="game-modal-backdrop" onClick={() => !saving && !videoBusy && onClose()}>
      <div
        className="game-modal-sheet"
        style={{ maxWidth: studioMode === "power" ? 780 : 680, width: "95vw", maxHeight: "92vh", overflowY: "auto", padding: "18px 22px" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* MODAL HEADER + SIMPLE / POWER MODE SWITCH */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
            marginBottom: 14,
            paddingBottom: 12,
            borderBottom: "1px solid var(--border-subtle)",
          }}
        >
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, display: "flex", alignItems: "center", gap: 8 }}>
              <Palette size={17} style={{ color: "var(--accent)" }} />
              {isEditing ? `Edit Theme · ${draft.name}` : "Theme Creator Studio"}
            </div>
            <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
              {studioMode === "power"
                ? "Power Mode: Full token, surface, Code Mage, texture, physics, label, CSS & JSON control."
                : "Simple Mode: Quick minimal theme builder — switch to Power Mode for full granular control."}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="seg-btn"
              style={{ padding: "5px 11px", fontSize: 11.5, display: "inline-flex", alignItems: "center", gap: 5 }}
              title="Generate a fresh harmonious palette, surface, particles & Code Mage look"
              onClick={() => {
                const rolled = generateRandomCustomTheme(draft.id);
                setDraft((prev) => ({
                  ...rolled,
                  id: prev.id,
                  wallpaper_file: prev.wallpaper_file,
                  wallpaper_opacity: prev.wallpaper_opacity,
                  wallpaper_blur: prev.wallpaper_blur,
                  emblem_file: prev.emblem_file,
                }));
                setStatusMsg(`Rolled "${rolled.name}" — tweak anything or hit Save.`);
              }}
            >
              <Dices size={13} style={{ color: "var(--accent)" }} />
              Randomize
            </button>
            <div
              style={{
                display: "inline-flex",
                gap: 3,
                padding: 3,
                borderRadius: 999,
                background: "var(--bg-sunken)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              <button
                type="button"
                className={`seg-btn ${studioMode === "simple" ? "active" : ""}`}
                style={{ padding: "4px 11px", fontSize: 11, borderRadius: 999 }}
                onClick={() => setStudioMode("simple")}
              >
                Simple
              </button>
              <button
                type="button"
                className={`seg-btn ${studioMode === "power" ? "active" : ""}`}
                style={{ padding: "4px 11px", fontSize: 11, borderRadius: 999, display: "inline-flex", alignItems: "center", gap: 4 }}
                onClick={() => setStudioMode("power")}
              >
                <Sliders size={11} /> Power (Pro)
              </button>
            </div>
            <button type="button" className="win-btn" disabled={saving || videoBusy} onClick={onClose} aria-label="Close">
              <X size={16} />
            </button>
          </div>
        </div>

        {/* LIVE FULL-FIDELITY INTERACTIVE PREVIEW BANNER (WITH LIVE CODE MAGE) */}
        <div
          style={{
            position: "relative",
            borderRadius: `${draft.card_radius ?? 14}px`,
            overflow: "hidden",
            background: previewVars["--bg-app"],
            border: `${previewVars["--custom-border-width"]} solid ${previewVars["--border-strong"]}`,
            padding: "12px 16px",
            marginBottom: 14,
            fontFamily: previewFont,
            boxShadow: previewVars["--accent-glow"],
          }}
        >
          {wallpaperUrl && (
            <div
              style={{
                position: "absolute",
                inset: -10,
                backgroundImage: `url(${wallpaperUrl})`,
                backgroundSize: "cover",
                backgroundPosition: "center",
                opacity: draft.wallpaper_opacity / 100,
                filter: `blur(${draft.wallpaper_blur}px)`,
              }}
            />
          )}
          {draft.bg_pattern && draft.bg_pattern !== "none" && (
            <div
              style={{
                position: "absolute",
                inset: 0,
                opacity: (draft.pattern_opacity ?? 10) / 100,
                backgroundImage:
                  draft.bg_pattern === "dots"
                    ? `radial-gradient(${draft.accent} 1.2px, transparent 1.2px)`
                    : draft.bg_pattern === "scanlines"
                      ? `repeating-linear-gradient(0deg, transparent, transparent 3px, ${draft.accent} 3px, ${draft.accent} 4px)`
                      : `linear-gradient(${draft.accent} 1px, transparent 1px), linear-gradient(90deg, ${draft.accent} 1px, transparent 1px)`,
                backgroundSize: draft.bg_pattern === "dots" ? "16px 16px" : "22px 22px",
                pointerEvents: "none",
              }}
            />
          )}

          <div
            style={{
              position: "relative",
              zIndex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 14,
              flexWrap: "wrap",
            }}
          >
            <div
              style={{
                background: previewVars["--bg-card"],
                backdropFilter: `blur(${draft.card_blur ?? 14}px)`,
                border: `${previewVars["--custom-border-width"]} solid ${previewVars["--border-subtle"]}`,
                borderLeft:
                  draft.card_style === "sharp" || draft.card_style === "bordered"
                    ? `3px solid ${draft.accent}`
                    : undefined,
                borderRadius: `${draft.card_radius ?? 14}px`,
                padding: "9px 14px",
                display: "flex",
                alignItems: "center",
                gap: 12,
                boxShadow: previewVars["--accent-glow"],
              }}
            >
              {/* Live Code Mage or Uploaded Emblem Preview */}
              <div
                className={`emblem-anim-${draft.emblem_anim ?? "pulse"}`}
                style={{
                  width: 68,
                  height: 68,
                  borderRadius: draft.emblem_shape === "hex" || draft.emblem_shape === "diamond" ? "20%" : "50%",
                  border: draft.emblem_shape === "none" ? "none" : `1.5px solid ${draft.accent}`,
                  display: "grid",
                  placeItems: "center",
                  overflow: "visible",
                  background: `${draft.accent}14`,
                  flexShrink: 0,
                  position: "relative",
                }}
              >
                {showPreviewMage ? (
                  <SpellbookMage
                    variant={draft.mage_variant ?? "classic"}
                    hairStyle={draft.mage_hair_style}
                    hairHex={draft.mage_hair_hex}
                    headgear={draft.mage_headgear}
                    backFx={draft.mage_back_fx}
                    weapon={draft.mage_weapon}
                    faceMark={draft.mage_face_mark}
                    eyeLeftHex={draft.mage_eye_left_hex}
                    eyeRightHex={draft.mage_eye_right_hex}
                    mood={previewMood}
                    accent={draft.accent}
                    secondary={draft.secondary}
                    cloakHex={draft.mage_cloak_hex}
                    trimHex={draft.mage_trim_hex}
                    familiar={draft.mage_familiar}
                    expression={draft.mage_expression}
                    overdriveEnabled={draft.mage_overdrive_enabled}
                    overdriveHeadgear={draft.mage_overdrive_headgear}
                    overdriveBackFx={draft.mage_overdrive_back_fx}
                    overdriveWeapon={draft.mage_overdrive_weapon}
                    overdriveFaceMark={draft.mage_overdrive_face_mark}
                    overdriveEyeHex={draft.mage_overdrive_eye_hex}
                    size={64}
                  />
                ) : emblemUrl ? (
                  <img
                    src={emblemUrl}
                    alt=""
                    style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "inherit" }}
                  />
                ) : (
                  <Sparkles size={22} style={{ color: draft.accent }} />
                )}
              </div>

              <div>
                <div style={{ fontSize: 15, fontWeight: 800, color: previewVars["--text-primary"] }}>
                  {draft.name || "Untitled Theme"}
                </div>
                <div style={{ fontSize: 11, color: previewVars["--text-muted"] }}>
                  {draft.tagline || draft.subtitle || "Live preview · click Mage to cast!"}
                </div>
                <div style={{ display: "flex", gap: 5, marginTop: 6 }}>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      padding: "2px 8px",
                      borderRadius: `${draft.control_radius ?? 10}px`,
                      background: draft.accent,
                      color: "#090C12",
                    }}
                  >
                    {draft.label_balanced?.trim() || "Balanced"}
                  </span>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      padding: "2px 8px",
                      borderRadius: `${draft.control_radius ?? 10}px`,
                      background: `${draft.secondary}26`,
                      border: `1px solid ${draft.secondary}`,
                      color: previewVars["--text-primary"],
                    }}
                  >
                    {draft.label_turbo?.trim() || "Turbo"}
                  </span>
                </div>
              </div>
            </div>

            {showPreviewMage && (
              <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-end" }}>
                <span style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: previewVars["--text-muted"] }}>
                  Test Mage Reaction
                </span>
                <div className="seg-group">
                  {(["idle", "active", "overdrive", "charging"] as MageMood[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`seg-btn ${previewMood === m ? "active" : ""}`}
                      style={{ padding: "3px 7px", fontSize: 10, textTransform: "capitalize" }}
                      onClick={() => setPreviewMood(m)}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ==================== SIMPLE MODE ==================== */}
        {studioMode === "simple" && (
          <div style={{ display: "grid", gap: 12 }}>
            <div>
              <div className="setting-label" style={{ marginBottom: 6 }}>Quick Color Presets</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {STARTER_PALETTES.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    className="seg-btn"
                    style={{ padding: "4px 9px", fontSize: 11, display: "inline-flex", alignItems: "center", gap: 5 }}
                    onClick={() =>
                      setDraft((d) => ({
                        ...d,
                        mode: p.mode,
                        accent: p.accent,
                        secondary: p.secondary,
                        bg_base: p.bg_base,
                        bg_end: p.bg_end,
                        bg_surface: p.bg_surface,
                      }))
                    }
                  >
                    <span style={{ width: 9, height: 9, borderRadius: "50%", background: p.accent, display: "inline-block" }} />
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid-2" style={{ gap: 10 }}>
              <div>
                <div className="setting-label" style={{ marginBottom: 4 }}>Theme Name</div>
                <input
                  className="text-input"
                  style={{ width: "100%" }}
                  placeholder="e.g. Midnight Slate, Zoro, Cyber Minimal"
                  value={draft.name}
                  onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                />
              </div>
              <div>
                <div className="setting-label" style={{ marginBottom: 4 }}>Subtitle / Tagline</div>
                <input
                  className="text-input"
                  style={{ width: "100%" }}
                  placeholder="Optional short note"
                  value={draft.subtitle}
                  onChange={(e) => setDraft((d) => ({ ...d, subtitle: e.target.value, tagline: e.target.value }))}
                />
              </div>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(115px, 1fr))",
                gap: 8,
                padding: 10,
                borderRadius: 12,
                background: "var(--bg-sunken)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              {(
                [
                  { key: "accent", label: "Accent" },
                  { key: "secondary", label: "Secondary" },
                  { key: "bg_base", label: "Background" },
                  { key: "bg_surface", label: "Card Surface" },
                ] as const
              ).map((c) => (
                <label key={c.key} style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11, color: "var(--text-secondary)" }}>
                  <span>{c.label}</span>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <input
                      type="color"
                      value={draft[c.key]}
                      onChange={(e) => setDraft((d) => ({ ...d, [c.key]: e.target.value.toUpperCase() }))}
                      style={{ width: 32, height: 26, border: "none", background: "transparent", cursor: "pointer" }}
                    />
                    <span style={{ fontSize: 11, fontFamily: "monospace", color: "var(--text-muted)" }}>{draft[c.key]}</span>
                  </div>
                </label>
              ))}
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>Text Mode</span>
                <div className="seg-group">
                  {(["dark", "light"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`seg-btn ${draft.mode === m ? "active" : ""}`}
                      style={{ padding: "4px 9px", fontSize: 11, textTransform: "capitalize" }}
                      onClick={() => setDraft((d) => ({ ...d, mode: m }))}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid-2" style={{ gap: 10 }}>
              <div style={{ padding: 10, borderRadius: 12, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)" }}>
                <div className="setting-label" style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 7 }}>
                  <Sparkles size={13} style={{ color: "var(--accent)" }} /> Code Mage & Centerpiece
                </div>
                <div className="seg-group" style={{ marginBottom: 8 }}>
                  {(
                    [
                      { id: "mage-ring", label: "Mage + Ring" },
                      { id: "mage", label: "Mage Only" },
                      { id: "emblem", label: "Emblem" },
                    ] as { id: CenterpieceMode; label: string }[]
                  ).map((cm) => (
                    <button
                      key={cm.id}
                      type="button"
                      className={`seg-btn ${(draft.centerpiece_mode ?? "mage-ring") === cm.id ? "active" : ""}`}
                      style={{ padding: "4px 8px", fontSize: 10.5 }}
                      onClick={() => setDraft((d) => ({ ...d, centerpiece_mode: cm.id }))}
                    >
                      {cm.label}
                    </button>
                  ))}
                </div>
                {showPreviewMage ? (
                  <div className="seg-group" style={{ flexWrap: "wrap" }}>
                    {(["classic", "cyber", "hooded", "royal"] as MageVariant[]).map((v) => (
                      <button
                        key={v}
                        type="button"
                        className={`seg-btn ${(draft.mage_variant ?? "classic") === v ? "active" : ""}`}
                        style={{ padding: "3px 8px", fontSize: 10.5, textTransform: "capitalize" }}
                        onClick={() =>
                          setDraft((d) => ({
                            ...d,
                            mage_variant: v,
                            mage_hair_style: "",
                            mage_headgear: "",
                            mage_back_fx: "",
                            mage_weapon: "",
                          }))
                        }
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <button type="button" className="seg-btn" style={{ fontSize: 11, padding: "4px 9px" }} onClick={() => void handlePickAsset("emblem")}>
                      <Upload size={11} style={{ verticalAlign: "middle", marginRight: 4 }} />
                      {draft.emblem_file ? "Change PNG/GIF" : "Upload PNG/GIF"}
                    </button>
                    {draft.emblem_file && (
                      <button type="button" className="seg-btn" style={{ fontSize: 11, padding: "4px 8px", color: "#FF7D75" }} onClick={() => void handleClearAsset("emblem")}>
                        <Trash2 size={11} />
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div style={{ padding: 10, borderRadius: 12, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)" }}>
                <div className="setting-label" style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 7 }}>
                  <ImageIcon size={13} style={{ color: "var(--accent-2)" }} /> Wallpaper & Style
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                  <button type="button" className="seg-btn active" style={{ fontSize: 11, padding: "4px 9px" }} onClick={() => void handlePickAsset("wallpaper")}>
                    <Upload size={11} style={{ verticalAlign: "middle", marginRight: 4 }} />
                    {draft.wallpaper_file ? "Change Wallpaper" : "Upload Wallpaper"}
                  </button>
                  {wallpaperUrl && (
                    <button type="button" className="seg-btn" style={{ fontSize: 11, padding: "4px 8px" }} onClick={() => void handleExtractPalette()}>
                      <Wand2 size={11} style={{ verticalAlign: "middle", marginRight: 3 }} /> Auto Colors
                    </button>
                  )}
                  {draft.wallpaper_file && (
                    <button type="button" className="seg-btn" style={{ fontSize: 11, padding: "4px 7px", color: "#FF7D75" }} onClick={() => void handleClearAsset("wallpaper")}>
                      <Trash2 size={11} />
                    </button>
                  )}
                </div>
                <div className="seg-group" style={{ flexWrap: "wrap" }}>
                  {(["minimal", "glass", "sharp", "bordered", "neon"] as CustomCardStyle[]).map((cs) => (
                    <button
                      key={cs}
                      type="button"
                      className={`seg-btn ${draft.card_style === cs ? "active" : ""}`}
                      style={{ padding: "3px 8px", fontSize: 10.5, textTransform: "capitalize" }}
                      onClick={() =>
                        setDraft((d) => ({
                          ...d,
                          card_style: cs,
                          card_radius: cs === "sharp" ? 5 : cs === "glass" ? 20 : 14,
                          card_opacity: cs === "glass" ? (d.mode === "light" ? 64 : 46) : 88,
                          card_blur: cs === "glass" ? 22 : 14,
                        }))
                      }
                    >
                      {cs}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* VISUAL FONT PICKER IN SIMPLE MODE */}
            <div style={{ padding: 10, borderRadius: 12, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 7, flexWrap: "wrap" }}>
                <span className="setting-label">Theme Typography &amp; Display Font</span>
                <input
                  className="text-input"
                  style={{ width: 205, fontSize: 11, padding: "3px 8px" }}
                  placeholder="Or type any Windows font…"
                  value={draft.custom_font_family ?? ""}
                  onChange={(e) => setDraft((d) => ({ ...d, custom_font_family: e.target.value }))}
                />
              </div>
              <div className="builder-font-grid">
                {BUILDER_FONTS.map((f) => {
                  const active = !draft.custom_font_family?.trim() && draft.font_style === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      className={`builder-font-btn ${active ? "active" : ""}`}
                      onClick={() => setDraft((d) => ({ ...d, font_style: f.id, custom_font_family: "" }))}
                    >
                      <span
                        style={{
                          fontFamily: fontStackForStyle(f.id),
                          fontSize: f.id === "blood" ? 10.5 : 13,
                          fontWeight: 700,
                          color: active ? "var(--accent)" : "var(--text-primary)",
                          lineHeight: 1.25,
                        }}
                      >
                        {f.sample}
                      </span>
                      <span style={{ fontSize: 9.5, color: "var(--text-muted)" }}>{f.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* MATCHING SIGNATURE DASHBOARD LAYOUT FOR THIS CUSTOM THEME */}
            <div style={{ padding: 10, borderRadius: 12, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 7, flexWrap: "wrap" }}>
                <span className="setting-label">Matching Home Dashboard Layout</span>
                <span style={{ fontSize: 10.5, color: "var(--text-muted)" }}>
                  Auto-switches Home layout whenever this custom theme is active
                </span>
              </div>
              <div className="seg-group" style={{ flexWrap: "wrap" }}>
                {(
                  [
                    { id: "", label: "Use Global" },
                    { id: "classic", label: "Arcane Altar" },
                    { id: "focus", label: "G-Helper Focus" },
                    { id: "grimoire", label: "Fantasy Grimoire" },
                    { id: "cyber", label: "Cyber Cockpit" },
                    { id: "zen", label: "Zen Minimal" },
                  ] as { id: HomeLayout | ""; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id || "global"}
                    type="button"
                    className={`seg-btn ${(draft.home_layout ?? "") === opt.id ? "active" : ""}`}
                    style={{ padding: "4px 9px", fontSize: 11 }}
                    onClick={() => setDraft((d) => ({ ...d, home_layout: opt.id }))}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ padding: "10px 12px", borderRadius: 12, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)" }}>
              {renderVideoSection()}
            </div>
          </div>
        )}

        {/* ==================== POWER / ADVANCED MODE ==================== */}
        {studioMode === "power" && (
          <div>
            {/* 5 Power Studio Sub-Tabs */}
            <div className="settings-tabs" style={{ marginBottom: 12 }}>
              {(
                [
                  { id: "colors", label: "Colors & Surface", icon: Palette },
                  { id: "mage", label: "Mage & Emblem", icon: Sparkles },
                  { id: "layout", label: "Layout & Labels", icon: Layers },
                  { id: "media", label: "Wallpaper, FX & Video", icon: Film },
                  { id: "code", label: "CSS & JSON", icon: Code2 },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    className={`settings-tab-btn ${powerTab === tab.id ? "active" : ""}`}
                    style={{ fontSize: 11.5, padding: "6px 11px" }}
                    onClick={() => setPowerTab(tab.id)}
                  >
                    <Icon size={12} /> {tab.label}
                  </button>
                );
              })}
            </div>

            {/* POWER TAB 1: COLORS, GRADIENT, SURFACE GLASS & TEXTURE */}
            {powerTab === "colors" && (
              <div style={{ display: "grid", gap: 12 }}>
                <div className="grid-2" style={{ gap: 10 }}>
                  <div>
                    <div className="setting-label" style={{ marginBottom: 4 }}>Theme Name</div>
                    <input className="text-input" style={{ width: "100%" }} value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} />
                  </div>
                  <div>
                    <div className="setting-label" style={{ marginBottom: 4 }}>Tagline / Subtitle</div>
                    <input className="text-input" style={{ width: "100%" }} value={draft.subtitle} onChange={(e) => setDraft((d) => ({ ...d, subtitle: e.target.value, tagline: e.target.value }))} />
                  </div>
                </div>

                {/* 8-Token Color Matrix */}
                <div style={{ padding: 12, borderRadius: 12, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)" }}>
                  <div className="setting-label" style={{ marginBottom: 8 }}>8-Token Color Engine</div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(145px, 1fr))", gap: 10 }}>
                    {(
                      [
                        { key: "accent", label: "Primary Accent", optional: false },
                        { key: "secondary", label: "Secondary Accent", optional: false },
                        { key: "bg_base", label: "BG Start", optional: false },
                        { key: "bg_end", label: "BG End Stop", optional: true },
                        { key: "bg_surface", label: "Card Surface", optional: false },
                        { key: "border_color_override", label: "Border Color", optional: true },
                        { key: "text_primary_override", label: "Primary Text", optional: true },
                        { key: "text_muted_override", label: "Muted Text", optional: true },
                      ] as const
                    ).map((tok) => {
                      const rawVal = (draft[tok.key] as string) || "";
                      const pickerVal = /^#[0-9a-fA-F]{6}$/.test(rawVal)
                        ? rawVal
                        : tok.key === "text_primary_override"
                          ? draft.mode === "light" ? "#101726" : "#F4F6FA"
                          : tok.key === "text_muted_override"
                            ? "#8692AA"
                            : draft.accent;
                      return (
                        <div key={tok.key} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10.5, color: "var(--text-secondary)" }}>
                            <span>{tok.label}</span>
                            {tok.optional && rawVal && (
                              <button
                                type="button"
                                style={{ background: "none", border: "none", color: "var(--accent)", fontSize: 9.5, cursor: "pointer", padding: 0 }}
                                onClick={() => setDraft((d) => ({ ...d, [tok.key]: "" }))}
                              >
                                Auto
                              </button>
                            )}
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                            <input
                              type="color"
                              value={pickerVal}
                              onChange={(e) => setDraft((d) => ({ ...d, [tok.key]: e.target.value.toUpperCase() }))}
                              style={{ width: 28, height: 24, border: "none", background: "transparent", cursor: "pointer" }}
                            />
                            <input
                              className="text-input"
                              style={{ width: 82, fontSize: 11, fontFamily: "monospace", padding: "3px 6px" }}
                              placeholder="Auto"
                              value={rawVal}
                              onChange={(e) => setDraft((d) => ({ ...d, [tok.key]: e.target.value.toUpperCase() }))}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Background Gradient & Surface Physics Sliders */}
                <div className="grid-2" style={{ gap: 10 }}>
                  <div style={{ padding: 12, borderRadius: 12, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)", display: "grid", gap: 9 }}>
                    <div className="setting-label">Background Gradient & Texture</div>
                    <div className="seg-group">
                      {(["radial", "linear", "mesh", "solid"] as BgGradientStyle[]).map((g) => (
                        <button
                          key={g}
                          type="button"
                          className={`seg-btn ${(draft.bg_gradient_style ?? "radial") === g ? "active" : ""}`}
                          style={{ padding: "4px 8px", fontSize: 10.5, textTransform: "capitalize" }}
                          onClick={() => setDraft((d) => ({ ...d, bg_gradient_style: g }))}
                        >
                          {g}
                        </button>
                      ))}
                    </div>
                    {(draft.bg_gradient_style === "linear" || draft.bg_gradient_style === "mesh") && (
                      <div>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--text-muted)" }}>
                          <span>Gradient Angle</span><span>{draft.bg_gradient_angle ?? 135}°</span>
                        </div>
                        <input type="range" min={0} max={360} value={draft.bg_gradient_angle ?? 135} onChange={(e) => setDraft((d) => ({ ...d, bg_gradient_angle: Number(e.target.value) }))} style={{ width: "100%" }} />
                      </div>
                    )}
                    <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>Background Pattern</div>
                    <div className="seg-group" style={{ flexWrap: "wrap" }}>
                      {(["none", "grid", "dots", "scanlines", "hexgrid", "diagonal"] as BgPatternKind[]).map((pt) => (
                        <button
                          key={pt}
                          type="button"
                          className={`seg-btn ${(draft.bg_pattern ?? "none") === pt ? "active" : ""}`}
                          style={{ padding: "3px 7px", fontSize: 10.5, textTransform: "capitalize" }}
                          onClick={() => setDraft((d) => ({ ...d, bg_pattern: pt }))}
                        >
                          {pt}
                        </button>
                      ))}
                    </div>
                    {draft.bg_pattern && draft.bg_pattern !== "none" && (
                      <div>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--text-muted)" }}>
                          <span>Pattern Opacity</span><span>{draft.pattern_opacity ?? 10}%</span>
                        </div>
                        <input type="range" min={2} max={40} value={draft.pattern_opacity ?? 10} onChange={(e) => setDraft((d) => ({ ...d, pattern_opacity: Number(e.target.value) }))} style={{ width: "100%" }} />
                      </div>
                    )}
                  </div>

                  <div style={{ padding: 12, borderRadius: 12, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)", display: "grid", gap: 7 }}>
                    <div className="setting-label">Surface Glass, Borders & Glow</div>
                    {[
                      { label: "Card Opacity", key: "card_opacity" as const, min: 20, max: 100, suffix: "%", def: 88 },
                      { label: "Card Backdrop Blur", key: "card_blur" as const, min: 0, max: 32, suffix: "px", def: 14 },
                      { label: "Border Width", key: "border_width" as const, min: 0, max: 30, suffix: "px", def: 10, div10: true },
                      { label: "Border Opacity", key: "border_opacity" as const, min: 0, max: 100, suffix: "%", def: 22 },
                      { label: "Accent Glow Intensity", key: "glow_intensity" as const, min: 0, max: 100, suffix: "%", def: 34 },
                    ].map((s) => {
                      const v = (draft[s.key] as number | undefined) ?? s.def;
                      return (
                        <div key={s.key}>
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10.5, color: "var(--text-muted)" }}>
                            <span>{s.label}</span>
                            <span>{s.div10 ? (v / 10).toFixed(1) : v}{s.suffix}</span>
                          </div>
                          <input
                            type="range"
                            min={s.min}
                            max={s.max}
                            value={v}
                            onChange={(e) => setDraft((d) => ({ ...d, [s.key]: Number(e.target.value) }))}
                            style={{ width: "100%" }}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* POWER TAB 2: CODE MAGE MASCOT & ANIMATED EMBLEM */}
            {powerTab === "mage" && (
              <div className="grid-2" style={{ gap: 12 }}>
                <div style={{ padding: 12, borderRadius: 12, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)", display: "grid", gap: 10 }}>
                  <div className="setting-label">Code-Drawn Spellbook Mage (Zero AI · Pure SVG)</div>
                  <div>
                    <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 4 }}>Centerpiece Mode</div>
                    <div className="seg-group">
                      {(
                        [
                          { id: "mage-ring", label: "Mage + Ring" },
                          { id: "mage", label: "Mage Only" },
                          { id: "emblem", label: "Emblem Only" },
                        ] as { id: CenterpieceMode; label: string }[]
                      ).map((cm) => (
                        <button
                          key={cm.id}
                          type="button"
                          className={`seg-btn ${(draft.centerpiece_mode ?? "mage-ring") === cm.id ? "active" : ""}`}
                          style={{ padding: "5px 9px", fontSize: 11 }}
                          onClick={() => setDraft((d) => ({ ...d, centerpiece_mode: cm.id }))}
                        >
                          {cm.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 4 }}>Base Outfit Preset</div>
                    <div className="seg-group" style={{ flexWrap: "wrap" }}>
                      {(
                        [
                          { id: "classic", label: "Classic Witch" },
                          { id: "cyber", label: "Cyber Visor" },
                          { id: "hooded", label: "Hooded Archmage" },
                          { id: "royal", label: "Royal Crown" },
                        ] as { id: MageVariant; label: string }[]
                      ).map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          className={`seg-btn ${(draft.mage_variant ?? "classic") === v.id ? "active" : ""}`}
                          style={{ padding: "4px 8px", fontSize: 10.5 }}
                          onClick={() =>
                            setDraft((d) => ({
                              ...d,
                              mage_variant: v.id,
                              mage_hair_style: "",
                              mage_headgear: "",
                              mage_back_fx: "",
                              mage_weapon: "",
                              mage_face_mark: "",
                            }))
                          }
                        >
                          {v.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* MODULAR CODE MAGE PARTS (100% THEME-DRIVEN) */}
                  <div className="grid-2" style={{ gap: 7 }}>
                    <div>
                      <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginBottom: 3 }}>Hair Style</div>
                      <select
                        className="select-input"
                        style={{ width: "100%", fontSize: 11 }}
                        value={draft.mage_hair_style ?? ""}
                        onChange={(e) => setDraft((d) => ({ ...d, mage_hair_style: e.target.value as MageHairStyle | "" }))}
                      >
                        <option value="">Auto (from Preset)</option>
                        <option value="long">Long Flowing</option>
                        <option value="spiky">Spiky Shonen</option>
                        <option value="bob">Short Bob</option>
                        <option value="hood">Hidden in Hood</option>
                      </select>
                    </div>
                    <div>
                      <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginBottom: 3 }}>Headgear</div>
                      <select
                        className="select-input"
                        style={{ width: "100%", fontSize: 11 }}
                        value={draft.mage_headgear ?? ""}
                        onChange={(e) => setDraft((d) => ({ ...d, mage_headgear: e.target.value as MageHeadgear | "" }))}
                      >
                        <option value="">Auto (from Preset)</option>
                        <option value="witch-hat">Witch Hat + Charm</option>
                        <option value="headband">Cloth Headband</option>
                        <option value="horns">Devil Horns</option>
                        <option value="horns-headband">Horns + Headband</option>
                        <option value="crown">Royal Crown + Hat</option>
                        <option value="visor">Cyber Visor + Hat</option>
                        <option value="hood">Cloak Hood</option>
                        <option value="none">None</option>
                      </select>
                    </div>
                    <div>
                      <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginBottom: 3 }}>Back Aura / Wings</div>
                      <select
                        className="select-input"
                        style={{ width: "100%", fontSize: 11 }}
                        value={draft.mage_back_fx ?? ""}
                        onChange={(e) => setDraft((d) => ({ ...d, mage_back_fx: e.target.value as MageBackFx | "" }))}
                      >
                        <option value="">Auto (from Preset)</option>
                        <option value="ribbons">Flowing Ribbons</option>
                        <option value="devil-wings">Devil Wings</option>
                        <option value="halo">Celestial Halo</option>
                        <option value="none">None</option>
                      </select>
                    </div>
                    <div>
                      <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginBottom: 3 }}>Weapon / Relic</div>
                      <select
                        className="select-input"
                        style={{ width: "100%", fontSize: 11 }}
                        value={draft.mage_weapon ?? ""}
                        onChange={(e) => setDraft((d) => ({ ...d, mage_weapon: e.target.value as MageWeapon | "" }))}
                      >
                        <option value="">Auto (from Preset)</option>
                        <option value="staff">Arcane Crystal Staff</option>
                        <option value="greatsword">Anti-Magic Greatsword</option>
                        <option value="katana">Glowing Katana</option>
                        <option value="orb">Levitating Energy Orb</option>
                        <option value="none">None</option>
                      </select>
                    </div>
                    <div>
                      <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginBottom: 3 }}>Face Mark</div>
                      <select
                        className="select-input"
                        style={{ width: "100%", fontSize: 11 }}
                        value={draft.mage_face_mark ?? ""}
                        onChange={(e) => setDraft((d) => ({ ...d, mage_face_mark: e.target.value as MageFaceMark | "" }))}
                      >
                        <option value="">None</option>
                        <option value="anti-magic">Half-Face Dark Corruption</option>
                        <option value="scar">Eye Scar</option>
                        <option value="rune">Glowing Cheek Runes</option>
                      </select>
                    </div>
                    <div>
                      <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginBottom: 3 }}>Floating Familiar</div>
                      <select
                        className="select-input"
                        style={{ width: "100%", fontSize: 11 }}
                        value={draft.mage_familiar ?? ""}
                        onChange={(e) => setDraft((d) => ({ ...d, mage_familiar: e.target.value as MageFamiliar | "" }))}
                      >
                        <option value="">None</option>
                        <option value="wisp">Arcane Wisp</option>
                        <option value="dragon">Shadow Dragon</option>
                        <option value="fox">Spirit Fox</option>
                        <option value="drone">Cyber Holo-Drone</option>
                        <option value="slime">Mana Slime</option>
                      </select>
                    </div>
                    <div>
                      <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginBottom: 3 }}>Expression</div>
                      <select
                        className="select-input"
                        style={{ width: "100%", fontSize: 11 }}
                        value={draft.mage_expression ?? ""}
                        onChange={(e) => setDraft((d) => ({ ...d, mage_expression: e.target.value as MageExpression | "" }))}
                      >
                        <option value="">Auto (Reacts to Load)</option>
                        <option value="calm">Calm Smile</option>
                        <option value="fierce">Fierce Battle Gaze</option>
                        <option value="smug">Smug Smirk</option>
                        <option value="sleepy">Sleepy (Idle Zzz)</option>
                      </select>
                    </div>
                  </div>

                  {/* HARDWARE-REACTIVE AWAKENED / OVERDRIVE FORM */}
                  <div
                    style={{
                      padding: "9px 10px",
                      borderRadius: 10,
                      border: `1px solid ${draft.mage_overdrive_enabled ? "var(--accent)" : "var(--border-subtle)"}`,
                      background: draft.mage_overdrive_enabled
                        ? "color-mix(in srgb, var(--accent) 8%, var(--bg-card))"
                        : "var(--bg-card)",
                      display: "grid",
                      gap: 8,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <div>
                        <div style={{ fontSize: 11.5, fontWeight: 700 }}>Awakened Form (Turbo / Gaming)</div>
                        <div style={{ fontSize: 10, color: "var(--text-muted)" }}>
                          Auto-transforms the Mage with a shockwave when Turbo or high load kicks in
                        </div>
                      </div>
                      <button
                        type="button"
                        className={`seg-btn ${draft.mage_overdrive_enabled ? "active" : ""}`}
                        style={{ padding: "4px 10px", fontSize: 10.5, flexShrink: 0 }}
                        onClick={() => {
                          const next = !draft.mage_overdrive_enabled;
                          setDraft((d) => ({ ...d, mage_overdrive_enabled: next }));
                          if (next) setPreviewMood("overdrive");
                        }}
                      >
                        {draft.mage_overdrive_enabled ? "Enabled" : "Off"}
                      </button>
                    </div>

                    {draft.mage_overdrive_enabled && (
                      <div className="grid-2" style={{ gap: 7 }}>
                        <div>
                          <div style={{ fontSize: 10, color: "var(--text-muted)", marginBottom: 2 }}>Awakened Headgear</div>
                          <select
                            className="select-input"
                            style={{ width: "100%", fontSize: 10.5 }}
                            value={draft.mage_overdrive_headgear ?? ""}
                            onChange={(e) => setDraft((d) => ({ ...d, mage_overdrive_headgear: e.target.value as MageHeadgear | "" }))}
                          >
                            <option value="">Keep Base</option>
                            <option value="horns">Devil Horns</option>
                            <option value="horns-headband">Horns + Headband</option>
                            <option value="crown">Royal Crown + Hat</option>
                            <option value="visor">Cyber Visor + Hat</option>
                            <option value="witch-hat">Witch Hat</option>
                            <option value="hood">Cloak Hood</option>
                          </select>
                        </div>
                        <div>
                          <div style={{ fontSize: 10, color: "var(--text-muted)", marginBottom: 2 }}>Awakened Back FX</div>
                          <select
                            className="select-input"
                            style={{ width: "100%", fontSize: 10.5 }}
                            value={draft.mage_overdrive_back_fx ?? ""}
                            onChange={(e) => setDraft((d) => ({ ...d, mage_overdrive_back_fx: e.target.value as MageBackFx | "" }))}
                          >
                            <option value="">Keep Base</option>
                            <option value="devil-wings">Devil Wings</option>
                            <option value="halo">Celestial Halo</option>
                            <option value="ribbons">Flowing Ribbons</option>
                            <option value="none">None</option>
                          </select>
                        </div>
                        <div>
                          <div style={{ fontSize: 10, color: "var(--text-muted)", marginBottom: 2 }}>Awakened Weapon</div>
                          <select
                            className="select-input"
                            style={{ width: "100%", fontSize: 10.5 }}
                            value={draft.mage_overdrive_weapon ?? ""}
                            onChange={(e) => setDraft((d) => ({ ...d, mage_overdrive_weapon: e.target.value as MageWeapon | "" }))}
                          >
                            <option value="">Keep Base</option>
                            <option value="greatsword">Anti-Magic Greatsword</option>
                            <option value="katana">Glowing Katana</option>
                            <option value="staff">Arcane Crystal Staff</option>
                            <option value="orb">Levitating Energy Orb</option>
                          </select>
                        </div>
                        <div>
                          <div style={{ fontSize: 10, color: "var(--text-muted)", marginBottom: 2 }}>Awakened Face Mark</div>
                          <select
                            className="select-input"
                            style={{ width: "100%", fontSize: 10.5 }}
                            value={draft.mage_overdrive_face_mark ?? ""}
                            onChange={(e) => setDraft((d) => ({ ...d, mage_overdrive_face_mark: e.target.value as MageFaceMark | "" }))}
                          >
                            <option value="">Keep Base</option>
                            <option value="anti-magic">Half-Face Dark Corruption</option>
                            <option value="rune">Glowing Cheek Runes</option>
                            <option value="scar">Eye Scar</option>
                          </select>
                        </div>
                        <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                          <span style={{ fontSize: 10, color: "var(--text-muted)" }}>Awakened Glowing Eye Override</span>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            {draft.mage_overdrive_eye_hex && (
                              <button
                                type="button"
                                style={{ background: "none", border: "none", color: "var(--accent)", fontSize: 10, cursor: "pointer", padding: 0 }}
                                onClick={() => setDraft((d) => ({ ...d, mage_overdrive_eye_hex: "" }))}
                              >
                                Clear
                              </button>
                            )}
                            <input
                              type="color"
                              value={/^#[0-9a-fA-F]{6}$/.test(draft.mage_overdrive_eye_hex || "") ? draft.mage_overdrive_eye_hex : "#FF1E3C"}
                              onChange={(e) => setDraft((d) => ({ ...d, mage_overdrive_eye_hex: e.target.value.toUpperCase() }))}
                              style={{ width: 42, height: 22, border: "none", background: "transparent", cursor: "pointer" }}
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Modular Mage Color Tokens (Hair, Cloak, Trim, Dual Eyes) */}
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(92px, 1fr))", gap: 6 }}>
                    {(
                      [
                        { key: "mage_hair_hex", label: "Hair", def: "#D9D2F6" },
                        { key: "mage_cloak_hex", label: "Cloak", def: "#1C1632" },
                        { key: "mage_trim_hex", label: "Trim", def: "#D4AF37" },
                        { key: "mage_eye_left_hex", label: "Left Eye", def: draft.accent },
                        { key: "mage_eye_right_hex", label: "Right Eye", def: draft.secondary },
                      ] as const
                    ).map((mc) => {
                      const val = (draft[mc.key] as string) || "";
                      return (
                        <div key={mc.key} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: "var(--text-muted)" }}>
                            <span>{mc.label}</span>
                            {val && (
                              <button
                                type="button"
                                style={{ background: "none", border: "none", color: "var(--accent)", fontSize: 9, cursor: "pointer", padding: 0 }}
                                onClick={() => setDraft((d) => ({ ...d, [mc.key]: "" }))}
                              >
                                ×
                              </button>
                            )}
                          </div>
                          <input
                            type="color"
                            value={/^#[0-9a-fA-F]{6}$/.test(val) ? val : mc.def}
                            onChange={(e) => setDraft((d) => ({ ...d, [mc.key]: e.target.value.toUpperCase() }))}
                            style={{ width: "100%", height: 22, border: "none", background: "transparent", cursor: "pointer" }}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div style={{ padding: 12, borderRadius: 12, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)", display: "grid", gap: 10 }}>
                  <div className="setting-label">Animated Emblem & Custom Image / GIF</div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <button type="button" className="seg-btn active" style={{ fontSize: 11, padding: "5px 10px" }} onClick={() => void handlePickAsset("emblem")}>
                      <Upload size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                      {draft.emblem_file ? "Change PNG / SVG / GIF" : "Upload PNG / SVG / GIF"}
                    </button>
                    {draft.emblem_file && (
                      <button type="button" className="seg-btn" style={{ fontSize: 11, padding: "5px 8px", color: "#FF7D75" }} onClick={() => void handleClearAsset("emblem")}>
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>

                  <div>
                    <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 4 }}>Ring Frame Shape</div>
                    <div className="seg-group" style={{ flexWrap: "wrap" }}>
                      {(["ring", "hex", "shield", "diamond", "star", "none"] as CustomEmblemShape[]).map((s) => (
                        <button
                          key={s}
                          type="button"
                          className={`seg-btn ${draft.emblem_shape === s ? "active" : ""}`}
                          style={{ padding: "4px 9px", fontSize: 11, textTransform: "capitalize" }}
                          onClick={() => setDraft((d) => ({ ...d, emblem_shape: s }))}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 4 }}>Emblem Animation</div>
                    <div className="seg-group" style={{ flexWrap: "wrap" }}>
                      {(["pulse", "float", "orbit", "aura", "spin", "glitch", "none"] as CustomEmblemAnim[]).map((a) => (
                        <button
                          key={a}
                          type="button"
                          className={`seg-btn ${(draft.emblem_anim ?? "pulse") === a ? "active" : ""}`}
                          style={{ padding: "4px 9px", fontSize: 11, textTransform: "capitalize" }}
                          onClick={() => setDraft((d) => ({ ...d, emblem_anim: a }))}
                        >
                          {a}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* POWER TAB 3: LAYOUT GEOMETRY, TYPOGRAPHY & CUSTOM LABELS */}
            {powerTab === "layout" && (
              <div className="grid-2" style={{ gap: 12 }}>
                <div style={{ padding: 12, borderRadius: 12, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)", display: "grid", gap: 10 }}>
                  <div className="setting-label">Geometry, Dashboard &amp; Font</div>
                  <div>
                    <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 4 }}>Matched Home Dashboard</div>
                    <div className="seg-group" style={{ flexWrap: "wrap" }}>
                      {(
                        [
                          { id: "", label: "Global" },
                          { id: "classic", label: "Altar" },
                          { id: "focus", label: "Focus" },
                          { id: "grimoire", label: "Grimoire" },
                          { id: "cyber", label: "Cyber" },
                          { id: "zen", label: "Zen" },
                        ] as { id: HomeLayout | ""; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id || "global"}
                          type="button"
                          className={`seg-btn ${(draft.home_layout ?? "") === opt.id ? "active" : ""}`}
                          style={{ padding: "4px 8px", fontSize: 10.5 }}
                          onClick={() => setDraft((d) => ({ ...d, home_layout: opt.id }))}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 4 }}>Card Style Preset</div>
                    <div className="seg-group" style={{ flexWrap: "wrap" }}>
                      {(["minimal", "glass", "sharp", "bordered", "neon"] as CustomCardStyle[]).map((cs) => (
                        <button
                          key={cs}
                          type="button"
                          className={`seg-btn ${draft.card_style === cs ? "active" : ""}`}
                          style={{ padding: "4px 8px", fontSize: 11, textTransform: "capitalize" }}
                          onClick={() => setDraft((d) => ({ ...d, card_style: cs }))}
                        >
                          {cs}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--text-muted)" }}>
                      <span>Card Corner Radius</span><span>{draft.card_radius ?? 14}px</span>
                    </div>
                    <input type="range" min={0} max={28} value={draft.card_radius ?? 14} onChange={(e) => setDraft((d) => ({ ...d, card_radius: Number(e.target.value) }))} style={{ width: "100%" }} />
                  </div>
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--text-muted)" }}>
                      <span>Button & Pill Radius</span><span>{draft.control_radius ?? 10}px</span>
                    </div>
                    <input type="range" min={0} max={20} value={draft.control_radius ?? 10} onChange={(e) => setDraft((d) => ({ ...d, control_radius: Number(e.target.value) }))} style={{ width: "100%" }} />
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 5 }}>Display Font Style</div>
                    <div className="builder-font-grid">
                      {BUILDER_FONTS.map((f) => {
                        const active = !draft.custom_font_family?.trim() && draft.font_style === f.id;
                        return (
                          <button
                            key={f.id}
                            type="button"
                            className={`builder-font-btn ${active ? "active" : ""}`}
                            onClick={() => setDraft((d) => ({ ...d, font_style: f.id, custom_font_family: "" }))}
                          >
                            <span
                              style={{
                                fontFamily: fontStackForStyle(f.id),
                                fontSize: f.id === "blood" ? 10 : 12.5,
                                fontWeight: 700,
                                color: active ? "var(--accent)" : "var(--text-primary)",
                                lineHeight: 1.25,
                              }}
                            >
                              {f.sample}
                            </span>
                            <span style={{ fontSize: 9, color: "var(--text-muted)" }}>{f.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="grid-2" style={{ gap: 8 }}>
                    <div>
                      <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginBottom: 3 }}>Battery Vessel</div>
                      <select
                        className="select-input"
                        style={{ fontSize: 11.5, width: "100%" }}
                        value={draft.battery_style}
                        onChange={(e) => setDraft((d) => ({ ...d, battery_style: e.target.value as CustomBatteryStyle }))}
                      >
                        <option value="standard">Battery: Standard</option>
                        <option value="minimal">Battery: Minimal</option>
                        <option value="potion">Battery: Potion Flask</option>
                        <option value="core">Battery: Energy Core</option>
                      </select>
                    </div>
                    <div>
                      <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginBottom: 3 }}>Custom System Font</div>
                      <input
                        className="text-input"
                        style={{ width: "100%", fontSize: 11.5 }}
                        placeholder="e.g. JetBrains Mono, Poppins"
                        value={draft.custom_font_family ?? ""}
                        onChange={(e) => setDraft((d) => ({ ...d, custom_font_family: e.target.value }))}
                      />
                    </div>
                  </div>
                </div>

                <div style={{ padding: 12, borderRadius: 12, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)", display: "grid", gap: 8 }}>
                  <div className="setting-label">Custom Mode & Vitals Labels (Optional)</div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    {(
                      [
                        { key: "label_silent", label: "Silent Mode", ph: "Silent" },
                        { key: "label_balanced", label: "Balanced Mode", ph: "Balanced" },
                        { key: "label_turbo", label: "Turbo Mode", ph: "Turbo" },
                        { key: "label_ram", label: "RAM Card", ph: "MEMORY (RAM)" },
                        { key: "label_storage", label: "Storage Card", ph: "STORAGE (C:)" },
                        { key: "label_battery", label: "Battery Card", ph: "BATTERY & ETA" },
                        { key: "label_cooling", label: "Cooling Card", ph: "FANS & COOLING" },
                      ] as const
                    ).map((f) => (
                      <div key={f.key}>
                        <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginBottom: 3 }}>{f.label}</div>
                        <input
                          className="text-input"
                          style={{ width: "100%", fontSize: 11.5, padding: "4px 8px" }}
                          placeholder={f.ph}
                          value={(draft[f.key] as string) ?? ""}
                          onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* POWER TAB 4: WALLPAPER, PARTICLE PHYSICS & OPTIONAL STARTUP VIDEO */}
            {powerTab === "media" && (
              <div style={{ display: "grid", gap: 12 }}>
                <div className="grid-2" style={{ gap: 10 }}>
                  <div style={{ padding: 12, borderRadius: 12, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)", display: "grid", gap: 8 }}>
                    <div className="setting-label">Wallpaper Image</div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <button type="button" className="seg-btn active" style={{ fontSize: 11, padding: "5px 10px" }} onClick={() => void handlePickAsset("wallpaper")}>
                        <Upload size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                        {draft.wallpaper_file ? "Change Wallpaper" : "Upload Wallpaper"}
                      </button>
                      {wallpaperUrl && (
                        <button type="button" className="seg-btn" style={{ fontSize: 11, padding: "5px 9px" }} onClick={() => void handleExtractPalette()}>
                          <Wand2 size={12} style={{ verticalAlign: "middle", marginRight: 4 }} /> Auto Colors
                        </button>
                      )}
                      {draft.wallpaper_file && (
                        <button type="button" className="seg-btn" style={{ fontSize: 11, padding: "5px 8px", color: "#FF7D75" }} onClick={() => void handleClearAsset("wallpaper")}>
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                    <div>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--text-muted)" }}>
                        <span>Wallpaper Opacity</span><span>{draft.wallpaper_opacity}%</span>
                      </div>
                      <input type="range" min={5} max={65} value={draft.wallpaper_opacity} onChange={(e) => setDraft((d) => ({ ...d, wallpaper_opacity: Number(e.target.value) }))} style={{ width: "100%" }} />
                    </div>
                    <div>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--text-muted)" }}>
                        <span>Wallpaper Blur</span><span>{draft.wallpaper_blur}px</span>
                      </div>
                      <input type="range" min={0} max={24} value={draft.wallpaper_blur} onChange={(e) => setDraft((d) => ({ ...d, wallpaper_blur: Number(e.target.value) }))} style={{ width: "100%" }} />
                    </div>
                  </div>

                  <div style={{ padding: 12, borderRadius: 12, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)", display: "grid", gap: 8 }}>
                    <div className="setting-label">Ambient Particle Physics</div>
                    <div className="seg-group" style={{ flexWrap: "wrap" }}>
                      {(["none", "glass", "arcane", "sparks", "embers", "rain", "ash", "fireflies", "data"] as CustomParticleKind[]).map((p) => (
                        <button
                          key={p}
                          type="button"
                          className={`seg-btn ${draft.particles === p ? "active" : ""}`}
                          style={{ padding: "3px 8px", fontSize: 10.5, textTransform: "capitalize" }}
                          onClick={() => setDraft((d) => ({ ...d, particles: p }))}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                    {draft.particles !== "none" && (
                      <>
                        <div>
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--text-muted)" }}>
                            <span>Particle Count</span><span>{draft.particle_density ?? 24}</span>
                          </div>
                          <input type="range" min={8} max={80} value={draft.particle_density ?? 24} onChange={(e) => setDraft((d) => ({ ...d, particle_density: Number(e.target.value) }))} style={{ width: "100%" }} />
                        </div>
                        <div>
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--text-muted)" }}>
                            <span>Particle Speed</span><span>{((draft.particle_speed ?? 100) / 100).toFixed(1)}×</span>
                          </div>
                          <input type="range" min={20} max={300} step={10} value={draft.particle_speed ?? 100} onChange={(e) => setDraft((d) => ({ ...d, particle_speed: Number(e.target.value) }))} style={{ width: "100%" }} />
                        </div>
                      </>
                    )}
                  </div>
                </div>

                <div style={{ padding: 12, borderRadius: 12, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)" }}>
                  {renderVideoSection()}
                </div>
              </div>
            )}

            {/* POWER TAB 5: RAW CUSTOM CSS & LIVE JSON EDITOR */}
            {powerTab === "code" && (
              <div className="grid-2" style={{ gap: 12 }}>
                <div style={{ padding: 12, borderRadius: 12, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)", display: "grid", gap: 8 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span className="setting-label">Custom CSS Overrides</span>
                    <button
                      type="button"
                      className="seg-btn"
                      style={{ padding: "2px 8px", fontSize: 10 }}
                      onClick={() => setDraft((d) => ({ ...d, custom_css: "" }))}
                    >
                      Clear CSS
                    </button>
                  </div>
                  <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                    {CSS_SNIPPETS.map((s) => (
                      <button
                        key={s.label}
                        type="button"
                        className="seg-btn"
                        style={{ padding: "2px 7px", fontSize: 10 }}
                        onClick={() => setDraft((d) => ({ ...d, custom_css: `${d.custom_css ?? ""}${s.css}` }))}
                      >
                        + {s.label}
                      </button>
                    ))}
                  </div>
                  <textarea
                    className="text-input"
                    rows={10}
                    style={{ width: "100%", fontFamily: "monospace", fontSize: 11.5, resize: "vertical" }}
                    placeholder="/* Write any CSS override — applied live when this theme is active */"
                    value={draft.custom_css ?? ""}
                    onChange={(e) => setDraft((d) => ({ ...d, custom_css: e.target.value }))}
                  />
                </div>

                <div style={{ padding: 12, borderRadius: 12, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)", display: "grid", gap: 8 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                    <span className="setting-label">Raw Theme JSON</span>
                    <div style={{ display: "flex", gap: 5 }}>
                      <button
                        type="button"
                        className="seg-btn"
                        style={{ padding: "2px 8px", fontSize: 10 }}
                        onClick={() => {
                          void navigator.clipboard?.writeText(jsonDraft);
                          setStatusMsg("Copied theme JSON to clipboard.");
                        }}
                      >
                        <Copy size={10} style={{ verticalAlign: "middle", marginRight: 3 }} /> Copy
                      </button>
                      <button
                        type="button"
                        className="seg-btn active"
                        style={{ padding: "2px 8px", fontSize: 10 }}
                        onClick={() => {
                          try {
                            const parsed = JSON.parse(jsonDraft) as Partial<CustomTheme>;
                            setDraft((d) => ({ ...d, ...parsed, id: d.id }));
                            setStatusMsg("Applied JSON tokens to draft.");
                          } catch (err) {
                            setStatusMsg(`Invalid JSON: ${String(err)}`);
                          }
                        }}
                      >
                        Apply JSON
                      </button>
                    </div>
                  </div>
                  <textarea
                    className="text-input"
                    rows={11}
                    style={{ width: "100%", fontFamily: "monospace", fontSize: 11, resize: "vertical" }}
                    value={jsonDraft}
                    onChange={(e) => setJsonDraft(e.target.value)}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {statusMsg && (
          <div style={{ fontSize: 11.5, color: "var(--accent)", marginTop: 12, fontWeight: 600 }}>
            {statusMsg}
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--border-subtle)" }}>
          <button type="button" className="seg-btn" disabled={saving || videoBusy} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="seg-btn active" disabled={saving || videoBusy} onClick={() => void handleSave()}>
            {saving ? "Saving…" : isEditing ? "Save Changes" : "Create & Apply Theme"}
          </button>
        </div>
      </div>
    </div>
  );
}
