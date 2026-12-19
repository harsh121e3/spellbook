import { useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Volume2, VolumeX, X } from "lucide-react";
import { api, isTauri } from "../api";
import type { ThemeId } from "../types";

interface StartupPortalIntroProps {
  theme: ThemeId;
  soundEnabled: boolean;
  onDone: () => void;
}

/**
 * Optional Startup Video Player.
 * - Out of the box, Spellbook ships ZERO intro videos so the app opens immediately.
 * - If the user explicitly attaches a local video or YouTube snippet to a theme and
 *   enables Startup Video, this lightweight player streams that clip cleanly and fades out.
 */
export function StartupPortalIntro({ theme, soundEnabled, onDone }: StartupPortalIntroProps) {
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [muted, setMuted] = useState(!soundEnabled);
  const [fading, setFading] = useState(false);
  const [progress, setProgress] = useState(0);
  const doneRef = useRef(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    setFading(true);
    window.setTimeout(() => onDone(), 240);
  };

  const stopImmediately = () => {
    if (doneRef.current) return;
    doneRef.current = true;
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
        if (!bytes || bytes.byteLength < 16_000) {
          // No custom video attached for this theme — exit immediately with zero flash!
          onDone();
          return;
        }
        if (!(await checkWindowVisible())) {
          if (active) onDone();
          return;
        }
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(new Uint8Array(bytes));
        blobUrl = URL.createObjectURL(new Blob([copy], { type: "video/mp4" }));
        setVideoUrl(blobUrl);
      } catch {
        if (active) onDone();
      }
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
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      unsubStop();
      window.clearTimeout(safety);
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme]);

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

        <div
          style={{
            position: "absolute",
            top: 12,
            right: 12,
            display: "flex",
            gap: 8,
          }}
        >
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

        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: 3,
            background: "rgba(255,255,255,0.14)",
          }}
        >
          <div
            style={{
              height: "100%",
              width: `${progress}%`,
              background: "var(--accent)",
              transition: "width 0.1s linear",
            }}
          />
        </div>
      </div>
    </div>
  );
}
