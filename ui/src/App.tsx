import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  AlertTriangle,
  BatteryCharging,
  Bell,
  CheckCircle2,
  Cpu,
  Download,
  Film,
  Flame,
  FolderOpen,
  Gamepad2,
  Globe,
  HardDrive,
  Home,
  Keyboard,
  LayoutGrid,
  Layers,
  Mic,
  MicOff,
  Minus,
  Monitor,
  Palette,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  Settings,
  ShieldCheck,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Upload,
  Usb,
  Volume2,
  X,
  Zap,
} from "lucide-react";
import { api, isTauri } from "./api";
import { BatteryCareView, type PowerSample } from "./components/BatteryCareView";
import { ControllerTester } from "./components/ControllerTester";
import { CustomThemeStudioModal } from "./components/CustomThemeStudioModal";
import { FanCurveEditor } from "./components/FanCurveEditor";
import { GrimoireGauge } from "./components/GrimoireGauge";
import { BentoCockpitHome, ZenShowcaseHome, type HomeLayoutSharedProps } from "./components/HomeLayouts";
import { HomeVitalsDeck } from "./components/HomeVitalsDeck";
import { KeyboardPreview } from "./components/KeyboardPreview";
import { PortalEmblem } from "./components/PortalEmblem";
import { StartupPortalIntro } from "./components/StartupPortalIntro";
import { TempHistoryChart } from "./components/TempHistoryChart";
import { ThemeBackdrop } from "./components/ThemeBackdrop";
import { WorldParticles } from "./components/WorldParticles";
import {
  THEMES,
  applyThemeToDocument,
  createEmptyCustomTheme,
  findCustomTheme,
  loadSavedAppearance,
  resolveSystemPrefersLight,
  saveAppearance,
  type SurfaceAppearance,
} from "./themes";
import { formatPerfLabel, getThemeLore } from "./themeLore";
import type {
  AppAutomationRule,
  AppUpdateInfo,
  AsusServicesStatus,
  AsusUpdatesReport,
  AuraMode,
  AuraSpeed,
  CommunityThemeEntry,
  CpuBoostMode,
  CustomTheme,
  FanCurve,
  GameArtBundle,
  GpuLockingApp,
  GpuMode,
  HardwareCapabilities,
  HomeLayout,
  HotkeyBindings,
  InstalledGame,
  PerformanceMode,
  PowerProfileConfig,
  PrerequisitesStatus,
  ScreenCorner,
  SpellbookConfig,
  TelemetrySnapshot,
  VisualMode,
} from "./types";

type Page = "home" | "games" | "performance" | "display" | "battery" | "devices" | "lighting" | "updates" | "settings";

const NAV_ITEMS: { id: Page; label: string; icon: typeof Home }[] = [
  { id: "home", label: "Home", icon: Home },
  { id: "games", label: "Games", icon: Gamepad2 },
  { id: "performance", label: "Performance", icon: Flame },
  { id: "display", label: "Display", icon: Monitor },
  { id: "battery", label: "Battery", icon: BatteryCharging },
  { id: "devices", label: "Devices", icon: Usb },
  { id: "lighting", label: "Lighting", icon: Palette },
  { id: "updates", label: "Updates", icon: Download },
  { id: "settings", label: "Settings", icon: Settings },
];

const LIGHT_MODES: { id: AuraMode; label: string; desc: string }[] = [
  { id: "static", label: "Static", desc: "Solid primary colour" },
  { id: "breathe", label: "Breathe", desc: "Smooth pulsing glow" },
  { id: "colorcycle", label: "Color Cycle", desc: "Spectrum transition" },
  { id: "strobe", label: "Strobe", desc: "Crisp rhythmic flash" },
  { id: "keypressripple", label: "Keypress Ripple", desc: "Primary base + Secondary flash on typing" },
  { id: "dualwave", label: "Dual Wave", desc: "Smooth blend between Primary & Secondary" },
  { id: "tempgradient", label: "Temp Gradient", desc: "Cool-to-warm live CPU/GPU thermal shift" },
  { id: "ambientsync", label: "Screen Sync", desc: "Changes keyboard colour live to match what is showing on screen" },
  { id: "audiopulse", label: "Audio Pulse", desc: "Pulses dynamically with live system audio" },
  { id: "heatmap", label: "CPU Heatmap", desc: "Automatic thermal colour mapping" },
  { id: "gpumode", label: "GPU Mode", desc: "Reflects Eco / Standard / Optimized / Ultimate" },
  { id: "battery", label: "Battery", desc: "Live charge-level colour gradient" },
];

const CPU_BOOST_OPTIONS: { id: CpuBoostMode; label: string }[] = [
  { id: "disabled", label: "Disabled (Coolest)" },
  { id: "efficient_enabled", label: "Efficient Enabled" },
  { id: "efficient_aggressive", label: "Efficient Aggressive" },
  { id: "enabled", label: "Enabled" },
  { id: "aggressive", label: "Aggressive (Max)" },
];

function formatHotkeyFromKeyEvent(e: React.KeyboardEvent): string | null {
  const key = e.key;
  if (key === "Control" || key === "Alt" || key === "Shift" || key === "Meta") {
    return null;
  }
  const mods: string[] = [];
  if (e.ctrlKey) mods.push("Ctrl");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");
  if (e.metaKey) mods.push("Win");
  if (mods.length === 0) return null;

  let mainKey = "";
  if (/^F([1-9]|1[0-2])$/i.test(key)) {
    mainKey = key.toUpperCase();
  } else if (/^[a-zA-Z0-9]$/.test(key)) {
    mainKey = key.toUpperCase();
  } else if (/^Key([A-Z])$/.test(e.code)) {
    mainKey = e.code.slice(3);
  } else if (/^Digit([0-9])$/.test(e.code)) {
    mainKey = e.code.slice(5);
  } else {
    return null;
  }
  return [...mods, mainKey].join("+");
}

const BRIGHTNESS_LABELS = ["Off", "Low", "Mid", "Max"];

const VISUAL_MODES: { id: VisualMode; label: string }[] = [
  { id: "default", label: "Default" },
  { id: "racing", label: "Racing" },
  { id: "scenery", label: "Scenery" },
  { id: "rts", label: "RTS/RPG" },
  { id: "fps", label: "FPS" },
  { id: "cinema", label: "Cinema" },
  { id: "vivid", label: "Vivid" },
  { id: "eyecare", label: "Eyecare" },
  { id: "disabled", label: "Disabled" },
];

const COLOR_TEMP_PRESETS: { value: number; label: string }[] = [
  { value: 0, label: "Warmest" },
  { value: 15, label: "Warmer" },
  { value: 30, label: "Warm" },
  { value: 50, label: "Neutral" },
  { value: 70, label: "Cold" },
  { value: 85, label: "Colder" },
  { value: 100, label: "Coldest" },
];

function colorTempLabel(temp: number): string {
  if (temp <= 7) return "Warmest";
  if (temp <= 22) return "Warmer";
  if (temp <= 40) return "Warm";
  if (temp <= 59) return "Neutral";
  if (temp <= 77) return "Cold";
  if (temp <= 92) return "Colder";
  return "Coldest";
}

const HOTKEY_FIELDS: { key: keyof HotkeyBindings; label: string }[] = [
  { key: "toggle_window", label: "Toggle Spellbook Window" },
  { key: "cycle_performance", label: "Cycle Power Profile" },
  { key: "cycle_gpu", label: "Cycle GPU Mode" },
  { key: "toggle_refresh_rate", label: "Toggle Refresh Rate" },
  { key: "cycle_light_brightness", label: "Cycle Light Brightness" },
  { key: "toggle_hud", label: "Toggle Floating HUD Overlay" },
  { key: "toggle_battery_cap", label: "Cycle Battery Cap" },
];

function profileKey(mode: PerformanceMode): "silent_profile" | "balanced_profile" | "turbo_profile" | "custom_profile" {
  switch (mode) {
    case "silent":
      return "silent_profile";
    case "turbo":
      return "turbo_profile";
    case "custom":
      return "custom_profile";
    default:
      return "balanced_profile";
  }
}

