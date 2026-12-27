import type { CustomTheme, ThemeId } from "../types";
import { resolveThemeIsLight, type SurfaceAppearance } from "../themes";

interface ThemeBackdropProps {
  theme: ThemeId;
  customTheme?: CustomTheme;
  wallpaperUrl?: string | null;
  surfaceAppearance?: SurfaceAppearance;
}

function patternStyleFor(customTheme?: CustomTheme): React.CSSProperties | null {
  if (!customTheme || !customTheme.bg_pattern || customTheme.bg_pattern === "none") return null;
  const op = Math.max(0.02, Math.min(0.4, (customTheme.pattern_opacity ?? 10) / 100));
  const c = customTheme.accent || "#6EA8FF";
  switch (customTheme.bg_pattern) {
    case "grid":
      return {
        opacity: op,
        backgroundImage: `linear-gradient(${c} 1px, transparent 1px), linear-gradient(90deg, ${c} 1px, transparent 1px)`,
        backgroundSize: "28px 28px",
      };
    case "dots":
      return {
        opacity: op,
        backgroundImage: `radial-gradient(${c} 1.25px, transparent 1.25px)`,
        backgroundSize: "20px 20px",
      };
    case "scanlines":
      return {
        opacity: op,
        backgroundImage: `repeating-linear-gradient(0deg, transparent, transparent 3px, ${c} 3px, ${c} 4px)`,
      };
    case "diagonal":
      return {
        opacity: op,
        backgroundImage: `repeating-linear-gradient(135deg, transparent, transparent 14px, ${c} 14px, ${c} 15px)`,
      };
    case "hexgrid":
      return {
        opacity: op,
        backgroundImage: `radial-gradient(circle at 0% 50%, transparent 9px, ${c} 10px, transparent 11px), radial-gradient(circle at 100% 50%, transparent 9px, ${c} 10px, transparent 11px)`,
        backgroundSize: "28px 48px",
      };
    default:
      return null;
  }
}

