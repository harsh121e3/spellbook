import { useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Volume2, VolumeX, X } from "lucide-react";
import { api, isTauri } from "../api";
import { isSpecialTheme, loadVampireFont, vampireFontStack, type SpecialThemeId } from "../themes";
import type { ThemeId } from "../types";
import { AlabasterWyrmCrest } from "./AlabasterWyrmCrest";
import { ArcaneSorceressMage } from "./ArcaneSorceressMage";
import { AbyssalDeepCrest, CrimsonNocturneCrest, NeonRoninCrest } from "./MythicCrests";

interface StartupPortalIntroProps {
  theme: ThemeId;
  soundEnabled: boolean;
  onDone: () => void;
}

/**
 * Bespoke Web Audio API soundscapes for each of the 5 Exclusive Special Themes.
 * Zero external MP3 bloat; respects Startup Sound toggle and closes cleanly on skip/hide.
 */
function playSpecialThemeSound(themeId: SpecialThemeId): (() => void) | null {
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    const ctx = new Ctx();
    const now = ctx.currentTime;

    if (themeId === "alabaster-wyrm") {
      // 1. Deep mythic dragon wing-drop sub (64 Hz -> 41 Hz)
      const subOsc = ctx.createOscillator();
      const subGain = ctx.createGain();
      subOsc.type = "triangle";
      subOsc.frequency.setValueAtTime(64, now);
      subOsc.frequency.exponentialRampToValueAtTime(41, now + 1.25);
      subGain.gain.setValueAtTime(0.001, now);
      subGain.gain.linearRampToValueAtTime(0.16, now + 0.18);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.45);
      subOsc.connect(subGain).connect(ctx.destination);
      subOsc.start(now);
      subOsc.stop(now + 1.5);

      // 2. Crystalline frost harmonic chime triad (D5, A5, E6, F#6)
      [587.33, 880.0, 1318.5, 1479.98].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t0 = now + 0.14 + idx * 0.11;
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(0.055 - idx * 0.008, t0 + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.25);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 1.3);
      });
    } else if (themeId === "arcane") {
      // 1. Warm enchanted arcane pad (A3 + E4)
      [220, 329.63].forEach((freq) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.045, now + 0.35);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.8);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 1.85);
      });

      // 2. Shimmering enchanted harp arpeggio (A4, C#5, E5, G#5, B5, E6)
      [440, 554.37, 659.25, 830.61, 987.77, 1318.5].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t0 = now + 0.08 + idx * 0.095;
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(0.052 - idx * 0.005, t0 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.15);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 1.2);
      });
    } else if (themeId === "crimson-nocturne") {
      // 1. Gothic cathedral pipe-organ D-minor chord (D2, A2, F3, A3) through warm lowpass
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(920, now);
      filter.frequency.exponentialRampToValueAtTime(340, now + 1.9);
      filter.connect(ctx.destination);

      [73.42, 110.0, 174.61, 220.0].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(idx === 0 ? 0.065 : 0.032, now + 0.25);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.9);
        osc.connect(gain).connect(filter);
        osc.start(now);
        osc.stop(now + 1.95);
      });

      // 2. Dramatic double lub-dub Vampire Heartbeat bass thump
      [0.12, 0.36, 1.04, 1.28].forEach((offset, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t0 = now + offset;
        const isFirst = idx % 2 === 0;
        osc.type = "sine";
        osc.frequency.setValueAtTime(isFirst ? 72 : 58, t0);
        osc.frequency.exponentialRampToValueAtTime(32, t0 + 0.16);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(isFirst ? 0.2 : 0.14, t0 + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.22);
      });
    } else if (themeId === "abyssal-deep") {
      // 1. Deep ocean pressure sub swell (52 Hz -> 46 Hz)
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = "sine";
      sub.frequency.setValueAtTime(52, now);
      sub.frequency.linearRampToValueAtTime(46, now + 1.8);
      subGain.gain.setValueAtTime(0.0001, now);
      subGain.gain.linearRampToValueAtTime(0.14, now + 0.45);
      subGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.95);
      sub.connect(subGain).connect(ctx.destination);
      sub.start(now);
      sub.stop(now + 2.0);

      // 2. Bioluminescent hydro sonar ping + underwater echo (B4, F#5, B5)
      [
        { freq: 493.88, t: 0.15, amp: 0.06 },
        { freq: 739.99, t: 0.42, amp: 0.048 },
        { freq: 987.77, t: 0.68, amp: 0.036 },
        { freq: 987.77, t: 1.08, amp: 0.018 }, // sonar echo
      ].forEach(({ freq, t, amp }) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t0 = now + t;
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(amp, t0 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.15);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 1.2);
      });
    } else if (themeId === "neon-ronin") {
      // 1. Cyber-Tokyo detuned synthwave power fifth (E2 + B2 + E3) with filter sweep
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.Q.setValueAtTime(4.5, now);
      filter.frequency.setValueAtTime(220, now);
      filter.frequency.exponentialRampToValueAtTime(2600, now + 0.65);
      filter.frequency.exponentialRampToValueAtTime(420, now + 1.8);
      filter.connect(ctx.destination);

      [82.41, 123.47, 164.81].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(freq, now);
        osc.detune.setValueAtTime(idx === 1 ? 7 : -5, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.042, now + 0.14);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.75);
        osc.connect(gain).connect(filter);
        osc.start(now);
        osc.stop(now + 1.8);
      });

      // 2. Crisp metallic plasma katana unsheathe "shing" (filtered noise sweep + E6 ring)
      const bufSize = Math.floor(ctx.sampleRate * 0.55);
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.Q.setValueAtTime(6.0, now + 0.12);
      bp.frequency.setValueAtTime(1600, now + 0.12);
      bp.frequency.exponentialRampToValueAtTime(6400, now + 0.42);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, now + 0.12);
      nGain.gain.linearRampToValueAtTime(0.085, now + 0.22);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);
      noise.connect(bp).connect(nGain).connect(ctx.destination);
      noise.start(now + 0.12);
      noise.stop(now + 0.62);

      const bladeRing = ctx.createOscillator();
      const bGain = ctx.createGain();
      bladeRing.type = "sine";
      bladeRing.frequency.setValueAtTime(1318.5, now + 0.28);
      bGain.gain.setValueAtTime(0.0001, now + 0.28);
      bGain.gain.linearRampToValueAtTime(0.04, now + 0.31);
      bGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.35);
      bladeRing.connect(bGain).connect(ctx.destination);
      bladeRing.start(now + 0.28);
      bladeRing.stop(now + 1.4);
    }

    return () => {
      void ctx.close().catch(() => {});
    };
  } catch {
    return null;
  }
}