function shortGpuLabel(name: string | null | undefined, fallback: string): string {
  if (!name) return fallback;
  const cleaned = name
    .replace(/\(R\)|\(TM\)|™|®/gi, "")
    .replace(/\bNVIDIA\s+GeForce\s+/i, "")
    .replace(/\s+Laptop\s+GPU$/i, "")
    .replace(/\s+Graphics$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return fallback;
  return cleaned.length > 18 ? `${cleaned.slice(0, 17)}…` : cleaned;
}

export function App() {
  const [page, setPage] = useState<Page>("home");
  const [config, setConfig] = useState<SpellbookConfig | null>(null);
  const [caps, setCaps] = useState<HardwareCapabilities | null>(null);
  const [tel, setTel] = useState<TelemetrySnapshot | null>(null);
  const [showIntro, setShowIntro] = useState(false);
  const [hotkeyDraft, setHotkeyDraft] = useState<HotkeyBindings | null>(null);
  const [hotkeyMsg, setHotkeyMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [newAppExe, setNewAppExe] = useState("");
  const newAppMode: PerformanceMode = "turbo";
  const newAppLight = 3;
  const initDoneRef = useRef(false);
  const winAccentRef = useRef<string | undefined>(undefined);
  const [visualErr, setVisualErr] = useState<string | null>(null);
  const [asusServices, setAsusServices] = useState<AsusServicesStatus | null>(null);
  const [servicesBusy, setServicesBusy] = useState(false);
  const [servicesMsg, setServicesMsg] = useState<string | null>(null);
  const [runningApps, setRunningApps] = useState<string[]>([]);
  const [installedGames, setInstalledGames] = useState<InstalledGame[]>([]);
  const [gameArts, setGameArts] = useState<Record<string, GameArtBundle>>({});
  const [selectedGameExe, setSelectedGameExe] = useState<string | null>(null);
  const [shufflingCovers, setShufflingCovers] = useState<Record<string, boolean>>({});
  const coverTriedRef = useRef<Set<string>>(new Set());
  const [editingGameExe, setEditingGameExe] = useState<string | null>(null);
  const [showAddGameBar, setShowAddGameBar] = useState(false);
  const [settingsTab, setSettingsTab] = useState<"themes" | "notifications" | "startup" | "system">("themes");
  const [themeEditor, setThemeEditor] = useState<{ draft: CustomTheme; isEditing: boolean } | null>(null);
  const [themeStudioMsg, setThemeStudioMsg] = useState<string | null>(null);
  const [activeWallpaperUrl, setActiveWallpaperUrl] = useState<string | null>(null);
  const [activeEmblemUrl, setActiveEmblemUrl] = useState<string | null>(null);
  const [introClipMsg, setIntroClipMsg] = useState<string | null>(null);
  const [introStudioOpen, setIntroStudioOpen] = useState(false);
  const [introTargetTheme, setIntroTargetTheme] = useState<string>("dark");
  const [introYtUrl, setIntroYtUrl] = useState("");
  const [introStartText, setIntroStartText] = useState("0:00");
  const [introEndText, setIntroEndText] = useState("0:06");
  const [introBusy, setIntroBusy] = useState(false);
  const [introInfo, setIntroInfo] = useState<{ exists: boolean; size_kb: number; has_ytdlp: boolean; has_ffmpeg: boolean } | null>(null);
  const [introPreviewTheme, setIntroPreviewTheme] = useState<SpellbookConfig["theme"] | null>(null);
  const [surfaceAppearance, setSurfaceAppearance] = useState<SurfaceAppearance>(() => loadSavedAppearance());
  const surfaceAppearanceRef = useRef<SurfaceAppearance>(surfaceAppearance);
  surfaceAppearanceRef.current = surfaceAppearance;
  const [powerHistory, setPowerHistory] = useState<PowerSample[]>([]);
  const [gameRuleMsg, setGameRuleMsg] = useState<string | null>(null);
  const [recordingHotkey, setRecordingHotkey] = useState<keyof HotkeyBindings | null>(null);
  const [startupMsg, setStartupMsg] = useState<string | null>(null);
  const [updatesReport, setUpdatesReport] = useState<AsusUpdatesReport | null>(null);
  const [updatesBusy, setUpdatesBusy] = useState(false);
  const [updatesErr, setUpdatesErr] = useState<string | null>(null);
  const [updatesFilter, setUpdatesFilter] = useState<"all" | "outdated" | "bios" | "drivers">("all");
  const [updatesSearch, setUpdatesSearch] = useState("");
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [micMuted, setMicMuted] = useState(false);
  const [gpuBusy, setGpuBusy] = useState(false);
  const [gpuStatusMsg, setGpuStatusMsg] = useState<{ text: string; tone: "ok" | "warn" } | null>(null);
  const [gpuLockingApps, setGpuLockingApps] = useState<GpuLockingApp[]>([]);
  const [gpuAppsBusy, setGpuAppsBusy] = useState(false);
  const [hudExcludeDraft, setHudExcludeDraft] = useState("");
  const [gpuConfirmModal, setGpuConfirmModal] = useState<{ targetMode: GpuMode; fromUltimate: boolean } | null>(null);
  const [rebootModal, setRebootModal] = useState<{ message: string } | null>(null);
  const [muxRebootPending, setMuxRebootPending] = useState(false);
  const [fanStatusMsg, setFanStatusMsg] = useState<string | null>(null);
  const [prereqStatus, setPrereqStatus] = useState<PrerequisitesStatus | null>(null);
  const [prereqBusy, setPrereqBusy] = useState<string | null>(null);
  const [prereqMsg, setPrereqMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [appUpdate, setAppUpdate] = useState<AppUpdateInfo | null>(null);
  const [appUpdateChecking, setAppUpdateChecking] = useState(false);
  const [appUpdateInstalling, setAppUpdateInstalling] = useState(false);
  const [appUpdateMsg, setAppUpdateMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryThemes, setGalleryThemes] = useState<CommunityThemeEntry[]>([]);
  const [galleryLoading, setGalleryLoading] = useState(false);
  const [galleryError, setGalleryError] = useState<string | null>(null);
  const [galleryQuery, setGalleryQuery] = useState("");
  const [galleryTag, setGalleryTag] = useState<string>("all");
  const [galleryInstallingId, setGalleryInstallingId] = useState<string | null>(null);
  const [homeActionMsg, setHomeActionMsg] = useState<string | null>(null);
  const [visualBusy, setVisualBusy] = useState(false);
  const homeActionTimerRef = useRef<number | null>(null);
  const brightnessTimerRef = useRef<number | null>(null);
  const configRef = useRef<SpellbookConfig | null>(null);
  configRef.current = config;

  const checkForAppUpdate = useCallback(async (silent = false) => {
    setAppUpdateChecking(true);
    if (!silent) setAppUpdateMsg(null);
    try {
      const info = await api.checkAppUpdate();
      setAppUpdate(info);
      if (!silent) {
        setAppUpdateMsg({
          ok: true,
          text: info.update_available
            ? `Spellbook v${info.latest_version} is available (currently running v${info.current_version}).`
            : `Spellbook v${info.current_version} is up to date.`,
        });
      }
    } catch (err) {
      if (!silent) {
        setAppUpdateMsg({ ok: false, text: String(err) });
      }
    } finally {
      setAppUpdateChecking(false);
    }
  }, []);

  const handleInstallAppUpdate = useCallback(async () => {
    if (!appUpdate?.download_url || !appUpdate.asset_name || appUpdateInstalling) return;
    setAppUpdateInstalling(true);
    setAppUpdateMsg({ ok: true, text: `Downloading ${appUpdate.asset_name} from GitHub Releases…` });
    try {
      const msg = await api.installAppUpdate(appUpdate.download_url, appUpdate.asset_name);
      setAppUpdateMsg({ ok: true, text: msg });
    } catch (err) {
      setAppUpdateMsg({ ok: false, text: String(err) });
      setAppUpdateInstalling(false);
    }
  }, [appUpdate, appUpdateInstalling]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void checkForAppUpdate(true);
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [checkForAppUpdate]);

  const refreshPrereqs = useCallback(async () => {
    try {
      const [status, freshCaps] = await api.getPrerequisitesStatus();
      setPrereqStatus(status);
      setCaps(freshCaps);
      setIntroInfo((prev) =>
        prev ? { ...prev, has_ytdlp: status.has_ytdlp, has_ffmpeg: status.has_ffmpeg } : prev,
      );
    } catch {
      // ignore probe errors
    }
  }, []);

  const handleInstallPrereq = useCallback(
    async (component: "asus-driver" | "pawnio" | "ytdlp" | "ffmpeg" | "media-tools") => {
      if (prereqBusy) return;
      setPrereqBusy(component);
      const label =
        component === "pawnio"
          ? "PawnIO driver"
          : component === "media-tools"
            ? "yt-dlp & FFmpeg"
            : component === "ytdlp"
              ? "yt-dlp"
              : component === "ffmpeg"
                ? "FFmpeg"
                : "ASUS Support page";
      setPrereqMsg({ ok: true, text: `Installing ${label} via official WinGet package… (may take 15–45s)` });
      try {
        const res = await api.installPrerequisite(component);
        setPrereqStatus(res.status);
        setCaps(res.capabilities);
        setIntroInfo((prev) =>
          prev
            ? { ...prev, has_ytdlp: res.status.has_ytdlp, has_ffmpeg: res.status.has_ffmpeg }
            : prev,
        );
        setPrereqMsg({ ok: res.ok, text: res.message });
      } catch (err) {
        setPrereqMsg({ ok: false, text: String(err) });
      } finally {
        setPrereqBusy(null);
      }
    },
    [prereqBusy],
  );

  useEffect(() => {
    if (page === "settings" && settingsTab === "system") {
      void refreshPrereqs();
    }
  }, [page, settingsTab, refreshPrereqs]);

  const runUpdatesCheck = useCallback(async () => {
    setUpdatesBusy(true);
    setUpdatesErr(null);
    try {
      const rep = await api.checkAsusUpdates();
      setUpdatesReport(rep);
    } catch (err) {
      setUpdatesErr(String(err));
    } finally {
      setUpdatesBusy(false);
    }
  }, []);

  const refreshDevicesExtras = useCallback(async () => {
    void api.scanInstalledGames().then((games) => setInstalledGames(games)).catch(() => {});
    void api.listRunningApps().then((apps) => setRunningApps(apps)).catch(() => {});
    void api.getAsusServices().then((svcs) => setAsusServices(svcs)).catch(() => {});
  }, []);

  useEffect(() => {
    if (page === "devices" || page === "games") {
      void refreshDevicesExtras();
    } else if (page === "updates" && !updatesReport && !updatesBusy) {
      void runUpdatesCheck();
    }
  }, [page, refreshDevicesExtras, updatesReport, updatesBusy, runUpdatesCheck]);

  useEffect(() => {
    let active = true;
    Promise.all([api.getConfig(), api.getCapabilities(), api.getTelemetry(), api.getMicMuted()]).then(
      ([c, cap, t, muted]) => {
        if (!active) return;
        winAccentRef.current = cap.windows_accent_hex;
        setConfig(c);
        setHotkeyDraft(c.hotkeys);
        setCaps(cap);
        setTel(t);
        setMicMuted(muted);
        applyThemeToDocument(
          c.theme,
          c.custom_accent_hex,
          cap.windows_accent_hex,
          surfaceAppearanceRef.current,
          c.custom_themes,
        );

        if (!initDoneRef.current) {
          initDoneRef.current = true;
          if (c.startup_animation) {
            void (async () => {
              if (!active || document.visibilityState !== "visible") return;
              if (isTauri()) {
                try {
                  const win = getCurrentWindow();
                  const [vis, min] = await Promise.all([win.isVisible(), win.isMinimized()]);
                  if (!vis || min) return;
                } catch {
                  return;
                }
              }
              if (active && document.visibilityState === "visible") {
                setShowIntro(true);
              }
            })();
          }
        }
      },
    );

    const pushPowerSample = (s: TelemetrySnapshot) => {
      const rate =
        s.battery_rate_watts != null && Math.abs(s.battery_rate_watts) >= 0.5
          ? s.battery_rate_watts
          : s.battery_watts != null && s.battery_watts >= 0.5
            ? s.power_source === "battery"
              ? -s.battery_watts
              : s.battery_watts
            : (s.cpu_watts ?? 8) * 0.85 + (s.gpu_watts ?? 0) + 5.0;
      const charging = s.power_source !== "battery" && (s.battery_is_charging || rate > 0.8);
      setPowerHistory((prev) => {
        const next = [...prev, { watts: Math.abs(rate), charging }];
        return next.length > 60 ? next.slice(next.length - 60) : next;
      });
    };

    const unsubTel = api.subscribeTelemetry((s) => {
      if (!active) return;
      setTel(s);
      pushPowerSample(s);
    });
    const unsubCfg = api.subscribeConfig((c) => {
      if (!active) return;
      setConfig(c);
      setHotkeyDraft(c.hotkeys);
      applyThemeToDocument(
        c.theme,
        c.custom_accent_hex,
        winAccentRef.current,
        surfaceAppearanceRef.current,
        c.custom_themes,
      );
    });
    const unsubDisp = api.subscribeDisplay((d) => {
      if (active) setCaps((prev) => (prev ? { ...prev, display: d } : prev));
    });
    const unsubNav = api.subscribeNavigate((target) => {
      if (!active) return;
      const valid: Page[] = ["home", "games", "performance", "display", "battery", "devices", "lighting", "updates", "settings"];
      if (valid.includes(target as Page)) setPage(target as Page);
    });
    const unsubReplay = api.subscribeReplayAnimation(() => {
      if (!active) return;
      void (async () => {
        if (isTauri()) {
          try {
            const win = getCurrentWindow();
            const [vis, min] = await Promise.all([win.isVisible(), win.isMinimized()]);
            if (!vis || min) return;
          } catch {
            return;
          }
        }
        if (active && document.visibilityState === "visible") {
          setShowIntro(true);
        }
      })();
    });
    const unsubStopIntro = api.subscribeStopAnimation(() => {
      if (active) {
        setShowIntro(false);
        setIntroPreviewTheme(null);
      }
    });

    return () => {
      active = false;
      unsubTel();
      unsubCfg();
      unsubDisp();
      unsubNav();
      unsubReplay();
      unsubStopIntro();
    };
  }, []);

  const shuffleGameCover = useCallback(async (gameName: string, exeName: string, forceShuffle: boolean) => {
    const k = exeName.toLowerCase();
    setShufflingCovers((prev) => ({ ...prev, [k]: true }));
    try {
      const bundle = await api.fetchGameArt(gameName, exeName, forceShuffle);
      if (bundle && (bundle.cover_data_url || bundle.hero_data_url || bundle.logo_data_url)) {
        setGameArts((prev) => {
          const cur = prev[k];
          return {
            ...prev,
            [k]: {
              cover_data_url: bundle.cover_data_url ?? cur?.cover_data_url ?? null,
              hero_data_url: bundle.hero_data_url ?? cur?.hero_data_url ?? null,
              logo_data_url: bundle.logo_data_url ?? cur?.logo_data_url ?? null,
            },
          };
        });
      }
    } catch {
      // keep existing fallback banner if offline
    } finally {
      setShufflingCovers((prev) => ({ ...prev, [k]: false }));
    }
  }, []);

  // Automatically fetch studio vertical posters, wide hero art & official transparent PNG logos for EVERY game
  // (caches locally as v3_*_*.img so subsequent opens are instant)
  useEffect(() => {
    if (!config || !isTauri()) return;
    const targets: { name: string; exe: string; hasAll: boolean }[] = [];
    const seen = new Set<string>();
    for (const g of installedGames) {
      const k = g.exe_name.toLowerCase();
      seen.add(k);
      const cached = gameArts[k];
      const hasAll = Boolean(
        (cached?.cover_data_url || g.cover_data_url) &&
          (cached?.hero_data_url || g.hero_data_url) &&
          (cached?.logo_data_url || g.logo_data_url),
      );
      targets.push({ name: g.name, exe: g.exe_name, hasAll });
    }
    for (const r of config.automation.app_rules) {
      const k = r.process_name.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        const cached = gameArts[k];
        const hasAll = Boolean(cached?.cover_data_url && cached?.hero_data_url && cached?.logo_data_url);
        targets.push({
          name: r.display_name || r.process_name.replace(/\.exe$/i, ""),
          exe: r.process_name,
          hasAll,
        });
      }
    }
    for (const t of targets) {
      const k = t.exe.toLowerCase();
      if (!t.hasAll && !coverTriedRef.current.has(k)) {
        coverTriedRef.current.add(k);
        void shuffleGameCover(t.name, t.exe, false);
      }
    }
  }, [config, installedGames, gameArts, shuffleGameCover]);

  const activeProfile: PowerProfileConfig | null = useMemo(() => {
    if (!config) return null;
    return config[profileKey(config.performance_mode)];
  }, [config]);

  const updateProfileField = useCallback(
    async (patch: Partial<PowerProfileConfig>) => {
      if (!config || !activeProfile) return;
      const next: PowerProfileConfig = { ...activeProfile, ...patch };
      setConfig(await api.updatePowerProfile(config.performance_mode, next));
    },
    [config, activeProfile],
  );

  const handleFanCurve = useCallback(
    async (channel: "cpu" | "gpu", curve: FanCurve) => {
      const next = await api.setFanCurve(channel, curve);
      setConfig(next);
      setFanStatusMsg(
        next[profileKey(next.performance_mode)].apply_custom_fans
          ? `✓ Updated ${channel.toUpperCase()} curve & pushed live to ASUS BIOS`
          : `Saved ${channel.toUpperCase()} curve (turn on "Apply Custom Fan Curves" to engage)`,
      );
    },
    [],
  );

  const refreshGpuLockingApps = useCallback(async () => {
    setGpuAppsBusy(true);
    try {
      const apps = await api.getGpuLockingApps();
      setGpuLockingApps(apps);
    } catch {
      // ignore NVML probe error when sleeping
    } finally {
      setGpuAppsBusy(false);
    }
  }, []);

  useEffect(() => {
    if (page === "display" && caps?.is_nvidia_gpu !== false && tel?.hw_gpu_eco !== true) {
      void refreshGpuLockingApps();
    }
  }, [page, caps?.is_nvidia_gpu, tel?.hw_gpu_eco, refreshGpuLockingApps]);

  const executeGpuModeSwitch = useCallback(async (mode: GpuMode) => {
    setGpuBusy(true);
    setGpuStatusMsg(null);
    try {
      const res = await api.setGpuMode(mode);
      setConfig(res.config);
      const isWarn =
        res.requires_reboot ||
        (mode === "eco" && res.confirmed_eco === false) ||
        res.message.toLowerCase().includes("could not");
      setGpuStatusMsg({ text: res.message, tone: isWarn ? "warn" : "ok" });
      if (res.confirmed_eco === true) {
        setGpuLockingApps([]);
      } else if (isWarn && (mode === "eco" || mode === "optimized")) {
        void refreshGpuLockingApps();
      }
      if (res.requires_reboot) {
        setMuxRebootPending(true);
        setRebootModal({ message: res.message });
      }
    } finally {
      setGpuBusy(false);
    }
  }, [refreshGpuLockingApps]);

  const requestGpuModeSwitch = useCallback(
    (mode: GpuMode) => {
      if (gpuBusy) return;
      const hwUlt = tel?.hw_gpu_mux_ultimate === true;
      // Just like Armoury Crate & g-helper: always confirm before a BIOS MUX switch that needs reboot
      if ((mode === "ultimate" && !hwUlt) || (hwUlt && mode !== "ultimate")) {
        setGpuConfirmModal({ targetMode: mode, fromUltimate: hwUlt });
        return;
      }
      void executeGpuModeSwitch(mode);
    },
    [gpuBusy, tel, executeGpuModeSwitch],
  );

  // Live OS Dark/Light watcher when appearance is set to "system"
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onSchemeChange = () => {
      const cfg = configRef.current;
      if (!cfg || surfaceAppearanceRef.current !== "system") return;
      applyThemeToDocument(cfg.theme, cfg.custom_accent_hex, winAccentRef.current, "system", cfg.custom_themes);
    };
    mq.addEventListener("change", onSchemeChange);
    return () => mq.removeEventListener("change", onSchemeChange);
  }, []);

  // Load wallpaper & custom emblem blobs whenever the active custom theme changes
  const activeCustomTheme = useMemo(
    () => (config ? findCustomTheme(config.theme, config.custom_themes) : undefined),
    [config],
  );

  useEffect(() => {
    let active = true;
    let wallObj: string | null = null;
    let embObj: string | null = null;
    if (activeCustomTheme?.wallpaper_file) {
      api.getThemeAssetUrl(activeCustomTheme.id, activeCustomTheme.wallpaper_file).then((u) => {
        if (!active) {
          if (u) URL.revokeObjectURL(u);
          return;
        }
        wallObj = u;
        setActiveWallpaperUrl(u);
      });
    } else {
      setActiveWallpaperUrl(null);
    }
    if (activeCustomTheme?.emblem_file) {
      api.getThemeAssetUrl(activeCustomTheme.id, activeCustomTheme.emblem_file).then((u) => {
        if (!active) {
          if (u) URL.revokeObjectURL(u);
          return;
        }
        embObj = u;
        setActiveEmblemUrl(u);
      });
    } else {
      setActiveEmblemUrl(null);
    }
    return () => {
      active = false;
      if (wallObj) URL.revokeObjectURL(wallObj);
      if (embObj) URL.revokeObjectURL(embObj);
    };
  }, [activeCustomTheme?.id, activeCustomTheme?.wallpaper_file, activeCustomTheme?.emblem_file]);

  const handleTheme = async (
    theme: SpellbookConfig["theme"],
    customHex?: string,
    appearanceOverride?: SurfaceAppearance,
  ) => {
    const mode = appearanceOverride ?? surfaceAppearanceRef.current;
    const next = await api.setTheme(theme, customHex);
    setConfig(next);
    applyThemeToDocument(next.theme, next.custom_accent_hex, caps?.windows_accent_hex, mode, next.custom_themes);
  };

  const applyMinimalStyle = async (
    family: "classic" | "material" | "liquid-glass",
    appearance: SurfaceAppearance = surfaceAppearance,
    customHex?: string,
  ) => {
    saveAppearance(appearance);
    setSurfaceAppearance(appearance);
    surfaceAppearanceRef.current = appearance;
    const wantsLight = appearance === "light" || (appearance === "system" && resolveSystemPrefersLight());
    const targetTheme: SpellbookConfig["theme"] =
      family === "classic"
        ? appearance === "light"
          ? "light"
          : appearance === "dark"
            ? "dark"
            : "system"
        : family === "material"
          ? "material"
          : wantsLight
            ? "liquid-glass-light"
            : "liquid-glass";
    await handleTheme(targetTheme, customHex, appearance);
  };

  const handleSurfaceAppearanceChange = async (mode: SurfaceAppearance) => {
    saveAppearance(mode);
    setSurfaceAppearance(mode);
    surfaceAppearanceRef.current = mode;
    if (!config) return;
    if (config.theme === "system" || config.theme === "dark" || config.theme === "light") {
      await applyMinimalStyle("classic", mode);
    } else if (config.theme === "material") {
      await applyMinimalStyle("material", mode, config.custom_accent_hex);
    } else if (config.theme === "liquid-glass" || config.theme === "liquid-glass-light") {
      await applyMinimalStyle("liquid-glass", mode);
    }
  };

  const flashHomeMsg = useCallback((msg: string) => {
    setHomeActionMsg(msg);
    if (homeActionTimerRef.current) window.clearTimeout(homeActionTimerRef.current);
    homeActionTimerRef.current = window.setTimeout(() => setHomeActionMsg(null), 3200);
  }, []);

  const handleRefreshRate = async (hz: number) => {
    if (!caps) return;
    try {
      const info = await api.setRefreshRate(hz);
      setCaps({ ...caps, display: info });
    } catch (err) {
      flashHomeMsg(`Refresh rate switch failed: ${String(err)}`);
    }
  };

  useEffect(() => {
    if (page !== "home" && page !== "devices") return;
    const syncMic = () => {
      void api.getMicMuted().then((m) => setMicMuted(m)).catch(() => {});
    };
    const id = window.setInterval(syncMic, 4000);
    return () => window.clearInterval(id);
  }, [page]);

  const handleScreenBrightness = (v: number) => {
    if (!config) return;
    setConfig((prev) => (prev ? { ...prev, screen_brightness: v } : prev));
    if (brightnessTimerRef.current) window.clearTimeout(brightnessTimerRef.current);
    brightnessTimerRef.current = window.setTimeout(() => {
      brightnessTimerRef.current = null;
      void api.setScreenBrightness(v).catch(() => {});
    }, 55);
  };

  const handleToggleTouchpad = async () => {
    if (!config) return;
    const desired = !config.touchpad_enabled;
    try {
      const updated = await api.setSystemFlags({
        fnLock: config.fn_lock,
        bootSound: config.boot_sound,
        touchpadEnabled: desired,
      });
      setConfig(updated);
      flashHomeMsg(updated.touchpad_enabled ? "Precision TouchPad enabled" : "Precision TouchPad disabled");
    } catch (err) {
      flashHomeMsg(`Touchpad toggle failed: ${String(err)}`);
    }
  };

  const handleToggleMic = async () => {
    try {
      const muted = await api.toggleMicMute();
      setMicMuted(muted);
      flashHomeMsg(muted ? "Microphone muted (M3 LED on)" : "Microphone live");
    } catch (err) {
      flashHomeMsg(`Mic toggle failed: ${String(err)}`);
    }
  };

  const handleToggleFnLock = async () => {
    if (!config) return;
    const next = !config.fn_lock;
    try {
      const updated = await api.setSystemFlags({ fnLock: next, bootSound: config.boot_sound });
      setConfig(updated);
      flashHomeMsg(
        updated.fn_lock
          ? "Fn-Lock On — bare F1–F10 trigger media/ASUS shortcuts"
          : "Fn-Lock Off — standard F1–F12 keys",
      );
    } catch (err) {
      flashHomeMsg(`Fn-Lock failed: ${String(err)}`);
    }
  };

  const handleToggleHud = async () => {
    if (!config) return;
    const nextEnabled = !config.hud.enabled;
    try {
      const updated = await api.setHudConfig({ ...config.hud, enabled: nextEnabled, move_mode: false });
      setConfig(updated);
      if (nextEnabled && updated.hud.game_only) {
        flashHomeMsg("FPS HUD armed — appears in fullscreen games (turn off 'Game Only' in Display to show on desktop)");
      } else {
        flashHomeMsg(nextEnabled ? "Floating FPS HUD shown" : "Floating FPS HUD hidden");
      }
    } catch (err) {
      flashHomeMsg(`HUD toggle failed: ${String(err)}`);
    }
  };

  const handleCycleVisual = async () => {
    if (!config || visualBusy) return;
    const order: VisualMode[] = ["default", "fps", "rts", "racing", "cinema", "vivid", "eyecare"];
    const next = order[(order.indexOf(config.visual_mode) + 1) % order.length];
    setVisualBusy(true);
    try {
      const updated = await api.setVisual(next, config.color_temp);
      setConfig(updated);
      flashHomeMsg(`GameVisual switched to ${next.toUpperCase()}`);
    } catch (err) {
      flashHomeMsg(`GameVisual failed: ${String(err)}`);
    } finally {
      setVisualBusy(false);
    }
  };

  const handleToggleCustomFans = async () => {
    if (!config) return;
    const prof = config[profileKey(config.performance_mode)];
    const nextApply = !prof.apply_custom_fans;
    try {
      const updated = await api.updatePowerProfile(config.performance_mode, {
        ...prof,
        apply_custom_fans: nextApply,
      });
      setConfig(updated);
      flashHomeMsg(nextApply ? "Custom fan curves active" : "Restored ASUS BIOS Auto fans");
    } catch (err) {
      flashHomeMsg(`Fan toggle failed: ${String(err)}`);
    }
  };

  const handleQuickLightMode = async (mode: AuraMode) => {
    if (!config) return;
    const nextBrightness = config.aura.brightness === 0 ? 1 : config.aura.brightness;
    try {
      setConfig(await api.setAura({ ...config.aura, accent_sync: false, mode, brightness: nextBrightness }));
    } catch (err) {
      flashHomeMsg(`Lighting update failed: ${String(err)}`);
    }
  };

  const handleAddAppRule = async () => {
    if (!config) return;
    const exe = newAppExe.trim();
    if (!exe) {
      setGameRuleMsg("Pick a game from Detected Games, click Browse .exe, or type an executable name first.");
      return;
    }
    const baseName = exe.split(/[\\/]/).pop() ?? exe;
    const normalized = baseName.toLowerCase().endsWith(".exe") ? baseName : `${baseName}.exe`;
    const maxHz = caps?.display.available_hz.length
      ? Math.max(...caps.display.available_hz)
      : 0;
    const rule: AppAutomationRule = {
      process_name: normalized,
      mode: newAppMode,
      refresh_rate_hz: maxHz > 60 ? maxHz : null,
      keyboard_brightness: newAppLight,
    };
    const filtered = config.automation.app_rules.filter(
      (r) => r.process_name.toLowerCase() !== normalized.toLowerCase(),
    );
    const updated = await api.setAutomation({
      ...config.automation,
      enabled: true,
      app_rules: [...filtered, rule],
    });
    setConfig(updated);
    setNewAppExe("");
    setGameRuleMsg(`✓ Added ${normalized} → ${newAppMode.toUpperCase()}${maxHz > 60 ? ` · ${maxHz} Hz` : ""}`);
  };

  const handleRemoveAppRule = async (procName: string) => {
    if (!config) return;
    const updated = await api.setAutomation({
      ...config.automation,
      app_rules: config.automation.app_rules.filter((r) => r.process_name.toLowerCase() !== procName.toLowerCase()),
    });
    setConfig(updated);
    if (editingGameExe?.toLowerCase() === procName.toLowerCase()) setEditingGameExe(null);
  };

  const handleUpsertAppRule = async (rule: AppAutomationRule) => {
    if (!config) return;
    const filtered = config.automation.app_rules.filter(
      (r) => r.process_name.toLowerCase() !== rule.process_name.toLowerCase(),
    );
    const updated = await api.setAutomation({
      ...config.automation,
      enabled: true,
      app_rules: [...filtered, rule],
    });
    setConfig(updated);
  };

  const handleSaveHotkeys = async () => {
    if (!hotkeyDraft) return;
    try {
      const updated = await api.setHotkeys(hotkeyDraft);
      setConfig(updated);
      setHotkeyDraft(updated.hotkeys);
      setHotkeyMsg({ ok: true, text: "Custom hotkeys registered cleanly." });
    } catch (err) {
      setHotkeyMsg({ ok: false, text: String(err) });
    }
  };

  const handleResetHotkeys = async () => {
    const updated = await api.resetHotkeys();
    setConfig(updated);
    setHotkeyDraft(updated.hotkeys);
    setHotkeyMsg({ ok: true, text: "Restored safe default hotkeys." });
  };

  if (!config || !caps || !tel || !activeProfile) {
    return (
      <div className="app-shell" style={{ display: "grid", placeItems: "center" }}>
        <div style={{ textAlign: "center", opacity: 0.85 }}>
          <div style={{ fontFamily: "var(--font-display)", fontSize: 22, fontWeight: 700 }}>Spellbook</div>
          <div style={{ fontSize: 12.5, color: "var(--text-muted)", marginTop: 6 }}>
            Connecting to ASUS ATKACPI hardware telemetry...
          </div>
        </div>
      </div>
    );
  }

  const minHz = caps.display.available_hz[0] ?? 60;
  const cpuSpark = tel.temp_history.map((s) => s.cpu_c);
  const gpuSpark = tel.temp_history.map((s) => s.gpu_c);
  const cpuPct = tel.cpu_temp_c != null ? Math.min(100, Math.max(0, ((tel.cpu_temp_c - 20) / 80) * 100)) : tel.cpu_usage_pct;
  const gpuPct = tel.gpu_temp_c != null ? Math.min(100, Math.max(0, ((tel.gpu_temp_c - 20) / 80) * 100)) : 0;
  const gpuSub =
    tel.gpu_temp_c != null
      ? tel.gpu_usage_pct != null
        ? `${Math.round(tel.gpu_usage_pct)}% Load`
        : config.gpu_mode.toUpperCase()
      : config.gpu_mode === "eco"
        ? "Eco / Disabled"
        : "Sleeping";

  const customThemes = config.custom_themes ?? [];
  const totalThemeCards = 4 + customThemes.length;
  const lore = getThemeLore(config.theme, customThemes);

  const startDrag = () => {
    if (isTauri()) void getCurrentWindow().startDragging();
  };

  return (
    <div className="app-shell">
      <ThemeBackdrop theme={config.theme} customTheme={activeCustomTheme} wallpaperUrl={activeWallpaperUrl} />
      <WorldParticles theme={config.theme} customTheme={activeCustomTheme} />
      {showIntro && (
        <StartupPortalIntro
          theme={introPreviewTheme ?? config.theme}
          soundEnabled={config.startup_sound}
          onDone={() => {
            setShowIntro(false);
            setIntroPreviewTheme(null);
          }}
        />
      )}

      {/* SIDEBAR-FREE TOP PILL NAVIGATION BAR */}
      <header className="topbar" onMouseDown={(e) => {
        if ((e.target as HTMLElement).closest("button, input, select, .topbar-brand")) return;
        startDrag();
      }}>
        <div
          className="topbar-brand"
          title={lore.badge}
          style={{ cursor: "pointer" }}
          onClick={() => setPage("home")}
        >
          <img src="/spellbook-icon.png" alt="Spellbook" />
          <div>
            <div className="topbar-title">Spellbook</div>
            <div className="topbar-sub">{caps.device_model}</div>
          </div>
        </div>

        <nav className="top-nav-pills" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                className={`top-pill ${page === item.id ? "active" : ""}`}
                title={item.label}
                onClick={() => setPage(item.id)}
              >
                <Icon size={13} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="topbar-right">
          {appUpdate?.update_available && (
            <button
              className="status-pill accent clickable"
              style={{
                borderColor: "var(--accent)",
                background: "color-mix(in srgb, var(--accent) 18%, var(--bg-sunken))",
              }}
              onClick={() => setPage("updates")}
              title={`Spellbook v${appUpdate.latest_version} is available on GitHub — click to update`}
            >
              <Download size={11} />
              <span>v{appUpdate.latest_version}</span>
            </button>
          )}

          <button
            className="status-pill status-bat clickable"
            onClick={() => setPage("battery")}
            title="Battery status & charge cap"
          >
            <BatteryCharging size={12} />
            <span>{tel.battery_percent ?? "--"}%</span>
          </button>

          <span className="status-pill status-power-src" title="Active power source">
            {tel.power_source !== "battery" ? "AC" : "BAT"}
          </span>

          <button
            className="status-pill status-mode accent clickable"
            onClick={() => setPage("performance")}
            title={`Active performance mode: ${config.performance_mode[0].toUpperCase() + config.performance_mode.slice(1)}`}
          >
            {formatPerfLabel(config.theme, config.performance_mode, customThemes)}
          </button>

          {caps.is_admin && (
            <span className="status-pill status-admin accent" title="Running with Administrator privileges">
              <ShieldCheck size={12} /> ADMIN
            </span>
          )}

          <div className="win-controls">
            <button
              className="win-btn"
              title="Minimize"
              onClick={() => isTauri() && void getCurrentWindow().minimize()}
            >
              <Minus size={14} />
            </button>
            <button
              className="win-btn"
              title="Maximize / Restore"
              onClick={() => isTauri() && void getCurrentWindow().toggleMaximize()}
            >
              <Square size={12} />
            </button>
            <button
              className="win-btn close"
              title={config.minimize_to_tray ? "Hide to system tray" : "Close"}
              onClick={() => (config.minimize_to_tray ? void api.hideToTray() : void api.quitApp())}
            >
              <X size={14} />
            </button>
          </div>
        </div>
      </header>

      {/* FULL-WIDTH MAIN VIEWPORT */}
      <main className="main-content">
        {!caps.acpi_connected && (
          <div
            className="card"
            style={{
              marginBottom: 12,
              padding: "10px 14px",
              borderColor: "rgba(251, 191, 36, 0.55)",
              background: "color-mix(in srgb, #F59E0B 10%, var(--bg-card))",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 12, lineHeight: 1.4 }}>
              <AlertTriangle size={16} style={{ color: "#FBBF24", flexShrink: 0 }} />
              <span>
                <strong>ASUS ATKACPI interface not detected</strong> — install{" "}
                <strong>ASUS System Control Interface v3</strong> from ASUS Support (and run Spellbook as Administrator)
                to unlock fan curves, power limits, battery cap, GPU Eco/MUX, and TUF keyboard control.
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button
                type="button"
                className="seg-btn active"
                style={{ padding: "5px 10px", fontSize: 11.5 }}
                disabled={prereqBusy !== null}
                onClick={() => void handleInstallPrereq("asus-driver")}
              >
                <Download size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                Get ASUS Driver
              </button>
              <span className="status-pill" style={{ color: "#FBBF24" }}>
                Software Preview Mode
              </span>
            </div>
          </div>
        )}
        {/* ==================== HOME (SWITCHABLE LAYOUTS: CLASSIC / BENTO / ZEN) ==================== */}
        {page === "home" && (() => {
          const homeLayout: HomeLayout = config.home_layout ?? "classic";
          const mageMood =
            config.performance_mode === "turbo" || (tel.cpu_temp_c ?? 0) >= 78
              ? "overdrive"
              : tel.battery_is_charging
                ? "charging"
                : (tel.cpu_temp_c ?? 0) >= 60
                  ? "active"
                  : "idle";
          const sharedHomeProps: HomeLayoutSharedProps = {
            config,
            caps,
            tel,
            activeCustomTheme,
            activeEmblemUrl,
            activeProfile,
            lore,
            mageMood,
            cpuPct,
            gpuPct,
            gpuSub,
            gpuBusy,
            muxRebootPending,
            micMuted,
            visualBusy,
            homeActionMsg,
            onSetPerformanceMode: (m) => void api.setPerformanceMode(m).then(setConfig),
            onRequestGpuMode: (g) => requestGpuModeSwitch(g),
            onSetRefreshRate: (hz) => void handleRefreshRate(hz),
            onToggleOverdrive: () =>
              void api
                .setDisplayFlags(!config.screen_overdrive, config.miniled_multizone, config.screen_auto_refresh)
                .then(setConfig),
            onSetBatteryLimit: (cap) => void api.setBatteryLimit(cap).then(setConfig),
            onQuickLightMode: (mode) => void handleQuickLightMode(mode),
            onSetLightBrightness: (lvl) => void api.setAura({ ...config.aura, brightness: lvl }).then(setConfig),
            onScreenBrightness: handleScreenBrightness,
            onToggleTouchpad: () => void handleToggleTouchpad(),
            onToggleMic: () => void handleToggleMic(),
            onToggleFnLock: () => void handleToggleFnLock(),
            onToggleHud: () => void handleToggleHud(),
            onCycleVisual: () => void handleCycleVisual(),
            onToggleCustomFans: () => void handleToggleCustomFans(),
            onOpenPage: (target) => setPage(target),
            onOpenDrive: (letter) => void api.openDrive(letter),
          };

          if (homeLayout === "bento") {
            return <BentoCockpitHome {...sharedHomeProps} />;
          }
          if (homeLayout === "zen") {
            return <ZenShowcaseHome {...sharedHomeProps} />;
          }

          return (
          <div className="grimoire-home">
            {/* 3-Column Hero Row with Animated Energy Conduits linking CPU ⇄ Mage ⇄ GPU */}
            <section className="hero-row" style={{ position: "relative" }}>
              <svg
                className="hero-conduit-svg"
                viewBox="0 0 1000 220"
                preserveAspectRatio="none"
                aria-hidden="true"
                style={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  pointerEvents: "none",
                  zIndex: 0,
                }}
              >
                <defs>
                  <linearGradient id="conduitLeft" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.1" />
                    <stop offset="50%" stopColor="var(--accent)" stopOpacity="0.55" />
                    <stop offset="100%" stopColor="var(--accent-2)" stopOpacity="0.15" />
                  </linearGradient>
                  <linearGradient id="conduitRight" x1="1" y1="0" x2="0" y2="0">
                    <stop offset="0%" stopColor="var(--accent-2)" stopOpacity={tel.gpu_temp_c != null ? "0.14" : "0.06"} />
                    <stop offset="50%" stopColor="var(--accent-2)" stopOpacity={tel.gpu_temp_c != null ? "0.52" : "0.22"} />
                    <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.12" />
                  </linearGradient>
                </defs>
                {/* Left Conduit: CPU -> Mage Center */}
                <path d="M235,108 C305,78 355,78 415,108" fill="none" stroke="url(#conduitLeft)" strokeWidth="1.4" />
                <path d="M235,114 C305,144 355,144 415,114" fill="none" stroke="url(#conduitLeft)" strokeWidth="1" strokeOpacity="0.6" />
                <path
                  d="M235,108 C305,78 355,78 415,108"
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeDasharray="16 140"
                  className="hero-conduit-flow"
                  style={{ animationDuration: `${Math.max(0.9, 2.8 - Math.min(80, tel.cpu_watts ?? 15) / 45).toFixed(2)}s` }}
                />
                {/* Right Conduit: GPU -> Mage Center */}
                <path d="M765,108 C695,78 645,78 585,108" fill="none" stroke="url(#conduitRight)" strokeWidth="1.4" strokeDasharray={tel.gpu_temp_c == null ? "4 7" : undefined} />
                <path d="M765,114 C695,144 645,144 585,114" fill="none" stroke="url(#conduitRight)" strokeWidth="1" strokeOpacity="0.55" />
                <path
                  d="M765,108 C695,78 645,78 585,108"
                  fill="none"
                  stroke="var(--accent-2)"
                  strokeWidth={tel.gpu_temp_c != null ? "2.4" : "1.5"}
                  strokeLinecap="round"
                  strokeDasharray="14 148"
                  className="hero-conduit-flow"
                  style={{ animationDuration: tel.gpu_temp_c != null ? "1.4s" : "4.2s" }}
                />
                {/* Subtle Node Diamonds at Conduit Midpoints */}
                <polygon points="325,84 329,88 325,92 321,88" fill="var(--accent)" fillOpacity="0.7" />
                <polygon points="675,84 679,88 675,92 671,88" fill="var(--accent-2)" fillOpacity={tel.gpu_temp_c != null ? "0.7" : "0.35"} />
              </svg>

              <GrimoireGauge
                label="CPU"
                tempC={tel.cpu_temp_c}
                watts={tel.cpu_watts}
                rpm={tel.cpu_fan_rpm}
                percent={cpuPct}
                theme={config.theme}
                sparkline={cpuSpark}
              />

              <PortalEmblem
                theme={config.theme}
                customTheme={activeCustomTheme}
                emblemUrl={activeEmblemUrl}
                deviceModel={caps.device_model}
                biosVersion={caps.bios_version}
                badge={lore.badge}
                mageMood={
                  config.performance_mode === "turbo" || (tel.cpu_temp_c ?? 0) >= 78
                    ? "overdrive"
                    : tel.battery_is_charging
                      ? "charging"
                      : (tel.cpu_temp_c ?? 0) >= 60
                        ? "active"
                        : "idle"
                }
              />

              <GrimoireGauge
                label="GPU"
                tempC={tel.gpu_temp_c}
                statusSub={gpuSub}
                watts={tel.gpu_watts}
                rpm={tel.gpu_fan_rpm}
                percent={gpuPct}
                theme={config.theme}
                secondary
                sparkline={gpuSpark}
              />
            </section>

            {/* 5-Card Control Dock */}
            <section className="control-dock">
              {/* 1. Power Profile */}
              <div className="dock-card">
                <div className="dock-label">
                  <Zap size={12} /> {lore.dockTitles?.power ?? "Power Profile"}
                </div>
                <div className="dock-pills">
                  {(["silent", "balanced", "turbo"] as const).map((m) => (
                    <button
                      key={m}
                      className={`dock-btn ${config.performance_mode === m ? "active" : ""}`}
                      title={`${m[0].toUpperCase() + m.slice(1)} Power Profile`}
                      onClick={async () => setConfig(await api.setPerformanceMode(m))}
                    >
                      {lore.perfLabels[m]}
                    </button>
                  ))}
                </div>
                <div className="dock-sub">
                  {tel.manual_override_active
                    ? "Manual override active"
                    : config.automation.enabled && !config.automation.paused
                      ? "Auto profiles armed"
                      : `Limit: ${activeProfile.spl_watts}W / ${activeProfile.fppt_watts}W`}
                </div>
              </div>

              {/* 2. GPU Mode */}
              <div className="dock-card">
                <div className="dock-label">
                  <Cpu size={12} /> {lore.dockTitles?.gpu ?? "GPU Mode"}
                </div>
                <div className="dock-pills">
                  {(["eco", "standard", "optimized", "ultimate"] as GpuMode[]).map((g) => {
                    const unsupported =
                      (g === "ultimate" && !caps.supports_gpu_mux) ||
                      ((g === "eco" || g === "optimized") && !caps.supports_gpu_eco);
                    return (
                      <button
                        key={g}
                        className={`dock-btn ${config.gpu_mode === g ? "active-2" : ""}`}
                        disabled={gpuBusy || unsupported}
                        style={unsupported ? { opacity: 0.42, cursor: "not-allowed" } : undefined}
                        title={
                          unsupported
                            ? `${g[0].toUpperCase() + g.slice(1)} is not supported by this laptop's BIOS`
                            : `GPU Mode: ${g[0].toUpperCase() + g.slice(1)}`
                        }
                        onClick={() => requestGpuModeSwitch(g)}
                      >
                        {lore.gpuLabels[g]}
                      </button>
                    );
                  })}
                </div>
                <div className="dock-sub">
                  {muxRebootPending
                    ? "⚠ MUX change pending — restart Windows"
                    : tel.hw_gpu_eco === true
                      ? "HW: dGPU OFF (Eco saving battery)"
                      : config.gpu_mode === "optimized"
                        ? "Optimized: Std on AC · Eco on Bat"
                        : config.gpu_mode === "ultimate"
                          ? "Direct MUX dGPU (reboot required)"
                          : caps.is_amd_dgpu
                            ? "HW: Hybrid AMD SmartShift"
                            : caps.is_nvidia_gpu === false
                              ? "HW: Hybrid Graphics"
                              : "HW: Hybrid NVIDIA Optimus"}
                </div>
              </div>

              {/* 3. Display Refresh */}
              <div className="dock-card">
                <div className="dock-label">
                  <Monitor size={12} /> {lore.dockTitles?.display ?? "Display Refresh"}
                </div>
                <div className="dock-pills">
                  {caps.display.available_hz.map((hz) => (
                    <button
                      key={hz}
                      className={`dock-btn ${caps.display.current_hz === hz ? "active" : ""}`}
                      onClick={() => void handleRefreshRate(hz)}
                    >
                      {hz} Hz
                    </button>
                  ))}
                  {caps.supports_overdrive && (
                    <button
                      className={`dock-btn ${config.screen_overdrive ? "active-2" : ""}`}
                      title="Panel Overdrive (3 ms response)"
                      onClick={async () =>
                        setConfig(
                          await api.setDisplayFlags(
                            !config.screen_overdrive,
                            config.miniled_multizone,
                            config.screen_auto_refresh,
                          ),
                        )
                      }
                    >
                      OD
                    </button>
                  )}
                </div>
                <div className="dock-sub">
                  {caps.display.width}×{caps.display.height} · GameVisual: {config.visual_mode.toUpperCase()}
                </div>
              </div>

              {/* 4. Battery Cap */}
              <div className="dock-card">
                <div className="dock-label">
                  <BatteryCharging size={12} /> {lore.dockTitles?.battery ?? "Battery Cap"}
                </div>
                <div className="dock-pills">
                  {[60, 80, 100].map((cap) => (
                    <button
                      key={cap}
                      className={`dock-btn ${!config.charge_once_to_100 && config.charge_limit_percent === cap ? "active" : ""}`}
                      onClick={async () => setConfig(await api.setBatteryLimit(cap))}
                    >
                      {cap}%
                    </button>
                  ))}
                </div>
                <div className="dock-sub">
                  {config.charge_once_to_100
                    ? `100% Once active (restores ${config.charge_limit_percent}%)`
                    : `Stops charging at ${config.charge_limit_percent}%`}
                </div>
              </div>

              {/* 5. Light (Renamed from Aura) */}
              <div className="dock-card">
                <div className="dock-label">
                  <Sun size={12} /> {lore.dockTitles?.light ?? "Light"}
                </div>
                <div className="dock-pills">
                  {(
                    [
                      { id: "static", label: "Static" },
                      { id: "breathe", label: "Breathe" },
                      { id: "keypressripple", label: "Ripple" },
                    ] as { id: AuraMode; label: string }[]
                  ).map((item) => (
                    <button
                      key={item.id}
                      className={`dock-btn ${!config.aura.accent_sync && config.aura.mode === item.id ? "active" : ""}`}
                      onClick={() => void handleQuickLightMode(item.id)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <input
                    type="range"
                    min={0}
                    max={3}
                    step={1}
                    value={config.aura.brightness}
                    onChange={async (e) =>
                      setConfig(await api.setAura({ ...config.aura, brightness: Number(e.target.value) }))
                    }
                  />
                  <span style={{ fontSize: 10.5, color: "var(--accent)", fontWeight: 700, minWidth: 26 }}>
                    {BRIGHTNESS_LABELS[config.aura.brightness] ?? config.aura.brightness}
                  </span>
                </div>
              </div>
            </section>

            {/* Quick Laptop Controls Strip (fills the Home hub with 1-click daily hardware toggles) */}
            <section
              className="card"
              style={{
                padding: "9px 14px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 10,
              }}
            >
              {/* Inline Screen Brightness Control */}
              <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 195, flex: "1 1 210px" }}>
                <Sun size={14} style={{ color: "var(--accent)", flexShrink: 0 }} />
                <span style={{ fontSize: 11, fontWeight: 700, color: "var(--text-secondary)", whiteSpace: "nowrap" }}>
                  Screen
                </span>
                <input
                  type="range"
                  min={5}
                  max={100}
                  value={config.screen_brightness}
                  onChange={(e) => handleScreenBrightness(Number(e.target.value))}
                  style={{ flex: 1 }}
                />
                <span style={{ fontSize: 11, fontWeight: 800, color: "var(--accent)", minWidth: 32, textAlign: "right" }}>
                  {config.screen_brightness}%
                </span>
              </div>

              {/* 1-Click Hardware Toggles */}
              <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                <button
                  type="button"
                  className={`dock-btn ${config.touchpad_enabled ? "active" : ""}`}
                  style={{ padding: "5px 10px", flex: "none" }}
                  title="Toggle Windows Precision TouchPad (Ctrl+Win+F24)"
                  onClick={() => void handleToggleTouchpad()}
                >
                  Touchpad: {config.touchpad_enabled ? "On" : "Off"}
                </button>

                <button
                  type="button"
                  className={`dock-btn ${micMuted ? "active-2" : ""}`}
                  style={{ padding: "5px 10px", flex: "none", display: "inline-flex", alignItems: "center", gap: 4 }}
                  title="Toggle Microphone Mute & M3 LED"
                  onClick={() => void handleToggleMic()}
                >
                  {micMuted ? <MicOff size={11} /> : <Mic size={11} />}
                  Mic: {micMuted ? "Muted" : "Live"}
                </button>

                <button
                  type="button"
                  className={`dock-btn ${config.fn_lock ? "active" : ""}`}
                  style={{ padding: "5px 10px", flex: "none" }}
                  title="Toggle Fn-Lock (F1–F10 media & ASUS shortcuts)"
                  onClick={() => void handleToggleFnLock()}
                >
                  Fn-Lock: {config.fn_lock ? "On" : "Off"}
                </button>

                <button
                  type="button"
                  className={`dock-btn ${config.hud.enabled ? "active" : ""}`}
                  style={{ padding: "5px 10px", flex: "none", display: "inline-flex", alignItems: "center", gap: 4 }}
                  title="Toggle Floating Game FPS HUD Overlay"
                  onClick={() => void handleToggleHud()}
                >
                  <Layers size={11} />
                  FPS HUD: {!config.hud.enabled ? "Off" : config.hud.game_only ? "Armed" : "On"}
                </button>

                {caps.supports_visual && (
                  <button
                    type="button"
                    className="dock-btn"
                    disabled={visualBusy}
                    style={{ padding: "5px 10px", flex: "none" }}
                    title="Click to cycle ASUS GameVisual colour preset"
                    onClick={() => void handleCycleVisual()}
                  >
                    Visual: {config.visual_mode.toUpperCase()}
                  </button>
                )}

                <button
                  type="button"
                  className={`dock-btn ${activeProfile.apply_custom_fans ? "active-2" : ""}`}
                  style={{ padding: "5px 10px", flex: "none" }}
                  title="Click to toggle between Custom Fan Curves and BIOS Auto Fans"
                  onClick={() => void handleToggleCustomFans()}
                >
                  Fans: {activeProfile.apply_custom_fans ? "Custom" : "BIOS Auto"}
                </button>

                <button
                  type="button"
                  className="dock-btn"
                  style={{ padding: "5px 10px", flex: "none" }}
                  title="Open dedicated Games Auto-Boost Hub"
                  onClick={() => setPage("games")}
                >
                  <Gamepad2 size={11} style={{ verticalAlign: "middle", marginRight: 4 }} />
                  Games ({config.automation.app_rules.length})
                </button>
              </div>
              {homeActionMsg && (
                <div style={{ width: "100%", fontSize: 11, color: "var(--accent)", fontWeight: 600 }}>
                  {homeActionMsg}
                </div>
              )}
            </section>

            {/* Interactive Multi-Mode Thermal & FPS Visualizer */}
            <TempHistoryChart
              samples={tel.temp_history}
              fpsHistory={tel.fps_history}
              liveFps={tel.fps}
              gpuSleeping={tel.hw_gpu_eco === true || config.gpu_mode === "eco"}
            />

            {/* Live Theme-Reactive 4-Card Hardware Vitals Deck (RAM, Storage, Battery & ETA, Fans & Cooling) */}
            <HomeVitalsDeck
              theme={config.theme}
              customTheme={activeCustomTheme}
              config={config}
              caps={caps}
              tel={tel}
              activeProfile={activeProfile}
              onOpenBattery={() => setPage("battery")}
              onOpenPerformance={() => setPage("performance")}
            />

            {/* Plugged-In USB & External HDD Hub Strip (auto-appears when external drives are connected) */}
            {tel.external_drives.length > 0 && (
              <section
                style={{
                  display: "grid",
                  gridTemplateColumns: `repeat(${Math.min(4, tel.external_drives.length)}, minmax(0, 1fr))`,
                  gap: 10,
                }}
              >
                {tel.external_drives.map((drv) => {
                  const pct = drv.total_gb > 0 ? Math.min(100, Math.round((drv.used_gb / drv.total_gb) * 100)) : 0;
                  return (
                    <button
                      key={drv.drive_letter}
                      className="footer-pill"
                      onClick={() => void api.openDrive(drv.drive_letter)}
                      title={`Click to open ${drv.drive_letter}\\ in File Explorer (${drv.file_system})`}
                      style={{
                        cursor: "pointer",
                        textAlign: "left",
                        borderColor: "var(--border-strong)",
                        width: "100%",
                      }}
                    >
                      <div style={{ width: "100%" }}>
                        <div className="dock-label" style={{ justifyContent: "space-between", width: "100%" }}>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "var(--accent)" }}>
                            {drv.is_usb || drv.is_removable ? <Usb size={11} /> : <HardDrive size={11} />}
                            {drv.drive_letter} {drv.label}
                          </span>
                          <span
                            style={{
                              fontSize: 9.5,
                              fontWeight: 800,
                              padding: "1px 6px",
                              borderRadius: 999,
                              background: "color-mix(in srgb, var(--accent) 18%, var(--bg-sunken))",
                              color: "var(--accent)",
                            }}
                          >
                            {drv.kind}
                          </span>
                        </div>
                        <div style={{ fontSize: 12, fontWeight: 700, marginTop: 3, color: "var(--text-primary)" }}>
                          {drv.used_gb.toFixed(1)} / {drv.total_gb.toFixed(1)} GB
                          <span style={{ fontWeight: 500, fontSize: 10.5, color: "var(--text-muted)", marginLeft: 6 }}>
                            ({drv.free_gb.toFixed(1)} GB free · {drv.file_system})
                          </span>
                        </div>
                        <div
                          style={{
                            marginTop: 5,
                            height: 4,
                            borderRadius: 99,
                            background: "var(--bg-sunken)",
                            overflow: "hidden",
                          }}
                        >
                          <div
                            style={{
                              width: `${pct}%`,
                              height: "100%",
                              background: pct > 90 ? "#EF4444" : "var(--accent)",
                              borderRadius: 99,
                            }}
                          />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </section>
            )}
          </div>
          );
        })()}

        {/* ==================== DEDICATED GAMES HUB PAGE (AAA SHOWCASE LIBRARY) ==================== */}
        {page === "games" &&
          (() => {
            type UnifiedGameCard = {
              key: string;
              name: string;
              exe_name: string;
              exe_path: string | null;
              source: string;
              cover_data_url: string | null;
              hero_data_url: string | null;
              logo_data_url: string | null;
              rule: AppAutomationRule | null;
            };
            const map = new Map<string, UnifiedGameCard>();
            for (const g of installedGames) {
              const k = g.exe_name.toLowerCase();
              const rule = config.automation.app_rules.find((r) => r.process_name.toLowerCase() === k) ?? null;
              const art = gameArts[k];
              map.set(k, {
                key: k,
                name: rule?.display_name || g.name,
                exe_name: g.exe_name,
                exe_path: g.exe_path || null,
                source: g.source,
                cover_data_url: art?.cover_data_url ?? g.cover_data_url ?? null,
                hero_data_url: art?.hero_data_url ?? g.hero_data_url ?? null,
                logo_data_url: art?.logo_data_url ?? g.logo_data_url ?? null,
                rule,
              });
            }
            for (const r of config.automation.app_rules) {
              const k = r.process_name.toLowerCase();
              if (!map.has(k)) {
                const pretty = r.display_name || r.process_name.replace(/\.exe$/i, "");
                const art = gameArts[k];
                map.set(k, {
                  key: k,
                  name: pretty,
                  exe_name: r.process_name,
                  exe_path: null,
                  source: "Custom",
                  cover_data_url: art?.cover_data_url ?? null,
                  hero_data_url: art?.hero_data_url ?? null,
                  logo_data_url: art?.logo_data_url ?? null,
                  rule: r,
                });
              }
            }
            const cards = Array.from(map.values());
            const editingCard = editingGameExe
              ? cards.find((c) => c.exe_name.toLowerCase() === editingGameExe.toLowerCase()) ?? null
              : null;

            const liveCard =
              tel.active_auto_rule != null
                ? cards.find((c) => c.exe_name.toLowerCase() === tel.active_auto_rule!.toLowerCase()) ?? null
                : null;
            const featuredCard =
              (selectedGameExe
                ? cards.find((c) => c.exe_name.toLowerCase() === selectedGameExe.toLowerCase()) ?? null
                : null) ??
              liveCard ??
              cards[0] ??
              null;

            const renderLauncherGlyph = (source: string, size = 14) => {
              if (source === "Steam") {
                return (
                  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <circle cx="12" cy="12" r="10" stroke="#66C0F4" strokeWidth="1.8" />
                    <circle cx="15.2" cy="9.2" r="2.6" stroke="#66C0F4" strokeWidth="1.8" />
                    <circle cx="8.6" cy="15.2" r="2.1" fill="#66C0F4" />
                    <path d="M13.2 11L10.2 13.7M3 12.6L7 14.3" stroke="#66C0F4" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                );
              }
              if (source === "Epic") {
                return (
                  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path
                      d="M5 3.5H19V15.8L12 20.8L5 15.8V3.5Z"
                      stroke="#F8FAFC"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                    />
                    <path d="M9 8.2H15M9 11.5H13.5M9 14.8H15M9 8.2V14.8" stroke="#F8FAFC" strokeWidth="1.7" strokeLinecap="round" />
                  </svg>
                );
              }
              if (source === "Xbox") {
                return (
                  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <circle cx="12" cy="12" r="9.5" stroke="#4EE44E" strokeWidth="1.8" />
                    <path d="M7.5 7.5C10.5 9.8 13.5 13.2 16.5 16.5M16.5 7.5C13.5 9.8 10.5 13.2 7.5 16.5" stroke="#4EE44E" strokeWidth="1.9" strokeLinecap="round" />
                  </svg>
                );
              }
              if (source === "Riot") {
                return (
                  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M13.5 3L5 13.2H11.2L10.3 21L19 10.8H12.8L13.5 3Z" fill="#FF4655" />
                  </svg>
                );
              }
              return <Gamepad2 size={size} style={{ color: "var(--accent)" }} />;
            };

            const bannerGradient = (src: string, accentHex?: string | null) => {
              if (accentHex) {
                return `linear-gradient(135deg, ${accentHex}66 0%, rgba(12,16,28,0.92) 72%, rgba(8,10,18,0.98) 100%)`;
              }
              if (src === "Steam") return "linear-gradient(135deg, #1b3b5a 0%, #111c2d 62%, #0b111c 100%)";
              if (src === "Epic") return "linear-gradient(135deg, #2d3142 0%, #171a26 62%, #0c0e16 100%)";
              if (src === "Xbox") return "linear-gradient(135deg, #134e2a 0%, #0d2418 65%, #09130e 100%)";
              return "linear-gradient(135deg, color-mix(in srgb, var(--accent) 32%, #131828) 0%, #0d111d 100%)";
            };

            const updateCardRule = (card: UnifiedGameCard, patch: Partial<AppAutomationRule>) => {
              const panelMaxHz = caps.display.available_hz.length
                ? Math.max(...caps.display.available_hz)
                : 0;
              const base: AppAutomationRule = card.rule ?? {
                process_name: card.exe_name,
                display_name: card.name,
                mode: "turbo",
                fan_preset: null,
                refresh_rate_hz: panelMaxHz > 60 ? panelMaxHz : null,
                keyboard_brightness: 3,
                light_mode: null,
                light_color_hex: null,
                visual_mode: null,
                theme: null,
              };
              void handleUpsertAppRule({ ...base, ...patch });
            };

            return (
              <div>
                {/* SLEEK HEADER WITH INLINE ACTIONS */}
                <div className="page-header" style={{ flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
                  <div>
                    <h1 className="page-title">Game Library</h1>
                    <div className="page-subtitle">
                      {cards.length} game{cards.length === 1 ? "" : "s"} · {config.automation.app_rules.length} profile
                      {config.automation.app_rules.length === 1 ? "" : "s"} armed · Applies only while playing & restores on exit
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                    <button
                      className={`seg-btn ${showAddGameBar ? "active" : ""}`}
                      style={{ padding: "6px 11px", fontSize: 11.5 }}
                      onClick={async () => {
                        const next = !showAddGameBar;
                        setShowAddGameBar(next);
                        if (next) setRunningApps(await api.listRunningApps());
                      }}
                    >
                      <Plus size={12} style={{ verticalAlign: "middle", marginRight: 4 }} /> Add Game
                    </button>
                    <button
                      className="seg-btn"
                      style={{ padding: "6px 11px", fontSize: 11.5 }}
                      title="Fetch fresh random fan-art covers for every game card"
                      onClick={() => cards.forEach((c) => void shuffleGameCover(c.name, c.exe_name, true))}
                    >
                      <Sparkles size={12} style={{ verticalAlign: "middle", marginRight: 4, color: "var(--accent)" }} />
                      Shuffle Art
                    </button>
                    <button
                      className="seg-btn"
                      style={{ padding: "6px 11px", fontSize: 11.5 }}
                      onClick={async () => {
                        coverTriedRef.current.clear();
                        const list = await api.scanInstalledGames();
                        setInstalledGames(list);
                        setGameRuleMsg(`Scanned Steam, Epic, Xbox & Local folders: ${list.length} game(s) found.`);
                      }}
                    >
                      <RefreshCw size={12} style={{ verticalAlign: "middle", marginRight: 4 }} /> Rescan
                    </button>
                    {tel.manual_override_active && (
                      <button
                        className="seg-btn active"
                        style={{ padding: "6px 11px", fontSize: 11.5 }}
                        onClick={async () => setConfig(await api.resumeAutomation())}
                      >
                        <PlayCircle size={12} style={{ verticalAlign: "middle", marginRight: 4 }} /> Resume Auto
                      </button>
                    )}
                    <button
                      className={`seg-btn ${config.automation.enabled && !config.automation.paused ? "active" : ""}`}
                      style={{ padding: "6px 11px", fontSize: 11.5 }}
                      onClick={async () =>
                        setConfig(
                          await api.setAutomation({
                            ...config.automation,
                            enabled: true,
                            paused: config.automation.enabled ? !config.automation.paused : false,
                          }),
                        )
                      }
                    >
                      {config.automation.enabled && !config.automation.paused ? (
                        <>
                          <PauseCircle size={12} style={{ verticalAlign: "middle", marginRight: 4 }} /> Auto-Boost On
                        </>
                      ) : (
                        <>
                          <PlayCircle size={12} style={{ verticalAlign: "middle", marginRight: 4 }} /> Auto-Boost Off
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* COLLAPSIBLE ADD-GAME BAR (ONLY SHOWN WHEN USER CLICKS "+ ADD GAME") */}
                {showAddGameBar && (
                  <div className="card" style={{ marginBottom: 14, padding: "12px 14px" }}>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                      <select
                        className="select-input"
                        style={{ maxWidth: 210 }}
                        value=""
                        onChange={(e) => {
                          if (e.target.value) setNewAppExe(e.target.value);
                        }}
                      >
                        <option value="">Pick running app ({runningApps.length})…</option>
                        {runningApps.map((appName) => (
                          <option key={appName} value={appName}>
                            {appName}
                          </option>
                        ))}
                      </select>
                      <button
                        className="seg-btn"
                        style={{ padding: "6px 10px", fontSize: 11.5 }}
                        onClick={async () => {
                          const picked = await api.browseGameExe();
                          if (picked) {
                            setNewAppExe(picked);
                            setGameRuleMsg(`Selected ${picked} — click Create Card.`);
                          }
                        }}
                      >
                        <FolderOpen size={12} style={{ verticalAlign: "middle", marginRight: 4 }} /> Browse .exe
                      </button>
                      <input
                        className="text-input"
                        style={{ flex: "1 1 220px" }}
                        placeholder="Game executable, e.g. Bloodborne.exe or HogwartsLegacy.exe"
                        value={newAppExe}
                        onChange={(e) => setNewAppExe(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void handleAddAppRule();
                        }}
                      />
                      <button className="seg-btn active" onClick={() => void handleAddAppRule()}>
                        <Plus size={12} style={{ verticalAlign: "middle", marginRight: 4 }} /> Create Card
                      </button>
                      <button
                        className="seg-btn"
                        style={{ padding: "6px 9px" }}
                        onClick={() => setShowAddGameBar(false)}
                        title="Close"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  </div>
                )}

                {gameRuleMsg && (
                  <div style={{ fontSize: 11.5, color: "var(--accent)", marginBottom: 10, fontWeight: 600 }}>
                    {gameRuleMsg}
                  </div>
                )}

                {/* CINEMATIC FEATURED GAME HERO SPOTLIGHT + TALL 2:3 STUDIO POSTER SHOWCASE */}
                {cards.length === 0 ? (
                  <div
                    className="card"
                    style={{
                      marginBottom: 16,
                      textAlign: "center",
                      padding: "28px 20px",
                      color: "var(--text-muted)",
                    }}
                  >
                    <Gamepad2 size={28} style={{ color: "var(--accent)", marginBottom: 8, opacity: 0.85 }} />
                    <div style={{ fontSize: 14, fontWeight: 700, color: "var(--text-primary)", marginBottom: 4 }}>
                      No games discovered yet
                    </div>
                    <div style={{ fontSize: 12 }}>
                      Click <strong>Rescan</strong> to detect Steam / Epic / Xbox games, or click <strong>+ Add Game</strong> to browse any .exe.
                    </div>
                  </div>
                ) : (
                  <>
                    {/* FEATURED SELECTED-GAME CINEMATIC HERO STAGE WITH OFFICIAL TRANSPARENT GAME LOGO */}
                    {featuredCard && (() => {
                      const fr = featuredCard.rule;
                      const featuredLive =
                        tel.active_auto_rule != null &&
                        tel.active_auto_rule.toLowerCase() === featuredCard.exe_name.toLowerCase();
                      const heroBg = featuredCard.hero_data_url ?? featuredCard.cover_data_url;
                      return (
                        <div className={`game-hero-stage ${featuredLive ? "live" : ""}`}>
                          {heroBg && (
                            <img
                              key={heroBg.slice(0, 64)}
                              className="game-hero-bg"
                              src={heroBg}
                              alt={featuredCard.name}
                            />
                          )}
                          <div className="game-hero-scrim" />
                          <div className="game-hero-content">
                            <div className="game-hero-left">
                              <div className="game-hero-kicker">
                                <span className="game-launcher-pill">
                                  {renderLauncherGlyph(featuredCard.source, 13)}
                                  <span>{featuredCard.source}</span>
                                </span>
                                {featuredLive ? (
                                  <span className="game-live-badge">● PLAYING NOW</span>
                                ) : fr ? (
                                  <span className="game-armed-badge">✓ PROFILE ARMED</span>
                                ) : (
                                  <span className="game-idle-badge">DEFAULT SYSTEM PROFILE</span>
                                )}
                                <span className="game-hero-exe">{featuredCard.exe_name}</span>
                              </div>

                              {/* OFFICIAL TRANSPARENT PNG GAME LOGO (OR STUDIO DISPLAY TITLE FALLBACK) */}
                              {featuredCard.logo_data_url ? (
                                <div className="game-hero-logo-wrap">
                                  <img
                                    className="game-hero-logo"
                                    src={featuredCard.logo_data_url}
                                    alt={featuredCard.name}
                                  />
                                </div>
                              ) : (
                                <div className="game-hero-title-fallback">{featuredCard.name}</div>
                              )}

                              {/* ACTIVE PER-GAME PROFILE CHIPS */}
                              <div className="game-hero-chips">
                                {fr ? (
                                  <>
                                    <span className="status-pill accent">{fr.mode.toUpperCase()}</span>
                                    {fr.refresh_rate_hz != null && (
                                      <span className="status-pill">{fr.refresh_rate_hz} Hz</span>
                                    )}
                                    {fr.fan_preset && (
                                      <span className="status-pill">{fr.fan_preset.replace("_", " ")}</span>
                                    )}
                                    {fr.visual_mode && (
                                      <span className="status-pill">{fr.visual_mode.toUpperCase()}</span>
                                    )}
                                    {fr.light_color_hex && (
                                      <span className="status-pill" style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                                        <span style={{ width: 9, height: 9, borderRadius: 99, background: fr.light_color_hex, boxShadow: `0 0 8px ${fr.light_color_hex}` }} />
                                        Keyboard RGB
                                      </span>
                                    )}
                                  </>
                                ) : (
                                  <span style={{ fontSize: 12, color: "rgba(226,232,240,0.82)" }}>
                                    Click <strong>Configure Profile</strong> to auto-boost fans, Hz, display & keyboard colour only while playing.
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="game-hero-actions">
                              {featuredCard.exe_path && (
                                <button
                                  type="button"
                                  className="game-play-cta"
                                  onClick={() => void api.launchGame(featuredCard.exe_path!)}
                                >
                                  ▶ Play Game
                                </button>
                              )}
                              <button
                                type="button"
                                className="seg-btn"
                                style={{ padding: "9px 14px", fontSize: 12.5, background: "rgba(10,14,24,0.72)", color: "#F8FAFC" }}
                                onClick={() => setEditingGameExe(featuredCard.exe_name)}
                              >
                                <Settings size={13} style={{ verticalAlign: "middle", marginRight: 5 }} />
                                {fr ? "Edit Profile" : "Configure"}
                              </button>
                              <button
                                type="button"
                                className="seg-btn"
                                disabled={Boolean(shufflingCovers[featuredCard.key])}
                                style={{ padding: "9px 12px", fontSize: 12, background: "rgba(10,14,24,0.68)", color: "#F8FAFC" }}
                                title="Cycle alternative studio / poster art for this game"
                                onClick={() => void shuffleGameCover(featuredCard.name, featuredCard.exe_name, true)}
                              >
                                <Sparkles size={13} style={{ verticalAlign: "middle", marginRight: 4, color: "var(--accent)" }} />
                                {shufflingCovers[featuredCard.key] ? "Fetching…" : "New Art"}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* TALL 2:3 STUDIO VERTICAL BOX-ART POSTER GRID */}
                    <div className="game-poster-grid" style={{ marginBottom: 16 }}>
                      {cards.map((card) => {
                        const r = card.rule;
                        const isLive =
                          tel.active_auto_rule != null &&
                          tel.active_auto_rule.toLowerCase() === card.exe_name.toLowerCase();
                        const isSelected = featuredCard?.key === card.key;
                        const posterImg = card.cover_data_url ?? card.hero_data_url;

                        return (
                          <div
                            key={card.key}
                            className={`game-poster-card ${isLive ? "live" : r ? "armed" : ""} ${isSelected ? "selected" : ""}`}
                            onClick={() => setSelectedGameExe(card.exe_name)}
                            onDoubleClick={() => setEditingGameExe(card.exe_name)}
                          >
                            <div
                              className="game-poster-media"
                              style={{ background: bannerGradient(card.source, r?.light_color_hex) }}
                            >
                              {posterImg ? (
                                <img
                                  className="game-poster-img"
                                  src={posterImg}
                                  alt={card.name}
                                />
                              ) : (
                                <div className="game-poster-placeholder">
                                  {card.logo_data_url ? (
                                    <img src={card.logo_data_url} alt={card.name} style={{ maxWidth: "82%", maxHeight: 72, objectFit: "contain" }} />
                                  ) : (
                                    <>
                                      <Gamepad2 size={30} style={{ color: "var(--accent)", opacity: 0.7 }} />
                                      <span>{card.name}</span>
                                    </>
                                  )}
                                </div>
                              )}

                              {/* Subtle top-bottom edge vignette (keeps 80% of studio cover completely unobstructed!) */}
                              <div className="game-poster-vignette" />

                              {/* Clean minimal top bar: authentic SVG Launcher icon + Live/Armed indicator */}
                              <div className="game-poster-top">
                                <span className="game-launcher-icon" title={card.source}>
                                  {renderLauncherGlyph(card.source, 14)}
                                </span>
                                <div style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                                  {isLive ? (
                                    <span className="game-live-badge" style={{ fontSize: 9, padding: "2px 7px" }}>● LIVE</span>
                                  ) : r ? (
                                    <span className="game-armed-badge" style={{ fontSize: 9, padding: "2px 7px" }}>✓ {r.mode.toUpperCase()}</span>
                                  ) : null}
                                </div>
                              </div>

                              {/* Clean bottom caption + quick-hover actions */}
                              <div className="game-poster-bottom">
                                <div className="game-poster-caption" title={card.name}>
                                  {card.name}
                                </div>
                                <div className="game-poster-meta">
                                  {r ? (
                                    <span>
                                      {r.refresh_rate_hz ? `${r.refresh_rate_hz} Hz` : "Auto Hz"}
                                      {r.fan_preset ? ` · ${r.fan_preset.replace("_", " ")}` : ""}
                                    </span>
                                  ) : (
                                    <span>Click to spotlight · Configure</span>
                                  )}
                                </div>
                                <div className="game-poster-hover-actions">
                                  {card.exe_path && (
                                    <button
                                      type="button"
                                      className="game-mini-btn primary"
                                      title={`Launch ${card.name}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void api.launchGame(card.exe_path!);
                                      }}
                                    >
                                      ▶ Play
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className="game-mini-btn"
                                    title="Configure per-game profile"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setEditingGameExe(card.exe_name);
                                    }}
                                  >
                                    <Settings size={11} />
                                    <span>{r ? "Edit" : "Setup"}</span>
                                  </button>
                                  <button
                                    type="button"
                                    className="game-mini-btn icon-only"
                                    disabled={Boolean(shufflingCovers[card.key])}
                                    title="Try another poster art"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void shuffleGameCover(card.name, card.exe_name, true);
                                    }}
                                  >
                                    {shufflingCovers[card.key] ? "…" : <Sparkles size={11} />}
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}

                {/* COMPACT SESSION & INSTANT DISPLAY BAR BELOW GAMES */}
                <div className="grid-2" style={{ marginBottom: 0 }}>
                  <div className="card" style={{ padding: "12px 15px" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 700 }}>
                        <Gamepad2 size={14} style={{ color: "var(--accent)" }} /> Live Session & FPS HUD
                      </span>
                      <span className="status-pill accent" style={{ fontSize: 10.5 }}>
                        {tel.fps != null ? `${tel.fps} FPS (${tel.fps_source.toUpperCase()})` : "Idle Desktop"}
                      </span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, fontSize: 11.5 }}>
                      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                        <span className="status-pill" style={{ fontFamily: "monospace", fontSize: 10.5 }}>
                          App: {tel.foreground_process ?? "Desktop"}
                        </span>
                        <span className={`status-pill ${tel.active_auto_rule ? "accent" : ""}`} style={{ fontSize: 10.5 }}>
                          Rule: {tel.active_auto_rule ?? "None"}
                        </span>
                      </div>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          className={`seg-btn ${config.hud.enabled ? "active" : ""}`}
                          style={{ padding: "4px 9px", fontSize: 11 }}
                          onClick={async () =>
                            setConfig(await api.setHudConfig({ ...config.hud, enabled: !config.hud.enabled, move_mode: false }))
                          }
                        >
                          {config.hud.enabled ? "HUD On" : "HUD Off"}
                        </button>
                        <button
                          className={`seg-btn ${config.hud.game_only ? "active" : ""}`}
                          style={{ padding: "4px 9px", fontSize: 11 }}
                          title="Only show HUD automatically when a fullscreen game is detected"
                          onClick={async () =>
                            setConfig(await api.setHudConfig({ ...config.hud, game_only: !config.hud.game_only }))
                          }
                        >
                          Game-Only: {config.hud.game_only ? "On" : "Off"}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="card" style={{ padding: "12px 15px" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 700 }}>
                        <Monitor size={14} style={{ color: "var(--accent)" }} /> Quick Display Presets
                      </span>
                      <div style={{ display: "flex", gap: 5 }}>
                        {caps.supports_overdrive && (
                          <button
                            className={`seg-btn ${config.screen_overdrive ? "active" : ""}`}
                            style={{ padding: "3px 8px", fontSize: 10.5 }}
                            onClick={async () =>
                              setConfig(
                                await api.setDisplayFlags(
                                  !config.screen_overdrive,
                                  config.miniled_multizone,
                                  config.screen_auto_refresh,
                                ),
                              )
                            }
                          >
                            OD {config.screen_overdrive ? "On" : "Off"}
                          </button>
                        )}
                        <button
                          className="seg-btn"
                          style={{ padding: "3px 8px", fontSize: 10.5 }}
                          onClick={() => setPage("display")}
                        >
                          GPU: {config.gpu_mode} ↗
                        </button>
                      </div>
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                      {(["default", "fps", "rts", "racing", "cinema", "vivid", "eyecare"] as VisualMode[]).map((vm) => (
                        <button
                          key={vm}
                          className={`seg-btn ${config.visual_mode === vm ? "active" : ""}`}
                          style={{ padding: "4px 9px", fontSize: 11 }}
                          onClick={async () => {
                            try {
                              setConfig(await api.setVisual(vm, config.color_temp));
                            } catch {
                              // ignore if splendid absent
                            }
                          }}
                        >
                          {VISUAL_MODES.find((v) => v.id === vm)?.label ?? vm}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* SPACIOUS FROSTED-GLASS PER-GAME PROFILE EDITOR MODAL */}
                {editingCard && (
                  <div className="game-modal-backdrop" onClick={() => setEditingGameExe(null)}>
                    <div className="game-modal-sheet" onClick={(e) => e.stopPropagation()}>
                      {/* Banner Artwork Header with Wide Hero & Official Transparent Logo */}
                      <div
                        style={{
                          position: "relative",
                          height: 162,
                          background: bannerGradient(editingCard.source, editingCard.rule?.light_color_hex),
                          overflow: "hidden",
                          display: "flex",
                          flexDirection: "column",
                          justifyContent: "space-between",
                          padding: "14px 18px",
                        }}
                      >
                        {(editingCard.hero_data_url || editingCard.cover_data_url) && (
                          <img
                            src={editingCard.hero_data_url ?? editingCard.cover_data_url!}
                            alt={editingCard.name}
                            style={{
                              position: "absolute",
                              inset: 0,
                              width: "100%",
                              height: "100%",
                              objectFit: "cover",
                              objectPosition: "center 24%",
                              opacity: 0.92,
                            }}
                          />
                        )}
                        <div
                          style={{
                            position: "absolute",
                            inset: 0,
                            background:
                              "linear-gradient(180deg, rgba(6,9,16,0.48) 0%, rgba(6,9,16,0.22) 40%, rgba(6,9,16,0.95) 100%)",
                          }}
                        />
                        <div style={{ position: "relative", zIndex: 1, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span className="status-pill accent" style={{ background: "rgba(0,0,0,0.68)", fontSize: 10.5, display: "inline-flex", alignItems: "center", gap: 6 }}>
                            {renderLauncherGlyph(editingCard.source, 12)}
                            {editingCard.source.toUpperCase()} · WHILE PLAYING ONLY
                          </span>
                          <div style={{ display: "flex", gap: 6 }}>
                            <button
                              type="button"
                              disabled={Boolean(shufflingCovers[editingCard.key])}
                              className="seg-btn"
                              style={{ padding: "4px 9px", fontSize: 11, background: "rgba(0,0,0,0.65)", color: "#FFF" }}
                              onClick={() => void shuffleGameCover(editingCard.name, editingCard.exe_name, true)}
                            >
                              {shufflingCovers[editingCard.key] ? "Loading…" : "✨ New Art"}
                            </button>
                            <button
                              type="button"
                              className="seg-btn"
                              style={{ padding: "4px 8px", background: "rgba(0,0,0,0.65)", color: "#FFF" }}
                              onClick={() => setEditingGameExe(null)}
                            >
                              <X size={14} />
                            </button>
                          </div>
                        </div>
                        <div style={{ position: "relative", zIndex: 1 }}>
                          {editingCard.logo_data_url ? (
                            <img
                              src={editingCard.logo_data_url}
                              alt={editingCard.name}
                              style={{
                                maxHeight: 54,
                                maxWidth: 260,
                                objectFit: "contain",
                                display: "block",
                                marginBottom: 4,
                                filter: "drop-shadow(0 4px 14px rgba(0,0,0,0.9))",
                              }}
                            />
                          ) : (
                            <div style={{ fontFamily: "var(--font-display)", fontSize: 22, fontWeight: 800, color: "#FFFFFF" }}>
                              {editingCard.name}
                            </div>
                          )}
                          <div style={{ fontSize: 11, fontFamily: "monospace", color: "rgba(226,232,240,0.85)" }}>
                            {editingCard.exe_name} — auto-restores your normal settings when closed
                          </div>
                        </div>
                      </div>

                      {/* Spacious 2-Column Per-Game Settings */}
                      <div style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: 14 }}>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                          <label style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                            <span style={{ color: "var(--text-secondary)", fontSize: 11.5, fontWeight: 700 }}>Power Mode</span>
                            <select
                              className="select-input"
                              value={editingCard.rule?.mode ?? "turbo"}
                              onChange={(e) => updateCardRule(editingCard, { mode: e.target.value as PerformanceMode })}
                            >
                              <option value="silent">Silent</option>
                              <option value="balanced">Balanced</option>
                              <option value="turbo">Turbo</option>
                              <option value="custom">Custom</option>
                            </select>
                          </label>
                          <label style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                            <span style={{ color: "var(--text-secondary)", fontSize: 11.5, fontWeight: 700 }}>Fan Cooling Mode</span>
                            <select
                              className="select-input"
                              value={editingCard.rule?.fan_preset ?? ""}
                              onChange={(e) => updateCardRule(editingCard, { fan_preset: e.target.value || null })}
                            >
                              <option value="">Keep Current</option>
                              <option value="bios">BIOS Auto</option>
                              <option value="whisper">Whisper Quiet</option>
                              <option value="balanced">Balanced Cool</option>
                              <option value="gaming_chill">Gaming Chill</option>
                              <option value="max_cool">Max Cool</option>
                              <option value="full_blast">Full Blast 100%</option>
                            </select>
                          </label>
                        </div>

                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                          <label style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                            <span style={{ color: "var(--text-secondary)", fontSize: 11.5, fontWeight: 700 }}>Refresh Rate</span>
                            <select
                              className="select-input"
                              value={editingCard.rule?.refresh_rate_hz ?? 0}
                              onChange={(e) => updateCardRule(editingCard, { refresh_rate_hz: Number(e.target.value) || null })}
                            >
                              <option value={0}>Keep Current</option>
                              {caps.display.available_hz.map((hz) => (
                                <option key={hz} value={hz}>{hz} Hz</option>
                              ))}
                            </select>
                          </label>
                          <label style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                            <span style={{ color: "var(--text-secondary)", fontSize: 11.5, fontWeight: 700 }}>Keyboard Brightness</span>
                            <select
                              className="select-input"
                              value={editingCard.rule?.keyboard_brightness ?? -1}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                updateCardRule(editingCard, { keyboard_brightness: v < 0 ? null : v });
                              }}
                            >
                              <option value={-1}>Keep Current</option>
                              {[0, 1, 2, 3].map((l) => (
                                <option key={l} value={l}>{BRIGHTNESS_LABELS[l]}</option>
                              ))}
                            </select>
                          </label>
                        </div>

                        <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 12, alignItems: "end" }}>
                          <label style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                            <span style={{ color: "var(--text-secondary)", fontSize: 11.5, fontWeight: 700 }}>
                              Keyboard Light Effect (While Playing)
                            </span>
                            <select
                              className="select-input"
                              value={editingCard.rule?.light_mode ?? ""}
                              onChange={(e) =>
                                updateCardRule(editingCard, { light_mode: (e.target.value || null) as AuraMode | null })
                              }
                            >
                              <option value="">Keep Current</option>
                              <option value="static">Static Colour</option>
                              <option value="breathe">Breathe</option>
                              <option value="keypressripple">Keypress Ripple</option>
                              <option value="ambientsync">Screen Sync</option>
                              <option value="tempgradient">Temp Gradient</option>
                              <option value="audiopulse">Audio Pulse</option>
                              <option value="colorcycle">Color Cycle</option>
                            </select>
                          </label>
                          <label style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                            <span style={{ color: "var(--text-secondary)", fontSize: 11.5, fontWeight: 700 }}>KB Colour</span>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <input
                                type="color"
                                value={editingCard.rule?.light_color_hex ?? "#D91E41"}
                                onChange={(e) =>
                                  updateCardRule(editingCard, {
                                    light_color_hex: e.target.value.toUpperCase(),
                                    light_mode: editingCard.rule?.light_mode ?? "static",
                                  })
                                }
                                style={{ width: 42, height: 34, border: "none", background: "transparent", cursor: "pointer" }}
                              />
                              {editingCard.rule?.light_color_hex && (
                                <button
                                  className="seg-btn"
                                  style={{ padding: "5px 8px", fontSize: 11 }}
                                  onClick={() => updateCardRule(editingCard, { light_color_hex: null })}
                                >
                                  Clear
                                </button>
                              )}
                            </div>
                          </label>
                        </div>

                        <label style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                          <span style={{ color: "var(--text-secondary)", fontSize: 11.5, fontWeight: 700 }}>
                            GameVisual Display Preset (While Playing)
                          </span>
                          <select
                            className="select-input"
                            value={editingCard.rule?.visual_mode ?? ""}
                            onChange={(e) =>
                              updateCardRule(editingCard, { visual_mode: (e.target.value || null) as VisualMode | null })
                            }
                          >
                            <option value="">Keep Current</option>
                            {VISUAL_MODES.map((v) => (
                              <option key={v.id} value={v.id}>{v.label}</option>
                            ))}
                          </select>
                        </label>

                        {/* Modal Footer Actions */}
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 8,
                            paddingTop: 10,
                            borderTop: "1px solid var(--border-subtle)",
                          }}
                        >
                          <div>
                            {editingCard.rule ? (
                              <button
                                className="seg-btn"
                                style={{ color: "#FF7D75", padding: "7px 12px", fontSize: 12 }}
                                onClick={() => void handleRemoveAppRule(editingCard.rule!.process_name)}
                              >
                                <Trash2 size={12} style={{ verticalAlign: "middle", marginRight: 5 }} /> Remove Profile
                              </button>
                            ) : (
                              <button
                                className="seg-btn"
                                style={{ padding: "7px 12px", fontSize: 12 }}
                                onClick={() => updateCardRule(editingCard, {})}
                              >
                                + Arm Default Turbo Profile
                              </button>
                            )}
                          </div>
                          <div style={{ display: "flex", gap: 8 }}>
                            {editingCard.exe_path && (
                              <button
                                className="seg-btn"
                                style={{ padding: "7px 14px", fontSize: 12 }}
                                onClick={() => void api.launchGame(editingCard.exe_path!)}
                              >
                                ▶ Launch Game
                              </button>
                            )}
                            <button
                              className="seg-btn active"
                              style={{ padding: "7px 18px", fontSize: 12 }}
                              onClick={() => setEditingGameExe(null)}
                            >
                              Done
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

        {/* ==================== PERFORMANCE & COOLING VISUAL STUDIO ==================== */}
        {page === "performance" && (() => {
          const cpuTemp = tel.cpu_temp_c ?? 0;
          const gpuTemp = tel.gpu_temp_c;
          const cpuWatts = tel.cpu_watts ?? 0;
          const gpuWatts = tel.gpu_watts ?? 0;
          const headroomC = Math.max(0, Math.round(activeProfile.cpu_temp_limit_c - cpuTemp));
          const maxScaleW = Math.max(activeProfile.fppt_watts, 120);
          const splPct = Math.min(100, Math.round((activeProfile.spl_watts / maxScaleW) * 100));
          const spptPct = Math.min(100, Math.round((activeProfile.sppt_watts / maxScaleW) * 100));
          const fpptPct = Math.min(100, Math.round((activeProfile.fppt_watts / maxScaleW) * 100));
          const liveDrawPct = Math.min(100, Math.round((cpuWatts / maxScaleW) * 100));

          const cpuRpm = tel.cpu_fan_rpm ?? 0;
          const gpuRpm = tel.gpu_fan_rpm ?? 0;
          const cpuSpinSec =
            cpuRpm > 100 ? Math.max(0.32, Math.min(2.6, 5200 / cpuRpm)) : 0;
          const gpuSpinSec =
            gpuRpm > 100 ? Math.max(0.32, Math.min(2.6, 5200 / gpuRpm)) : 0;

          const modeCards: {
            id: PerformanceMode;
            label: string;
            loreTag: string;
            desc: string;
            prof: PowerProfileConfig;
            badgeColor: string;
          }[] = [
            {
              id: "silent",
              label: "Silent",
              loreTag: formatPerfLabel(config.theme, "silent", customThemes),
              desc: "Whisper-quiet acoustics & max battery",
              prof: config.silent_profile,
              badgeColor: "#38BDF8",
            },
            {
              id: "balanced",
              label: "Balanced",
              loreTag: formatPerfLabel(config.theme, "balanced", customThemes),
              desc: "Adaptive everyday speed & thermals",
              prof: config.balanced_profile,
              badgeColor: "var(--accent)",
            },
            {
              id: "turbo",
              label: "Turbo",
              loreTag: formatPerfLabel(config.theme, "turbo", customThemes),
              desc: "Unleashed wattage & peak FPS cooling",
              prof: config.turbo_profile,
              badgeColor: "#F97316",
            },
            {
              id: "custom",
              label: "Custom",
              loreTag: "Manual Tune",
              desc: "Your bespoke wattage & fan curves",
              prof: config.custom_profile,
              badgeColor: "var(--accent-2)",
            },
          ];

          const fanPresets = [
            {
              id: "bios",
              label: "BIOS Auto",
              desc: "ASUS factory fans",
              pts: [8, 12, 22, 36, 54, 72],
            },
            {
              id: "whisper",
              label: "Whisper Quiet",
              desc: "Silent study & media",
              pts: [0, 0, 8, 18, 34, 58],
            },
            {
              id: "balanced",
              label: "Balanced Cool",
              desc: "Quiet idle, smooth ramp",
              pts: [0, 12, 24, 40, 62, 85],
            },
            {
              id: "gaming_chill",
              label: "Gaming Chill",
              desc: "Early ramp (-10°C)",
              pts: [15, 28, 46, 66, 84, 100],
            },
            {
              id: "max_cool",
              label: "Turbo Blast",
              desc: "Aggressive peak cool",
              pts: [25, 42, 62, 80, 94, 100],
            },
            {
              id: "full_blast",
              label: "Full Blast 100%",
              desc: "Instant max cooldown",
              pts: [100, 100, 100, 100, 100, 100],
            },
          ] as const;

          const renderTurbineSvg = (rpm: number, spinSec: number, strokeCol: string, label: string) => (
            <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
              <div className="perf-turbine-ring" style={{ borderColor: rpm > 100 ? strokeCol : "var(--border-subtle)" }}>
                <svg
                  width="42"
                  height="42"
                  viewBox="0 0 42 42"
                  className={spinSec > 0 ? "perf-rotor-spin" : undefined}
                  style={spinSec > 0 ? { animationDuration: `${spinSec.toFixed(2)}s` } : undefined}
                >
                  <circle cx="21" cy="21" r="18" fill="none" stroke={strokeCol} strokeOpacity="0.22" strokeWidth="1.5" />
                  {[0, 60, 120, 180, 240, 300].map((deg) => (
                    <path
                      key={deg}
                      d="M21 21 C24 14, 29 10, 25 5 C20 6, 17 13, 21 21 Z"
                      fill={strokeCol}
                      fillOpacity={rpm > 100 ? 0.85 : 0.35}
                      transform={`rotate(${deg} 21 21)`}
                    />
                  ))}
                  <circle cx="21" cy="21" r="4.2" fill="var(--bg-card)" stroke={strokeCol} strokeWidth="1.8" />
                </svg>
              </div>
              <div>
                <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--text-muted)" }}>
                  {label}
                </div>
                <div style={{ fontFamily: "var(--font-display)", fontSize: 17, fontWeight: 800, color: "var(--text-primary)", fontVariantNumeric: "tabular-nums" }}>
                  {rpm > 0 ? `${rpm.toLocaleString()} RPM` : "0 RPM · Idle"}
                </div>
              </div>
            </div>
          );

          return (
          <div>
            <div className="page-header">
              <div>
                <h1 className="page-title">Performance & Cooling</h1>
                <div className="page-subtitle">
                  ASUS ATKACPI thermal profiles, live PPT wattage envelope, and interactive 8-point fan engineering.
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                <span className="status-pill accent">
                  {activeProfile.apply_custom_fans ? "Custom Fan Curves Active" : "Factory BIOS Auto Fans"}
                </span>
                <span className={`status-pill ${caps.pawn_status === "available" ? "accent" : ""}`}>
                  PawnIO: {caps.pawn_status.replace("_", " ")}
                </span>
              </div>
            </div>

            {/* TOP 4-CARD THERMAL MODE DECK (FULL WIDTH, ZERO DEAD SPACE) */}
            <div className="perf-mode-deck">
              {modeCards.map((mc) => {
                const isActive = config.performance_mode === mc.id;
                return (
                  <button
                    key={mc.id}
                    type="button"
                    className={`perf-mode-tile ${isActive ? "active" : ""}`}
                    style={{ "--mode-accent": mc.badgeColor } as React.CSSProperties}
                    onClick={async () => setConfig(await api.setPerformanceMode(mc.id))}
                  >
                    <div className="perf-mode-top">
                      <span className="perf-mode-icon">
                        {mc.id === "silent" ? (
                          <Sun size={15} />
                        ) : mc.id === "balanced" ? (
                          <Zap size={15} />
                        ) : mc.id === "turbo" ? (
                          <Flame size={15} />
                        ) : (
                          <Settings size={15} />
                        )}
                      </span>
                      <span className="perf-mode-pill">
                        {mc.prof.spl_watts}W · {mc.prof.cpu_temp_limit_c}°C
                      </span>
                    </div>
                    <div className="perf-mode-name">
                      {mc.label}
                      {mc.loreTag.toLowerCase() !== mc.label.toLowerCase() && (
                        <span className="perf-mode-lore"> · {mc.loreTag}</span>
                      )}
                    </div>
                    <div className="perf-mode-desc">{mc.desc}</div>
                    <div className="perf-mode-bars">
                      <span style={{ width: `${Math.min(100, Math.round((mc.prof.spl_watts / 120) * 100))}%` }} />
                    </div>
                  </button>
                );
              })}
            </div>

            {/* LIVE THERMAL & POWER TELEMETRY COCKPIT */}
            <div className="perf-cockpit-grid">
              {/* LEFT: LIVE POWER ENVELOPE & WATTAGE FLOW */}
              <div className="card" style={{ padding: "14px 18px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 10 }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, fontWeight: 700 }}>
                    <Zap size={14} style={{ color: "var(--accent)" }} /> Live CPU Power Envelope
                  </span>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <span className="status-pill accent" style={{ fontSize: 10.5 }}>
                      Draw: {cpuWatts.toFixed(0)} W
                    </span>
                    <span className="status-pill" style={{ fontSize: 10.5 }}>
                      GPU Boost: +{activeProfile.gpu_boost_watts} W
                    </span>
                    {caps.is_amd_cpu && activeProfile.cpu_undervolt_mv !== 0 && (
                      <span className="status-pill accent" style={{ fontSize: 10.5 }}>
                        CO {activeProfile.cpu_undervolt_mv}
                      </span>
                    )}
                  </div>
                </div>

                {/* Stepped SPL / sPPT / fPPT Visual Envelope Track */}
                <div className="perf-envelope-track">
                  <div className="perf-env-band fppt" style={{ width: `${fpptPct}%` }} title={`fPPT Instant Peak: ${activeProfile.fppt_watts} W`} />
                  <div className="perf-env-band sppt" style={{ width: `${spptPct}%` }} title={`sPPT 2-Min Boost: ${activeProfile.sppt_watts} W`} />
                  <div className="perf-env-band spl" style={{ width: `${splPct}%` }} title={`SPL Sustained: ${activeProfile.spl_watts} W`} />
                  <div className="perf-env-live" style={{ width: `${Math.max(4, liveDrawPct)}%` }} />
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8, marginTop: 10 }}>
                  <div className="perf-stat-chip">
                    <span className="perf-stat-k">SPL Sustained</span>
                    <strong className="perf-stat-v">{activeProfile.spl_watts} W</strong>
                  </div>
                  <div className="perf-stat-chip">
                    <span className="perf-stat-k">sPPT 2-Min</span>
                    <strong className="perf-stat-v">{activeProfile.sppt_watts} W</strong>
                  </div>
                  <div className="perf-stat-chip">
                    <span className="perf-stat-k">fPPT 10s Peak</span>
                    <strong className="perf-stat-v">{activeProfile.fppt_watts} W</strong>
                  </div>
                </div>
              </div>

              {/* RIGHT: LIVE DUAL-TURBINE COOLING TELEMETRY */}
              <div className="card" style={{ padding: "14px 18px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 10 }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, fontWeight: 700 }}>
                    <Flame size={14} style={{ color: "var(--accent-2)" }} /> Live Thermal & Fan Telemetry
                  </span>
                  <span className="status-pill accent" style={{ fontSize: 10.5 }}>
                    {cpuTemp > 0 ? `${headroomC}°C Headroom to ${activeProfile.cpu_temp_limit_c}°C` : `Limit ${activeProfile.cpu_temp_limit_c}°C`}
                  </span>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12, alignItems: "center" }}>
                  <div className="perf-turbine-box">
                    {renderTurbineSvg(cpuRpm, cpuSpinSec, "var(--accent)", `CPU · ${cpuTemp > 0 ? `${Math.round(cpuTemp)}°C` : "--°C"}`)}
                  </div>
                  <div className="perf-turbine-box">
                    {renderTurbineSvg(
                      gpuRpm,
                      gpuSpinSec,
                      "var(--accent-2)",
                      gpuTemp != null ? `GPU · ${Math.round(gpuTemp)}°C · ${gpuWatts.toFixed(0)}W` : "GPU · Eco / Asleep",
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid-2">
              <div className="card">
                <div className="card-title" style={{ justifyContent: "space-between" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                    <Cpu size={15} style={{ color: "var(--accent)" }} /> CPU Power & Thermal Limits
                  </span>
                  <span className="status-pill accent" style={{ fontSize: 10.5, textTransform: "uppercase" }}>
                    {config.performance_mode}
                  </span>
                </div>
                <div className="setting-row">
                  <div>
                    <div className="setting-label">
                      {caps.is_amd_cpu ? "Sustained CPU Power (SPL)" : "Sustained CPU Power (PL1)"}
                    </div>
                    <div className="setting-desc">Continuous wattage limit during long gaming or rendering. Lower = cooler & quieter.</div>
                  </div>
                  <div className="slider-wrap">
                    <input
                      type="range"
                      min={15}
                      max={120}
                      value={activeProfile.spl_watts}
                      onChange={(e) => void updateProfileField({ spl_watts: Number(e.target.value) })}
                    />
                    <span className="perf-val-badge">{activeProfile.spl_watts} W</span>
                  </div>
                </div>
                <div className="setting-row">
                  <div>
                    <div className="setting-label">
                      {caps.is_amd_cpu ? "Short Boost Power (sPPT)" : "Short Boost Power (PL2)"}
                    </div>
                    <div className="setting-desc">Short-duration boost ceiling for heavy scenes & level loads.</div>
                  </div>
                  <div className="slider-wrap">
                    <input
                      type="range"
                      min={20}
                      max={140}
                      value={activeProfile.sppt_watts}
                      onChange={(e) => void updateProfileField({ sppt_watts: Number(e.target.value) })}
                    />
                    <span className="perf-val-badge">{activeProfile.sppt_watts} W</span>
                  </div>
                </div>
                {caps.is_amd_cpu && (
                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Instant Peak Power (fPPT)</div>
                      <div className="setting-desc">10-second burst ceiling for snappy app launches & sudden spikes.</div>
                    </div>
                    <div className="slider-wrap">
                      <input
                        type="range"
                        min={25}
                        max={160}
                        value={activeProfile.fppt_watts}
                        onChange={(e) => void updateProfileField({ fppt_watts: Number(e.target.value) })}
                      />
                      <span className="perf-val-badge">{activeProfile.fppt_watts} W</span>
                    </div>
                  </div>
                )}
                <div className="setting-row">
                  <div>
                    <div className="setting-label">CPU Temperature Limit</div>
                    <div className="setting-desc">Firmware thermal ceiling (pushed via ATKACPI)</div>
                  </div>
                  <div className="slider-wrap">
                    <input
                      type="range"
                      min={70}
                      max={98}
                      value={activeProfile.cpu_temp_limit_c}
                      onChange={(e) => void updateProfileField({ cpu_temp_limit_c: Number(e.target.value) })}
                    />
                    <span
                      className="perf-val-badge"
                      style={{
                        color: activeProfile.cpu_temp_limit_c >= 92 ? "#F97316" : undefined,
                      }}
                    >
                      {activeProfile.cpu_temp_limit_c}°C
                    </span>
                  </div>
                </div>
                <div className="setting-row">
                  <div>
                    <div className="setting-label">CPU Boost Mode</div>
                    <div className="setting-desc">Windows turbo boost behaviour · Disabled drops 10–15°C</div>
                  </div>
                  <select
                    className="select-input"
                    value={activeProfile.cpu_boost ?? "efficient_aggressive"}
                    onChange={(e) => void updateProfileField({ cpu_boost: e.target.value as CpuBoostMode })}
                  >
                    {CPU_BOOST_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                {caps.is_amd_cpu && (
                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Ryzen Undervolt (Curve Optimizer)</div>
                      <div className="setting-desc">
                        {caps.pawn_status === "available"
                          ? "All-core SMU offset via PawnIO (-5 to -20 recommended)"
                          : `Requires PawnIO driver + Admin (status: ${caps.pawn_status.replace("_", " ")})`}
                      </div>
                    </div>
                    <div className="slider-wrap" style={{ gap: 8 }}>
                      {caps.pawn_status !== "available" && (
                        <button
                          type="button"
                          className="seg-btn active"
                          style={{ padding: "4px 10px", fontSize: 11, whiteSpace: "nowrap" }}
                          disabled={prereqBusy !== null}
                          onClick={() => void handleInstallPrereq("pawnio")}
                        >
                          <Download size={11} style={{ verticalAlign: "middle", marginRight: 4 }} />
                          {prereqBusy === "pawnio" ? "Installing…" : "Install PawnIO"}
                        </button>
                      )}
                      <input
                        type="range"
                        min={-30}
                        max={0}
                        step={5}
                        value={activeProfile.cpu_undervolt_mv}
                        disabled={caps.pawn_status !== "available"}
                        onChange={(e) => void updateProfileField({ cpu_undervolt_mv: Number(e.target.value) })}
                      />
                      <span className="perf-val-badge">
                        {activeProfile.cpu_undervolt_mv === 0 ? "Stock" : `${activeProfile.cpu_undervolt_mv} CO`}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div className="card">
                <div className="card-title" style={{ justifyContent: "space-between" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                    <Zap size={15} style={{ color: "var(--accent-2)" }} /> GPU Boost, Clocks & Fan Presets
                  </span>
                  {tel.gpu_core_clock_mhz != null && (
                    <span className="status-pill accent" style={{ fontSize: 10.5 }}>
                      {tel.gpu_core_clock_mhz} MHz · {tel.gpu_watts?.toFixed(0) ?? 0}W{tel.gpu_watts_real ? " NVML" : ""}
                    </span>
                  )}
                </div>
                <div className="setting-row">
                  <div>
                    <div className="setting-label">GPU Dynamic Boost</div>
                    <div className="setting-desc">Additional wattage allocated to dGPU (ATKACPI)</div>
                  </div>
                  <div className="slider-wrap">
                    <input
                      type="range"
                      min={0}
                      max={25}
                      value={activeProfile.gpu_boost_watts}
                      onChange={(e) => void updateProfileField({ gpu_boost_watts: Number(e.target.value) })}
                    />
                    <span className="perf-val-badge">+{activeProfile.gpu_boost_watts} W</span>
                  </div>
                </div>
                <div className="setting-row">
                  <div>
                    <div className="setting-label">GPU Temperature Target</div>
                    <div className="setting-desc">Dedicated GPU thermal throttle ceiling (ATKACPI)</div>
                  </div>
                  <div className="slider-wrap">
                    <input
                      type="range"
                      min={70}
                      max={87}
                      value={activeProfile.gpu_temp_target_c}
                      onChange={(e) => void updateProfileField({ gpu_temp_target_c: Number(e.target.value) })}
                    />
                    <span className="perf-val-badge">{activeProfile.gpu_temp_target_c}°C</span>
                  </div>
                </div>
                {caps.is_nvidia_gpu !== false && (
                  <div className="setting-row">
                    <div>
                      <div className="setting-label">GPU Core Clock Cap</div>
                      <div className="setting-desc">Optional NVIDIA NVML boost ceiling for cooler, quieter gaming (0 = Stock)</div>
                    </div>
                    <div className="slider-wrap">
                      <input
                        type="range"
                        min={0}
                        max={2600}
                        step={50}
                        value={activeProfile.gpu_clock_limit_mhz ?? 0}
                        onChange={(e) => {
                          const raw = Number(e.target.value);
                          const next = raw > 0 && raw < 900 ? 900 : raw;
                          void updateProfileField({ gpu_clock_limit_mhz: next });
                        }}
                      />
                      <span className="perf-val-badge">
                        {(activeProfile.gpu_clock_limit_mhz ?? 0) === 0 ? "Stock" : `${activeProfile.gpu_clock_limit_mhz} MHz`}
                      </span>
                    </div>
                  </div>
                )}
                <div className="setting-row">
                  <div>
                    <div className="setting-label">Apply Custom Fan Curves</div>
                    <div className="setting-desc">
                      {activeProfile.apply_custom_fans
                        ? "Active: ASUS BIOS is following your custom 8-point curves below."
                        : "Off: ASUS factory BIOS Auto is controlling your fans automatically."}
                    </div>
                  </div>
                  <button
                    className={`toggle ${activeProfile.apply_custom_fans ? "on" : ""}`}
                    onClick={async () => {
                      const nextOn = !activeProfile.apply_custom_fans;
                      await updateProfileField({ apply_custom_fans: nextOn });
                      setFanStatusMsg(
                        nextOn
                          ? "✓ Custom CPU & GPU fan curves pushed live to ASUS BIOS"
                          : "Restored factory ASUS BIOS Auto fan control",
                      );
                    }}
                  />
                </div>
                <div style={{ marginTop: 10 }}>
                  <div className="setting-label" style={{ marginBottom: 7 }}>1-Click Cooling & Fan Presets</div>
                  <div className="perf-presets-grid">
                    {fanPresets.map((p) => {
                      const pathPts = p.pts
                        .map((v, idx) => `${idx === 0 ? "M" : "L"} ${(idx * 14).toFixed(0)} ${(24 - (v / 100) * 20).toFixed(1)}`)
                        .join(" ");
                      const isBiosActive = p.id === "bios" && !activeProfile.apply_custom_fans;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          className={`perf-preset-card ${isBiosActive ? "active" : ""}`}
                          onClick={async () => {
                            setConfig(await api.applyFanPreset(p.id));
                            setFanStatusMsg(`✓ Applied "${p.label}" cooling mode to ${config.performance_mode.toUpperCase()} profile`);
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                            <div style={{ fontWeight: 700, fontSize: 11.5 }}>{p.label}</div>
                            <svg width="72" height="26" viewBox="0 0 72 26" style={{ flexShrink: 0 }}>
                              <path
                                d={`${pathPts} L 70 25 L 0 25 Z`}
                                fill="var(--accent)"
                                fillOpacity="0.16"
                              />
                              <path
                                d={pathPts}
                                fill="none"
                                stroke={p.id === "full_blast" ? "#F97316" : "var(--accent)"}
                                strokeWidth="1.9"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                          </div>
                          <div style={{ fontSize: 10, color: "var(--text-muted)", marginTop: 2 }}>{p.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                  {fanStatusMsg && (
                    <div style={{ fontSize: 11.5, color: "var(--accent)", marginTop: 8, fontWeight: 600 }}>
                      {fanStatusMsg}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="grid-2" style={{ marginTop: 2 }}>
              <FanCurveEditor
                title="CPU Fan Curve"
                subtitle="Drag dots vertically or tap − / + below · Controls left processor fan"
                curve={activeProfile.cpu_fan}
                currentTempC={tel.cpu_temp_c}
                currentRpm={tel.cpu_fan_rpm}
                accentVar="var(--accent)"
                onChange={(c) => void handleFanCurve("cpu", c)}
              />
              <FanCurveEditor
                title="GPU Fan Curve"
                subtitle="Drag dots vertically or tap − / + below · Controls right graphics fan"
                curve={activeProfile.gpu_fan}
                currentTempC={tel.gpu_temp_c}
                currentRpm={tel.gpu_fan_rpm}
                accentVar="var(--accent-2)"
                onChange={(c) => void handleFanCurve("gpu", c)}
              />
            </div>
          </div>
          );
        })()}

        {/* ==================== DISPLAY & OVERLAY PAGE ==================== */}
        {page === "display" && (() => {
          const isEcoActive =
            tel.hw_gpu_eco === true ||
            config.gpu_mode === "eco" ||
            (config.gpu_mode === "optimized" && tel.power_source === "battery");
          const isUltimateActive = tel.hw_gpu_mux_ultimate === true || config.gpu_mode === "ultimate";
          const visualFilterCss = (() => {
            const bright = 0.52 + (config.screen_brightness / 100) * 0.58;
            const warmOffset = (50 - config.color_temp) / 50; // +1 warmest, -1 coldest
            const sepia = warmOffset > 0 ? warmOffset * 0.28 : 0;
            const hueRot = warmOffset < 0 ? Math.round(warmOffset * 14) : 0;
            switch (config.visual_mode) {
              case "fps":
                return `brightness(${(bright * 1.12).toFixed(2)}) contrast(1.18) saturate(1.12) sepia(${sepia.toFixed(2)}) hue-rotate(${hueRot}deg)`;
              case "vivid":
                return `brightness(${bright.toFixed(2)}) contrast(1.12) saturate(1.42) sepia(${sepia.toFixed(2)}) hue-rotate(${hueRot}deg)`;
              case "cinema":
                return `brightness(${(bright * 0.96).toFixed(2)}) contrast(1.22) saturate(1.15) sepia(${(sepia + 0.08).toFixed(2)})`;
              case "rts":
                return `brightness(${(bright * 1.04).toFixed(2)}) contrast(1.12) saturate(1.26) sepia(${sepia.toFixed(2)})`;
              case "racing":
                return `brightness(${(bright * 1.06).toFixed(2)}) contrast(1.15) saturate(1.18) hue-rotate(${hueRot}deg)`;
              case "scenery":
                return `brightness(${(bright * 1.05).toFixed(2)}) contrast(1.08) saturate(1.34)`;
              case "eyecare":
                return `brightness(${(bright * 0.92).toFixed(2)}) sepia(0.36) saturate(0.88)`;
              default:
                return `brightness(${bright.toFixed(2)}) sepia(${sepia.toFixed(2)}) hue-rotate(${hueRot}deg)`;
            }
          })();

          const cornerPosStyle: React.CSSProperties =
            config.hud.corner === "top-left"
              ? { top: 8, left: 8 }
              : config.hud.corner === "bottom-left"
                ? { bottom: 8, left: 8 }
                : config.hud.corner === "bottom-right"
                  ? { bottom: 8, right: 8 }
                  : { top: 8, right: 8 };

          return (
          <div>
            <div className="page-header">
              <div>
                <h1 className="page-title">Display, GPU & Floating HUD</h1>
                <div className="page-subtitle">
                  {caps.display.width}×{caps.display.height} @ {caps.display.current_hz} Hz · Live colour, MUX routing & HUD visual studio
                </div>
              </div>
              <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
                <span className="status-pill accent">{caps.display.current_hz} Hz {config.screen_overdrive ? "· 3ms OD" : ""}</span>
                <span className="status-pill">GameVisual: {config.visual_mode.toUpperCase()}</span>
              </div>
            </div>

            {/* TOP HERO VISUAL COCKPIT: LIVE PANEL COLOUR PREVIEW + ANIMATED GPU SIGNAL ROUTING */}
            <div className="display-hero-grid">
              {/* LEFT: LIVE MINI LAPTOP DISPLAY PREVIEW */}
              <div className="card" style={{ padding: "14px 16px" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 700 }}>
                    <Monitor size={14} style={{ color: "var(--accent)" }} /> Live Panel Preview
                  </span>
                  <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                    {config.screen_brightness}% Brightness · {colorTempLabel(config.color_temp)}
                  </span>
                </div>
                <div
                  style={{
                    position: "relative",
                    height: 118,
                    borderRadius: 11,
                    border: "2px solid var(--border-strong)",
                    overflow: "hidden",
                    background:
                      "radial-gradient(circle at 22% 30%, var(--accent) 0%, transparent 52%), radial-gradient(circle at 82% 70%, var(--accent-2) 0%, transparent 54%), linear-gradient(135deg, #0D1222 0%, #1A233A 55%, #0A0E1A 100%)",
                    filter: visualFilterCss,
                    transition: "filter 0.25s ease",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    padding: "10px 13px",
                  }}
                >
                  {/* Simulated horizon waves inside mini monitor */}
                  <svg viewBox="0 0 360 110" preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0.32 }}>
                    <path d="M0 82 Q 90 42, 180 74 T 360 58 L 360 110 L 0 110 Z" fill="var(--accent)" />
                    <path d="M0 94 Q 110 68, 220 88 T 360 72 L 360 110 L 0 110 Z" fill="var(--accent-2)" />
                  </svg>
                  <div style={{ position: "relative", zIndex: 1, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: 10, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: "rgba(0,0,0,0.58)", color: "#FFF" }}>
                      {caps.display.width}×{caps.display.height} · {caps.display.current_hz} Hz
                    </span>
                    <span style={{ fontSize: 10, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: "rgba(0,0,0,0.58)", color: "var(--accent)" }}>
                      {config.visual_mode.toUpperCase()}{config.screen_overdrive ? " · OD 3ms" : ""}
                    </span>
                  </div>
                  <div style={{ position: "relative", zIndex: 1, display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
                    <div style={{ fontSize: 11.5, fontWeight: 700, color: "#FFFFFF", textShadow: "0 1px 6px rgba(0,0,0,0.8)" }}>
                      Adjust Brightness, GameVisual & Colour Temp to preview live
                    </div>
                  </div>
                </div>
              </div>

              {/* RIGHT: LIVE ANIMATED GPU SIGNAL ROUTING DIAGRAM */}
              <div className="card" style={{ padding: "14px 16px" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 700 }}>
                    <Cpu size={14} style={{ color: "var(--accent-2)" }} /> Live GPU Signal Path
                  </span>
                  <span className="status-pill accent" style={{ fontSize: 10.5 }}>
                    {isUltimateActive
                      ? "MUX Direct (dGPU → Panel)"
                      : isEcoActive
                        ? "iGPU Only (dGPU Asleep)"
                        : caps.is_amd_dgpu
                          ? "Hybrid SmartShift"
                          : caps.is_nvidia_gpu === false
                            ? "Hybrid Graphics"
                            : "Hybrid Optimus"}
                  </span>
                </div>
                <svg viewBox="0 0 460 118" style={{ width: "100%", height: 118, display: "block" }}>
                  {/* Integrated GPU Node */}
                  <rect
                    x="10"
                    y="12"
                    width="116"
                    height="40"
                    rx="9"
                    fill="var(--bg-sunken)"
                    stroke={!isUltimateActive ? "var(--accent)" : "var(--border-subtle)"}
                    strokeWidth={!isUltimateActive ? "1.8" : "1.2"}
                    opacity={!isUltimateActive ? 1 : 0.48}
                  />
                  <text x="68" y="29" textAnchor="middle" fill="var(--text-primary)" fontSize="10.5" fontWeight="800">
                    {shortGpuLabel(caps.igpu_name, caps.is_amd_cpu ? "AMD Radeon iGPU" : "Intel iGPU")}
                  </text>
                  <text x="68" y="43" textAnchor="middle" fill={!isUltimateActive ? "var(--accent)" : "var(--text-muted)"} fontSize="9.5" fontWeight="700">
                    {!isUltimateActive ? "ACTIVE · LOW POWER" : "BYPASSED"}
                  </text>

                  {/* Dedicated GPU Node */}
                  <rect
                    x="10"
                    y="66"
                    width="116"
                    height="40"
                    rx="9"
                    fill="var(--bg-sunken)"
                    stroke={!isEcoActive ? "var(--accent-2)" : "var(--border-subtle)"}
                    strokeWidth={!isEcoActive ? "1.8" : "1.2"}
                    opacity={!isEcoActive ? 1 : 0.45}
                  />
                  <text x="68" y="83" textAnchor="middle" fill="var(--text-primary)" fontSize="10.5" fontWeight="800">
                    {shortGpuLabel(caps.dgpu_name, "Dedicated dGPU")}
                  </text>
                  <text x="68" y="97" textAnchor="middle" fill={!isEcoActive ? "var(--accent-2)" : "var(--text-muted)"} fontSize="9.5" fontWeight="700">
                    {isEcoActive ? "POWERED OFF · 0W" : isUltimateActive ? "DIRECT MUX" : "HYBRID RENDER"}
                  </text>

                  {/* Router / MUX Switch Node */}
                  <rect x="192" y="37" width="84" height="44" rx="10" fill="var(--bg-sunken)" stroke="var(--border-strong)" strokeWidth="1.5" />
                  <text x="234" y="56" textAnchor="middle" fill="var(--text-primary)" fontSize="11" fontWeight="800">
                    {caps.supports_gpu_mux ? "MUX" : "HYBRID"}
                  </text>
                  <text x="234" y="70" textAnchor="middle" fill="var(--accent)" fontSize="9" fontWeight="700">
                    {isUltimateActive ? "DIRECT" : isEcoActive ? "ECO" : caps.is_amd_dgpu ? "SMARTSHIFT" : "OPTIMUS"}
                  </text>

                  {/* Laptop Display Node */}
                  <rect x="336" y="24" width="114" height="70" rx="10" fill="var(--bg-sunken)" stroke="var(--accent)" strokeWidth="1.8" />
                  <text x="393" y="49" textAnchor="middle" fill="var(--text-primary)" fontSize="11.5" fontWeight="800">
                    {caps.is_tuf_device === false ? "Laptop Panel" : "TUF Panel"}
                  </text>
                  <text x="393" y="65" textAnchor="middle" fill="var(--accent)" fontSize="10.5" fontWeight="800">
                    {caps.display.current_hz} Hz
                  </text>
                  <text x="393" y="80" textAnchor="middle" fill="var(--text-muted)" fontSize="9">
                    {caps.display.width}×{caps.display.height}
                  </text>

                  {/* Signal Paths */}
                  <path
                    d="M126 32 C 160 32, 162 52, 192 52"
                    fill="none"
                    stroke={!isUltimateActive ? "var(--accent)" : "var(--border-subtle)"}
                    strokeWidth={!isUltimateActive ? "2.4" : "1.2"}
                    className={!isUltimateActive ? "signal-flow-line" : undefined}
                    opacity={!isUltimateActive ? 0.95 : 0.25}
                  />
                  <path
                    d="M126 86 C 160 86, 162 66, 192 66"
                    fill="none"
                    stroke={!isEcoActive ? "var(--accent-2)" : "var(--border-subtle)"}
                    strokeWidth={!isEcoActive ? "2.4" : "1.2"}
                    className={!isEcoActive ? "signal-flow-line" : undefined}
                    opacity={!isEcoActive ? 0.95 : 0.22}
                  />
                  <line
                    x1="276"
                    y1="59"
                    x2="336"
                    y2="59"
                    stroke={isUltimateActive ? "var(--accent-2)" : "var(--accent)"}
                    strokeWidth="2.8"
                    className="signal-flow-line"
                  />
                </svg>
              </div>
            </div>

            <div className="grid-2">
              <div className="card">
                <div className="card-title" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                    <Monitor size={15} /> Panel & GPU Routing
                  </span>
                  <span
                    className={`status-pill ${muxRebootPending || tel.hw_gpu_eco === true || tel.hw_gpu_mux_ultimate === true ? "accent" : ""}`}
                    style={{ fontSize: 10.5 }}
                  >
                    {muxRebootPending
                      ? "⚠ Restart Pending for MUX"
                      : tel.hw_gpu_mux_ultimate === true
                        ? "HW: MUX Ultimate (dGPU Direct)"
                        : tel.hw_gpu_eco === true
                          ? "HW: dGPU Powered Off (Eco)"
                          : "HW: Hybrid Optimus Active"}
                  </span>
                </div>

                {/* Crystal-Clear 2x2 GPU Mode Selector with Explanations */}
                <div style={{ marginBottom: 12 }}>
                  <div className="setting-label" style={{ marginBottom: 6 }}>
                    GPU Mode {gpuBusy ? "· Switching hardware…" : ""}
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 7 }}>
                    {(
                      [
                        {
                          id: "eco",
                          title: "Eco",
                          desc: caps.supports_gpu_eco
                            ? "Cuts power to the dGPU completely. Best battery life; iGPU only."
                            : "Not supported by this laptop's BIOS.",
                          unsupported: !caps.supports_gpu_eco,
                        },
                        {
                          id: "standard",
                          title: "Standard",
                          desc: "Hybrid Graphics: dGPU wakes for games, sleeps automatically on desktop.",
                          unsupported: false,
                        },
                        {
                          id: "optimized",
                          title: "Optimized",
                          desc: caps.supports_gpu_eco
                            ? "Auto: Standard on AC power, switches to Eco 3s after unplugging."
                            : "Requires BIOS Eco support (not available on this model).",
                          unsupported: !caps.supports_gpu_eco,
                        },
                        {
                          id: "ultimate",
                          title: "Ultimate (MUX)",
                          desc: caps.supports_gpu_mux
                            ? "Direct display link to dGPU (+5–15% FPS). Requires Windows restart."
                            : "This laptop model does not include a hardware MUX switch.",
                          unsupported: !caps.supports_gpu_mux,
                        },
                      ] as { id: GpuMode; title: string; desc: string; unsupported: boolean }[]
                    ).map((g) => (
                      <button
                        key={g.id}
                        disabled={gpuBusy || g.unsupported}
                        className={`seg-btn ${config.gpu_mode === g.id ? "active" : ""}`}
                        style={{
                          textAlign: "left",
                          padding: "8px 10px",
                          opacity: g.unsupported ? 0.45 : 1,
                          cursor: g.unsupported ? "not-allowed" : "pointer",
                        }}
                        onClick={() => requestGpuModeSwitch(g.id)}
                      >
                        <div style={{ fontWeight: 700, fontSize: 12 }}>{g.title}</div>
                        <div style={{ fontSize: 10.5, opacity: 0.78, marginTop: 2, lineHeight: 1.3 }}>{g.desc}</div>
                      </button>
                    ))}
                  </div>
                  {gpuStatusMsg && (
                    <div
                      style={{
                        marginTop: 8,
                        padding: "7px 10px",
                        borderRadius: 9,
                        fontSize: 11.5,
                        color: gpuStatusMsg.tone === "warn" ? "#FBBF24" : "var(--accent)",
                        background: "var(--bg-sunken)",
                        border: "1px solid var(--border-subtle)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <span>{gpuStatusMsg.text}</span>
                      {muxRebootPending && (
                        <button
                          className="seg-btn active"
                          style={{ padding: "3px 9px", fontSize: 11, flexShrink: 0 }}
                          onClick={() => setRebootModal({ message: gpuStatusMsg.text })}
                        >
                          Restart Now
                        </button>
                      )}
                    </div>
                  )}

                  {/* Eco Mode Helper: Inspect & Close Apps Locking dGPU */}
                  {caps.is_nvidia_gpu !== false && !isEcoActive && (
                    <div
                      style={{
                        marginTop: 9,
                        padding: "9px 11px",
                        borderRadius: 10,
                        background: "var(--bg-sunken)",
                        border: "1px solid var(--border-subtle)",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-secondary)" }}>
                          Apps Keeping dGPU Awake ({gpuLockingApps.length})
                        </span>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <button
                            type="button"
                            className="seg-btn"
                            style={{ padding: "3px 8px", fontSize: 10.5 }}
                            disabled={gpuAppsBusy || gpuBusy}
                            onClick={() => void refreshGpuLockingApps()}
                          >
                            <RefreshCw size={10} style={{ verticalAlign: "middle", marginRight: 4 }} />
                            {gpuAppsBusy ? "Scanning…" : "Scan"}
                          </button>
                          {caps.supports_gpu_eco && gpuLockingApps.some((a) => a.can_terminate) && (
                            <button
                              type="button"
                              className="seg-btn active"
                              style={{ padding: "3px 9px", fontSize: 10.5 }}
                              disabled={gpuBusy || gpuAppsBusy}
                              onClick={async () => {
                                setGpuBusy(true);
                                setGpuStatusMsg({ text: "Closing user apps holding dGPU & switching to Eco…", tone: "ok" });
                                try {
                                  const res = await api.closeGpuAppsAndEco();
                                  setConfig(res.config);
                                  setGpuStatusMsg({
                                    text: res.message,
                                    tone: res.confirmed_eco ? "ok" : "warn",
                                  });
                                  await refreshGpuLockingApps();
                                } finally {
                                  setGpuBusy(false);
                                }
                              }}
                            >
                              Close Apps & Switch Eco
                            </button>
                          )}
                        </div>
                      </div>
                      {gpuLockingApps.length === 0 ? (
                        <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 5 }}>
                          No active user apps locking the dGPU — Eco mode can power it off cleanly.
                        </div>
                      ) : (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 7 }}>
                          {gpuLockingApps.map((app) => (
                            <span
                              key={`${app.pid}-${app.name}`}
                              className="status-pill"
                              style={{ fontSize: 10.5, gap: 6, padding: "3px 8px" }}
                            >
                              <span>
                                {app.name}
                                {app.vram_mb > 0 ? ` · ${app.vram_mb} MB` : ""}
                              </span>
                              {app.can_terminate ? (
                                <button
                                  type="button"
                                  title={`Close ${app.name} (PID ${app.pid})`}
                                  disabled={gpuBusy || gpuAppsBusy}
                                  style={{
                                    border: "none",
                                    background: "transparent",
                                    color: "#FF7D75",
                                    cursor: "pointer",
                                    padding: 0,
                                    display: "inline-flex",
                                    alignItems: "center",
                                  }}
                                  onClick={async () => {
                                    try {
                                      const msg = await api.closeGpuLockingApp(app.pid);
                                      setGpuStatusMsg({ text: msg, tone: "ok" });
                                      await refreshGpuLockingApps();
                                    } catch (err) {
                                      setGpuStatusMsg({ text: String(err), tone: "warn" });
                                    }
                                  }}
                                >
                                  <X size={11} />
                                </button>
                              ) : (
                                <span style={{ opacity: 0.55, fontSize: 9.5 }}>sys</span>
                              )}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Refresh Rate{caps.supports_overdrive ? " & Panel OD" : ""}</div>
                    <div className="setting-desc">
                      Supported panel scanout rates{caps.supports_overdrive ? " and Overdrive (3 ms response)" : ""}
                    </div>
                  </div>
                  <div className="seg-group">
                    {caps.display.available_hz.map((hz) => (
                      <button
                        key={hz}
                        className={`seg-btn ${caps.display.current_hz === hz ? "active" : ""}`}
                        onClick={() => void handleRefreshRate(hz)}
                      >
                        {hz} Hz
                      </button>
                    ))}
                    {caps.supports_overdrive && (
                      <button
                        className={`seg-btn ${config.screen_overdrive ? "active" : ""}`}
                        title="Toggle Panel Overdrive (OD)"
                        onClick={async () =>
                          setConfig(
                            await api.setDisplayFlags(
                              !config.screen_overdrive,
                              config.miniled_multizone,
                              config.screen_auto_refresh,
                            ),
                          )
                        }
                      >
                        Panel OD {config.screen_overdrive ? "On" : "Off"}
                      </button>
                    )}
                  </div>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Screen Brightness</div>
                    <div className="setting-desc">Internal laptop panel backlight (WMI + LCD)</div>
                  </div>
                  <div className="slider-wrap">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={config.screen_brightness}
                      onChange={async (e) => {
                        const v = Number(e.target.value);
                        setConfig({ ...config, screen_brightness: v });
                        setConfig(await api.setScreenBrightness(v));
                      }}
                    />
                    <span className="slider-val">{config.screen_brightness}%</span>
                  </div>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Auto Refresh on AC / Battery</div>
                    <div className="setting-desc">Automatically drop to {minHz} Hz on battery</div>
                  </div>
                  <button
                    className={`toggle ${config.screen_auto_refresh ? "on" : ""}`}
                    onClick={async () =>
                      setConfig(
                        await api.setDisplayFlags(
                          config.screen_overdrive,
                          config.miniled_multizone,
                          !config.screen_auto_refresh,
                        ),
                      )
                    }
                  />
                </div>

                {caps.supports_miniled && (
                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Mini-LED Multizone</div>
                      <div className="setting-desc">Toggle local dimming zones</div>
                    </div>
                    <button
                      className={`toggle ${config.miniled_multizone ? "on" : ""}`}
                      onClick={async () =>
                        setConfig(
                          await api.setDisplayFlags(
                            config.screen_overdrive,
                            !config.miniled_multizone,
                            config.screen_auto_refresh,
                          ),
                        )
                      }
                    />
                  </div>
                )}

                {/* ASUS GameVisual Colour Presets & Warmer/Colder Temperature */}
                <div style={{ borderTop: "1px solid var(--border-subtle)", marginTop: 12, paddingTop: 12 }}>
                  <div className="card-title" style={{ marginBottom: 8, justifyContent: "space-between" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                      <Palette size={15} /> GameVisual Colour Profile
                    </span>
                    <span className="status-pill accent" style={{ fontSize: 10.5 }}>
                      {caps.supports_visual ? "AsusSplendid Ready" : "Software"}
                    </span>
                  </div>
                  <div className="seg-group" style={{ marginBottom: 10 }}>
                    {VISUAL_MODES.map((m) => (
                      <button
                        key={m.id}
                        className={`seg-btn ${config.visual_mode === m.id ? "active" : ""}`}
                        onClick={async () => {
                          setVisualErr(null);
                          try {
                            setConfig(await api.setVisual(m.id, config.color_temp));
                          } catch (err) {
                            setVisualErr(String(err));
                          }
                        }}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <div className="setting-row" style={{ borderBottom: "none", paddingBottom: 0 }}>
                    <div>
                      <div className="setting-label">
                        Colour Temperature · {colorTempLabel(config.color_temp)}
                      </div>
                      <div className="setting-desc">Warmer (0) ↔ Neutral (50) ↔ Colder (100)</div>
                    </div>
                    <div className="slider-wrap">
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        disabled={config.visual_mode === "disabled" || config.visual_mode === "eyecare"}
                        value={config.color_temp}
                        onChange={async (e) => {
                          const t = Number(e.target.value);
                          setConfig({ ...config, color_temp: t });
                          setVisualErr(null);
                          try {
                            setConfig(await api.setVisual(config.visual_mode, t));
                          } catch (err) {
                            setVisualErr(String(err));
                          }
                        }}
                      />
                      <span className="slider-val">{colorTempLabel(config.color_temp)}</span>
                    </div>
                  </div>
                  {/* Visual Warm -> Neutral -> Cool gradient indicator bar */}
                  <div
                    style={{
                      height: 4,
                      borderRadius: 99,
                      marginTop: 7,
                      background: "linear-gradient(90deg, #FF9E44 0%, #F8FAFC 50%, #60A5FA 100%)",
                      opacity: config.visual_mode === "disabled" || config.visual_mode === "eyecare" ? 0.3 : 0.85,
                    }}
                  />

                  <div className="seg-group" style={{ marginTop: 8 }}>
                    {COLOR_TEMP_PRESETS.map((p) => (
                      <button
                        key={p.value}
                        className={`seg-btn ${Math.abs(config.color_temp - p.value) <= 5 ? "active" : ""}`}
                        style={{ padding: "4px 9px", fontSize: 11 }}
                        disabled={config.visual_mode === "disabled" || config.visual_mode === "eyecare"}
                        onClick={async () => {
                          setVisualErr(null);
                          try {
                            setConfig(await api.setVisual(config.visual_mode, p.value));
                          } catch (err) {
                            setVisualErr(String(err));
                          }
                        }}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  {visualErr && (
                    <div style={{ marginTop: 6, fontSize: 11.5, color: "#FF7D75" }}>{visualErr}</div>
                  )}
                </div>
              </div>

              {/* Floating Mini HUD Strip Config + Live Miniature HUD Preview */}
              <div className="card">
                <div className="card-title" style={{ justifyContent: "space-between" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                    <Layers size={15} /> Floating HUD Overlay
                  </span>
                  <span className="status-pill accent" style={{ fontSize: 10.5 }}>
                    {tel.fps_source === "etw" ? "ETW Kernel FPS" : "DWM Live FPS"}
                  </span>
                </div>

                {/* Live Miniature Screen Anchor & HUD Strip Preview */}
                <div
                  style={{
                    position: "relative",
                    height: 92,
                    borderRadius: 11,
                    background: "linear-gradient(135deg, rgba(10,14,26,0.92), rgba(20,26,42,0.75))",
                    border: "1px solid var(--border-subtle)",
                    marginBottom: 10,
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      display: "grid",
                      placeItems: "center",
                      fontSize: 10,
                      color: "var(--text-muted)",
                      letterSpacing: "0.08em",
                      textTransform: "uppercase",
                      opacity: 0.45,
                      pointerEvents: "none",
                    }}
                  >
                    Live HUD Anchor Preview ({config.hud.corner.replace("-", " ")})
                  </div>
                  <div
                    style={{
                      position: "absolute",
                      ...cornerPosStyle,
                      padding: "4px 9px",
                      borderRadius: 9,
                      background: "var(--bg-card)",
                      border: "1px solid var(--accent)",
                      boxShadow: "var(--accent-glow)",
                      opacity: (config.hud.enabled ? 1 : 0.45) * (config.hud.opacity_percent / 100),
                      transform: `scale(${Math.min(1.06, Math.max(0.74, config.hud.scale_percent / 100))})`,
                      transformOrigin: config.hud.corner.replace("-", " "),
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 7,
                      fontSize: 10,
                      fontWeight: 700,
                      transition: "all 0.2s ease",
                    }}
                  >
                    {config.hud.show_fps && <span style={{ color: "var(--accent)" }}>{tel.fps ?? 144} FPS</span>}
                    {config.hud.show_temps && <span>CPU {Math.round(tel.cpu_temp_c ?? 52)}°C</span>}
                    {config.hud.show_fans && <span style={{ color: "var(--text-muted)" }}>{tel.cpu_fan_rpm ?? 1900} RPM</span>}
                    {config.hud.show_mode && <span style={{ color: "var(--accent-2)" }}>{config.performance_mode.toUpperCase()}</span>}
                    {config.hud.show_battery && <span>{tel.battery_percent ?? 75}%</span>}
                    {config.hud.show_ram_ring && (
                      <span style={{ width: 10, height: 10, borderRadius: 99, border: "2px solid var(--accent)" }} />
                    )}
                  </div>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Move Floating HUD</div>
                    <div className="setting-desc">Turn on, drag the HUD anywhere, then it returns to click-through mode.</div>
                  </div>
                  <button
                    className={`seg-btn ${config.hud.move_mode ? "active" : ""}`}
                    disabled={!config.hud.enabled}
                    onClick={async () => setConfig(await api.setHudConfig({ ...config.hud, move_mode: !config.hud.move_mode }))}
                  >
                    {config.hud.move_mode ? "Cancel move" : "Move HUD"}
                  </button>
                </div>
                <div className="setting-row">
                  <div>
                    <div className="setting-label">Enable Floating HUD Strip</div>
                    <div className="setting-desc">Click-through transparent overlay matching active theme</div>
                  </div>
                  <button
                    className={`toggle ${config.hud.enabled ? "on" : ""}`}
                    onClick={async () =>
                      setConfig(await api.setHudConfig({ ...config.hud, enabled: !config.hud.enabled }))
                    }
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Show Only in Fullscreen / Games</div>
                    <div className="setting-desc">Automatically hides on desktop and excluded browsers/video players</div>
                  </div>
                  <button
                    className={`toggle ${config.hud.game_only ? "on" : ""}`}
                    onClick={async () =>
                      setConfig(await api.setHudConfig({ ...config.hud, game_only: !config.hud.game_only }))
                    }
                  />
                </div>

                {config.hud.game_only && (
                  <div
                    style={{
                      marginBottom: 10,
                      padding: "8px 10px",
                      borderRadius: 10,
                      background: "var(--bg-sunken)",
                      border: "1px solid var(--border-subtle)",
                    }}
                  >
                    <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-secondary)", marginBottom: 6 }}>
                      Exclude from Game-Only HUD (Fullscreen Browsers / Players)
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginBottom: 7 }}>
                      {(config.hud.exclude_apps ?? []).map((exe) => (
                        <span key={exe} className="status-pill" style={{ fontSize: 10.5, gap: 5, padding: "2px 7px" }}>
                          {exe}
                          <button
                            type="button"
                            title={`Remove ${exe}`}
                            style={{ border: "none", background: "transparent", color: "#FF7D75", cursor: "pointer", padding: 0, display: "inline-flex" }}
                            onClick={async () => {
                              const next = (config.hud.exclude_apps ?? []).filter((x) => x !== exe);
                              setConfig(await api.setHudConfig({ ...config.hud, exclude_apps: next }));
                            }}
                          >
                            <X size={10} />
                          </button>
                        </span>
                      ))}
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <input
                        className="text-input"
                        style={{ flex: 1, fontSize: 11.5, padding: "4px 8px" }}
                        placeholder="Add .exe to ignore (e.g. potplayer.exe)"
                        value={hudExcludeDraft}
                        onChange={(e) => setHudExcludeDraft(e.target.value)}
                        onKeyDown={async (e) => {
                          if (e.key !== "Enter") return;
                          const raw = hudExcludeDraft.trim();
                          if (!raw) return;
                          const norm = raw.toLowerCase().endsWith(".exe") ? raw : `${raw}.exe`;
                          const cur = config.hud.exclude_apps ?? [];
                          if (!cur.some((x) => x.toLowerCase() === norm.toLowerCase())) {
                            setConfig(await api.setHudConfig({ ...config.hud, exclude_apps: [...cur, norm] }));
                          }
                          setHudExcludeDraft("");
                        }}
                      />
                      <button
                        type="button"
                        className="seg-btn"
                        style={{ padding: "4px 9px", fontSize: 11 }}
                        onClick={async () => {
                          const raw = hudExcludeDraft.trim();
                          if (!raw) return;
                          const norm = raw.toLowerCase().endsWith(".exe") ? raw : `${raw}.exe`;
                          const cur = config.hud.exclude_apps ?? [];
                          if (!cur.some((x) => x.toLowerCase() === norm.toLowerCase())) {
                            setConfig(await api.setHudConfig({ ...config.hud, exclude_apps: [...cur, norm] }));
                          }
                          setHudExcludeDraft("");
                        }}
                      >
                        <Plus size={11} style={{ verticalAlign: "middle" }} /> Add
                      </button>
                    </div>
                  </div>
                )}

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Corner Placement</div>
                    <div className="setting-desc">Anchor corner on primary display</div>
                  </div>
                  <div className="seg-group">
                    {(
                      [
                        { id: "top-left", label: "Top Left" },
                        { id: "top-right", label: "Top Right" },
                        { id: "bottom-left", label: "Bottom Left" },
                        { id: "bottom-right", label: "Bottom Right" },
                      ] as { id: ScreenCorner; label: string }[]
                    ).map((c) => (
                      <button
                        key={c.id}
                        className={`seg-btn ${config.hud.corner === c.id ? "active" : ""}`}
                        onClick={async () => setConfig(await api.setHudConfig({ ...config.hud, corner: c.id }))}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Scale</div>
                  </div>
                  <div className="slider-wrap">
                    <input
                      type="range"
                      min={60}
                      max={140}
                      step={5}
                      value={config.hud.scale_percent}
                      onChange={async (e) =>
                        setConfig(await api.setHudConfig({ ...config.hud, scale_percent: Number(e.target.value) }))
                      }
                    />
                    <span className="slider-val">{config.hud.scale_percent}%</span>
                  </div>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Background opacity</div>
                  </div>
                  <div className="slider-wrap">
                    <input
                      type="range"
                      min={45}
                      max={100}
                      step={5}
                      value={config.hud.opacity_percent}
                      onChange={async (e) =>
                        setConfig(await api.setHudConfig({ ...config.hud, opacity_percent: Number(e.target.value) }))
                      }
                    />
                    <span className="slider-val">{config.hud.opacity_percent}%</span>
                  </div>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Visible Modules</div>
                    <div className="setting-desc">Choose telemetry tiles shown on the HUD strip</div>
                  </div>
                  <div className="seg-group">
                    {(
                      [
                        ["show_fps", "Live FPS"],
                        ["show_temps", "Temps"],
                        ["show_fans", "Fans"],
                        ["show_ram_ring", "RAM Ring"],
                        ["show_mode", "Mode"],
                        ["show_battery", "Battery"],
                      ] as const
                    ).map(([field, label]) => (
                      <button
                        key={field}
                        className={`seg-btn ${config.hud[field] ? "active" : ""}`}
                        onClick={async () =>
                          setConfig(await api.setHudConfig({ ...config.hud, [field]: !config.hud[field] }))
                        }
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
          );
        })()}

        {/* ==================== BATTERY PAGE ==================== */}
        {page === "battery" && (
          <BatteryCareView
            config={config}
            caps={caps}
            tel={tel}
            powerHistory={powerHistory}
            onSetBatteryLimit={async (cap) => setConfig(await api.setBatteryLimit(cap))}
            onSetChargeOnce={async (enabled) => setConfig(await api.setChargeOnceTo100(enabled))}
            onRefreshHealth={async () => {
              const health = await api.refreshBatteryHealth();
              setCaps((prev) => (prev ? { ...prev, battery_health: health } : prev));
            }}
            onSwitchGpuEco={async () => requestGpuModeSwitch("eco")}
            onSetRefreshHz={async (hz) => handleRefreshRate(hz)}
            onSetBrightness={async (pct) => {
              setConfig((prev) => (prev ? { ...prev, screen_brightness: pct } : prev));
              await api.setScreenBrightness(pct);
            }}
            onDimKeyboard={async () => setConfig(await api.setAura({ ...config.aura, brightness: 0 }))}
            onActivateMaxSaver={async () => {
              const lowestHz = Math.min(...(caps.display.available_hz.length ? caps.display.available_hz : [60]));
              let next = await api.setPerformanceMode("silent");
              next = await api.setAura({ ...next.aura, brightness: 0 });
              setConfig({ ...next, screen_brightness: Math.min(next.screen_brightness, 50) });
              await api.setScreenBrightness(Math.min(tel.screen_brightness, 50));
              await handleRefreshRate(lowestHz);
              if (config.gpu_mode !== "eco" && tel.hw_gpu_eco !== true) {
                requestGpuModeSwitch("eco");
              }
            }}
          />
        )}

        {/* ==================== DEVICES & HARDWARE COMMAND HUB ==================== */}
        {page === "devices" && (
          <div>
            <div className="page-header">
              <div>
                <h1 className="page-title">Devices & Hardware Hub</h1>
                <div className="page-subtitle">
                  Connected ASUS chassis hardware, controller studio, USB storage, background services & automation.
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <span className="status-pill accent">
                  {caps.acpi_connected ? "ATKACPI Online" : "Software Mode"} · {caps.detected_devices.length} Device{caps.detected_devices.length === 1 ? "" : "s"}
                </span>
                {tel.manual_override_active && (
                  <button className="seg-btn active" onClick={async () => setConfig(await api.resumeAutomation())}>
                    <PlayCircle size={13} style={{ verticalAlign: "middle", marginRight: 5 }} />
                    Resume Auto
                  </button>
                )}
              </div>
            </div>

            {/* TOP 4-CARD CONNECTED HARDWARE COMMAND DECK */}
            <div className="hw-deck-grid">
              {/* 1. TUF Keyboard & Fn-Lock */}
              <div className="hw-device-tile">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontWeight: 700, fontSize: 13 }}>
                    <Keyboard size={15} style={{ color: "var(--accent)" }} /> Chassis Keyboard
                  </span>
                  <span className="vital-live-dot" style={{ background: "var(--accent)" }} />
                </div>
                <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                  {caps.detected_devices[0]
                    ? `${caps.detected_devices[0].name} · ${caps.detected_devices[0].vendor_id}:${caps.detected_devices[0].product_id}`
                    : "ASUS ITE / ATKACPI Keyboard"}
                </div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                  <button
                    className={`seg-btn ${config.fn_lock ? "active" : ""}`}
                    style={{ padding: "5px 9px", fontSize: 11, flex: 1 }}
                    onClick={async () =>
                      setConfig(await api.setSystemFlags({ fnLock: !config.fn_lock, bootSound: config.boot_sound }))
                    }
                  >
                    Fn-Lock: {config.fn_lock ? "On" : "Off"}
                  </button>
                  <button
                    className="seg-btn"
                    style={{ padding: "5px 9px", fontSize: 11 }}
                    onClick={() => setPage("lighting")}
                  >
                    Light ↗
                  </button>
                </div>
              </div>

              {/* 2. Precision Touchpad */}
              <div className="hw-device-tile">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontWeight: 700, fontSize: 13 }}>
                    <Monitor size={15} style={{ color: "var(--accent-2)" }} /> Precision Touchpad
                  </span>
                  <span className="vital-live-dot" style={{ background: config.touchpad_enabled ? "#2EE59D" : "var(--text-muted)" }} />
                </div>
                <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                  {config.touchpad_enabled ? "Enabled · Synced with Fn+F10" : "Disabled — safe for external mouse"}
                </div>
                <button
                  className={`seg-btn ${config.touchpad_enabled ? "active" : ""}`}
                  style={{ padding: "5px 10px", fontSize: 11, width: "100%" }}
                  onClick={async () =>
                    setConfig(
                      await api.setSystemFlags({
                        fnLock: config.fn_lock,
                        bootSound: config.boot_sound,
                        touchpadEnabled: !config.touchpad_enabled,
                      }),
                    )
                  }
                >
                  Touchpad: {config.touchpad_enabled ? "Enabled" : "Locked Off"}
                </button>
              </div>

              {/* 3. Built-in Mic & Top M1-M4 Macro Strip */}
              <div className="hw-device-tile">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontWeight: 700, fontSize: 13 }}>
                    {micMuted ? <MicOff size={15} style={{ color: "#FF7D75" }} /> : <Mic size={15} style={{ color: "var(--accent)" }} />}
                    Mic & M1–M4 Keys
                  </span>
                  <button
                    className={`seg-btn ${micMuted ? "active" : ""}`}
                    style={{ padding: "3px 8px", fontSize: 10.5 }}
                    onClick={async () => {
                      try {
                        setMicMuted(await api.toggleMicMute());
                      } catch {
                        // ignore
                      }
                    }}
                  >
                    {micMuted ? "Muted" : "Live"}
                  </button>
                </div>
                <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                  <span className="status-pill" style={{ fontSize: 9.5, padding: "2px 6px" }}>M1 Vol-</span>
                  <span className="status-pill" style={{ fontSize: 9.5, padding: "2px 6px" }}>M2 Vol+</span>
                  <span className={`status-pill ${micMuted ? "accent" : ""}`} style={{ fontSize: 9.5, padding: "2px 6px" }}>M3 Mic</span>
                  <span className="status-pill accent" style={{ fontSize: 9.5, padding: "2px 6px" }}>M4 Portal</span>
                </div>
                <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>Physical chassis shortcuts via ATKACPI</div>
              </div>

              {/* 4. BIOS & Extra ASUS Peripherals */}
              <div className="hw-device-tile">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontWeight: 700, fontSize: 13 }}>
                    <Volume2 size={15} style={{ color: "var(--accent-2)" }} /> BIOS & Peripherals
                  </span>
                  <span style={{ fontSize: 10, fontFamily: "monospace", color: "var(--accent)" }}>{caps.bios_version}</span>
                </div>
                <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                  {caps.detected_devices.length > 1
                    ? `Also connected: ${caps.detected_devices.slice(1).map((d) => d.name).join(", ")}`
                    : "ASUS POST startup chime control"}
                </div>
                <button
                  className={`seg-btn ${config.boot_sound ? "active" : ""}`}
                  style={{ padding: "5px 10px", fontSize: 11, width: "100%" }}
                  onClick={async () =>
                    setConfig(await api.setSystemFlags({ fnLock: config.fn_lock, bootSound: !config.boot_sound }))
                  }
                >
                  BIOS Boot Sound: {config.boot_sound ? "On" : "Muted"}
                </button>
              </div>
            </div>

            {/* Live Gamepad / Controller Studio */}
            <ControllerTester />

            {/* Connected USB & External Storage (auto-appears when USB / HDD is plugged in) */}
            {tel.external_drives.length > 0 && (
              <div className="card" style={{ marginBottom: 14 }}>
                <div className="card-title" style={{ justifyContent: "space-between" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                    <Usb size={15} /> Connected USB & External Drives
                  </span>
                  <span className="status-pill accent" style={{ fontSize: 11 }}>
                    {tel.external_drives.length} Connected
                  </span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 10 }}>
                  {tel.external_drives.map((drv) => {
                    const pct = drv.total_gb > 0 ? Math.min(100, Math.round((drv.used_gb / drv.total_gb) * 100)) : 0;
                    return (
                      <div
                        key={drv.drive_letter}
                        style={{
                          padding: "10px 12px",
                          borderRadius: 12,
                          background: "var(--bg-sunken)",
                          border: "1px solid var(--border-subtle)",
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                            {drv.is_usb || drv.is_removable ? (
                              <Usb size={14} style={{ color: "var(--accent)", flexShrink: 0 }} />
                            ) : (
                              <HardDrive size={14} style={{ color: "var(--accent)", flexShrink: 0 }} />
                            )}
                            <span style={{ fontWeight: 700, fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {drv.drive_letter} {drv.label}
                            </span>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                            <span className="status-pill accent" style={{ fontSize: 10, padding: "2px 7px" }}>
                              {drv.kind}
                            </span>
                            <button
                              className="seg-btn"
                              style={{ padding: "3px 8px", fontSize: 11 }}
                              onClick={() => void api.openDrive(drv.drive_letter)}
                              title={`Open ${drv.drive_letter}\\ in Explorer`}
                            >
                              <FolderOpen size={11} style={{ verticalAlign: "middle", marginRight: 4 }} />
                              Open
                            </button>
                          </div>
                        </div>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--text-secondary)" }}>
                          <span>
                            {drv.used_gb.toFixed(1)} / {drv.total_gb.toFixed(1)} GB ({pct}%)
                          </span>
                          <span style={{ color: "var(--text-muted)" }}>
                            {drv.free_gb.toFixed(1)} GB free · {drv.file_system}
                          </span>
                        </div>
                        <div style={{ height: 5, borderRadius: 99, background: "rgba(255,255,255,0.08)", overflow: "hidden" }}>
                          <div
                            style={{
                              width: `${pct}%`,
                              height: "100%",
                              background: pct > 90 ? "#EF4444" : "var(--accent)",
                              borderRadius: 99,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* BOTTOM 2-COLUMN CLEAN CONTROLS ROW: ASUS SERVICES + AUTOMATION */}
            <div className="grid-2" style={{ marginBottom: 0 }}>
              {/* ASUS / Armoury Crate Background Services */}
              <div className="card">
                <div className="card-title" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                    <Server size={15} /> ASUS / Armoury Crate Services
                  </span>
                  <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                    <button
                      className="seg-btn"
                      style={{ padding: "4px 8px", fontSize: 11 }}
                      disabled={servicesBusy}
                      onClick={() => void refreshDevicesExtras()}
                      title="Refresh service status"
                    >
                      <RefreshCw size={11} />
                    </button>
                    <button
                      className="seg-btn active"
                      style={{ padding: "4px 10px", fontSize: 11 }}
                      disabled={servicesBusy || (asusServices?.running_count ?? 0) === 0}
                      onClick={async () => {
                        setServicesBusy(true);
                        setServicesMsg(null);
                        try {
                          const [st, msg] = await api.stopAsusServices();
                          setAsusServices(st);
                          setServicesMsg(msg);
                        } catch (err) {
                          setServicesMsg(String(err));
                        } finally {
                          setServicesBusy(false);
                        }
                      }}
                    >
                      {servicesBusy ? "Working…" : `Stop All (${asusServices?.running_count ?? 0})`}
                    </button>
                    <button
                      className="seg-btn"
                      style={{ padding: "4px 9px", fontSize: 11 }}
                      disabled={servicesBusy || (asusServices?.installed_count ?? 0) === 0}
                      onClick={async () => {
                        setServicesBusy(true);
                        setServicesMsg(null);
                        try {
                          const [st, msg] = await api.startAsusServices();
                          setAsusServices(st);
                          setServicesMsg(msg);
                        } catch (err) {
                          setServicesMsg(String(err));
                        } finally {
                          setServicesBusy(false);
                        }
                      }}
                    >
                      Start
                    </button>
                  </div>
                </div>
                <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 10 }}>
                  Stopping Armoury Crate services frees RAM and stops background conflicts with Spellbook fan curves & lighting.
                </div>
                {servicesMsg && (
                  <div style={{ fontSize: 11.5, color: "var(--accent)", marginBottom: 8 }}>{servicesMsg}</div>
                )}
                {asusServices && asusServices.services.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {asusServices.services.map((s) => (
                      <span
                        key={s.name}
                        className="status-pill"
                        title={`${s.display_name} (${s.state} · ${s.start_mode})`}
                        style={{
                          fontSize: 10.5,
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          borderColor: s.running ? "color-mix(in srgb, var(--accent) 45%, var(--border-subtle))" : "var(--border-subtle)",
                          opacity: s.running ? 1 : 0.65,
                        }}
                      >
                        <span
                          style={{
                            width: 6.5,
                            height: 6.5,
                            borderRadius: 99,
                            background: s.running ? "#2EE59D" : "var(--text-muted)",
                          }}
                        />
                        {s.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Clean Automation & Optional Charger Switching */}
              <div className="card">
                <div className="card-title" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                    {config.automation.paused ? <PauseCircle size={15} /> : <PlayCircle size={15} />}
                    Automation & Power Rules
                  </span>
                  <button
                    className="seg-btn"
                    style={{ padding: "4px 10px", fontSize: 11 }}
                    onClick={() => setPage("games")}
                  >
                    <Gamepad2 size={11} style={{ verticalAlign: "middle", marginRight: 4 }} />
                    Game Library ({config.automation.app_rules.length}) ↗
                  </button>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Per-Game Auto-Boost</div>
                    <div className="setting-desc">Applies Game Card profiles only while playing, then restores cleanly</div>
                  </div>
                  <button
                    className={`toggle ${config.automation.enabled ? "on" : ""}`}
                    onClick={async () =>
                      setConfig(
                        await api.setAutomation({
                          ...config.automation,
                          enabled: !config.automation.enabled,
                        }),
                      )
                    }
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Pause Automation</div>
                    <div className="setting-desc">Hold your manual settings without deleting saved game rules</div>
                  </div>
                  <button
                    className={`toggle ${config.automation.paused ? "on" : ""}`}
                    onClick={async () =>
                      setConfig(
                        await api.setAutomation({
                          ...config.automation,
                          paused: !config.automation.paused,
                        }),
                      )
                    }
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Switch Settings on Charger Plug / Unplug</div>
                    <div className="setting-desc">
                      Keep OFF so unplugging never changes your Mode, Refresh Rate, or Keyboard Light
                    </div>
                  </div>
                  <button
                    className={`toggle ${config.automation.auto_switch_on_power ? "on" : ""}`}
                    onClick={async () =>
                      setConfig(
                        await api.setAutomation({
                          ...config.automation,
                          auto_switch_on_power: !config.automation.auto_switch_on_power,
                        }),
                      )
                    }
                  />
                </div>

                {/* Only expand AC/Battery profile dropdowns when charger auto-switch is explicitly enabled */}
                {config.automation.auto_switch_on_power && (
                  <>
                    <div className="setting-row">
                      <div>
                        <div className="setting-label">Plugged In (AC)</div>
                        <div className="setting-desc">Profile · Refresh Rate · Light</div>
                      </div>
                      <div style={{ display: "flex", gap: 6 }}>
                        <select
                          className="select-input"
                          value={config.automation.ac_profile.mode}
                          onChange={async (e) =>
                            setConfig(
                              await api.setAutomation({
                                ...config.automation,
                                ac_profile: { ...config.automation.ac_profile, mode: e.target.value as PerformanceMode },
                              }),
                            )
                          }
                        >
                          <option value="silent">Silent</option>
                          <option value="balanced">Balanced</option>
                          <option value="turbo">Turbo</option>
                          <option value="custom">Custom</option>
                        </select>
                        <select
                          className="select-input"
                          value={config.automation.ac_profile.refresh_rate_hz}
                          onChange={async (e) =>
                            setConfig(
                              await api.setAutomation({
                                ...config.automation,
                                ac_profile: { ...config.automation.ac_profile, refresh_rate_hz: Number(e.target.value) },
                              }),
                            )
                          }
                        >
                          {caps.display.available_hz.map((hz) => (
                            <option key={hz} value={hz}>{hz} Hz</option>
                          ))}
                        </select>
                        <select
                          className="select-input"
                          value={config.automation.ac_profile.light_brightness}
                          onChange={async (e) =>
                            setConfig(
                              await api.setAutomation({
                                ...config.automation,
                                ac_profile: { ...config.automation.ac_profile, light_brightness: Number(e.target.value) },
                              }),
                            )
                          }
                        >
                          {[0, 1, 2, 3].map((l) => (
                            <option key={l} value={l}>Light {BRIGHTNESS_LABELS[l]}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="setting-row">
                      <div>
                        <div className="setting-label">On Battery</div>
                        <div className="setting-desc">Profile · Refresh Rate · Light</div>
                      </div>
                      <div style={{ display: "flex", gap: 6 }}>
                        <select
                          className="select-input"
                          value={config.automation.battery_profile.mode}
                          onChange={async (e) =>
                            setConfig(
                              await api.setAutomation({
                                ...config.automation,
                                battery_profile: { ...config.automation.battery_profile, mode: e.target.value as PerformanceMode },
                              }),
                            )
                          }
                        >
                          <option value="silent">Silent</option>
                          <option value="balanced">Balanced</option>
                          <option value="turbo">Turbo</option>
                          <option value="custom">Custom</option>
                        </select>
                        <select
                          className="select-input"
                          value={config.automation.battery_profile.refresh_rate_hz}
                          onChange={async (e) =>
                            setConfig(
                              await api.setAutomation({
                                ...config.automation,
                                battery_profile: { ...config.automation.battery_profile, refresh_rate_hz: Number(e.target.value) },
                              }),
                            )
                          }
                        >
                          {caps.display.available_hz.map((hz) => (
                            <option key={hz} value={hz}>{hz} Hz</option>
                          ))}
                        </select>
                        <select
                          className="select-input"
                          value={config.automation.battery_profile.light_brightness}
                          onChange={async (e) =>
                            setConfig(
                              await api.setAutomation({
                                ...config.automation,
                                battery_profile: { ...config.automation.battery_profile, light_brightness: Number(e.target.value) },
                              }),
                            )
                          }
                        >
                          {[0, 1, 2, 3].map((l) => (
                            <option key={l} value={l}>Light {BRIGHTNESS_LABELS[l]}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ==================== LIGHTING ("LIGHT") PAGE ==================== */}
        {page === "lighting" && (() => {
          const isAccentSync = config.aura.accent_sync;
          const mode = config.aura.mode;
          const hasSpeed =
            !isAccentSync &&
            (mode === "breathe" ||
              mode === "colorcycle" ||
              mode === "strobe" ||
              mode === "keypressripple" ||
              mode === "dualwave" ||
              mode === "ambientsync" ||
              mode === "audiopulse");
          const isSingleColor = !isAccentSync && (mode === "static" || mode === "breathe" || mode === "strobe");
          const isDualColor =
            !isAccentSync &&
            (mode === "keypressripple" || mode === "dualwave" || mode === "tempgradient" || mode === "audiopulse");
          const isAutoDriven =
            !isAccentSync && (mode === "heatmap" || mode === "gpumode" || mode === "battery" || mode === "ambientsync");

          const dualLabels: Record<string, [string, string, string]> = {
            keypressripple: ["Base", "Hit", "Holds Base colour and flashes Hit colour when typing"],
            dualwave: ["Primary", "Secondary", "Smooth wave blending between Primary & Secondary"],
            tempgradient: ["Cool", "Hot", "Interpolates from Cool (≤40°C) to Hot (≥88°C) live"],
            audiopulse: ["Base", "Beat", "Pulses smoothly from Base to Beat colour with live system audio"],
          };
          const [c1Label, c2Label, dualDesc] = dualLabels[mode] ?? ["Primary", "Secondary", ""];

          return (
          <div>
            <div className="page-header">
              <div>
                <h1 className="page-title">Keyboard Light</h1>
                <div className="page-subtitle">
                  TUF / ASUS ATKACPI keyboard backlight · controls adapt to the active Light Effect.
                </div>
              </div>
              <span className="status-pill accent">
                {caps.acpi_connected ? "TUF ATKACPI Light Ready" : caps.aura_hid_present ? "ASUS USB Light Ready" : "Preview Mode"}
              </span>
            </div>

            {/* Interactive TUF A16 Full-Size Keyboard Preview */}
            <div style={{ marginBottom: 12 }}>
              <KeyboardPreview
                aura={config.aura}
                cpuTempC={tel.cpu_temp_c}
                gpuMode={tel.gpu_mode}
                batteryPct={tel.battery_percent}
                liveLightHex={tel.live_light_hex}
                audioPeakPct={tel.audio_peak_pct}
                windowsAccentHex={caps.windows_accent_hex}
              />
            </div>

            {/* 1-Click RGB Vibe Presets Bar */}
            <div
              className="card"
              style={{
                marginBottom: 14,
                padding: "10px 14px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-secondary)", display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Palette size={13} style={{ color: "var(--accent)" }} /> Quick RGB Vibes
              </span>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {(() => {
                  const activeThemeObj = THEMES.find((t) => t.id === config.theme);
                  const vibes: { name: string; c1: string; c2: string; mode: AuraMode }[] = [
                    {
                      name: "Match Theme",
                      c1: activeCustomTheme?.accent ?? activeThemeObj?.accent ?? "#6EA8FF",
                      c2: activeCustomTheme?.secondary ?? activeThemeObj?.secondary ?? "#5EEAD4",
                      mode: "dualwave",
                    },
                    { name: "Arc Cyan", c1: "#00D8FF", c2: "#FACC15", mode: "breathe" },
                    { name: "Cyber Neon", c1: "#00F0FF", c2: "#FF2A85", mode: "dualwave" },
                    { name: "Crimson Ripple", c1: "#FFFFFF", c2: "#FF2E4C", mode: "keypressripple" },
                    { name: "Arcane Violet", c1: "#C892FF", c2: "#5AE6F0", mode: "dualwave" },
                    { name: "Pure Ice", c1: "#FFFFFF", c2: "#7DD3FC", mode: "static" },
                    { name: "Matrix Green", c1: "#2EE59D", c2: "#059669", mode: "breathe" },
                    { name: "Sunset Ember", c1: "#FF5E3A", c2: "#FFCC00", mode: "dualwave" },
                  ];
                  return vibes.map((v) => (
                    <button
                      key={v.name}
                      className="seg-btn"
                      style={{
                        padding: "5px 10px",
                        fontSize: 11,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                      }}
                      onClick={async () =>
                        setConfig(
                          await api.setAura({
                            ...config.aura,
                            accent_sync: false,
                            mode: v.mode,
                            color1_hex: v.c1,
                            color2_hex: v.c2,
                            brightness: config.aura.brightness === 0 ? 2 : config.aura.brightness,
                          }),
                        )
                      }
                    >
                      <span
                        style={{
                          width: 14,
                          height: 8,
                          borderRadius: 99,
                          background: `linear-gradient(90deg, ${v.c1}, ${v.c2})`,
                          border: "1px solid rgba(255,255,255,0.28)",
                        }}
                      />
                      {v.name}
                    </button>
                  ));
                })()}
              </div>
            </div>

            <div className="grid-2">
              <div className="card">
                <div className="card-title">
                  <Sparkles size={15} /> Light Effect
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(126px, 1fr))", gap: 6, marginBottom: 14 }}>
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
                        className={`seg-btn ${active ? "active" : ""}`}
                        style={{
                          padding: "7px 9px",
                          fontSize: 11.5,
                          display: "flex",
                          alignItems: "center",
                          gap: 7,
                          textAlign: "left",
                        }}
                        title={m.desc}
                        onClick={async () =>
                          setConfig(await api.setAura({ ...config.aura, accent_sync: false, mode: m.id }))
                        }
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
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {m.label}
                        </span>
                      </button>
                    );
                  })}
                  <button
                    className={`seg-btn ${isAccentSync ? "active" : ""}`}
                    style={{
                      padding: "7px 9px",
                      fontSize: 11.5,
                      display: "flex",
                      alignItems: "center",
                      gap: 7,
                      textAlign: "left",
                    }}
                    title="Automatically picks your live Windows OS accent colour from Windows Personalization"
                    onClick={async () =>
                      setConfig(await api.setAura({ ...config.aura, accent_sync: true, mode: "static" }))
                    }
                  >
                    <span
                      style={{
                        width: 9,
                        height: 9,
                        borderRadius: 99,
                        flexShrink: 0,
                        background: caps.windows_accent_hex,
                      }}
                    />
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      Windows Accent
                    </span>
                  </button>
                </div>

                {/* Brightness — always shown on one crisp row */}
                <div className="setting-row">
                  <div>
                    <div className="setting-label">Brightness</div>
                    <div className="setting-desc">Hardware level (0–3) · Synced with Fn+Up / Fn+Down</div>
                  </div>
                  <div className="seg-group" style={{ flexWrap: "nowrap" }}>
                    {[0, 1, 2, 3].map((lvl) => (
                      <button
                        key={lvl}
                        className={`seg-btn ${config.aura.brightness === lvl ? "active" : ""}`}
                        onClick={async () => setConfig(await api.setAura({ ...config.aura, brightness: lvl }))}
                      >
                        {BRIGHTNESS_LABELS[lvl]}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Windows Accent Sync info row */}
                {isAccentSync && (
                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Live Windows Accent Colour</div>
                      <div className="setting-desc">
                        Reads directly from Windows Personalization (DWM AccentColor) and updates your keyboard automatically
                      </div>
                    </div>
                    <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                      <span
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 6,
                          background: caps.windows_accent_hex,
                          border: "1px solid var(--border-strong)",
                          boxShadow: `0 0 12px ${caps.windows_accent_hex}88`,
                        }}
                      />
                      <span style={{ fontSize: 12, fontFamily: "monospace", color: "var(--accent)" }}>
                        {caps.windows_accent_hex}
                      </span>
                    </div>
                  </div>
                )}

                {/* Screen Sync live sampled colour row */}
                {!isAccentSync && mode === "ambientsync" && (
                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Live Screen Colour Sync</div>
                      <div className="setting-desc">
                        Samples what is currently showing on your screen (~10 FPS) and smoothly syncs your keyboard backlight
                      </div>
                    </div>
                    <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                      <span
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 6,
                          background: tel.live_light_hex ?? config.aura.color1_hex,
                          border: "1px solid var(--border-strong)",
                          boxShadow: `0 0 14px ${tel.live_light_hex ?? config.aura.color1_hex}99`,
                          transition: "background 0.15s ease",
                        }}
                      />
                      <span style={{ fontSize: 12, fontFamily: "monospace", color: "var(--accent)" }}>
                        {tel.live_light_hex ?? "Sampling…"}
                      </span>
                    </div>
                  </div>
                )}

                {/* Speed — ONLY for animated effects (Breathe, Color Cycle, Strobe, Keypress Ripple, Dual Wave) */}
                {hasSpeed && (
                  <div className="setting-row">
                    <div>
                      <div className="setting-label">
                        {mode === "keypressripple"
                          ? "Ripple Decay Speed"
                          : mode === "ambientsync"
                            ? "Colour Smoothing Speed"
                            : mode === "audiopulse"
                              ? "Beat Decay Speed"
                              : "Animation Speed"}
                      </div>
                      <div className="setting-desc">
                        {mode === "keypressripple"
                          ? "How quickly the Hit colour fades back to Base"
                          : mode === "ambientsync"
                            ? "Controls how fast keyboard transitions follow screen changes"
                            : mode === "audiopulse"
                              ? "Controls how snappily the Beat peak falls back to Base"
                              : "Adjusts effect transition tempo"}
                      </div>
                    </div>
                    <div className="seg-group" style={{ flexWrap: "nowrap" }}>
                      {(["slow", "normal", "fast"] as AuraSpeed[]).map((spd) => (
                        <button
                          key={spd}
                          className={`seg-btn ${config.aura.speed === spd ? "active" : ""}`}
                          onClick={async () => setConfig(await api.setAura({ ...config.aura, speed: spd }))}
                        >
                          {spd[0].toUpperCase() + spd.slice(1)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Single Colour — ONLY for Static, Breathe, Strobe */}
                {isSingleColor && (
                  <>
                    <div className="setting-row">
                      <div>
                        <div className="setting-label">Colour</div>
                        <div className="setting-desc">Solid keyboard backlight colour</div>
                      </div>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: 12, fontFamily: "monospace", color: "var(--text-secondary)" }}>
                          {config.aura.color1_hex}
                        </span>
                        <input
                          type="color"
                          value={config.aura.color1_hex}
                          onChange={async (e) =>
                            setConfig(
                              await api.setAura({
                                ...config.aura,
                                accent_sync: false,
                                color1_hex: e.target.value.toUpperCase(),
                              }),
                            )
                          }
                          style={{ width: 36, height: 28, border: "none", background: "transparent", cursor: "pointer" }}
                        />
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
                      {[
                        { name: "White", hex: "#FFFFFF" },
                        { name: "Cyan", hex: "#00F0FF" },
                        { name: "Violet", hex: "#C892FF" },
                        { name: "Crimson", hex: "#FF2E4C" },
                        { name: "Amber", hex: "#F29B2E" },
                        { name: "Emerald", hex: "#2EE59D" },
                      ].map((p) => (
                        <button
                          key={p.name}
                          className={`seg-btn ${config.aura.color1_hex.toUpperCase() === p.hex ? "active" : ""}`}
                          style={{ fontSize: 11, padding: "5px 9px", display: "inline-flex", alignItems: "center", gap: 5 }}
                          onClick={async () =>
                            setConfig(await api.setAura({ ...config.aura, accent_sync: false, color1_hex: p.hex }))
                          }
                        >
                          <span style={{ width: 8, height: 8, borderRadius: 99, background: p.hex }} />
                          {p.name}
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {/* Dual Colour — ONLY for Keypress Ripple, Dual Wave, Temp Gradient */}
                {isDualColor && (
                  <>
                    <div className="setting-row">
                      <div>
                        <div className="setting-label">{c1Label} & {c2Label} Colours</div>
                        <div className="setting-desc">{dualDesc}</div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5 }}>
                          <span>{c1Label}</span>
                          <input
                            type="color"
                            value={config.aura.color1_hex}
                            onChange={async (e) =>
                              setConfig(
                                await api.setAura({
                                  ...config.aura,
                                  accent_sync: false,
                                  color1_hex: e.target.value.toUpperCase(),
                                }),
                              )
                            }
                            style={{ width: 34, height: 26, border: "none", background: "transparent", cursor: "pointer" }}
                          />
                        </label>
                        <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5 }}>
                          <span>{c2Label}</span>
                          <input
                            type="color"
                            value={config.aura.color2_hex}
                            onChange={async (e) =>
                              setConfig(
                                await api.setAura({
                                  ...config.aura,
                                  accent_sync: false,
                                  color2_hex: e.target.value.toUpperCase(),
                                }),
                              )
                            }
                            style={{ width: 34, height: 26, border: "none", background: "transparent", cursor: "pointer" }}
                          />
                        </label>
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
                      {(mode === "tempgradient"
                        ? [
                            { name: "Cyan → Red", c1: "#00E5FF", c2: "#FF2E4C" },
                            { name: "Emerald → Amber", c1: "#2EE59D", c2: "#FF6B2B" },
                            { name: "Blue → Magenta", c1: "#2E7BFF", c2: "#FF2A85" },
                            { name: "White → Red", c1: "#FFFFFF", c2: "#FF2E4C" },
                          ]
                        : [
                            { name: "White → Red", c1: "#FFFFFF", c2: "#FF2E4C" },
                            { name: "Cyan → Magenta", c1: "#00F0FF", c2: "#FF2A85" },
                            { name: "Violet → Aqua", c1: "#C892FF", c2: "#5AE6F0" },
                            { name: "Amber → Ember", c1: "#F29B2E", c2: "#FF4500" },
                          ]
                      ).map((p) => (
                        <button
                          key={p.name}
                          className="seg-btn"
                          style={{ fontSize: 11, padding: "5px 9px" }}
                          onClick={async () =>
                            setConfig(
                              await api.setAura({
                                ...config.aura,
                                accent_sync: false,
                                color1_hex: p.c1,
                                color2_hex: p.c2,
                              }),
                            )
                          }
                        >
                          {p.name}
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {/* Live Audio Pulse Multi-Bar EQ Visualizer */}
                {!isAccentSync && mode === "audiopulse" && (
                  <div className="setting-row" style={{ marginTop: 10 }}>
                    <div style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-secondary)" }}>
                      <Volume2 size={14} style={{ color: "var(--accent)" }} /> Live Audio Peak ({tel.audio_peak_pct}%)
                    </div>
                    <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 22 }}>
                      {[0.45, 0.72, 0.95, 1.0, 0.88, 0.78, 0.62, 0.4].map((scale, idx) => {
                        const h = Math.max(4, Math.round((tel.audio_peak_pct / 100) * 22 * scale));
                        return (
                          <span
                            key={idx}
                            style={{
                              width: 6,
                              height: h,
                              borderRadius: 99,
                              background: `linear-gradient(180deg, ${config.aura.color2_hex}, ${config.aura.color1_hex})`,
                              transition: "height 0.08s linear",
                            }}
                          />
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Live Thermal Ramp Bar (Temp Gradient / CPU Heatmap) */}
                {!isAccentSync && (mode === "tempgradient" || mode === "heatmap") && (
                  <div style={{ marginTop: 10 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10.5, color: "var(--text-muted)", marginBottom: 4 }}>
                      <span>Cool (≤40°C)</span>
                      <span style={{ color: "var(--accent)", fontWeight: 700 }}>
                        Live CPU: {tel.cpu_temp_c != null ? `${Math.round(tel.cpu_temp_c)}°C` : "—"}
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
                          left: `${Math.max(2, Math.min(98, (((tel.cpu_temp_c ?? 50) - 40) / 48) * 100))}%`,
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

                {/* Auto-driven info row — for Color Cycle, Ambient Sync, CPU Heatmap, GPU Mode, Battery */}
                {(isAutoDriven || (!isAccentSync && mode === "colorcycle")) && (
                  <div style={{ marginTop: 10, fontSize: 12, color: "var(--text-muted)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <span>
                      {mode === "colorcycle"
                        ? "Automatically cycles smoothly across the full RGB spectrum."
                        : mode === "ambientsync"
                          ? "Continuously samples the dominant colour on your primary display."
                          : mode === "heatmap"
                            ? `Live thermal colour mapping driven by CPU temperature (${tel.cpu_temp_c != null ? `${Math.round(tel.cpu_temp_c)}°C` : "—"}).`
                            : mode === "gpumode"
                              ? `Automatically reflects active GPU routing (${config.gpu_mode.toUpperCase()}).`
                              : `Automatically reflects live battery charge level (${tel.battery_percent ?? "--"}%).`}
                    </span>
                    {tel.live_light_hex && mode !== "colorcycle" && (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: "monospace", fontSize: 11.5, color: "var(--accent)", flexShrink: 0 }}>
                        <span style={{ width: 14, height: 14, borderRadius: 4, background: tel.live_light_hex, border: "1px solid var(--border-strong)" }} />
                        {tel.live_light_hex}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="card">
                <div className="card-title">
                  <Keyboard size={15} /> Keyboard Layout & Power States
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Light Around Keycaps</div>
                    <div className="setting-desc">Outer keycap halo glow & translucent WASD emphasis</div>
                  </div>
                  <button
                    className={`toggle ${config.aura.keycap_glow ? "on" : ""}`}
                    onClick={async () =>
                      setConfig(await api.setAura({ ...config.aura, keycap_glow: !config.aura.keycap_glow }))
                    }
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Full-Size NumPad Layout (TUF A16)</div>
                    <div className="setting-desc">Show right-side numeric keypad matching physical chassis</div>
                  </div>
                  <button
                    className={`toggle ${config.aura.keyboard_numpad ? "on" : ""}`}
                    onClick={async () =>
                      setConfig(await api.setAura({ ...config.aura, keyboard_numpad: !config.aura.keyboard_numpad }))
                    }
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">ISO Enter Key Layout</div>
                    <div className="setting-desc">Switch between ANSI (US) and ISO (EU) keyboard preview</div>
                  </div>
                  <button
                    className={`toggle ${config.aura.keyboard_iso ? "on" : ""}`}
                    onClick={async () =>
                      setConfig(await api.setAura({ ...config.aura, keyboard_iso: !config.aura.keyboard_iso }))
                    }
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Keyboard Light States</div>
                    <div className="setting-desc">Choose when keyboard illumination stays active</div>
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
                        className={`seg-btn ${config.aura[field] ? "active" : ""}`}
                        onClick={async () =>
                          setConfig(await api.setAura({ ...config.aura, [field]: !config.aura[field] }))
                        }
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
          );
        })()}

        {/* ==================== ASUS BIOS & DRIVER UPDATES PAGE ==================== */}
        {page === "updates" && (() => {
          const items = updatesReport?.items ?? [];
          const q = updatesSearch.trim().toLowerCase();
          const filtered = items.filter((item) => {
            if (updatesFilter === "outdated" && item.status !== "outdated") return false;
            if (updatesFilter === "bios" && !item.is_bios) return false;
            if (updatesFilter === "drivers" && item.is_bios) return false;
            if (q && !item.title.toLowerCase().includes(q) && !item.category.toLowerCase().includes(q)) return false;
            return true;
          });

          return (
            <div>
              <div className="page-header">
                <div>
                  <h1 className="page-title">ASUS BIOS & Driver Updates</h1>
                  <div className="page-subtitle">
                    Official ASUS support catalog for {updatesReport?.model_short ?? caps.device_model} · matched against installed WMI drivers
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="seg-btn" onClick={() => void api.openDriversFolder()}>
                    <FolderOpen size={13} style={{ verticalAlign: "middle", marginRight: 5 }} />
                    Open Folder
                  </button>
                  <button className="seg-btn active" disabled={updatesBusy} onClick={() => void runUpdatesCheck()}>
                    <RefreshCw size={13} style={{ verticalAlign: "middle", marginRight: 5 }} />
                    {updatesBusy ? "Checking ASUS…" : "Check Updates"}
                  </button>
                </div>
              </div>

              {/* Spellbook App Self-Updater Card (GitHub Releases) */}
              <div
                className="card"
                style={{
                  padding: "12px 14px",
                  marginBottom: 14,
                  borderColor: appUpdate?.update_available ? "var(--border-strong)" : undefined,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                    <Sparkles size={16} style={{ color: "var(--accent)", flexShrink: 0 }} />
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span>Spellbook Desktop App</span>
                        <span
                          className="status-pill"
                          style={{
                            fontSize: 10.5,
                            color: appUpdate?.update_available ? "#FBBF24" : "#2EE59D",
                          }}
                        >
                          {appUpdate
                            ? appUpdate.update_available
                              ? `v${appUpdate.current_version} → v${appUpdate.latest_version} Ready`
                              : `v${appUpdate.current_version} · Up to Date`
                            : "v1.0.1"}
                        </span>
                      </div>
                      <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
                        {appUpdate?.update_available
                          ? `${appUpdate.release_name}${appUpdate.asset_size_bytes ? ` · ${(appUpdate.asset_size_bytes / (1024 * 1024)).toFixed(2)} MB` : ""}${appUpdate.published_at ? ` · Released ${appUpdate.published_at}` : ""}`
                          : "Checks official GitHub Releases (harsh121e3/spellbook) and applies verified updates in 1 click."}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                    {appUpdate?.release_url && (
                      <button
                        type="button"
                        className="seg-btn"
                        style={{ padding: "5px 10px", fontSize: 11.5 }}
                        onClick={() => void api.openReleasePage(appUpdate.release_url)}
                      >
                        Release Notes
                      </button>
                    )}
                    <button
                      type="button"
                      className="seg-btn"
                      style={{ padding: "5px 10px", fontSize: 11.5 }}
                      disabled={appUpdateChecking || appUpdateInstalling}
                      onClick={() => void checkForAppUpdate(false)}
                    >
                      <RefreshCw size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                      {appUpdateChecking ? "Checking…" : "Check App Update"}
                    </button>
                    {appUpdate?.update_available && appUpdate.download_url && (
                      <button
                        type="button"
                        className="seg-btn active"
                        style={{ padding: "5px 12px", fontSize: 11.5 }}
                        disabled={appUpdateInstalling}
                        onClick={() => void handleInstallAppUpdate()}
                      >
                        <Download size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                        {appUpdateInstalling ? "Updating…" : `Update to v${appUpdate.latest_version}`}
                      </button>
                    )}
                  </div>
                </div>
                {appUpdateMsg && (
                  <div
                    style={{
                      marginTop: 8,
                      fontSize: 11.5,
                      color: appUpdateMsg.ok ? "#2EE59D" : "#FF7D75",
                    }}
                  >
                    {appUpdateMsg.text}
                  </div>
                )}
              </div>

              {/* Summary Metric Banner */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 14 }}>
                <div className="card" style={{ padding: "12px 14px" }}>
                  <div style={{ fontSize: 11, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                    BIOS Firmware
                  </div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: updatesReport?.bios_update_available ? "#FFB830" : "var(--accent)", marginTop: 2 }}>
                    {updatesReport ? `v${updatesReport.current_bios}` : caps.bios_version}
                    {updatesReport?.latest_bios && updatesReport.latest_bios !== updatesReport.current_bios
                      ? ` → v${updatesReport.latest_bios}`
                      : ""}
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                    {!updatesReport
                      ? "Scan to check latest BIOS"
                      : updatesReport.bios_update_available
                        ? "Newer BIOS update available"
                        : `Up to date (latest v${updatesReport.latest_bios ?? updatesReport.current_bios})`}
                  </div>
                </div>

                <div className="card" style={{ padding: "12px 14px" }}>
                  <div style={{ fontSize: 11, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                    Updates Available
                  </div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: (updatesReport?.outdated_count ?? 0) > 0 ? "#FF7D75" : "#2EE59D", marginTop: 2 }}>
                    {updatesReport ? updatesReport.outdated_count : "—"}
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                    {updatesReport
                      ? updatesReport.outdated_count > 0
                        ? "Newer versions ready from *.asus.com"
                        : "All matched drivers are current"
                      : "Pending scan"}
                  </div>
                </div>

                <div className="card" style={{ padding: "12px 14px" }}>
                  <div style={{ fontSize: 11, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                    Matched & Current
                  </div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: "var(--accent-2)", marginTop: 2 }}>
                    {updatesReport ? `${updatesReport.up_to_date_count} / ${updatesReport.items.length}` : "—"}
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                    Verified via WMI PnP inventory
                  </div>
                </div>
              </div>

              {/* Filter & Search Bar */}
              <div className="card" style={{ marginBottom: 14, padding: "10px 14px" }}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  <div className="seg-group" style={{ flexWrap: "nowrap" }}>
                    {(
                      [
                        { id: "all", label: `All (${items.length})` },
                        { id: "outdated", label: `Updates (${updatesReport?.outdated_count ?? 0})` },
                        { id: "bios", label: "BIOS" },
                        { id: "drivers", label: "Drivers" },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        className={`seg-btn ${updatesFilter === f.id ? "active" : ""}`}
                        onClick={() => setUpdatesFilter(f.id)}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <input
                    className="text-input"
                    style={{ width: 240 }}
                    placeholder="Filter by driver or category…"
                    value={updatesSearch}
                    onChange={(e) => setUpdatesSearch(e.target.value)}
                  />
                </div>
              </div>

              {updatesErr && (
                <div className="card" style={{ marginBottom: 14, borderColor: "#C42B1C", color: "#FF7D75", fontSize: 12.5 }}>
                  {updatesErr}
                </div>
              )}

              {updatesBusy && !updatesReport ? (
                <div className="card" style={{ textAlign: "center", padding: "32px 16px", color: "var(--text-muted)" }}>
                  Querying official ASUS support servers & scanning installed Windows drivers…
                </div>
              ) : filtered.length === 0 ? (
                <div className="card" style={{ textAlign: "center", padding: "28px 16px", color: "var(--text-muted)" }}>
                  {updatesReport
                    ? "No packages match this filter."
                    : "Click Check Updates above to scan official ASUS BIOS & drivers."}
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {filtered.map((item) => {
                    const isDl = downloadingId === item.id;
                    const badgeColor =
                      item.status === "outdated"
                        ? "#FF7D75"
                        : item.status === "up_to_date"
                          ? "#2EE59D"
                          : "var(--text-muted)";
                    const badgeLabel =
                      item.status === "outdated"
                        ? "Update Available"
                        : item.status === "up_to_date"
                          ? "Up to Date"
                          : "Optional / Not Installed";

                    return (
                      <div
                        key={item.id}
                        className="card"
                        style={{
                          padding: "11px 14px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 12,
                          borderColor: item.status === "outdated" ? "var(--accent)" : undefined,
                        }}
                      >
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <span className="status-pill" style={{ fontSize: 10, padding: "2px 7px" }}>
                              {item.category}
                            </span>
                            <span style={{ fontWeight: 700, fontSize: 13 }}>{item.title}</span>
                            <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 700,
                                color: badgeColor,
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                              }}
                            >
                              {item.status === "up_to_date" && <CheckCircle2 size={12} />}
                              {badgeLabel}
                            </span>
                          </div>
                          <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 4, display: "flex", gap: 12, flexWrap: "wrap" }}>
                            <span>
                              Latest: <strong style={{ color: "var(--text-primary)", fontFamily: "monospace" }}>{item.latest_version}</strong>
                            </span>
                            {item.installed_version && (
                              <span>
                                Installed: <strong style={{ fontFamily: "monospace" }}>{item.installed_version}</strong>
                              </span>
                            )}
                            {item.release_date && <span>Released {item.release_date}</span>}
                            {item.file_size && <span>{item.file_size}</span>}
                          </div>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                          {item.downloaded_path ? (
                            <button
                              className="seg-btn active"
                              onClick={() => void api.openDownloadedUpdate(item.downloaded_path!)}
                            >
                              Run Installer
                            </button>
                          ) : (
                            <button
                              className={`seg-btn ${item.status === "outdated" ? "active" : ""}`}
                              disabled={isDl}
                              onClick={async () => {
                                setDownloadingId(item.id);
                                setUpdatesErr(null);
                                try {
                                  const savedPath = await api.downloadAsusUpdate(item.download_url);
                                  setUpdatesReport((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          items: prev.items.map((x) =>
                                            x.id === item.id ? { ...x, downloaded_path: savedPath } : x,
                                          ),
                                        }
                                      : prev,
                                  );
                                } catch (err) {
                                  setUpdatesErr(String(err));
                                } finally {
                                  setDownloadingId(null);
                                }
                              }}
                            >
                              <Download size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                              {isDl ? "Downloading…" : "Download"}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {/* ==================== FLUID SUB-TABBED SETTINGS PAGE (ZERO CLUTTER) ==================== */}
        {page === "settings" && (
          <div>
            <div className="page-header" style={{ flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
              <div>
                <h1 className="page-title">Settings & Personalization</h1>
                <div className="page-subtitle">
                  4 minimal built-in styles + unlimited custom themes, notifications, hotkeys & diagnostics.
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button className="seg-btn" style={{ borderColor: "#C42B1C", color: "#FF7D75" }} onClick={() => void api.quitApp()}>
                  <Power size={13} style={{ verticalAlign: "middle", marginRight: 5 }} />
                  Quit Spellbook
                </button>
              </div>
            </div>

            {/* Fluid Segmented Sub-Navigation */}
            <div className="settings-tabs">
              <button
                className={`settings-tab-btn ${settingsTab === "themes" ? "active" : ""}`}
                onClick={() => setSettingsTab("themes")}
              >
                <Palette size={13} /> Themes ({totalThemeCards})
              </button>
              <button
                className={`settings-tab-btn ${settingsTab === "notifications" ? "active" : ""}`}
                onClick={() => setSettingsTab("notifications")}
              >
                <Bell size={13} /> Notifications
              </button>
              <button
                className={`settings-tab-btn ${settingsTab === "startup" ? "active" : ""}`}
                onClick={() => setSettingsTab("startup")}
              >
                <Keyboard size={13} /> Startup & Hotkeys
              </button>
              <button
                className={`settings-tab-btn ${settingsTab === "system" ? "active" : ""}`}
                onClick={() => setSettingsTab("system")}
              >
                <Server size={13} /> System & About
              </button>
            </div>

            {/* SUB-TAB 1: MINIMAL CORE THEMES + CUSTOM THEME CREATOR */}
            {settingsTab === "themes" && (() => {
              const previewIsLight =
                surfaceAppearance === "light" ||
                (surfaceAppearance === "system" && resolveSystemPrefersLight());
              const classicActive =
                config.theme === "system" || config.theme === "dark" || config.theme === "light";
              const materialActive = config.theme === "material";
              const glassActive =
                config.theme === "liquid-glass" || config.theme === "liquid-glass-light";
              const arcaneActive = config.theme === "arcane";

              const minimalCards: {
                id: string;
                name: string;
                subtitle: string;
                active: boolean;
                gradient: string;
                accent: string;
                secondary: string;
                emblemPath: string;
                onSelect: () => void;
              }[] = [
                {
                  id: "classic",
                  name: "Classic",
                  subtitle:
                    surfaceAppearance === "system"
                      ? "Follows Windows Dark/Light & accent"
                      : surfaceAppearance === "light"
                        ? "Clean daylight minimal"
                        : "Crisp high-contrast dark",
                  active: classicActive,
                  gradient:
                    surfaceAppearance === "system"
                      ? "linear-gradient(135deg, #232732 0%, #232732 49%, #E5EAF4 51%, #FFFFFF 100%)"
                      : previewIsLight
                        ? "linear-gradient(135deg, #FFFFFF, #E5EAF4 65%, #CBD5E8)"
                        : "linear-gradient(135deg, #2B2E36, #141518 65%, #23262E)",
                  accent: caps.windows_accent_hex || (previewIsLight ? "#2563EB" : "#6EA8FF"),
                  secondary: previewIsLight ? "#0D9488" : "#5EEAD4",
                  emblemPath: "M16,4 A12,12 0 1 0 16,28 A12,12 0 1 0 16,4",
                  onSelect: () => void applyMinimalStyle("classic", surfaceAppearance),
                },
                {
                  id: "material",
                  name: "Material",
                  subtitle: previewIsLight ? "Custom accent tinted · Light" : "Custom accent tinted · Dark",
                  active: materialActive,
                  gradient: previewIsLight
                    ? `linear-gradient(135deg, #FFFFFF 0%, #F2EEFA 58%, ${config.custom_accent_hex}44 100%)`
                    : `linear-gradient(135deg, #2A2238 0%, #16141C 60%, ${config.custom_accent_hex}66 100%)`,
                  accent: config.custom_accent_hex || "#7AAEFF",
                  secondary: previewIsLight ? "#0D9488" : "#7EE0C3",
                  emblemPath: "M6,10 H26 V22 H6 Z M10,14 H22",
                  onSelect: () => void applyMinimalStyle("material", surfaceAppearance, config.custom_accent_hex),
                },
                {
                  id: "liquid-glass",
                  name: "Liquid Glass",
                  subtitle:
                    surfaceAppearance === "system"
                      ? "Frosted glass · Auto Dark/Light"
                      : previewIsLight
                        ? "Frosted crystal light glass"
                        : "Frosted obsidian glassmorphism",
                  active: glassActive,
                  gradient:
                    surfaceAppearance === "system"
                      ? "linear-gradient(135deg, #1E334D 0%, #162233 49%, #D8ECFF 51%, #FFFFFF 100%)"
                      : previewIsLight
                        ? "linear-gradient(135deg, #FFFFFF 0%, #D4E8FF 52%, #E5DCFF 100%)"
                        : "linear-gradient(135deg, rgba(168,220,255,0.68), #1A283A 52%, rgba(212,194,255,0.58))",
                  accent: previewIsLight ? "#1D6BFF" : "#A8DCFF",
                  secondary: previewIsLight ? "#7C5CFF" : "#D4C2FF",
                  emblemPath: "M16,4 L26,12 L22,26 H10 L6,12 Z M16,4 V26",
                  onSelect: () => void applyMinimalStyle("liquid-glass", surfaceAppearance),
                },
                {
                  id: "arcane",
                  name: "Arcane",
                  subtitle: "Spellbook signature violet",
                  active: arcaneActive,
                  gradient: "linear-gradient(135deg, #2D1B46, #110C1D 62%, #1D2948)",
                  accent: "#C8A4FF",
                  secondary: "#7BE6EA",
                  emblemPath: "M16,3 L19,13 L29,16 L19,19 L16,29 L13,19 L3,16 L13,13 Z",
                  onSelect: () => void handleTheme("arcane"),
                },
              ];

              return (
              <div style={{ display: "grid", gap: 14 }}>
                {/* HOME DASHBOARD LAYOUT SWITCHER (3 DISTINCT COMPOSITIONS) */}
                <div className="card">
                  <div className="card-title" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                      <LayoutGrid size={15} style={{ color: "var(--accent)" }} />
                      Home Dashboard Layout
                    </span>
                    <span style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 500 }}>
                      Works seamlessly with every built-in &amp; custom theme
                    </span>
                  </div>

                  <div className="layout-picker-grid">
                    {(
                      [
                        {
                          id: "classic" as HomeLayout,
                          title: "Arcane Altar",
                          badge: "Classic",
                          desc: "Symmetric dual CPU/GPU dials flanking the animated Code Mage centerpiece, horizontal dock & wide chart.",
                        },
                        {
                          id: "bento" as HomeLayout,
                          title: "Bento Cockpit",
                          badge: "Asymmetric",
                          desc: "Tall Sanctuary sidebar on the left with thermal graph, quick command pad & 3-tile controls above the fold.",
                        },
                        {
                          id: "zen" as HomeLayout,
                          title: "Zen Showcase",
                          badge: "Wallpaper First",
                          desc: "Open unobstructed art stage for custom wallpapers, bold typographic stats & unified frosted command ribbon.",
                        },
                      ]
                    ).map((opt) => {
                      const active = (config.home_layout ?? "classic") === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          className={`layout-choice-card ${active ? "active" : ""}`}
                          onClick={async () => setConfig(await api.setHomeLayout(opt.id))}
                        >
                          <div className="layout-wireframe">
                            {opt.id === "classic" && (
                              <svg viewBox="0 0 180 64" width="100%" height="100%" aria-hidden="true">
                                <circle cx="34" cy="20" r="11" fill="none" stroke="var(--accent)" strokeWidth="2" opacity="0.85" />
                                <circle cx="90" cy="20" r="13" fill="var(--accent)" fillOpacity="0.22" stroke="var(--accent)" strokeWidth="1.6" />
                                <circle cx="146" cy="20" r="11" fill="none" stroke="var(--accent-2)" strokeWidth="2" opacity="0.85" />
                                <rect x="6" y="38" width="31" height="10" rx="3" fill="var(--border-strong)" opacity="0.55" />
                                <rect x="40" y="38" width="31" height="10" rx="3" fill="var(--border-strong)" opacity="0.55" />
                                <rect x="74" y="38" width="31" height="10" rx="3" fill="var(--border-strong)" opacity="0.55" />
                                <rect x="108" y="38" width="31" height="10" rx="3" fill="var(--border-strong)" opacity="0.55" />
                                <rect x="142" y="38" width="32" height="10" rx="3" fill="var(--border-strong)" opacity="0.55" />
                                <rect x="6" y="51" width="168" height="9" rx="3" fill="var(--accent)" fillOpacity="0.24" />
                              </svg>
                            )}
                            {opt.id === "bento" && (
                              <svg viewBox="0 0 180 64" width="100%" height="100%" aria-hidden="true">
                                <rect x="5" y="4" width="52" height="56" rx="5" fill="var(--accent)" fillOpacity="0.16" stroke="var(--accent)" strokeWidth="1.3" />
                                <circle cx="31" cy="21" r="10" fill="var(--accent)" fillOpacity="0.35" />
                                <rect x="11" y="36" width="18" height="8" rx="2" fill="var(--border-strong)" opacity="0.7" />
                                <rect x="33" y="36" width="18" height="8" rx="2" fill="var(--accent-2)" opacity="0.55" />
                                <rect x="11" y="47" width="40" height="8" rx="2" fill="var(--border-strong)" opacity="0.5" />
                                <rect x="62" y="4" width="68" height="24" rx="4" fill="var(--accent)" fillOpacity="0.22" />
                                <rect x="134" y="4" width="41" height="24" rx="4" fill="var(--border-strong)" opacity="0.55" />
                                <rect x="62" y="32" width="35" height="13" rx="3" fill="var(--border-strong)" opacity="0.5" />
                                <rect x="101" y="32" width="35" height="13" rx="3" fill="var(--border-strong)" opacity="0.5" />
                                <rect x="140" y="32" width="35" height="13" rx="3" fill="var(--border-strong)" opacity="0.5" />
                                <rect x="62" y="49" width="113" height="11" rx="3" fill="var(--accent-2)" fillOpacity="0.24" />
                              </svg>
                            )}
                            {opt.id === "zen" && (
                              <svg viewBox="0 0 180 64" width="100%" height="100%" aria-hidden="true">
                                <rect x="6" y="6" width="76" height="24" rx="6" fill="var(--accent)" fillOpacity="0.2" stroke="var(--accent)" strokeWidth="1.2" />
                                <circle cx="20" cy="18" r="7" fill="var(--accent)" fillOpacity="0.45" />
                                <rect x="32" y="13" width="22" height="5" rx="2" fill="var(--text-primary)" opacity="0.8" />
                                <rect x="32" y="21" width="42" height="3" rx="1.5" fill="var(--accent-2)" opacity="0.75" />
                                <rect x="134" y="6" width="40" height="8" rx="4" fill="var(--border-strong)" opacity="0.6" />
                                <rect x="6" y="34" width="168" height="9" rx="4" fill="var(--accent)" fillOpacity="0.28" />
                                <rect x="6" y="47" width="96" height="13" rx="3" fill="var(--border-strong)" opacity="0.5" />
                                <rect x="106" y="47" width="32" height="13" rx="3" fill="var(--accent-2)" fillOpacity="0.26" />
                                <rect x="142" y="47" width="32" height="13" rx="3" fill="var(--accent-2)" fillOpacity="0.26" />
                              </svg>
                            )}
                          </div>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                            <span style={{ fontSize: 13, fontWeight: 800 }}>{opt.title}</span>
                            <span
                              style={{
                                fontSize: 9.5,
                                fontWeight: 800,
                                padding: "2px 7px",
                                borderRadius: 999,
                                background: active ? "var(--accent)" : "var(--bg-card)",
                                color: active ? "#090C12" : "var(--text-muted)",
                                textTransform: "uppercase",
                              }}
                            >
                              {active ? "Active" : opt.badge}
                            </span>
                          </div>
                          <div style={{ fontSize: 11, color: "var(--text-muted)", lineHeight: 1.35 }}>
                            {opt.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* BUILT-IN MINIMAL THEMES */}
                <div className="card">
                  <div
                    className="card-title"
                    style={{
                      marginBottom: 12,
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 8,
                    }}
                  >
                    <span>Minimal Built-in Themes (4)</span>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      {config.theme === "material" && (
                        <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--text-secondary)" }}>
                          <span>Accent</span>
                          <input
                            type="color"
                            value={config.custom_accent_hex}
                            onChange={(e) => void handleTheme("material", e.target.value.toUpperCase())}
                            style={{ width: 28, height: 22, border: "none", background: "transparent", cursor: "pointer" }}
                          />
                        </label>
                      )}
                      <div
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          padding: 3,
                          borderRadius: 999,
                          background: "var(--bg-sunken)",
                          border: "1px solid var(--border-subtle)",
                        }}
                      >
                        {(
                          [
                            { id: "system", label: "System" },
                            { id: "dark", label: "Dark" },
                            { id: "light", label: "Light" },
                          ] as const
                        ).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            className={`seg-btn ${surfaceAppearance === m.id ? "active" : ""}`}
                            style={{ padding: "4px 11px", fontSize: 11, borderRadius: 999 }}
                            onClick={() => void handleSurfaceAppearanceChange(m.id)}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="theme-grid-spacious" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(205px, 1fr))" }}>
                    {minimalCards.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        className={`theme-card ${t.active ? "active" : ""}`}
                        onClick={t.onSelect}
                      >
                        <div className="theme-swatch" style={{ height: 58, background: t.gradient }}>
                          <svg viewBox="0 0 32 32">
                            <path d={t.emblemPath} fill="none" stroke={t.accent} strokeWidth="1.8" />
                          </svg>
                          <div className="theme-dots">
                            <span className="theme-dot" style={{ background: t.accent }} />
                            <span className="theme-dot" style={{ background: t.secondary }} />
                          </div>
                        </div>
                        <div style={{ fontSize: 13.5, fontWeight: 700 }}>{t.name}</div>
                        <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 1 }}>{t.subtitle}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* USER CUSTOM THEMES STUDIO */}
                <div className="card">
                  <div
                    className="card-title"
                    style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 12 }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                      <Sparkles size={15} style={{ color: "var(--accent)" }} />
                      Your Custom Themes ({customThemes.length})
                    </span>
                    <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="seg-btn active"
                        style={{ padding: "6px 12px", fontSize: 11.5 }}
                        onClick={() => {
                          setThemeStudioMsg(null);
                          setThemeEditor({
                            draft: createEmptyCustomTheme(customThemes.length + 1),
                            isEditing: false,
                          });
                        }}
                      >
                        <Plus size={13} style={{ verticalAlign: "middle", marginRight: 4 }} />
                        Create Custom Theme
                      </button>
                      <button
                        type="button"
                        className={`seg-btn ${galleryOpen ? "active" : ""}`}
                        style={{ padding: "6px 11px", fontSize: 11.5 }}
                        onClick={async () => {
                          const next = !galleryOpen;
                          setGalleryOpen(next);
                          if (next && galleryThemes.length === 0 && !galleryLoading) {
                            setGalleryLoading(true);
                            setGalleryError(null);
                            try {
                              setGalleryThemes(await api.fetchCommunityThemes());
                            } catch (err) {
                              setGalleryError(String(err));
                            } finally {
                              setGalleryLoading(false);
                            }
                          }
                        }}
                      >
                        <Globe size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                        Community Gallery
                      </button>
                      <button
                        type="button"
                        className="seg-btn"
                        style={{ padding: "6px 11px", fontSize: 11.5 }}
                        onClick={async () => {
                          setThemeStudioMsg(null);
                          try {
                            const updated = await api.importCustomTheme();
                            if (updated) {
                              setConfig(updated);
                              applyThemeToDocument(
                                updated.theme,
                                updated.custom_accent_hex,
                                caps.windows_accent_hex,
                                surfaceAppearanceRef.current,
                                updated.custom_themes,
                              );
                              setThemeStudioMsg("Imported and applied custom theme.");
                            }
                          } catch (err) {
                            setThemeStudioMsg(String(err));
                          }
                        }}
                      >
                        <Upload size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                        Import Theme
                      </button>
                      <button
                        type="button"
                        className="seg-btn"
                        style={{ padding: "6px 11px", fontSize: 11.5 }}
                        title="Optional: attach a short startup video (local file or YouTube clip) to any theme"
                        onClick={async () => {
                          setIntroTargetTheme(config.theme);
                          setIntroClipMsg(null);
                          setIntroStudioOpen(true);
                          setIntroInfo(await api.getStartupVideoInfo(config.theme));
                        }}
                      >
                        <Film size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                        Startup Video (Optional)
                      </button>
                    </div>
                  </div>

                  {themeStudioMsg && (
                    <div style={{ fontSize: 11.5, color: "var(--accent)", marginBottom: 10, fontWeight: 600 }}>
                      {themeStudioMsg}
                    </div>
                  )}

                  {customThemes.length === 0 ? (
                    <div
                      style={{
                        padding: "20px 18px",
                        borderRadius: 12,
                        border: "1px dashed var(--border-subtle)",
                        background: "var(--bg-sunken)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 14,
                        flexWrap: "wrap",
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--text-primary)" }}>
                          Build your own theme in seconds
                        </div>
                        <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 3 }}>
                          Pick colors or drop any wallpaper to auto-extract a palette, add a custom PNG/SVG emblem, choose card & particle styles, and optionally attach a startup video.
                        </div>
                      </div>
                      <button
                        type="button"
                        className="seg-btn active"
                        style={{ padding: "7px 14px", fontSize: 12 }}
                        onClick={() =>
                          setThemeEditor({
                            draft: createEmptyCustomTheme(1),
                            isEditing: false,
                          })
                        }
                      >
                        <Plus size={13} style={{ verticalAlign: "middle", marginRight: 4 }} />
                        Create First Theme
                      </button>
                    </div>
                  ) : (
                    <div className="theme-grid-spacious" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(215px, 1fr))" }}>
                      {customThemes.map((ct) => {
                        const isActive = config.theme === ct.id;
                        return (
                          <div
                            key={ct.id}
                            className={`theme-card ${isActive ? "active" : ""}`}
                            style={{ cursor: "pointer", display: "flex", flexDirection: "column", justifyContent: "space-between" }}
                            onClick={() => void handleTheme(ct.id)}
                          >
                            <div>
                              <div
                                className="theme-swatch"
                                style={{
                                  height: 62,
                                  background: `linear-gradient(135deg, ${ct.bg_base} 0%, ${ct.bg_surface} 55%, ${ct.accent}55 100%)`,
                                  position: "relative",
                                }}
                              >
                                <span
                                  style={{
                                    position: "absolute",
                                    top: 6,
                                    left: 7,
                                    fontSize: 9.5,
                                    fontWeight: 700,
                                    padding: "2px 7px",
                                    borderRadius: 999,
                                    background: "rgba(0,0,0,0.55)",
                                    color: "#FFF",
                                    textTransform: "uppercase",
                                  }}
                                >
                                  {ct.card_style}
                                </span>
                                {isActive && (
                                  <span
                                    style={{
                                      position: "absolute",
                                      top: 6,
                                      right: 7,
                                      fontSize: 9.5,
                                      fontWeight: 800,
                                      padding: "2px 7px",
                                      borderRadius: 999,
                                      background: ct.accent,
                                      color: "#090C12",
                                    }}
                                  >
                                    ACTIVE
                                  </span>
                                )}
                                <div className="theme-dots">
                                  <span className="theme-dot" style={{ background: ct.accent }} />
                                  <span className="theme-dot" style={{ background: ct.secondary }} />
                                </div>
                              </div>
                              <div style={{ fontSize: 13.5, fontWeight: 700 }}>{ct.name}</div>
                              <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 1 }}>
                                {ct.subtitle || `${ct.mode} · ${ct.card_style}`}
                              </div>
                            </div>

                            <div
                              style={{ display: "flex", gap: 6, marginTop: 10, paddingTop: 8, borderTop: "1px solid var(--border-subtle)" }}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                className="seg-btn"
                                style={{ flex: 1, padding: "4px 8px", fontSize: 11 }}
                                onClick={() => setThemeEditor({ draft: { ...ct }, isEditing: true })}
                              >
                                <Pencil size={11} style={{ verticalAlign: "middle", marginRight: 4 }} /> Edit
                              </button>
                              <button
                                type="button"
                                className="seg-btn"
                                style={{ padding: "4px 8px", fontSize: 11 }}
                                title="Export as shareable .spelltheme.json"
                                onClick={async () => {
                                  try {
                                    const out = await api.exportCustomTheme(ct.id);
                                    if (out) setThemeStudioMsg(`Exported "${ct.name}" to ${out}`);
                                  } catch (err) {
                                    setThemeStudioMsg(String(err));
                                  }
                                }}
                              >
                                <Download size={11} />
                              </button>
                              <button
                                type="button"
                                className="seg-btn"
                                style={{ padding: "4px 8px", fontSize: 11, color: "#FF7D75" }}
                                title="Delete custom theme"
                                onClick={async () => {
                                  const updated = await api.deleteCustomTheme(ct.id);
                                  setConfig(updated);
                                  applyThemeToDocument(
                                    updated.theme,
                                    updated.custom_accent_hex,
                                    caps.windows_accent_hex,
                                    surfaceAppearanceRef.current,
                                    updated.custom_themes,
                                  );
                                  setThemeStudioMsg(`Deleted "${ct.name}".`);
                                }}
                              >
                                <Trash2 size={11} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* IN-APP COMMUNITY THEME GALLERY (POWERED BY harsh121e3/spellbook-themes) */}
                {galleryOpen && (() => {
                  const allTags = Array.from(
                    new Set(galleryThemes.flatMap((t) => t.tags || [])),
                  ).slice(0, 10);
                  const q = galleryQuery.trim().toLowerCase();
                  const filtered = galleryThemes.filter((t) => {
                    const matchTag = galleryTag === "all" || (t.tags || []).includes(galleryTag);
                    const matchQ =
                      !q ||
                      t.name.toLowerCase().includes(q) ||
                      t.subtitle.toLowerCase().includes(q) ||
                      t.author.toLowerCase().includes(q) ||
                      (t.tags || []).some((tg) => tg.toLowerCase().includes(q));
                    return matchTag && matchQ;
                  });
                  return (
                    <div className="card" style={{ borderColor: "color-mix(in srgb, var(--accent) 36%, var(--border-subtle))" }}>
                      <div
                        className="card-title"
                        style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 10 }}
                      >
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                          <Globe size={15} style={{ color: "var(--accent)" }} />
                          Community Theme Gallery ({galleryThemes.length})
                        </span>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            className="seg-btn"
                            style={{ padding: "5px 10px", fontSize: 11 }}
                            disabled={galleryLoading}
                            onClick={async () => {
                              setGalleryLoading(true);
                              setGalleryError(null);
                              try {
                                setGalleryThemes(await api.fetchCommunityThemes());
                              } catch (err) {
                                setGalleryError(String(err));
                              } finally {
                                setGalleryLoading(false);
                              }
                            }}
                          >
                            <RefreshCw size={11} style={{ verticalAlign: "middle", marginRight: 4 }} />
                            {galleryLoading ? "Refreshing…" : "Refresh"}
                          </button>
                          <button
                            type="button"
                            className="seg-btn"
                            style={{ padding: "5px 10px", fontSize: 11 }}
                            onClick={() => void api.openReleasePage("https://github.com/harsh121e3/spellbook-themes")}
                          >
                            <Upload size={11} style={{ verticalAlign: "middle", marginRight: 4 }} />
                            Submit Theme on GitHub
                          </button>
                        </div>
                      </div>

                      <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 10 }}>
                        1-click install community-crafted `.spelltheme.json` themes with Awakened Code Mages &amp; Familiars. External CSS URLs and `@import` rules are automatically stripped for safety.
                      </div>

                      {/* Search & Tag Filters */}
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
                        <div style={{ position: "relative", flex: "1 1 200px", maxWidth: 280 }}>
                          <Search
                            size={12}
                            style={{
                              position: "absolute",
                              left: 9,
                              top: "50%",
                              transform: "translateY(-50%)",
                              color: "var(--text-muted)",
                              pointerEvents: "none",
                            }}
                          />
                          <input
                            className="text-input"
                            style={{ width: "100%", paddingLeft: 28, fontSize: 11.5 }}
                            placeholder="Search themes, authors, tags…"
                            value={galleryQuery}
                            onChange={(e) => setGalleryQuery(e.target.value)}
                          />
                        </div>
                        <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            className={`seg-btn ${galleryTag === "all" ? "active" : ""}`}
                            style={{ padding: "3px 9px", fontSize: 10.5 }}
                            onClick={() => setGalleryTag("all")}
                          >
                            All
                          </button>
                          {allTags.map((tg) => (
                            <button
                              key={tg}
                              type="button"
                              className={`seg-btn ${galleryTag === tg ? "active" : ""}`}
                              style={{ padding: "3px 9px", fontSize: 10.5, textTransform: "capitalize" }}
                              onClick={() => setGalleryTag(tg)}
                            >
                              {tg}
                            </button>
                          ))}
                        </div>
                      </div>

                      {galleryError && (
                        <div style={{ fontSize: 11.5, color: "#FF7D75", marginBottom: 10 }}>
                          {galleryError}
                        </div>
                      )}

                      {galleryLoading && galleryThemes.length === 0 ? (
                        <div style={{ padding: "18px 12px", textAlign: "center", fontSize: 12, color: "var(--text-muted)" }}>
                          Loading community themes from GitHub…
                        </div>
                      ) : filtered.length === 0 ? (
                        <div style={{ padding: "16px 12px", textAlign: "center", fontSize: 12, color: "var(--text-muted)" }}>
                          No community themes matched your filter.
                        </div>
                      ) : (
                        <div className="theme-grid-spacious" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(225px, 1fr))" }}>
                          {filtered.map((entry) => {
                            const expectedId = `community-${entry.id}`;
                            const isInstalled = customThemes.some((c) => c.id === expectedId);
                            const isActive = config.theme === expectedId;
                            const busy = galleryInstallingId === entry.id;
                            return (
                              <div
                                key={entry.id}
                                className={`theme-card ${isActive ? "active" : ""}`}
                                style={{ display: "flex", flexDirection: "column", justifyContent: "space-between" }}
                              >
                                <div>
                                  <div
                                    className="theme-swatch"
                                    style={{
                                      height: 66,
                                      background: `linear-gradient(135deg, ${entry.bg_base || "#0B0E14"} 0%, ${entry.bg_surface || "#141924"} 54%, ${(entry.accent || "#6EA8FF")}66 100%)`,
                                      position: "relative",
                                    }}
                                  >
                                    <div style={{ position: "absolute", top: 6, left: 7, display: "flex", gap: 4, flexWrap: "wrap" }}>
                                      {entry.has_overdrive && (
                                        <span
                                          style={{
                                            fontSize: 9,
                                            fontWeight: 800,
                                            padding: "2px 6px",
                                            borderRadius: 999,
                                            background: entry.accent || "var(--accent)",
                                            color: "#090C12",
                                            letterSpacing: "0.04em",
                                          }}
                                        >
                                          AWAKENED
                                        </span>
                                      )}
                                      {entry.familiar && entry.familiar !== "none" && (
                                        <span
                                          style={{
                                            fontSize: 9,
                                            fontWeight: 700,
                                            padding: "2px 6px",
                                            borderRadius: 999,
                                            background: "rgba(0,0,0,0.58)",
                                            color: "#FFF",
                                            textTransform: "uppercase",
                                          }}
                                        >
                                          {entry.familiar}
                                        </span>
                                      )}
                                    </div>
                                    <div className="theme-dots">
                                      <span className="theme-dot" style={{ background: entry.accent || "#6EA8FF" }} />
                                      <span className="theme-dot" style={{ background: entry.secondary || "#5EEAD4" }} />
                                    </div>
                                  </div>
                                  <div style={{ fontSize: 13.5, fontWeight: 700 }}>{entry.name}</div>
                                  <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2, lineHeight: 1.35 }}>
                                    {entry.subtitle}
                                  </div>
                                  <div style={{ fontSize: 10, color: "var(--text-muted)", marginTop: 5 }}>
                                    by @{entry.author} · {entry.size_kb || 2} KB
                                  </div>
                                </div>

                                <div style={{ display: "flex", gap: 6, marginTop: 10, paddingTop: 8, borderTop: "1px solid var(--border-subtle)" }}>
                                  <button
                                    type="button"
                                    className={`seg-btn ${isActive ? "" : "active"}`}
                                    style={{ flex: 1, padding: "5px 9px", fontSize: 11 }}
                                    disabled={busy || galleryInstallingId !== null}
                                    onClick={async () => {
                                      setGalleryInstallingId(entry.id);
                                      setThemeStudioMsg(null);
                                      try {
                                        const updated = await api.installCommunityTheme(entry.download_url);
                                        setConfig(updated);
                                        applyThemeToDocument(
                                          updated.theme,
                                          updated.custom_accent_hex,
                                          caps.windows_accent_hex,
                                          surfaceAppearanceRef.current,
                                          updated.custom_themes,
                                        );
                                        setThemeStudioMsg(`Installed and applied "${entry.name}" from Community Gallery!`);
                                      } catch (err) {
                                        setThemeStudioMsg(String(err));
                                      } finally {
                                        setGalleryInstallingId(null);
                                      }
                                    }}
                                  >
                                    <Download size={11} style={{ verticalAlign: "middle", marginRight: 4 }} />
                                    {busy
                                      ? "Installing…"
                                      : isActive
                                        ? "Active ✓"
                                        : isInstalled
                                          ? "Update & Apply"
                                          : "Install & Apply"}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* OPTIONAL STARTUP VIDEO MODAL (ONLY IF USER CHOOSES TO ATTACH ONE) */}
                {introStudioOpen && (() => {
                  const parseTs = (raw: string): number => {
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
                  };

                  const formatTs = (secs: number): string => {
                    const total = Math.max(0, Math.floor(secs));
                    const m = Math.floor(total / 60);
                    const s = total % 60;
                    return `${m}:${String(s).padStart(2, "0")}`;
                  };

                  const handleYtUrlInput = (val: string) => {
                    setIntroYtUrl(val);
                    const m = val.match(/[?&](?:t|start)=([0-9hms]+)/i);
                    if (m && m[1]) {
                      const parsed = parseTs(m[1]);
                      if (parsed >= 0) {
                        setIntroStartText(formatTs(parsed));
                        setIntroEndText(formatTs(parsed + 6));
                      }
                    }
                  };

                  const startSecs = parseTs(introStartText);
                  const endSecs = parseTs(introEndText);
                  const rawRangeSec = endSecs - startSecs;
                  const clipLenSecs = Math.max(1.5, Math.min(20, rawRangeSec > 0 ? rawRangeSec : 6));
                  const nudgeIntroStart = (d: number) => {
                    const ns = Math.max(0, startSecs + d);
                    setIntroStartText(formatTs(ns));
                    if (endSecs <= ns + 1) setIntroEndText(formatTs(ns + 6));
                  };
                  const nudgeIntroEnd = (d: number) => {
                    const ne = Math.max(startSecs + 2, endSecs + d);
                    setIntroEndText(formatTs(ne));
                  };

                  return (
                    <div className="game-modal-backdrop" onClick={() => !introBusy && setIntroStudioOpen(false)}>
                      <div className="game-modal-sheet" style={{ width: "min(560px, 95vw)" }} onClick={(e) => e.stopPropagation()}>
                        <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--border-subtle)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                          <div>
                            <div style={{ fontSize: 16, fontWeight: 800, display: "flex", alignItems: "center", gap: 7 }}>
                              <Film size={16} style={{ color: "var(--accent)" }} /> Optional Startup Video
                            </div>
                            <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
                              No videos ship out of the box. Attach a local clip or YouTube snippet to any theme if you want one.
                            </div>
                          </div>
                          <button
                            type="button"
                            className="seg-btn"
                            style={{ padding: "5px 8px" }}
                            disabled={introBusy}
                            onClick={() => setIntroStudioOpen(false)}
                          >
                            <X size={14} />
                          </button>
                        </div>

                        <div style={{ padding: "16px 20px", display: "flex", flexDirection: "column", gap: 13 }}>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, flex: "1 1 220px" }}>
                              <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-secondary)" }}>Theme:</span>
                              <select
                                className="select-input"
                                style={{ flex: 1 }}
                                disabled={introBusy}
                                value={introTargetTheme}
                                onChange={async (e) => {
                                  const nextT = e.target.value;
                                  setIntroTargetTheme(nextT);
                                  setIntroClipMsg(null);
                                  setIntroInfo(await api.getStartupVideoInfo(nextT));
                                }}
                              >
                                <optgroup label="Built-in Minimal">
                                  <option value="dark">Classic Dark</option>
                                  <option value="light">Classic Light</option>
                                  <option value="system">System</option>
                                  <option value="material">Material</option>
                                  <option value="liquid-glass">Liquid Glass Dark</option>
                                  <option value="liquid-glass-light">Liquid Glass Light</option>
                                  <option value="arcane">Arcane</option>
                                </optgroup>
                                {customThemes.length > 0 && (
                                  <optgroup label={`Your Custom Themes (${customThemes.length})`}>
                                    {customThemes.map((ct) => (
                                      <option key={ct.id} value={ct.id}>
                                        {ct.name}
                                      </option>
                                    ))}
                                  </optgroup>
                                )}
                              </select>
                            </div>
                            <span className={`status-pill ${introInfo?.exists ? "accent" : ""}`} style={{ fontSize: 11 }}>
                              {introInfo?.exists ? `Attached · ${introInfo.size_kb} KB` : "None (Instant Launch)"}
                            </span>
                          </div>

                          <div
                            style={{
                              display: "grid",
                              gap: 10,
                              padding: "11px 13px",
                              borderRadius: 12,
                              background: "var(--bg-sunken)",
                              border: "1px solid var(--border-subtle)",
                            }}
                          >
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                              <div>
                                <div style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 4, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                  <span>From (Start)</span>
                                  <span style={{ display: "inline-flex", gap: 4 }}>
                                    <button type="button" className="seg-btn" disabled={introBusy} style={{ padding: "1px 6px", fontSize: 10 }} onClick={() => nudgeIntroStart(-1)}>-1s</button>
                                    <button type="button" className="seg-btn" disabled={introBusy} style={{ padding: "1px 6px", fontSize: 10 }} onClick={() => nudgeIntroStart(1)}>+1s</button>
                                  </span>
                                </div>
                                <input
                                  className="text-input"
                                  style={{ width: "100%", fontFamily: "monospace", fontSize: 13 }}
                                  placeholder="e.g. 0:42"
                                  disabled={introBusy}
                                  value={introStartText}
                                  onChange={(e) => setIntroStartText(e.target.value)}
                                />
                              </div>
                              <div>
                                <div style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 4, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                  <span>To (End)</span>
                                  <span style={{ display: "inline-flex", gap: 4 }}>
                                    <button type="button" className="seg-btn" disabled={introBusy} style={{ padding: "1px 6px", fontSize: 10 }} onClick={() => nudgeIntroEnd(-1)}>-1s</button>
                                    <button type="button" className="seg-btn" disabled={introBusy} style={{ padding: "1px 6px", fontSize: 10 }} onClick={() => nudgeIntroEnd(1)}>+1s</button>
                                  </span>
                                </div>
                                <input
                                  className="text-input"
                                  style={{ width: "100%", fontFamily: "monospace", fontSize: 13 }}
                                  placeholder="e.g. 0:50"
                                  disabled={introBusy}
                                  value={introEndText}
                                  onChange={(e) => setIntroEndText(e.target.value)}
                                />
                              </div>
                            </div>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 11 }}>
                              <span style={{ color: rawRangeSec >= 1.5 && rawRangeSec <= 20 ? "var(--accent)" : "#FB7185", fontWeight: 700 }}>
                                {rawRangeSec <= 0
                                  ? "End time must be after Start time"
                                  : rawRangeSec > 20
                                    ? `Range is ${rawRangeSec.toFixed(1)}s (clamped to 20s max)`
                                    : `Clip range: ${formatTs(startSecs)} → ${formatTs(endSecs)} (${rawRangeSec.toFixed(1)}s)`}
                              </span>
                              <div style={{ display: "inline-flex", gap: 4 }}>
                                {[4, 6, 10, 15].map((len) => (
                                  <button
                                    key={len}
                                    type="button"
                                    className="seg-btn"
                                    disabled={introBusy}
                                    style={{ padding: "2px 7px", fontSize: 10 }}
                                    onClick={() => setIntroEndText(formatTs(startSecs + len))}
                                  >
                                    +{len}s
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>

                          <div style={{ padding: "12px 13px", borderRadius: 12, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)" }}>
                            <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>From Local Video File</div>
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                              <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                                Supports MP4, MKV, WebM, MOV or AVI (trimmed to From → To)
                              </span>
                              <button
                                type="button"
                                className="seg-btn active"
                                disabled={introBusy || rawRangeSec <= 0}
                                style={{ padding: "6px 12px", fontSize: 11.5 }}
                                onClick={async () => {
                                  setIntroBusy(true);
                                  setIntroClipMsg("Opening file picker…");
                                  try {
                                    const msg = await api.importStartupVideo(
                                      introTargetTheme,
                                      startSecs,
                                      clipLenSecs,
                                    );
                                    if (msg) {
                                      setIntroClipMsg(msg);
                                      setIntroInfo(await api.getStartupVideoInfo(introTargetTheme));
                                    } else {
                                      setIntroClipMsg(null);
                                    }
                                  } catch (err) {
                                    setIntroClipMsg(String(err));
                                  } finally {
                                    setIntroBusy(false);
                                  }
                                }}
                              >
                                <FolderOpen size={12} style={{ verticalAlign: "middle", marginRight: 5 }} />
                                Pick Video File
                              </button>
                            </div>
                          </div>

                          <div style={{ padding: "12px 13px", borderRadius: 12, background: "var(--bg-sunken)", border: "1px solid var(--border-subtle)" }}>
                            <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>From YouTube Link (From → To)</div>
                            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                              <input
                                className="text-input"
                                style={{ flex: "1 1 240px", fontSize: 12 }}
                                placeholder="Paste YouTube URL (auto-reads ?t=)"
                                disabled={introBusy}
                                value={introYtUrl}
                                onChange={(e) => handleYtUrlInput(e.target.value)}
                              />
                              <button
                                type="button"
                                className="seg-btn active"
                                disabled={
                                  introBusy ||
                                  prereqBusy !== null ||
                                  !introYtUrl.trim() ||
                                  rawRangeSec <= 0 ||
                                  (introInfo != null && (!introInfo.has_ytdlp || !introInfo.has_ffmpeg))
                                }
                                style={{ padding: "6px 12px", fontSize: 11.5 }}
                                onClick={async () => {
                                  setIntroBusy(true);
                                  setIntroClipMsg(`Downloading & trimming ${formatTs(startSecs)} → ${formatTs(startSecs + clipLenSecs)}…`);
                                  try {
                                    const msg = await api.importStartupVideoYoutube(
                                      introTargetTheme,
                                      introYtUrl.trim(),
                                      startSecs,
                                      clipLenSecs,
                                    );
                                    setIntroClipMsg(msg);
                                    setIntroInfo(await api.getStartupVideoInfo(introTargetTheme));
                                  } catch (err) {
                                    setIntroClipMsg(String(err));
                                  } finally {
                                    setIntroBusy(false);
                                  }
                                }}
                              >
                                {introBusy ? "Encoding…" : "Download & Trim"}
                              </button>
                            </div>
                            {introInfo && (!introInfo.has_ytdlp || !introInfo.has_ffmpeg) && (
                              <div
                                style={{
                                  marginTop: 9,
                                  padding: "8px 10px",
                                  borderRadius: 9,
                                  background: "color-mix(in srgb, var(--accent) 10%, var(--bg-card))",
                                  border: "1px solid var(--border-subtle)",
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  gap: 10,
                                  flexWrap: "wrap",
                                  fontSize: 11.5,
                                }}
                              >
                                <span style={{ color: "var(--text-secondary)" }}>
                                  Optional YouTube trimmer needs{" "}
                                  <strong>
                                    {!introInfo.has_ytdlp && !introInfo.has_ffmpeg
                                      ? "yt-dlp & FFmpeg"
                                      : !introInfo.has_ytdlp
                                        ? "yt-dlp"
                                        : "FFmpeg"}
                                  </strong>
                                  .
                                </span>
                                <button
                                  type="button"
                                  className="seg-btn active"
                                  disabled={prereqBusy !== null || introBusy}
                                  style={{ padding: "4px 10px", fontSize: 11 }}
                                  onClick={async () => {
                                    await handleInstallPrereq("media-tools");
                                    setIntroInfo(await api.getStartupVideoInfo(introTargetTheme));
                                  }}
                                >
                                  <Download size={11} style={{ verticalAlign: "middle", marginRight: 4 }} />
                                  {prereqBusy === "media-tools" ? "Installing via WinGet…" : "Install yt-dlp & FFmpeg (1-Click)"}
                                </button>
                              </div>
                            )}
                          </div>

                          {introClipMsg && (
                            <div style={{ fontSize: 11.5, color: "var(--accent)", fontWeight: 600 }}>{introClipMsg}</div>
                          )}

                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <button
                              type="button"
                              className="seg-btn"
                              disabled={introBusy || !introInfo?.exists}
                              style={{ padding: "6px 11px", fontSize: 11.5, color: "#FF7D75" }}
                              onClick={async () => {
                                await api.clearStartupVideo(introTargetTheme);
                                setIntroInfo(await api.getStartupVideoInfo(introTargetTheme));
                                setIntroClipMsg("Removed startup video.");
                              }}
                            >
                              <Trash2 size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                              Remove Video
                            </button>
                            <div style={{ display: "flex", gap: 8 }}>
                              {introInfo?.exists && (
                                <button
                                  type="button"
                                  className="seg-btn active"
                                  disabled={introBusy}
                                  style={{ padding: "6px 12px", fontSize: 11.5 }}
                                  onClick={() => {
                                    setIntroPreviewTheme(introTargetTheme);
                                    setShowIntro(true);
                                  }}
                                >
                                  Preview Video
                                </button>
                              )}
                              <button
                                type="button"
                                className="seg-btn"
                                disabled={introBusy}
                                style={{ padding: "6px 12px", fontSize: 11.5 }}
                                onClick={() => setIntroStudioOpen(false)}
                              >
                                Done
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>
              );
            })()}

            {/* SUB-TAB 2: HOTKEY & KEYBOARD NOTIFICATIONS */}
            {settingsTab === "notifications" && (
              <div className="card" style={{ maxWidth: 780 }}>
                <div className="card-title" style={{ justifyContent: "space-between" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                    <Bell size={15} /> Hotkey & Keyboard Notifications
                  </span>
                  <button
                    className="seg-btn active"
                    style={{ padding: "5px 12px", fontSize: 12 }}
                    onClick={() =>
                      void api.previewToast({
                        key: "preview_toast",
                        category: "light",
                        title: `Keyboard Light: ${BRIGHTNESS_LABELS[config.aura.brightness]}`,
                        detail: `Click to open Lighting · Effect ${config.aura.mode}`,
                        progress_pct: config.aura.brightness === 3 ? 100 : config.aura.brightness * 33,
                        target_page: "lighting",
                      })
                    }
                  >
                    Preview Toast
                  </button>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Show Pop-ups</div>
                    <div className="setting-desc">Coalesced floating OSD on Fn keys, hotkeys & auto-profiles</div>
                  </div>
                  <button
                    className={`toggle ${config.notifications.enabled ? "on" : ""}`}
                    onClick={async () =>
                      setConfig(await api.setNotifications({ ...config.notifications, enabled: !config.notifications.enabled }))
                    }
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Screen Corner</div>
                    <div className="setting-desc">Where coalesced notifications appear</div>
                  </div>
                  <select
                    className="select-input"
                    value={config.notifications.location}
                    onChange={async (e) =>
                      setConfig(await api.setNotifications({ ...config.notifications, location: e.target.value as ScreenCorner }))
                    }
                  >
                    <option value="top-left">Top Left</option>
                    <option value="top-right">Top Right</option>
                    <option value="bottom-left">Bottom Left</option>
                    <option value="bottom-right">Bottom Right</option>
                  </select>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Duration</div>
                    <div className="setting-desc">Auto-dismiss timer refreshed smoothly on repeated presses</div>
                  </div>
                  <div className="slider-wrap">
                    <input
                      type="range"
                      min={2}
                      max={8}
                      step={1}
                      value={config.notifications.duration_secs}
                      onChange={async (e) =>
                        setConfig(await api.setNotifications({ ...config.notifications, duration_secs: Number(e.target.value) }))
                      }
                    />
                    <span className="slider-val">{config.notifications.duration_secs}s</span>
                  </div>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Show Progress / Step Bars</div>
                    <div className="setting-desc">Animated bar inside toasts for brightness, volume & cap steps</div>
                  </div>
                  <button
                    className={`toggle ${config.notifications.show_progress ? "on" : ""}`}
                    onClick={async () =>
                      setConfig(await api.setNotifications({ ...config.notifications, show_progress: !config.notifications.show_progress }))
                    }
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Suppress in Fullscreen / Games</div>
                    <div className="setting-desc">Avoid interrupting fullscreen games with pop-ups</div>
                  </div>
                  <button
                    className={`toggle ${config.notifications.suppress_fullscreen ? "on" : ""}`}
                    onClick={async () =>
                      setConfig(await api.setNotifications({ ...config.notifications, suppress_fullscreen: !config.notifications.suppress_fullscreen }))
                    }
                  />
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-label">Enabled Categories</div>
                    <div className="setting-desc">Pick which hardware changes show pop-ups</div>
                  </div>
                  <div className="seg-group">
                    {(
                      [
                        ["category_power", "Power"],
                        ["category_display", "Display"],
                        ["category_light", "Light"],
                        ["category_devices", "Devices"],
                      ] as const
                    ).map(([field, label]) => (
                      <button
                        key={field}
                        className={`seg-btn ${config.notifications[field] ? "active" : ""}`}
                        onClick={async () =>
                          setConfig(await api.setNotifications({ ...config.notifications, [field]: !config.notifications[field] }))
                        }
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* SUB-TAB 3: STARTUP, TRAY & CUSTOM GLOBAL HOTKEYS */}
            {settingsTab === "startup" && (
              <div className="grid-2" style={{ marginBottom: 0 }}>
                <div className="card">
                  <div className="card-title">Startup & System Tray</div>
                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Optional Startup Video</div>
                      <div className="setting-desc">Off by default — only plays if you attach a custom video to the active theme</div>
                    </div>
                    <button
                      className={`toggle ${config.startup_animation ? "on" : ""}`}
                      onClick={async () =>
                        setConfig(
                          await api.setSystemFlags({
                            fnLock: config.fn_lock,
                            bootSound: config.boot_sound,
                            startupAnimation: !config.startup_animation,
                          }),
                        )
                      }
                    />
                  </div>
                  {config.startup_animation && (
                    <div className="setting-row">
                      <div>
                        <div className="setting-label">Startup Video Audio</div>
                        <div className="setting-desc">Unmute audio when playing your attached startup video</div>
                      </div>
                      <button
                        className={`toggle ${config.startup_sound ? "on" : ""}`}
                        onClick={async () =>
                          setConfig(
                            await api.setSystemFlags({
                              fnLock: config.fn_lock,
                              bootSound: config.boot_sound,
                              startupSound: !config.startup_sound,
                            }),
                          )
                        }
                      />
                    </div>
                  )}
                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Run on Windows Startup</div>
                      <div className="setting-desc">
                        {caps.is_admin
                          ? "Task Scheduler logon task (Admin, zero UAC prompt)"
                          : "Starts automatically when you sign in to Windows"}
                      </div>
                    </div>
                    <button
                      className={`toggle ${config.start_with_windows ? "on" : ""}`}
                      onClick={async () => {
                        setStartupMsg(null);
                        try {
                          const [updated, msg] = await api.setStartWithWindows(
                            !config.start_with_windows,
                            config.start_minimized,
                          );
                          setConfig(updated);
                          setStartupMsg(msg);
                        } catch (err) {
                          setStartupMsg(String(err));
                        }
                      }}
                    />
                  </div>
                  {config.start_with_windows && (
                    <div className="setting-row">
                      <div>
                        <div className="setting-label">Start Minimized to Tray</div>
                        <div className="setting-desc">Launch quietly into the system tray on Windows boot</div>
                      </div>
                      <button
                        className={`toggle ${config.start_minimized ? "on" : ""}`}
                        onClick={async () => {
                          setStartupMsg(null);
                          try {
                            const [updated, msg] = await api.setStartWithWindows(true, !config.start_minimized);
                            setConfig(updated);
                            setStartupMsg(msg);
                          } catch (err) {
                            setStartupMsg(String(err));
                          }
                        }}
                      />
                    </div>
                  )}
                  {startupMsg && (
                    <div style={{ fontSize: 11.5, color: "var(--accent)", marginTop: 6 }}>{startupMsg}</div>
                  )}
                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Minimize to Tray on Close</div>
                      <div className="setting-desc">Keep Fn-key listener, automation & HUD running</div>
                    </div>
                    <button
                      className={`toggle ${config.minimize_to_tray ? "on" : ""}`}
                      onClick={async () =>
                        setConfig(
                          await api.setSystemFlags({
                            fnLock: config.fn_lock,
                            bootSound: config.boot_sound,
                            minimizeToTray: !config.minimize_to_tray,
                          }),
                        )
                      }
                    />
                  </div>
                </div>

                {hotkeyDraft && (
                  <div className="card">
                    <div className="card-title" style={{ justifyContent: "space-between" }}>
                      <span>Custom Global Hotkeys</span>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button className="seg-btn" style={{ padding: "4px 9px", fontSize: 11 }} onClick={() => void handleResetHotkeys()}>
                          <RotateCcw size={11} style={{ verticalAlign: "middle", marginRight: 4 }} /> Reset
                        </button>
                        <button className="seg-btn active" style={{ padding: "4px 10px", fontSize: 11 }} onClick={() => void handleSaveHotkeys()}>
                          Save
                        </button>
                      </div>
                    </div>
                    <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 10 }}>
                      Click any field and press your desired shortcut combo (e.g. Ctrl+Alt+K). Press Esc to cancel.
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                      {HOTKEY_FIELDS.map((f) => {
                        const isRec = recordingHotkey === f.key;
                        return (
                          <label key={f.key} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                            <span style={{ fontSize: 11, color: isRec ? "var(--accent)" : "var(--text-muted)" }}>
                              {f.label} {isRec ? "· Listening…" : ""}
                            </span>
                            <input
                              className="text-input"
                              readOnly
                              value={isRec ? "Press key combo…" : hotkeyDraft[f.key]}
                              style={
                                isRec
                                  ? {
                                      borderColor: "var(--accent)",
                                      boxShadow: "0 0 0 2px color-mix(in srgb, var(--accent) 28%, transparent)",
                                      color: "var(--accent)",
                                      cursor: "pointer",
                                    }
                                  : { cursor: "pointer" }
                              }
                              onFocus={() => setRecordingHotkey(f.key)}
                              onBlur={() => setRecordingHotkey((cur) => (cur === f.key ? null : cur))}
                              onKeyDown={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                if (e.key === "Escape") {
                                  setRecordingHotkey(null);
                                  (e.target as HTMLInputElement).blur();
                                  return;
                                }
                                if (e.key === "Backspace" || e.key === "Delete") {
                                  setHotkeyDraft({ ...hotkeyDraft, [f.key]: "" });
                                  setHotkeyMsg(null);
                                  setRecordingHotkey(null);
                                  return;
                                }
                                const combo = formatHotkeyFromKeyEvent(e);
                                if (combo) {
                                  setHotkeyDraft({ ...hotkeyDraft, [f.key]: combo });
                                  setHotkeyMsg(null);
                                  setRecordingHotkey(null);
                                  (e.target as HTMLInputElement).blur();
                                }
                              }}
                              placeholder="Click & press combo"
                            />
                          </label>
                        );
                      })}
                    </div>
                    {hotkeyMsg && (
                      <div style={{ marginTop: 8, fontSize: 11.5, color: hotkeyMsg.ok ? "var(--accent-2)" : "#FF7D75" }}>
                        {hotkeyMsg.text}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* SUB-TAB 4: HARDWARE DIAGNOSTICS, PREREQUISITES & ABOUT */}
            {settingsTab === "system" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div className="grid-2" style={{ marginBottom: 0 }}>
                  <div className="card">
                    <div className="card-title">
                      <Cpu size={15} /> Hardware & Firmware Diagnostics
                    </div>
                    <div className="setting-row">
                      <div>
                        <div className="setting-label">Laptop Model & BIOS</div>
                        <div className="setting-desc">{caps.cpu_brand}</div>
                      </div>
                      <span className="status-pill accent">{caps.device_model} · {caps.bios_version}</span>
                    </div>
                    <div className="setting-row">
                      <div>
                        <div className="setting-label">ASUS ATKACPI Control Bus</div>
                        <div className="setting-desc">
                          {caps.supports_gpu_mux ? "Hardware MUX + " : ""}
                          {caps.supports_gpu_eco ? "GPU Eco Supported" : "Standard Hybrid Graphics"}
                          {caps.dgpu_name ? ` · ${shortGpuLabel(caps.dgpu_name, "dGPU")}` : ""}
                        </div>
                      </div>
                      <span className="status-pill" style={{ color: caps.acpi_connected ? "#2EE59D" : "#F59E0B" }}>
                        {caps.acpi_connected ? "Online" : "Software Fallback"}
                      </span>
                    </div>
                    <div className="setting-row">
                      <div>
                        <div className="setting-label">Display Panel & Battery Health</div>
                        <div className="setting-desc">
                          {caps.display.width}×{caps.display.height} @ {caps.display.current_hz} Hz · Available: {caps.display.available_hz.join(" / ")} Hz
                        </div>
                      </div>
                      <span className="status-pill">
                        Health {caps.battery_health.health_percent !== null ? `${caps.battery_health.health_percent.toFixed(1)}%` : "—"} · Cap {config.charge_limit_percent}%
                      </span>
                    </div>
                    <div className="setting-row">
                      <div>
                        <div className="setting-label">
                          {caps.is_amd_cpu ? "Ryzen SMU / PawnIO Driver" : "Intel RAPL MSR / PawnIO Driver"}
                        </div>
                        <div className="setting-desc">
                          {caps.is_amd_cpu
                            ? "Enables live APU package wattage & Curve Optimizer undervolt"
                            : "Enables live hardware Intel CPU package wattage telemetry"}
                        </div>
                      </div>
                      <span className="status-pill accent">{caps.pawn_status.replace("_", " ")}</span>
                    </div>
                  </div>

                  <div className="card">
                    <div className="card-title">
                      <ShieldCheck size={15} /> Spellbook Desktop Runtime
                    </div>
                    <div className="setting-row">
                      <div>
                        <div className="setting-label">Execution Privileges</div>
                        <div className="setting-desc">Required for direct ATKACPI, GPU Eco & ASUS service control</div>
                      </div>
                      <span className="status-pill accent">{caps.is_admin ? "Administrator Elevated" : "Standard User"}</span>
                    </div>
                    <div className="setting-row">
                      <div>
                        <div className="setting-label">Backend Engine</div>
                        <div className="setting-desc">Pure Rust native Win32 + Tauri WebView2</div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span className="status-pill">
                          Spellbook v{appUpdate?.current_version ?? "1.0.1"}
                        </span>
                        <button
                          type="button"
                          className="seg-btn"
                          style={{ padding: "4px 9px", fontSize: 11 }}
                          disabled={appUpdateChecking || appUpdateInstalling}
                          onClick={() => void checkForAppUpdate(false)}
                        >
                          {appUpdateChecking ? "Checking…" : "Check Update"}
                        </button>
                      </div>
                    </div>
                    <div className="setting-row">
                      <div>
                        <div className="setting-label">Tray & Background Listeners</div>
                        <div className="setting-desc">Fn-key hook, HID macro listener, ETW FPS & Game Auto-Boost</div>
                      </div>
                      <span className="status-pill">{config.minimize_to_tray ? "Tray Resident" : "Direct Close"}</span>
                    </div>
                  </div>
                </div>

                {/* IN-APP PREREQUISITES & OPTIONAL FEATURES INSTALLER */}
                <div className="card">
                  <div className="card-title" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                      <Download size={15} style={{ color: "var(--accent)" }} /> Prerequisites & Optional Add-Ons (1-Click Setup)
                    </span>
                    <button
                      type="button"
                      className="seg-btn"
                      style={{ padding: "4px 10px", fontSize: 11 }}
                      disabled={prereqBusy !== null}
                      onClick={() => void refreshPrereqs()}
                    >
                      <RefreshCw size={11} style={{ verticalAlign: "middle", marginRight: 4 }} />
                      Re-check
                    </button>
                  </div>

                  <div className="setting-row">
                    <div>
                      <div className="setting-label">ASUS System Control Interface v3 (Required for Hardware Control)</div>
                      <div className="setting-desc">
                        Provides \\.\ATKACPI for fan curves, thermal profiles, GPU Eco/MUX, battery caps & TUF RGB.
                      </div>
                    </div>
                    {caps.acpi_connected ? (
                      <span className="status-pill" style={{ color: "#2EE59D" }}>
                        <CheckCircle2 size={12} /> Installed
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="seg-btn active"
                        style={{ padding: "5px 11px", fontSize: 11.5 }}
                        disabled={prereqBusy !== null}
                        onClick={() => void handleInstallPrereq("asus-driver")}
                      >
                        <Download size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                        Get Official Driver
                      </button>
                    )}
                  </div>

                  <div className="setting-row">
                    <div>
                      <div className="setting-label">
                        PawnIO Driver (Optional · {caps.is_amd_cpu ? "Live CPU Watts + Ryzen Undervolt" : "Live Intel CPU Watts"})
                      </div>
                      <div className="setting-desc">
                        Official signed WinGet package (namazso.PawnIO) for real hardware CPU package wattage & AMD Curve Optimizer.
                      </div>
                    </div>
                    {caps.pawn_status === "available" ? (
                      <span className="status-pill" style={{ color: "#2EE59D" }}>
                        <CheckCircle2 size={12} /> Ready
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="seg-btn active"
                        style={{ padding: "5px 11px", fontSize: 11.5 }}
                        disabled={prereqBusy !== null}
                        onClick={() => void handleInstallPrereq("pawnio")}
                      >
                        <Download size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                        {prereqBusy === "pawnio" ? "Installing PawnIO…" : "Install PawnIO"}
                      </button>
                    )}
                  </div>

                  <div className="setting-row">
                    <div>
                      <div className="setting-label">YouTube & Video Clip Trimmer (Optional · yt-dlp + FFmpeg)</div>
                      <div className="setting-desc">
                        Installs yt-dlp.yt-dlp & Gyan.FFmpeg via WinGet so optional From → To custom theme intro clips work right inside Spellbook.
                      </div>
                    </div>
                    {prereqStatus?.has_ytdlp && prereqStatus?.has_ffmpeg ? (
                      <span className="status-pill" style={{ color: "#2EE59D" }}>
                        <CheckCircle2 size={12} /> yt-dlp & FFmpeg Ready
                      </span>
                    ) : (
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        {prereqStatus && (
                          <span className="status-pill" style={{ fontSize: 10.5 }}>
                            yt-dlp: {prereqStatus.has_ytdlp ? "✓" : "Missing"} · FFmpeg: {prereqStatus.has_ffmpeg ? "✓" : "Missing"}
                          </span>
                        )}
                        <button
                          type="button"
                          className="seg-btn active"
                          style={{ padding: "5px 11px", fontSize: 11.5 }}
                          disabled={prereqBusy !== null}
                          onClick={() => void handleInstallPrereq("media-tools")}
                        >
                          <Download size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                          {prereqBusy === "media-tools" ? "Installing…" : "Install Both (1-Click)"}
                        </button>
                      </div>
                    )}
                  </div>

                  {prereqMsg && (
                    <div
                      style={{
                        marginTop: 8,
                        padding: "8px 10px",
                        borderRadius: 9,
                        fontSize: 11.5,
                        color: prereqMsg.ok ? "#2EE59D" : "#FBBF24",
                        background: "var(--bg-sunken)",
                        border: "1px solid var(--border-subtle)",
                      }}
                    >
                      {prereqMsg.text}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* CUSTOM THEME CREATOR / EDITOR MODAL */}
      {themeEditor && (
        <CustomThemeStudioModal
          initialTheme={themeEditor.draft}
          isEditing={themeEditor.isEditing}
          onClose={() => setThemeEditor(null)}
          onSaved={async (saved) => {
            const updated = await api.saveCustomTheme(saved, true);
            setConfig(updated);
            applyThemeToDocument(
              updated.theme,
              updated.custom_accent_hex,
              caps.windows_accent_hex,
              surfaceAppearanceRef.current,
              updated.custom_themes,
            );
            setThemeEditor(null);
            setThemeStudioMsg(`Saved and applied "${saved.name}".`);
          }}
          onPreviewVideo={(themeId) => {
            setIntroPreviewTheme(themeId);
            setShowIntro(true);
          }}
        />
      )}

      {/* GPU MUX CONFIRMATION MODAL (matches Armoury Crate & g-helper safety flow) */}
      {gpuConfirmModal && (
        <div
          onClick={() => setGpuConfirmModal(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 96,
            background: "rgba(4, 7, 13, 0.78)",
            backdropFilter: "blur(8px)",
            display: "grid",
            placeItems: "center",
            padding: 20,
          }}
        >
          <div
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{ width: "min(460px, 92vw)", borderColor: "var(--border-strong)" }}
          >
            <div className="card-title" style={{ color: "#FBBF24" }}>
              <AlertTriangle size={16} /> BIOS MUX Switch — Restart Required
            </div>
            <p style={{ fontSize: 12.5, color: "var(--text-secondary)", lineHeight: 1.5, margin: "4px 0 14px" }}>
              {gpuConfirmModal.fromUltimate
                ? `Switching out of Ultimate (dGPU Direct) back to Hybrid ${gpuConfirmModal.targetMode.toUpperCase()} updates your ASUS BIOS MUX switch. Windows must restart before the change takes effect.`
                : `Switching to Ultimate routes the laptop display directly to your ${caps.dgpu_name ?? "dedicated GPU"} for maximum gaming FPS (+5–15% & VRR/G-Sync), bypassing the ${caps.igpu_name ?? "integrated GPU"}. This uses more battery and requires a Windows restart.`}
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button className="seg-btn" onClick={() => setGpuConfirmModal(null)}>
                Cancel
              </button>
              <button
                className="seg-btn active"
                onClick={() => {
                  const target = gpuConfirmModal.targetMode;
                  setGpuConfirmModal(null);
                  void executeGpuModeSwitch(target);
                }}
              >
                Switch MUX Mode
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WINDOWS RESTART PROMPT MODAL AFTER MUX WRITE */}
      {rebootModal && (
        <div
          onClick={() => setRebootModal(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 97,
            background: "rgba(4, 7, 13, 0.80)",
            backdropFilter: "blur(8px)",
            display: "grid",
            placeItems: "center",
            padding: 20,
          }}
        >
          <div
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{ width: "min(450px, 92vw)", borderColor: "var(--border-strong)" }}
          >
            <div className="card-title" style={{ color: "var(--accent)" }}>
              <Power size={16} /> Restart Windows to Apply MUX Switch
            </div>
            <p style={{ fontSize: 12.5, color: "var(--text-secondary)", lineHeight: 1.5, margin: "4px 0 14px" }}>
              {rebootModal.message}
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button className="seg-btn" onClick={() => setRebootModal(null)}>
                Restart Later
              </button>
              <button
                className="seg-btn active"
                style={{ borderColor: "#E84538" }}
                onClick={() => {
                  setRebootModal(null);
                  void api.restartWindows();
                }}
              >
                Restart Windows Now
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