export function ThemeBackdrop({ theme, customTheme, wallpaperUrl, surfaceAppearance }: ThemeBackdropProps) {
  const showCustomWallpaper = Boolean(customTheme && wallpaperUrl);
  const opacity = customTheme ? Math.max(0, Math.min(0.65, customTheme.wallpaper_opacity / 100)) : 0;
  const blurPx = customTheme ? Math.max(0, Math.min(24, customTheme.wallpaper_blur)) : 0;
  const patStyle = patternStyleFor(customTheme);
  const isLightMode = resolveThemeIsLight(theme, surfaceAppearance, customTheme ? [customTheme] : undefined);

  return (
    <div
      className="theme-backdrop"
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        width: "100vw",
        height: "100vh",
        pointerEvents: "none",
        zIndex: 0,
        overflow: "hidden",
      }}
    >
      {/* Zero-GPU-bloat Ambient Dual Aurora Blooms (pure multi-stop gradients, no offscreen blur FBOs) */}
      <div
        className="aurora-orb-1"
        style={{
          position: "absolute",
          top: "-18%",
          left: "8%",
          width: "52vw",
          height: "52vw",
          borderRadius: "50%",
          background: `radial-gradient(circle, color-mix(in srgb, var(--accent) ${isLightMode ? "11%" : "16%"}, transparent) 0%, color-mix(in srgb, var(--accent) ${isLightMode ? "5%" : "7%"}, transparent) 36%, transparent 72%)`,
          pointerEvents: "none",
        }}
      />
      <div
        className="aurora-orb-2"
        style={{
          position: "absolute",
          bottom: "-22%",
          right: "4%",
          width: "50vw",
          height: "50vw",
          borderRadius: "50%",
          background: `radial-gradient(circle, color-mix(in srgb, var(--accent-2) ${isLightMode ? "9%" : "14%"}, transparent) 0%, color-mix(in srgb, var(--accent-2) ${isLightMode ? "4%" : "6%"}, transparent) 36%, transparent 72%)`,
          pointerEvents: "none",
        }}
      />

      {showCustomWallpaper && wallpaperUrl && (
        <div
          style={{
            position: "absolute",
            inset: -16,
            backgroundImage: `url(${wallpaperUrl})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
            opacity,
            filter: blurPx > 0 ? `blur(${blurPx}px) saturate(1.08)` : "saturate(1.08)",
            transition: "opacity 0.25s ease, filter 0.25s ease",
            pointerEvents: "none",
          }}
        />
      )}

      {showCustomWallpaper && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              customTheme?.mode === "light"
                ? "radial-gradient(circle at 50% 35%, rgba(255,255,255,0.22) 0%, rgba(244,246,252,0.72) 100%)"
                : "radial-gradient(circle at 50% 35%, rgba(0,0,0,0.18) 0%, rgba(6,8,14,0.78) 100%)",
            pointerEvents: "none",
          }}
        />
      )}

      {patStyle && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            pointerEvents: "none",
            ...patStyle,
          }}
        />
      )}

      {/* Refined Architectural Constellation & Astrolabe Corner Filigree */}
      <svg viewBox="0 0 1200 760" preserveAspectRatio="xMidYMid slice" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
        {theme === "alabaster-wyrm" && !customTheme && (
          <g fill="none">
            {/* Subtle glacial wing-span silhouette & antique-gold sovereign horizon arcs */}
            <path
              d="M600,340 L340,110 L75,62 L185,225 L55,295 L255,365 L130,470 L395,435 L600,385 L805,435 L1070,470 L945,365 L1145,295 L1015,225 L1125,62 L860,110 Z"
              fill="var(--accent)"
              fillOpacity="0.025"
              stroke="var(--accent-2)"
              strokeOpacity="0.14"
              strokeWidth="1.2"
            />
            {/* Sharp crystalline frost fractures in upper corners */}
            <path d="M0,145 L110,85 L185,120 L265,45 M110,85 L135,165" stroke="var(--accent)" strokeOpacity="0.16" strokeWidth="1" />
            <path d="M1200,145 L1090,85 L1015,120 L935,45 M1090,85 L1065,165" stroke="var(--accent)" strokeOpacity="0.16" strokeWidth="1" />
            {/* Antique-gold sovereign celestial rings */}
            <circle cx="600" cy="360" r="320" stroke="var(--wyrm-gold, #D4AF37)" strokeOpacity="0.11" strokeDasharray="24 14 4 14" />
            <circle cx="600" cy="360" r="440" stroke="var(--accent-2)" strokeOpacity="0.09" strokeDasharray="6 12" />
            <polygon points="600,26 606,40 600,52 594,40" fill="var(--wyrm-gold, #D4AF37)" fillOpacity="0.32" />
            <polygon points="600,734 606,720 600,708 594,720" fill="var(--accent-2)" fillOpacity="0.28" />
          </g>
        )}
        {theme === "abyssal-deep" && !customTheme && (
          <g fill="none">
            {/* Underwater sunlit caustic light rays descending from ocean surface */}
            <polygon points="180,0 320,0 480,760 260,760" fill="var(--accent)" fillOpacity={isLightMode ? "0.09" : "0.06"} />
            <polygon points="560,0 690,0 820,760 620,760" fill="var(--accent-2)" fillOpacity={isLightMode ? "0.08" : "0.05"} />
            <polygon points="880,0 1010,0 1120,760 940,760" fill="var(--accent)" fillOpacity={isLightMode ? "0.07" : "0.045"} />
            {/* Flowing abyssal ocean current contours */}
            <path d="M-40,560 Q280,480 600,560 T1240,540" stroke="var(--accent)" strokeOpacity={isLightMode ? "0.2" : "0.14"} strokeWidth="1.5" />
            <path d="M-40,620 Q320,540 640,620 T1240,600" stroke="var(--accent-2)" strokeOpacity={isLightMode ? "0.18" : "0.12"} strokeWidth="1.2" strokeDasharray="10 10" />
            <circle cx="600" cy="340" r="300" stroke="var(--accent)" strokeOpacity="0.1" strokeDasharray="18 14" />
          </g>
        )}

        {theme === "crimson-nocturne" && !customTheme && (
          <g fill="none">
            {/* Gothic Blood-Moon Halo & Cathedral Pointed Arch Silhouette */}
            <circle cx="600" cy="240" r="210" fill="var(--accent)" fillOpacity={isLightMode ? "0.06" : "0.08"} />
            <circle cx="600" cy="240" r="240" stroke="var(--accent)" strokeOpacity={isLightMode ? "0.18" : "0.22"} strokeWidth="1.2" strokeDasharray="16 10" />
            <path
              d="M340,760 L340,340 Q340,120 600,40 Q860,120 860,340 L860,760"
              stroke="var(--accent-2)"
              strokeOpacity={isLightMode ? "0.18" : "0.14"}
              strokeWidth="1.5"
            />
            <path
              d="M40,110 Q140,70 210,160 M1160,110 Q1060,70 990,160"
              stroke="var(--accent)"
              strokeOpacity="0.18"
              strokeWidth="1.3"
            />
          </g>
        )}

        {theme === "neon-ronin" && !customTheme && (
          <g fill="none">
            {/* Synthwave Cyber Horizon Grid & Diagonal Laser Vectors */}
            <path d="M0,540 H1200 M0,590 H1200 M0,655 H1200 M0,730 H1200" stroke="var(--accent)" strokeOpacity={isLightMode ? "0.14" : "0.12"} strokeWidth="1" />
            <path d="M600,480 L80,760 M600,480 L340,760 M600,480 L600,760 M600,480 L860,760 M600,480 L1120,760" stroke="var(--accent-2)" strokeOpacity={isLightMode ? "0.12" : "0.11"} strokeWidth="1" />
            <line x1="0" y1="160" x2="260" y2="0" stroke="var(--accent)" strokeOpacity="0.2" strokeWidth="1.4" />
            <line x1="1200" y1="160" x2="940" y2="0" stroke="var(--accent-2)" strokeOpacity="0.2" strokeWidth="1.4" />
          </g>
        )}

        {(theme === "arcane" || customTheme) && (
          <g fill="none" stroke="var(--accent)" strokeOpacity={isLightMode ? "0.1" : "0.14"}>
            <circle cx="1080" cy="120" r="240" strokeDasharray="8 12" />
            <circle cx="1080" cy="120" r="170" stroke="var(--accent-2)" strokeOpacity="0.12" />
            <circle cx="120" cy="650" r="220" strokeDasharray="4 10" />
            {/* Subtle corner star constellations */}
            <path d="M54,112 L118,86 L162,138 L216,108" stroke="var(--accent-2)" strokeOpacity="0.18" strokeWidth="0.9" />
            <circle cx="54" cy="112" r="2" fill="var(--accent)" fillOpacity="0.45" />
            <circle cx="118" cy="86" r="2.4" fill="var(--accent-2)" fillOpacity="0.5" />
            <circle cx="162" cy="138" r="1.8" fill="var(--accent)" fillOpacity="0.4" />
            <circle cx="216" cy="108" r="2" fill="var(--accent-2)" fillOpacity="0.45" />
            <path d="M980,630 L1042,598 L1098,644 L1146,612" stroke="var(--accent)" strokeOpacity="0.16" strokeWidth="0.9" />
            <circle cx="980" cy="630" r="1.8" fill="var(--accent)" fillOpacity="0.4" />
            <circle cx="1042" cy="598" r="2.2" fill="var(--accent-2)" fillOpacity="0.45" />
            <circle cx="1098" cy="644" r="1.8" fill="var(--accent)" fillOpacity="0.4" />
            <circle cx="1146" cy="612" r="2" fill="var(--accent-2)" fillOpacity="0.45" />
          </g>
        )}

        {(theme === "liquid-glass" || theme === "liquid-glass-light") && (
          <g>
            <defs>
              <radialGradient id="minGlassOrb1" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={theme === "liquid-glass-light" ? "#7EC0FF" : "#8FD8FF"} stopOpacity={theme === "liquid-glass-light" ? "0.42" : "0.48"} />
                <stop offset="100%" stopColor="#4A9BFF" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="minGlassOrb2" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={theme === "liquid-glass-light" ? "#C2AEFF" : "#D6B8FF"} stopOpacity={theme === "liquid-glass-light" ? "0.36" : "0.44"} />
                <stop offset="100%" stopColor="#8A6CFF" stopOpacity="0" />
              </radialGradient>
            </defs>
            <circle cx="210" cy="150" r="290" fill="url(#minGlassOrb1)" />
            <circle cx="1010" cy="600" r="320" fill="url(#minGlassOrb2)" />
          </g>
        )}
      </svg>
    </div>
  );
}