interface SpecialIntroStyle {
  title: string;
  subtitle: string;
  bg: string;
  titleColor: string;
  titleShadow: string;
  subColor: string;
  fontFamily: string;
  shimmerBg: string;
  ringBorder: string;
}

function getSpecialIntroStyle(themeId: SpecialThemeId): SpecialIntroStyle {
  switch (themeId) {
    case "alabaster-wyrm":
      return {
        title: "ALABASTER WYRM",
        subtitle: "FROST SOVEREIGN · WHITE DRAGON EXCLUSIVE",
        bg: "radial-gradient(circle at 50% 42%, #152333 0%, #0A1018 72%, #05080D 100%)",
        titleColor: "#E8F4FF",
        titleShadow: "0 0 26px rgba(122, 215, 240, 0.78), 0 2px 10px rgba(0, 0, 0, 0.85)",
        subColor: "#D4AF37",
        fontFamily: "'Cinzel Decorative', 'Cinzel', Georgia, serif",
        shimmerBg:
          "linear-gradient(118deg, transparent 34%, rgba(232,244,255,0.16) 47%, rgba(122,215,240,0.32) 51%, rgba(212,175,55,0.16) 55%, transparent 68%)",
        ringBorder: "rgba(232, 244, 255, 0.32)",
      };
    case "arcane":
      return {
        title: "ARCANE SANCTUM",
        subtitle: "LIVING ENCHANTRESS · SPELLCRAFT EXCLUSIVE",
        bg: "radial-gradient(circle at 50% 42%, #241342 0%, #10091E 70%, #07040E 100%)",
        titleColor: "#F5EBFF",
        titleShadow: "0 0 28px rgba(200, 164, 255, 0.78), 0 0 14px rgba(52, 211, 153, 0.45)",
        subColor: "#34D399",
        fontFamily: "'Cinzel', Georgia, serif",
        shimmerBg:
          "linear-gradient(118deg, transparent 34%, rgba(52,211,153,0.18) 46%, rgba(200,164,255,0.34) 52%, rgba(250,204,21,0.16) 57%, transparent 68%)",
        ringBorder: "rgba(200, 164, 255, 0.36)",
      };
    case "crimson-nocturne": {
      const vf = loadVampireFont();
      return {
        title: "CRIMSON NOCTURNE",
        subtitle: "BLOOD SOVEREIGN · NOCTURNAL COURT",
        bg: "radial-gradient(circle at 50% 40%, #340816 0%, #140309 68%, #060103 100%)",
        titleColor: "#FF3B5C",
        titleShadow: "0 0 28px rgba(244, 63, 94, 0.85), 0 4px 12px rgba(70, 4, 18, 0.95)",
        subColor: "#EAB308",
        fontFamily: vampireFontStack(vf),
        shimmerBg:
          "linear-gradient(118deg, transparent 34%, rgba(244,63,94,0.22) 47%, rgba(190,18,60,0.34) 52%, rgba(234,179,8,0.16) 56%, transparent 68%)",
        ringBorder: "rgba(244, 63, 94, 0.4)",
      };
    }
    case "abyssal-deep":
      return {
        title: "ABYSSAL DEEP",
        subtitle: "LEVIATHAN TRENCH · BIOLUMINESCENT EXCLUSIVE",
        bg: "radial-gradient(circle at 50% 38%, #0A3452 0%, #041524 70%, #010810 100%)",
        titleColor: "#E6FAFF",
        titleShadow: "0 0 28px rgba(56, 232, 255, 0.82), 0 0 12px rgba(45, 212, 191, 0.5)",
        subColor: "#2DD4BF",
        fontFamily: "'Syne', 'Google Sans', sans-serif",
        shimmerBg:
          "linear-gradient(118deg, transparent 34%, rgba(56,232,255,0.20) 47%, rgba(45,212,191,0.32) 52%, rgba(56,232,255,0.14) 57%, transparent 68%)",
        ringBorder: "rgba(56, 232, 255, 0.36)",
      };
    case "neon-ronin":
      return {
        title: "NEON RONIN",
        subtitle: "CYBER PROTOCOL · PLASMA BLADE EXCLUSIVE",
        bg: "radial-gradient(circle at 36% 36%, #131F44 0%, #080A18 68%, #04050C 100%)",
        titleColor: "#E8FBFF",
        titleShadow: "0 0 26px rgba(0, 240, 255, 0.84), 0 0 14px rgba(255, 42, 133, 0.58)",
        subColor: "#FF2A85",
        fontFamily: "'Orbitron', 'Bahnschrift', sans-serif",
        shimmerBg:
          "linear-gradient(118deg, transparent 34%, rgba(0,240,255,0.22) 47%, rgba(255,42,133,0.34) 52%, rgba(0,240,255,0.16) 57%, transparent 68%)",
        ringBorder: "rgba(0, 240, 255, 0.4)",
      };
  }
}

