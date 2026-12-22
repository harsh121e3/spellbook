import { useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Volume2, VolumeX, X } from "lucide-react";
import { api, isTauri } from "../api";
import type { ThemeId } from "../types";
import { AlabasterWyrmCrest } from "./AlabasterWyrmCrest";

interface StartupPortalIntroProps {
  theme: ThemeId;
  soundEnabled: boolean;
  onDone: () => void;
}

/** Synthesizes a brief crystalline frost-chime & mythic dragon wing swell via Web Audio API. */
function playWyrmFrostSound(): (() => void) | null {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    const ctx = new Ctx();
    const now = ctx.currentTime;

    // 1. Deep mythic low resonant wing-drop (55 Hz -> 42 Hz)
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

    // 2. Crystalline frost harmonic triad shimmer (D5, A5, E6, F#6)
    const notes = [587.33, 880.0, 1318.5, 1479.98];
    notes.forEach((freq, idx) => {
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

    return () => {
      void ctx.close().catch(() => {});
    };
  } catch {
    return null;
  }
}

/**
 * Startup Intro Player:
 * - For built-in minimal themes: ships ZERO intro videos so the app opens instantly unless the user attaches a clip.
 * - For the exclusive "alabaster-wyrm" theme: plays a short (~2.2s) procedural White Dragon Crest assembly
 *   with a sweeping frost-shimmer reveal (respecting the Startup Sound toggle), unless overridden by a custom video.
 */
export function StartupPortalIntro({ theme, soundEnabled, onDone }: StartupPortalIntroProps) {
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [wyrmDropActive, setWyrmDropActive] = useState(false);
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
    let wyrmTimer: number | null = null;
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
        // fall through to check exclusive procedural intro
      }

      // Exclusive Alabaster Wyrm procedural dragon crest assembly + frost-shimmer reveal
      if (active && theme === "alabaster-wyrm") {
        setWyrmDropActive(true);
        if (soundEnabled) {
          audioCleanupRef.current = playWyrmFrostSound();
        }
        wyrmTimer = window.setTimeout(() => {
          if (active) finish();
        }, 2150);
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
      if (wyrmTimer) window.clearTimeout(wyrmTimer);
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      unsubStop();
      window.clearTimeout(safety);
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme]);

  if (wyrmDropActive) {
    return (
      <div
        className={`wyrm-intro-overlay ${fading ? "fading" : ""}`}
        onClick={finish}
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 9999,
          background: "radial-gradient(circle at 50% 42%, #152333 0%, #0A1018 72%, #05080D 100%)",
          display: "grid",
          placeItems: "center",
          opacity: fading ? 0 : 1,
          transition: "opacity 0.28s ease",
          overflow: "hidden",
          cursor: "pointer",
        }}
      >
        {/* Sweeping Crystalline Frost Veil */}
        <div className="wyrm-intro-shimmer" />

        <div className="wyrm-intro-stage">
          <div className="wyrm-intro-crest-assemble">
            <AlabasterWyrmCrest mode="turbo" loadPct={86} fanRpm={4200} size={270} />
          </div>
          <div className="wyrm-intro-title">ALABASTER WYRM</div>
          <div className="wyrm-intro-sub">FROST SOVEREIGN · SPELLBOOK EXCLUSIVE</div>
        </div>

        <button
          type="button"
          className="seg-btn"
          style={{
            position: "absolute",
            top: 18,
            right: 20,
            background: "rgba(10, 16, 24, 0.72)",
            borderColor: "rgba(232, 244, 255, 0.28)",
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