/**
 * Startup Intro Player:
 * - Regular built-in themes ship ZERO intro videos so Spellbook opens instantly unless the user attaches a clip.
 * - ALL 5 Exclusive Special Themes ("alabaster-wyrm", "arcane", "crimson-nocturne", "abyssal-deep", "neon-ronin")
 *   play their own bespoke ~2.2s procedural animated crest reveal + custom Web Audio soundscape (respecting
 *   the Startup Sound toggle and strict window visibility checks), unless overridden by a user-attached video.
 */
export function StartupPortalIntro({ theme, soundEnabled, onDone }: StartupPortalIntroProps) {
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [specialDropTheme, setSpecialDropTheme] = useState<SpecialThemeId | null>(null);
  const [muted, setMuted] = useState(!soundEnabled);
  const [fading, setFading] = useState(false);
  const [progress, setProgress] = useState(0);
  const doneRef = useRef(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioCleanupRef = useRef<(() => void) | null>(null);

  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    setFading(true);
    audioCleanupRef.current?.();
    audioCleanupRef.current = null;
    window.setTimeout(() => onDone(), 280);
  };

  const stopImmediately = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    audioCleanupRef.current?.();
    audioCleanupRef.current = null;
    const v = videoRef.current;
    if (v) {
      try {
        v.muted = true;
        v.pause();
        v.removeAttribute("src");
        v.load();
      } catch {
        // ignore teardown errors
      }
    }
    onDone();
  };

  useEffect(() => {
    let active = true;
    let blobUrl: string | null = null;
    let dropTimer: number | null = null;
    doneRef.current = false;

    const checkWindowVisible = async (): Promise<boolean> => {
      if (document.visibilityState !== "visible") return false;
      if (isTauri()) {
        try {
          const win = getCurrentWindow();
          const [vis, min] = await Promise.all([win.isVisible(), win.isMinimized()]);
          return vis && !min;
        } catch {
          return false;
        }
      }
      return true;
    };

    void (async () => {
      if (!(await checkWindowVisible())) {
        if (active) onDone();
        return;
      }
      try {
        const bytes = await api.getStartupVideo(theme);
        if (!active) return;
        if (bytes && bytes.byteLength >= 16_000) {
          if (!(await checkWindowVisible())) {
            if (active) onDone();
            return;
          }
          const copy = new Uint8Array(bytes.byteLength);
          copy.set(new Uint8Array(bytes));
          blobUrl = URL.createObjectURL(new Blob([copy], { type: "video/mp4" }));
          setVideoUrl(blobUrl);
          return;
        }
      } catch {
        // fall through to exclusive theme procedural intro
      }

      // Bespoke Exclusive Special Theme startup animation & procedural soundscape
      if (active && isSpecialTheme(theme)) {
        setSpecialDropTheme(theme);
        if (soundEnabled) {
          audioCleanupRef.current = playSpecialThemeSound(theme);
        }
        dropTimer = window.setTimeout(() => {
          if (active) finish();
        }, 2250);
        return;
      }

      if (active) onDone();
    })();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === " " || e.key === "Enter") {
        finish();
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible") {
        stopImmediately();
      }
    };
    const unsubStop = api.subscribeStopAnimation(() => {
      stopImmediately();
    });
    window.addEventListener("keydown", onKey);
    document.addEventListener("visibilitychange", onVisibilityChange);
    const safety = window.setTimeout(() => finish(), 24_000);

    return () => {
      active = false;
      audioCleanupRef.current?.();
      audioCleanupRef.current = null;
      if (dropTimer) window.clearTimeout(dropTimer);
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      unsubStop();
      window.clearTimeout(safety);
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme]);

  if (specialDropTheme) {
    const spec = getSpecialIntroStyle(specialDropTheme);
    const isBloodFont = specialDropTheme === "crimson-nocturne" && loadVampireFont() === "blood";
    return (
      <div
        className={`wyrm-intro-overlay special-intro-${specialDropTheme} ${fading ? "fading" : ""}`}
        onClick={finish}
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 9999,
          background: spec.bg,
          display: "grid",
          placeItems: "center",
          opacity: fading ? 0 : 1,
          transition: "opacity 0.28s ease",
          overflow: "hidden",
          cursor: "pointer",
        }}
      >
        {/* Sweeping Theme-Exclusive Atmospheric Light Veil */}
        <div className="wyrm-intro-shimmer" style={{ background: spec.shimmerBg }} />

        <div className="wyrm-intro-stage">
          <div className="wyrm-intro-crest-assemble">
            {specialDropTheme === "alabaster-wyrm" && (
              <AlabasterWyrmCrest mode="turbo" loadPct={86} fanRpm={4200} size={276} />
            )}
            {specialDropTheme === "arcane" && (
              <ArcaneSorceressMage mood="overdrive" loadPct={82} fanRpm={3800} size={272} interactive={false} />
            )}
            {specialDropTheme === "crimson-nocturne" && (
              <CrimsonNocturneCrest mode="turbo" loadPct={88} fanRpm={4000} size={274} />
            )}
            {specialDropTheme === "abyssal-deep" && (
              <AbyssalDeepCrest mode="turbo" loadPct={84} fanRpm={3900} size={272} />
            )}
            {specialDropTheme === "neon-ronin" && (
              <NeonRoninCrest mode="turbo" loadPct={90} fanRpm={4400} size={270} />
            )}
          </div>
          <div
            className="wyrm-intro-title"
            style={{
              fontFamily: spec.fontFamily,
              color: spec.titleColor,
              textShadow: spec.titleShadow,
              fontSize: isBloodFont ? 24 : 28,
              letterSpacing: isBloodFont ? "0.08em" : "0.24em",
            }}
          >
            {spec.title}
          </div>
          <div className="wyrm-intro-sub" style={{ color: spec.subColor }}>
            {spec.subtitle}
          </div>
        </div>

        <button
          type="button"
          className="seg-btn"
          style={{
            position: "absolute",
            top: 18,
            right: 20,
            background: "rgba(10, 12, 20, 0.72)",
            borderColor: spec.ringBorder,
            padding: "5px 12px",
            fontSize: 11.5,
          }}
          onClick={(e) => {
            e.stopPropagation();
            finish();
          }}
        >
          <X size={12} style={{ verticalAlign: "middle", marginRight: 4 }} /> Skip
        </button>
      </div>
    );
  }

  if (!videoUrl) return null;

  return (
    <div
      className={`startup-intro-overlay ${fading ? "fading" : ""}`}
      onClick={finish}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        background: "rgba(6, 8, 14, 0.94)",
        backdropFilter: "blur(14px)",
        display: "grid",
        placeItems: "center",
        opacity: fading ? 0 : 1,
        transition: "opacity 0.24s ease",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          position: "relative",
          width: "min(860px, 90vw)",
          aspectRatio: "16 / 9",
          borderRadius: 16,
          overflow: "hidden",
          border: "1px solid var(--border-strong)",
          boxShadow: "var(--accent-glow), 0 24px 64px rgba(0, 0, 0, 0.72)",
          background: "#000",
        }}
      >
        <video
          ref={videoRef}
          src={videoUrl}
          autoPlay
          playsInline
          muted={muted}
          onTimeUpdate={(e) => {
            const v = e.currentTarget;
            if (v.duration > 0) {
              setProgress(Math.min(100, (v.currentTime / v.duration) * 100));
            }
          }}
          onEnded={finish}
          onError={finish}
          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
        />

        <div style={{ position: "absolute", top: 12, right: 12, display: "flex", gap: 8 }}>
          <button
            type="button"
            className="seg-btn"
            style={{ background: "rgba(10,12,18,0.72)", backdropFilter: "blur(8px)", padding: "5px 10px" }}
            onClick={() => {
              const next = !muted;
              setMuted(next);
              if (videoRef.current) videoRef.current.muted = next;
            }}
            title={muted ? "Unmute" : "Mute"}
          >
            {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
          </button>
          <button
            type="button"
            className="seg-btn"
            style={{ background: "rgba(10,12,18,0.72)", backdropFilter: "blur(8px)", padding: "5px 12px" }}
            onClick={finish}
          >
            <X size={13} style={{ verticalAlign: "middle", marginRight: 4 }} /> Skip
          </button>
        </div>

        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 3, background: "rgba(255,255,255,0.14)" }}>
          <div style={{ height: "100%", width: `${progress}%`, background: "var(--accent)", transition: "width 0.1s linear" }} />
        </div>
      </div>
    </div>
  );
}
