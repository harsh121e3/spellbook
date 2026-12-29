import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  AlertTriangle,
  BatteryCharging,
  Bell,
  CheckCircle2,
  Cpu,
  Dices,
  Download,
  Film,
  Flame,
  FolderOpen,
  Gamepad2,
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
  Server,
  Settings,
  ShieldCheck,
  Shuffle,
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
import { APP_VERSION, api, isTauri } from "./api";
import abyssArt from "./assets/crests/abyssal-deep.jpg";
import wyrmArt from "./assets/crests/alabaster-wyrm.jpg";
import sorceressArt from "./assets/crests/arcane-sorceress.jpg";
import vampireArt from "./assets/crests/crimson-nocturne.jpg";
import roninArt from "./assets/crests/neon-ronin.jpg";
import { ArcaneVinesOverlay } from "./components/ArcaneVinesOverlay";
import { BatteryCareView, type PowerSample } from "./components/BatteryCareView";
import { ControllerTester } from "./components/ControllerTester";
import { CustomThemeStudioModal } from "./components/CustomThemeStudioModal";
import { DisplayView } from "./components/DisplayView";
import { ExclusiveThemeDashboardHome } from "./components/ExclusiveThemeDashboards";
import { GameLauncherView } from "./components/GameLauncherView";
import { GrimoireGauge } from "./components/GrimoireGauge";
import {
  CyberCockpitHome,
  FantasyGrimoireHome,
  GHelperFocusHome,
  ZenMinimalHome,
  type HomeLayoutSharedProps,
} from "./components/HomeLayouts";
import { HomeVitalsDeck } from "./components/HomeVitalsDeck";
import { LightingStudioView } from "./components/LightingStudioView";
import { PerformanceView } from "./components/PerformanceView";
import { PortalEmblem } from "./components/PortalEmblem";
import { StartupPortalIntro } from "./components/StartupPortalIntro";
import { TempHistoryChart } from "./components/TempHistoryChart";
import { ThemeBackdrop } from "./components/ThemeBackdrop";
import { UpdatesView } from "./components/UpdatesView";
import { WorldParticles } from "./components/WorldParticles";
import {
  DEFAULT_WYRM_OVERRIDES,
  SPECIAL_THEME_DASHBOARD,
  SPECIAL_THEME_LIGHTING,
  THEMES,
  applyThemeToDocument,
  createEmptyCustomTheme,
  findCustomTheme,
  generateRandomCustomTheme,
  isSpecialTheme,
  loadSavedAppearance,
  loadStartupThemeMode,
  loadThemeDashboardSync,
  loadThemeLightingSync,
  loadVampireFont,
  loadWyrmOverrides,
  resolveSystemPrefersLight,
  saveAppearance,
  saveStartupThemeMode,
  saveThemeDashboardSync,
  saveThemeLightingSync,
  saveVampireFont,
  saveWyrmOverrides,
  vampireFontStack,
  type SpecialThemeId,
  type StartupThemeMode,
  type SurfaceAppearance,
  type VampireFontStyle,
  type WyrmOverrides,
} from "./themes";
import { formatPerfLabel, getThemeLore } from "./themeLore";
import type {
  AppAutomationRule,
  AppUpdateInfo,
  AsusServicesStatus,
  AsusUpdatesReport,
  AuraConfig,
  AuraMode,
  CustomTheme,
  FanChannel,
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
  const initDoneRef = useRef(false);
  const winAccentRef = useRef<string | undefined>(undefined);
  const [visualErr, setVisualErr] = useState<string | null>(null);
  const [asusServices, setAsusServices] = useState<AsusServicesStatus | null>(null);
  const [servicesBusy, setServicesBusy] = useState(false);
  const [servicesMsg, setServicesMsg] = useState<string | null>(null);
  const [runningApps, setRunningApps] = useState<string[]>([]);
  const [installedGames, setInstalledGames] = useState<InstalledGame[]>([]);
  const [gameArts, setGameArts] = useState<Record<string, GameArtBundle>>({});
  const [shufflingCovers, setShufflingCovers] = useState<Record<string, boolean>>({});
  const coverTriedRef = useRef<Set<string>>(new Set());
  const [showGpuHelper, setShowGpuHelper] = useState(false);
  const [settingsTab, setSettingsTab] = useState<"themes" | "notifications" | "startup" | "system">("themes");
  const [themeEditor, setThemeEditor] = useState<{ draft: CustomTheme; isEditing: boolean } | null>(null);
  const [themeStudioMsg, setThemeStudioMsg] = useState<string | null>(null);
  const [randomPreviewTheme, setRandomPreviewTheme] = useState<CustomTheme | null>(null);
  const randomPreviewRef = useRef<CustomTheme | null>(null);
  randomPreviewRef.current = randomPreviewTheme;
  const [startupThemeMode, setStartupThemeMode] = useState<StartupThemeMode>(() => loadStartupThemeMode());
  const startupThemeModeRef = useRef<StartupThemeMode>(startupThemeMode);
  startupThemeModeRef.current = startupThemeMode;
  const [wyrmOverrides, setWyrmOverrides] = useState<WyrmOverrides>(() => loadWyrmOverrides());
  const [vampireFont, setVampireFont] = useState<VampireFontStyle>(() => loadVampireFont());
  const [themeLightingSync, setThemeLightingSync] = useState<boolean>(() => loadThemeLightingSync());
  const themeLightingSyncRef = useRef<boolean>(themeLightingSync);
  themeLightingSyncRef.current = themeLightingSync;
  const [themeDashboardSync, setThemeDashboardSync] = useState<boolean>(() => loadThemeDashboardSync());
  const themeDashboardSyncRef = useRef<boolean>(themeDashboardSync);
  themeDashboardSyncRef.current = themeDashboardSync;
  const [specialSweepClass, setSpecialSweepClass] = useState<string>("");
  const [arcaneBloomKey, setArcaneBloomKey] = useState(0);
  const prevAuraBeforeThemeSyncRef = useRef<AuraConfig | null>(null);
  const prevLayoutBeforeThemeSyncRef = useRef<HomeLayout | null>(null);
  const prevEffectTriggerRef = useRef<string>("");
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
          const isReopenedFromTray =
            typeof window !== "undefined" &&
            Boolean((window as unknown as { __SPELLBOOK_REOPENED__?: boolean }).__SPELLBOOK_REOPENED__);
          const bootThemeMode = startupThemeModeRef.current;
          if (!isReopenedFromTray && bootThemeMode === "fresh-random") {
            const rolled = generateRandomCustomTheme();
            setRandomPreviewTheme(rolled);
            applyThemeToDocument(
              rolled.id,
              c.custom_accent_hex,
              cap.windows_accent_hex,
              surfaceAppearanceRef.current,
              [...(c.custom_themes ?? []), rolled],
            );
          } else if (!isReopenedFromTray && bootThemeMode === "shuffle-saved") {
            const pool = [
              "system",
              "material",
              "liquid-glass",
              "neon-ronin",
              "arcane",
              "alabaster-wyrm",
              "abyssal-deep",
              "crimson-nocturne",
              ...(c.custom_themes ?? []).map((t) => t.id),
            ].filter((id) => id !== c.theme);
            if (pool.length > 0) {
              const picked = pool[Math.floor(Math.random() * pool.length)];
              void api.setTheme(picked).then((nextCfg) => {
                if (!active) return;
                setConfig(nextCfg);
                applyThemeToDocument(
                  nextCfg.theme,
                  nextCfg.custom_accent_hex,
                  cap.windows_accent_hex,
                  surfaceAppearanceRef.current,
                  nextCfg.custom_themes,
                );
              }).catch(() => {});
            }
          }
          if (c.startup_animation || isSpecialTheme(c.theme)) {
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
      const preview = randomPreviewRef.current;
      applyThemeToDocument(
        preview ? preview.id : c.theme,
        c.custom_accent_hex,
        winAccentRef.current,
        surfaceAppearanceRef.current,
        preview ? [...(c.custom_themes ?? []), preview] : c.custom_themes,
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
    async (channel: FanChannel, curve: FanCurve) => {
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
        setShowGpuHelper(false);
      } else if (isWarn && (mode === "eco" || mode === "optimized")) {
        setShowGpuHelper(true);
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
    () => randomPreviewTheme ?? (config ? findCustomTheme(config.theme, config.custom_themes) : undefined),
    [randomPreviewTheme, config],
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

  const applySpecialThemeLight = async (
    themeId: SpecialThemeId,
    baseCfg: SpellbookConfig,
    wyrmOv: WyrmOverrides = wyrmOverrides,
  ): Promise<SpellbookConfig> => {
    const spec = SPECIAL_THEME_LIGHTING[themeId];
    const c1 = themeId === "alabaster-wyrm" ? wyrmOv.pearlHex : spec.color1;
    const c2 = themeId === "alabaster-wyrm" ? wyrmOv.cyanHex : spec.color2;
    const nextAura: AuraConfig = {
      ...baseCfg.aura,
      accent_sync: false,
      mode: spec.mode,
      speed: spec.speed,
      color1_hex: c1,
      color2_hex: c2,
      brightness: baseCfg.aura.brightness === 0 ? 2 : baseCfg.aura.brightness,
    };
    const updated = await api.setAura(nextAura);
    setConfig(updated);
    return updated;
  };

  const normalizeHomeLayout = (raw?: string | null): HomeLayout => {
    if (raw === "exclusive" || raw === "grimoire" || raw === "cyber" || raw === "zen" || raw === "focus" || raw === "classic") {
      return raw;
    }
    return "classic";
  };

  const isValidSharedHomeLayout = (raw?: string | null): raw is Exclude<HomeLayout, "exclusive"> =>
    raw === "classic" || raw === "focus" || raw === "grimoire" || raw === "cyber" || raw === "zen";

  const DASHBOARD_LABELS: Record<HomeLayout, string> = {
    exclusive: "Theme Exclusive",
    classic: "Arcane Altar",
    focus: "G-Helper Focus",
    grimoire: "Fantasy Grimoire",
    cyber: "Cyber Cockpit",
    zen: "Zen Minimal",
  };

  const rememberStandardLayout = (cur: HomeLayout) => {
    if (!prevLayoutBeforeThemeSyncRef.current && cur !== "exclusive") {
      prevLayoutBeforeThemeSyncRef.current = cur;
    }
  };

  const handleTheme = async (
    theme: SpellbookConfig["theme"],
    customHex?: string,
    appearanceOverride?: SurfaceAppearance,
  ) => {
    setRandomPreviewTheme(null);
    const mode = appearanceOverride ?? surfaceAppearanceRef.current;
    const prevAura = configRef.current?.aura;
    const prevLayout = normalizeHomeLayout(configRef.current?.home_layout);
    let latest = await api.setTheme(theme, customHex);
    setConfig(latest);
    applyThemeToDocument(latest.theme, latest.custom_accent_hex, caps?.windows_accent_hex, mode, latest.custom_themes);

    const notes: string[] = [];
    const matchedCustom = findCustomTheme(latest.theme, latest.custom_themes);
    const customDash = matchedCustom?.home_layout;

    // 1. Auto-match Home Dashboard for Exclusive Signature Themes (bespoke per-theme dashboards!)
    //    & Custom Themes with a paired layout, restoring cleanly when leaving for a Regular Theme.
    if (isSpecialTheme(latest.theme) && themeDashboardSyncRef.current) {
      const dashDef = SPECIAL_THEME_DASHBOARD[latest.theme];
      rememberStandardLayout(prevLayout);
      if (normalizeHomeLayout(latest.home_layout) !== dashDef.layout) {
        latest = await api.setHomeLayout(dashDef.layout);
        setConfig(latest);
      }
      notes.push(`unlocked ${dashDef.title} (Theme Exclusive Dashboard)`);
    } else if (isValidSharedHomeLayout(customDash)) {
      rememberStandardLayout(prevLayout);
      if (normalizeHomeLayout(latest.home_layout) !== customDash) {
        latest = await api.setHomeLayout(customDash);
        setConfig(latest);
      }
      notes.push(`matched ${DASHBOARD_LABELS[customDash]} dashboard`);
    } else if (prevLayoutBeforeThemeSyncRef.current) {
      const restoreTarget = prevLayoutBeforeThemeSyncRef.current;
      prevLayoutBeforeThemeSyncRef.current = null;
      if (normalizeHomeLayout(latest.home_layout) !== restoreTarget) {
        latest = await api.setHomeLayout(restoreTarget);
        setConfig(latest);
      }
    } else if (!isSpecialTheme(latest.theme) && normalizeHomeLayout(latest.home_layout) === "exclusive") {
      latest = await api.setHomeLayout("classic");
      setConfig(latest);
    }

    // 2. Exclusive Theme Signature Keyboard RGB Sync
    if (isSpecialTheme(latest.theme) && themeLightingSyncRef.current) {
      if (!prevAuraBeforeThemeSyncRef.current && prevAura) {
        prevAuraBeforeThemeSyncRef.current = { ...prevAura };
      }
      const spec = SPECIAL_THEME_LIGHTING[latest.theme];
      latest = await applySpecialThemeLight(latest.theme, latest);
      notes.push(`synced ${spec.effectName} RGB`);
    } else if (!isSpecialTheme(latest.theme) && prevAuraBeforeThemeSyncRef.current) {
      const restored = await api.setAura(prevAuraBeforeThemeSyncRef.current);
      latest = restored;
      setConfig(restored);
      prevAuraBeforeThemeSyncRef.current = null;
    }

    if (notes.length > 0) {
      const themeLabel = isSpecialTheme(latest.theme)
        ? SPECIAL_THEME_LIGHTING[latest.theme].themeName
        : matchedCustom?.name ?? latest.theme;
      setThemeStudioMsg(`${themeLabel} applied · ${notes.join(" · ")}.`);
    }
  };

  const handleRollRandomTheme = () => {
    const rolled = generateRandomCustomTheme();
    setRandomPreviewTheme(rolled);
    applyThemeToDocument(
      rolled.id,
      config?.custom_accent_hex,
      caps?.windows_accent_hex,
      surfaceAppearanceRef.current,
      [...(config?.custom_themes ?? []), rolled],
    );
    const dashHint = isValidSharedHomeLayout(rolled.home_layout) ? ` (${DASHBOARD_LABELS[rolled.home_layout]} dashboard)` : "";
    setThemeStudioMsg(`Rolled "${rolled.name}"${dashHint} — previewing live across the app. Click Save to keep it!`);
  };

  const handleShuffleSavedTheme = async () => {
    if (!config) return;
    const pool = [
      "system",
      "material",
      "liquid-glass",
      "neon-ronin",
      "arcane",
      "alabaster-wyrm",
      "abyssal-deep",
      "crimson-nocturne",
      ...(config.custom_themes ?? []).map((t) => t.id),
    ].filter((id) => id !== (randomPreviewTheme ? "" : config.theme));
    if (pool.length === 0) return;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    await handleTheme(picked);
    const pickedCustom = config.custom_themes?.find((t) => t.id === picked);
    const label = pickedCustom?.name ?? THEMES.find((t) => t.id === picked)?.name ?? picked;
    setThemeStudioMsg(`Shuffled to "${label}".`);
  };

  const handleSaveRandomPreview = async () => {
    if (!randomPreviewTheme || !caps) return;
    const toSave = randomPreviewTheme;
    let updated = await api.saveCustomTheme(toSave, true);
    if (isValidSharedHomeLayout(toSave.home_layout)) {
      if (configRef.current) {
        rememberStandardLayout(normalizeHomeLayout(configRef.current.home_layout));
      }
      updated = await api.setHomeLayout(toSave.home_layout);
    } else if (normalizeHomeLayout(updated.home_layout) === "exclusive") {
      const restored = prevLayoutBeforeThemeSyncRef.current ?? "classic";
      prevLayoutBeforeThemeSyncRef.current = null;
      updated = await api.setHomeLayout(restored);
    }
    setRandomPreviewTheme(null);
    setConfig(updated);
    applyThemeToDocument(
      updated.theme,
      updated.custom_accent_hex,
      caps.windows_accent_hex,
      surfaceAppearanceRef.current,
      updated.custom_themes,
    );
    const dashNote = isValidSharedHomeLayout(toSave.home_layout) ? ` · matched ${DASHBOARD_LABELS[toSave.home_layout]} dashboard` : "";
    setThemeStudioMsg(`Saved and applied "${toSave.name}"${dashNote}!`);
  };

  const handleDiscardRandomPreview = () => {
    setRandomPreviewTheme(null);
    if (!config || !caps) return;
    applyThemeToDocument(
      config.theme,
      config.custom_accent_hex,
      caps.windows_accent_hex,
      surfaceAppearanceRef.current,
      config.custom_themes,
    );
    setThemeStudioMsg("Reverted to your saved theme.");
  };

  const handleStartupThemeMode = (mode: StartupThemeMode) => {
    saveStartupThemeMode(mode);
    setStartupThemeMode(mode);
    startupThemeModeRef.current = mode;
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
    } else if (!isSpecialTheme(config.theme)) {
      applyThemeToDocument(
        randomPreviewTheme ? randomPreviewTheme.id : config.theme,
        config.custom_accent_hex,
        caps?.windows_accent_hex,
        mode,
        randomPreviewTheme ? [...(config.custom_themes ?? []), randomPreviewTheme] : config.custom_themes,
      );
    }
  };

  const handleVampireFontChange = (font: VampireFontStyle) => {
    saveVampireFont(font);
    setVampireFont(font);
    if (config) {
      applyThemeToDocument(
        "crimson-nocturne",
        config.custom_accent_hex,
        caps?.windows_accent_hex,
        surfaceAppearanceRef.current,
        config.custom_themes,
      );
    }
  };

  const handleToggleThemeDashboardSync = async () => {
    const enabling = !themeDashboardSync;
    saveThemeDashboardSync(enabling);
    setThemeDashboardSync(enabling);
    themeDashboardSyncRef.current = enabling;
    if (!config) return;
    if (enabling) {
      if (isSpecialTheme(config.theme) && !randomPreviewTheme) {
        const dashDef = SPECIAL_THEME_DASHBOARD[config.theme];
        rememberStandardLayout(normalizeHomeLayout(config.home_layout));
        const updated = await api.setHomeLayout(dashDef.layout);
        setConfig(updated);
        setThemeStudioMsg(`Auto-Match Dashboard ON · switched to ${dashDef.title} (Theme Exclusive).`);
      } else {
        setThemeStudioMsg("Auto-Match Dashboard ON — Exclusive Themes will open their unique Theme-Exclusive Dashboard.");
      }
    } else {
      if (prevLayoutBeforeThemeSyncRef.current) {
        const restored = await api.setHomeLayout(prevLayoutBeforeThemeSyncRef.current);
        setConfig(restored);
        prevLayoutBeforeThemeSyncRef.current = null;
        setThemeStudioMsg("Auto-Match Dashboard OFF · restored your previous Home layout.");
      } else {
        setThemeStudioMsg("Auto-Match Dashboard OFF — your chosen Home layout stays locked across themes.");
      }
    }
  };

  const handleToggleThemeLightingSync = async () => {
    const enabling = !themeLightingSync;
    saveThemeLightingSync(enabling);
    setThemeLightingSync(enabling);
    themeLightingSyncRef.current = enabling;
    if (!config) return;
    if (enabling) {
      if (isSpecialTheme(config.theme) && !randomPreviewTheme) {
        if (!prevAuraBeforeThemeSyncRef.current) {
          prevAuraBeforeThemeSyncRef.current = { ...config.aura };
        }
        const spec = SPECIAL_THEME_LIGHTING[config.theme];
        await applySpecialThemeLight(config.theme, config);
        setThemeStudioMsg(`Theme Lighting Auto-Sync ON · applied ${spec.effectName} RGB.`);
      } else {
        setThemeStudioMsg("Theme Lighting Auto-Sync ON — switching to any Exclusive Theme will sync its signature RGB.");
      }
    } else {
      if (prevAuraBeforeThemeSyncRef.current) {
        const restored = await api.setAura(prevAuraBeforeThemeSyncRef.current);
        setConfig(restored);
        prevAuraBeforeThemeSyncRef.current = null;
        setThemeStudioMsg("Theme Lighting Auto-Sync OFF · restored your previous keyboard RGB.");
      } else {
        setThemeStudioMsg("Theme Lighting Auto-Sync OFF.");
      }
    }
  };

  const updateWyrmOverrides = (patch: Partial<WyrmOverrides>) => {
    const next: WyrmOverrides = { ...wyrmOverrides, ...patch };
    saveWyrmOverrides(next);
    setWyrmOverrides(next);
    if (config) {
      applyThemeToDocument(
        "alabaster-wyrm",
        config.custom_accent_hex,
        caps?.windows_accent_hex,
        surfaceAppearanceRef.current,
        config.custom_themes,
      );
      if (config.theme === "alabaster-wyrm" && themeLightingSyncRef.current) {
        void applySpecialThemeLight("alabaster-wyrm", config, next);
      }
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

  const handleRemoveAppRule = async (procName: string) => {
    if (!config) return;
    const updated = await api.setAutomation({
      ...config.automation,
      app_rules: config.automation.app_rules.filter((r) => r.process_name.toLowerCase() !== procName.toLowerCase()),
    });
    setConfig(updated);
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

  // Trigger Exclusive Reactive Card-Border Sweeps for ALL 5 Special Themes on Mode or AC/Battery Switch!
  useEffect(() => {
    if (!config || !tel) return;
    const activeId = randomPreviewTheme ? randomPreviewTheme.id : config.theme;
    const key = `${config.performance_mode}|${tel.power_source}`;
    if (!prevEffectTriggerRef.current) {
      prevEffectTriggerRef.current = key;
      return;
    }
    if (prevEffectTriggerRef.current !== key) {
      prevEffectTriggerRef.current = key;
      const sweepMap: Record<string, string> = {
        "alabaster-wyrm": "wyrm-frost-sweep",
        arcane: "arcane-vine-bloom",
        "crimson-nocturne": "vampire-blood-pulse",
        "abyssal-deep": "abyss-tidal-surge",
        "neon-ronin": "ronin-cyber-slash",
      };
      const cls = sweepMap[activeId];
      if (cls) {
        if (activeId === "arcane") setArcaneBloomKey((k) => k + 1);
        setSpecialSweepClass(cls);
        const t = window.setTimeout(() => setSpecialSweepClass(""), 960);
        return () => window.clearTimeout(t);
      }
    }
  }, [config?.performance_mode, config?.theme, tel?.power_source, randomPreviewTheme]);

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
  const effectiveCustomThemes = randomPreviewTheme ? [...customThemes, randomPreviewTheme] : customThemes;
  const effectiveThemeId = randomPreviewTheme ? randomPreviewTheme.id : config.theme;
  const effectiveConfig: SpellbookConfig = randomPreviewTheme
    ? { ...config, theme: randomPreviewTheme.id, custom_themes: effectiveCustomThemes }
    : config;
  const totalThemeCards = 8 + customThemes.length;
  const lore = getThemeLore(effectiveThemeId, effectiveCustomThemes);
  const maxFanRpm = Math.max(tel.cpu_fan_rpm ?? 0, tel.gpu_fan_rpm ?? 0);
  const combinedLoadPct = Math.max(cpuPct, gpuPct, tel.cpu_usage_pct, tel.gpu_usage_pct ?? 0);

  const startDrag = () => {
    if (isTauri()) void getCurrentWindow().startDragging();
  };

  return (
    <div
      data-mode={config.performance_mode}
      className={`app-shell ${specialSweepClass}`}
    >
      <ThemeBackdrop
        theme={effectiveThemeId}
        customTheme={activeCustomTheme}
        wallpaperUrl={activeWallpaperUrl}
        surfaceAppearance={surfaceAppearance}
      />
      {effectiveThemeId === "arcane" && !activeCustomTheme && (
        <ArcaneVinesOverlay mode={config.performance_mode} fanRpm={maxFanRpm} bloomKey={arcaneBloomKey} />
      )}
      <WorldParticles
        theme={effectiveThemeId}
        customTheme={activeCustomTheme}
        performanceMode={config.performance_mode}
        fanRpm={maxFanRpm}
      />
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
            title={`Battery ${tel.battery_percent ?? "--"}% · ${tel.power_source !== "battery" ? "AC Power" : "On Battery"} — click for Battery Care`}
          >
            <BatteryCharging size={12} />
            <span>{tel.battery_percent ?? "--"}%</span>
            <span className="pill-sep">·</span>
            <span className="pill-sub">{tel.power_source !== "battery" ? "AC" : "BAT"}</span>
          </button>

          <button
            className="status-pill status-mode accent clickable"
            onClick={() => setPage("performance")}
            title={`Active performance mode: ${config.performance_mode[0].toUpperCase() + config.performance_mode.slice(1)}`}
          >
            {formatPerfLabel(effectiveThemeId, config.performance_mode, effectiveCustomThemes)}
          </button>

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
        {/* ==================== HOME (5 SHARED LAYOUTS + 5 THEME-EXCLUSIVE DASHBOARDS) ==================== */}
        <div key={page} className="page-enter">
        {page === "home" && (() => {
          const previewDash = randomPreviewTheme?.home_layout;
          const rawLayout = (isValidSharedHomeLayout(previewDash) ? previewDash : config.home_layout ?? "classic") as string;
          const normalizedLayout: HomeLayout = normalizeHomeLayout(rawLayout);
          const canUseExclusive = !randomPreviewTheme && isSpecialTheme(config.theme);
          const homeLayout: HomeLayout =
            normalizedLayout === "exclusive" && !canUseExclusive ? "classic" : normalizedLayout;
          const mageMood =
            config.performance_mode === "turbo" || (tel.cpu_temp_c ?? 0) >= 78
              ? "overdrive"
              : tel.battery_is_charging
                ? "charging"
                : (tel.cpu_temp_c ?? 0) >= 60
                  ? "active"
                  : "idle";
          const sharedHomeProps: HomeLayoutSharedProps = {
            config: effectiveConfig,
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

          if (homeLayout === "exclusive" && canUseExclusive) {
            return <ExclusiveThemeDashboardHome {...sharedHomeProps} />;
          }
          if (homeLayout === "focus") {
            return <GHelperFocusHome {...sharedHomeProps} />;
          }
          if (homeLayout === "grimoire") {
            return <FantasyGrimoireHome {...sharedHomeProps} />;
          }
          if (homeLayout === "cyber") {
            return <CyberCockpitHome {...sharedHomeProps} />;
          }
          if (homeLayout === "zen") {
            return <ZenMinimalHome {...sharedHomeProps} />;
          }

          return (
          <div className="grimoire-home">
            {/* 3-Column Hero Row with Soft Altar Stage Aura & Animated Energy Conduits */}
            <section className="hero-row" style={{ position: "relative" }}>
              <div className="altar-hero-aura" aria-hidden="true" />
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

              <div
                role="button"
                tabIndex={0}
                className="altar-gauge-hit"
                title="Open Performance & Fan Curves"
                onClick={() => setPage("performance")}
                onKeyDown={(e) => e.key === "Enter" && setPage("performance")}
              >
                <GrimoireGauge
                  label="CPU"
                  tempC={tel.cpu_temp_c}
                  watts={tel.cpu_watts}
                  rpm={tel.cpu_fan_rpm}
                  percent={cpuPct}
                  theme={effectiveThemeId}
                  sparkline={cpuSpark}
                />
              </div>

              <PortalEmblem
                theme={effectiveThemeId}
                customTheme={activeCustomTheme}
                emblemUrl={activeEmblemUrl}
                deviceModel={caps.device_model}
                biosVersion={caps.bios_version}
                badge={lore.badge}
                performanceMode={config.performance_mode}
                loadPct={combinedLoadPct}
                fanRpm={maxFanRpm}
                soundEnabled={config.startup_sound}
                onBattery={tel.power_source === "battery"}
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

              <div
                role="button"
                tabIndex={0}
                className="altar-gauge-hit"
                title="Open Display & GPU Controls"
                onClick={() => setPage("display")}
                onKeyDown={(e) => e.key === "Enter" && setPage("display")}
              >
                <GrimoireGauge
                  label="GPU"
                  tempC={tel.gpu_temp_c}
                  statusSub={gpuSub}
                  watts={tel.gpu_watts}
                  rpm={tel.gpu_fan_rpm}
                  percent={gpuPct}
                  theme={effectiveThemeId}
                  secondary
                  sparkline={gpuSpark}
                />
              </div>
            </section>

            {/* Refined 5-Card Sculpted Control Dock */}
            <section className="control-dock">
              {/* 1. Power Profile */}
              <div className="dock-card">
                <div className="dock-head-row">
                  <div className="dock-label">
                    <Zap size={12} /> {lore.dockTitles?.power ?? "Power Profile"}
                  </div>
                  <span className="dock-head-val">{activeProfile.spl_watts}W</span>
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
                      ? `Auto armed · ${activeProfile.cpu_temp_limit_c}°C cap`
                      : `Ceiling ${activeProfile.spl_watts}W / ${activeProfile.fppt_watts}W`}
                </div>
              </div>

              {/* 2. GPU Mode (Clean 2x2 Grid — Zero Truncation!) */}
              <div className="dock-card">
                <div className="dock-head-row">
                  <div className="dock-label">
                    <Cpu size={12} /> {lore.dockTitles?.gpu ?? "GPU Mode"}
                  </div>
                  <span className="dock-head-val secondary">
                    {muxRebootPending
                      ? "Reboot"
                      : tel.hw_gpu_eco === true
                        ? "0W Eco"
                        : config.gpu_mode === "ultimate"
                          ? "MUX"
                          : "Hybrid"}
                  </span>
                </div>
                <div className="dock-gpu-grid">
                  {(["eco", "standard", "optimized", "ultimate"] as GpuMode[]).map((g) => {
                    const unsupported =
                      (g === "ultimate" && !caps.supports_gpu_mux) ||
                      ((g === "eco" || g === "optimized") && !caps.supports_gpu_eco);
                    return (
                      <button
                        key={g}
                        className={`dock-btn ${config.gpu_mode === g ? "active-2" : ""}`}
                        disabled={gpuBusy || unsupported}
                        style={{
                          padding: "5px 4px",
                          fontSize: 11,
                          ...(unsupported ? { opacity: 0.4, cursor: "not-allowed" } : {}),
                        }}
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
              </div>

              {/* 3. Display Refresh */}
              <div className="dock-card">
                <div className="dock-head-row">
                  <div className="dock-label">
                    <Monitor size={12} /> {lore.dockTitles?.display ?? "Display"}
                  </div>
                  <span className="dock-head-val">
                    {caps.display.current_hz} Hz{config.screen_overdrive ? " · OD" : ""}
                  </span>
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
                  {caps.display.width}×{caps.display.height} · {config.visual_mode[0].toUpperCase() + config.visual_mode.slice(1)}
                </div>
              </div>

              {/* 4. Battery Cap */}
              <div className="dock-card">
                <div className="dock-head-row">
                  <div className="dock-label">
                    <BatteryCharging size={12} /> {lore.dockTitles?.battery ?? "Battery Cap"}
                  </div>
                  <span className="dock-head-val">
                    {config.charge_once_to_100 ? "100% Once" : `${config.charge_limit_percent}%`}
                  </span>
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
                    ? `Restores ${config.charge_limit_percent}% after full`
                    : `Stops charging at ${config.charge_limit_percent}%`}
                </div>
              </div>

              {/* 5. Keyboard Light */}
              <div className="dock-card">
                <div className="dock-head-row">
                  <div className="dock-label">
                    <Sun size={12} /> {lore.dockTitles?.light ?? "Light"}
                  </div>
                  <span className="dock-head-val secondary">
                    {BRIGHTNESS_LABELS[config.aura.brightness] ?? config.aura.brightness}
                  </span>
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
                <div className="dock-pills" style={{ gap: 4 }}>
                  {[0, 1, 2, 3].map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      className={`dock-btn ${config.aura.brightness === lvl ? "active-2" : ""}`}
                      style={{ padding: "4px 4px", fontSize: 10 }}
                      onClick={async () => setConfig(await api.setAura({ ...config.aura, brightness: lvl }))}
                    >
                      {BRIGHTNESS_LABELS[lvl]}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* Refined Tactile Utility Bar (Luminous Brightness Pill + Dot-Indicator Hardware Switches) */}
            <section className="card altar-utility-bar">
              <div className="altar-luma-pill">
                <div className="focus-luma-fill" style={{ width: `${Math.max(8, config.screen_brightness)}%` }} />
                <div className="focus-luma-overlay" style={{ fontSize: 11, padding: "0 11px" }}>
                  <Sun size={13} />
                  <span>Screen</span>
                  <strong>{config.screen_brightness}%</strong>
                </div>
                <input
                  type="range"
                  className="focus-luma-input"
                  min={5}
                  max={100}
                  value={config.screen_brightness}
                  onChange={(e) => handleScreenBrightness(Number(e.target.value))}
                  aria-label="Screen Brightness"
                />
              </div>

              <div className="altar-chip-row">
                <button
                  type="button"
                  className={`altar-chip-btn ${config.touchpad_enabled ? "on" : ""}`}
                  title="Toggle Windows Precision TouchPad (Ctrl+Win+F24)"
                  onClick={() => void handleToggleTouchpad()}
                >
                  <i /> Touchpad: {config.touchpad_enabled ? "On" : "Off"}
                </button>

                <button
                  type="button"
                  className={`altar-chip-btn ${micMuted ? "on-2" : ""}`}
                  title="Toggle Microphone Mute & M3 LED"
                  onClick={() => void handleToggleMic()}
                >
                  {micMuted ? <MicOff size={11} /> : <Mic size={11} />}
                  Mic: {micMuted ? "Muted" : "Live"}
                </button>

                <button
                  type="button"
                  className={`altar-chip-btn ${config.fn_lock ? "on" : ""}`}
                  title="Toggle Fn-Lock (F1–F10 media & ASUS shortcuts)"
                  onClick={() => void handleToggleFnLock()}
                >
                  <i /> Fn-Lock: {config.fn_lock ? "On" : "Off"}
                </button>

                <button
                  type="button"
                  className={`altar-chip-btn ${config.hud.enabled ? "on" : ""}`}
                  title="Toggle Floating Game FPS HUD Overlay"
                  onClick={() => void handleToggleHud()}
                >
                  <Layers size={11} />
                  HUD: {!config.hud.enabled ? "Off" : config.hud.game_only ? "Armed" : "On"}
                </button>

                {caps.supports_visual && (
                  <button
                    type="button"
                    className="altar-chip-btn"
                    disabled={visualBusy}
                    title="Click to cycle ASUS GameVisual colour preset"
                    onClick={() => void handleCycleVisual()}
                  >
                    Visual: {config.visual_mode[0].toUpperCase() + config.visual_mode.slice(1)}
                  </button>
                )}

                <button
                  type="button"
                  className={`altar-chip-btn ${activeProfile.apply_custom_fans ? "on-2" : ""}`}
                  title="Click to toggle between Custom Fan Curves and BIOS Auto Fans"
                  onClick={() => void handleToggleCustomFans()}
                >
                  <i /> Fans: {activeProfile.apply_custom_fans ? "Custom" : "Auto"}
                </button>

                <button
                  type="button"
                  className="altar-chip-btn"
                  title="Open dedicated Games Auto-Boost Hub"
                  onClick={() => setPage("games")}
                >
                  <Gamepad2 size={11} /> Games ({config.automation.app_rules.length})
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
              theme={effectiveThemeId}
              customTheme={activeCustomTheme}
              config={effectiveConfig}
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

        {/* ==================== GAMES LAUNCHER PAGE ==================== */}
        {page === "games" && (
          <GameLauncherView
            config={config}
            caps={caps}
            tel={tel}
            installedGames={installedGames}
            gameArts={gameArts}
            runningApps={runningApps}
            shufflingCovers={shufflingCovers}
            gameRuleMsg={gameRuleMsg}
            onSetConfig={setConfig}
            onSetInstalledGames={setInstalledGames}
            onSetRunningApps={setRunningApps}
            onSetGameRuleMsg={setGameRuleMsg}
            onUpsertAppRule={handleUpsertAppRule}
            onRemoveAppRule={handleRemoveAppRule}
            onShuffleGameCover={shuffleGameCover}
            onClearCoverCache={() => coverTriedRef.current.clear()}
          />
        )}

        {/* ==================== PERFORMANCE & COOLING PAGE ==================== */}
        {page === "performance" && (
          <PerformanceView
            config={effectiveConfig}
            caps={caps}
            tel={tel}
            customThemes={effectiveCustomThemes}
            activeProfile={activeProfile}
            fanStatusMsg={fanStatusMsg}
            prereqBusy={prereqBusy}
            onSetConfig={setConfig}
            onSetFanStatusMsg={setFanStatusMsg}
            onUpdateProfileField={updateProfileField}
            onFanCurve={handleFanCurve}
            onInstallPrereq={handleInstallPrereq}
          />
        )}

        {/* ==================== DISPLAY, GPU & FLOATING HUD PAGE ==================== */}
        {page === "display" && (
          <DisplayView
            config={config}
            caps={caps}
            tel={tel}
            minHz={minHz}
            gpuBusy={gpuBusy}
            gpuAppsBusy={gpuAppsBusy}
            gpuLockingApps={gpuLockingApps}
            gpuStatusMsg={gpuStatusMsg}
            showGpuHelper={showGpuHelper}
            muxRebootPending={muxRebootPending}
            visualErr={visualErr}
            hudExcludeDraft={hudExcludeDraft}
            onSetConfig={setConfig}
            onSetGpuBusy={setGpuBusy}
            onSetGpuStatusMsg={setGpuStatusMsg}
            onSetShowGpuHelper={setShowGpuHelper}
            onSetVisualErr={setVisualErr}
            onSetHudExcludeDraft={setHudExcludeDraft}
            onSetRebootModal={setRebootModal}
            onRequestGpuMode={requestGpuModeSwitch}
            onRefreshGpuLockingApps={refreshGpuLockingApps}
            onRefreshRate={handleRefreshRate}
            onScreenBrightness={handleScreenBrightness}
          />
        )}

        {/* ==================== BATTERY PAGE ==================== */}
        {page === "battery" && (
          <BatteryCareView
            config={effectiveConfig}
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
                <h1 className="page-title">Devices &amp; Hardware</h1>
                <div className="page-subtitle">
                  Laptop controls, controller tester, USB drives, ASUS services &amp; automation.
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
        {page === "lighting" && (
          <LightingStudioView
            config={effectiveConfig}
            caps={caps}
            tel={tel}
            activeCustomTheme={activeCustomTheme}
            onSetConfig={setConfig}
          />
        )}

        {/* ==================== UPDATES & IN-APP RELEASE NOTES PAGE ==================== */}
        {page === "updates" && (
          <UpdatesView
            caps={caps}
            appUpdate={appUpdate}
            appUpdateChecking={appUpdateChecking}
            appUpdateInstalling={appUpdateInstalling}
            appUpdateMsg={appUpdateMsg}
            updatesReport={updatesReport}
            updatesBusy={updatesBusy}
            updatesErr={updatesErr}
            updatesFilter={updatesFilter}
            updatesSearch={updatesSearch}
            downloadingId={downloadingId}
            onCheckAppUpdate={checkForAppUpdate}
            onInstallAppUpdate={handleInstallAppUpdate}
            onRunUpdatesCheck={runUpdatesCheck}
            onSetUpdatesFilter={setUpdatesFilter}
            onSetUpdatesSearch={setUpdatesSearch}
            onSetDownloadingId={setDownloadingId}
            onSetUpdatesErr={setUpdatesErr}
            onSetUpdatesReport={setUpdatesReport}
          />
        )}

        {/* ==================== FLUID SUB-TABBED SETTINGS PAGE (ZERO CLUTTER) ==================== */}
        {page === "settings" && (
          <div>
            <div className="page-header" style={{ flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
              <div>
                <h1 className="page-title">Settings</h1>
                <div className="page-subtitle">
                  Home layouts, built-in &amp; custom themes, notifications, hotkeys, and system setup.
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
            <div key={settingsTab} className="page-enter">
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
              const wyrmActive = config.theme === "alabaster-wyrm";
              const abyssActive = config.theme === "abyssal-deep";
              const vampireActive = config.theme === "crimson-nocturne";
              const roninActive = config.theme === "neon-ronin";

              const regularCards: {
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
                      ? "Adaptive Windows · Google Sans"
                      : previewIsLight
                        ? "Crisp Daylight · Google Sans"
                        : "Obsidian Carbon · Google Sans",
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
                  subtitle: previewIsLight ? "Material You Light · Google Sans" : "Material You Dark · Google Sans",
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
                      ? "Refraction Glass · Google Sans"
                      : previewIsLight
                        ? "Crystal Acrylic · Google Sans"
                        : "Obsidian Glass · Google Sans",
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
              ];

              const exclusiveCards: {
                id: SpecialThemeId;
                name: string;
                subtitle: string;
                badge: string;
                art: string;
                artPos: string;
                active: boolean;
                gradient: string;
                accent: string;
                secondary: string;
                onSelect: () => void;
              }[] = [
                {
                  id: "alabaster-wyrm",
                  name: "Alabaster Wyrm",
                  subtitle: "White Dragon · Frost Engine",
                  badge: "Dragon",
                  art: wyrmArt,
                  artPos: "center 38%",
                  active: wyrmActive,
                  gradient: "linear-gradient(135deg, #0A1018 0%, #152333 56%, #294A68 100%)",
                  accent: wyrmOverrides.pearlHex,
                  secondary: wyrmOverrides.cyanHex,
                  onSelect: () => void handleTheme("alabaster-wyrm"),
                },
                {
                  id: "arcane",
                  name: "Arcane",
                  subtitle: "Sorceress & Living Vines",
                  badge: "Living",
                  art: sorceressArt,
                  artPos: "center 22%",
                  active: arcaneActive,
                  gradient: "linear-gradient(135deg, #2D1B46 0%, #110C1D 60%, #10332C 100%)",
                  accent: "#C8A4FF",
                  secondary: "#34D399",
                  onSelect: () => void handleTheme("arcane"),
                },
                {
                  id: "crimson-nocturne",
                  name: "Crimson Nocturne",
                  subtitle: "Vampire · Blood Drip Font",
                  badge: "Vampire",
                  art: vampireArt,
                  artPos: "center 30%",
                  active: vampireActive,
                  gradient: "linear-gradient(135deg, #100409 0%, #2C0816 54%, #66102B 100%)",
                  accent: "#F43F5E",
                  secondary: "#EAB308",
                  onSelect: () => void handleTheme("crimson-nocturne"),
                },
                {
                  id: "abyssal-deep",
                  name: "Abyssal Deep",
                  subtitle: "Leviathan & Biolume Tide",
                  badge: "Ocean",
                  art: abyssArt,
                  artPos: "center 42%",
                  active: abyssActive,
                  gradient: "linear-gradient(135deg, #03111E 0%, #072942 54%, #0E5673 100%)",
                  accent: "#38E8FF",
                  secondary: "#2DD4BF",
                  onSelect: () => void handleTheme("abyssal-deep"),
                },
                {
                  id: "neon-ronin",
                  name: "Neon Ronin",
                  subtitle: "Cyber Samurai · Plasma Edge",
                  badge: "Cyber",
                  art: roninArt,
                  artPos: "center 35%",
                  active: roninActive,
                  gradient: "linear-gradient(135deg, #070917 0%, #131B3A 52%, #3B103E 100%)",
                  accent: "#00F0FF",
                  secondary: "#FF2A85",
                  onSelect: () => void handleTheme("neon-ronin"),
                },
              ];

              const activeSpecialId: SpecialThemeId | null =
                !randomPreviewTheme && isSpecialTheme(config.theme) ? config.theme : null;
              const activeSpecialLight = activeSpecialId ? SPECIAL_THEME_LIGHTING[activeSpecialId] : null;
              const activeExclusiveDash = activeSpecialId ? SPECIAL_THEME_DASHBOARD[activeSpecialId] : null;
              const currentHomeLayoutNormalized: HomeLayout = (() => {
                const norm = normalizeHomeLayout(config.home_layout);
                return norm === "exclusive" && !activeExclusiveDash ? "classic" : norm;
              })();

              return (
              <div style={{ display: "grid", gap: 14 }}>
                {/* HOME DASHBOARD LAYOUT SWITCHER (5 SHARED + DYNAMIC THEME-EXCLUSIVE DASHBOARD WHEN ON A SPECIAL THEME) */}
                <div className="card">
                  <div className="card-title" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                      <LayoutGrid size={15} style={{ color: "var(--accent)" }} />
                      {activeExclusiveDash
                        ? "Home Dashboard Layout (5 Styles + 1 Theme Exclusive)"
                        : "Home Dashboard Layout (5 Styles)"}
                    </span>
                    <span style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 500 }}>
                      {activeExclusiveDash && activeSpecialLight
                        ? `Unlocked ${activeExclusiveDash.title} — exclusive to ${activeSpecialLight.themeName} (or override anytime)`
                        : "Works seamlessly with every built-in, custom & random theme"}
                    </span>
                  </div>

                  <div className={`layout-picker-grid ${activeExclusiveDash ? "has-exclusive" : ""}`}>
                    {activeExclusiveDash && activeSpecialId && (() => {
                      const active = currentHomeLayoutNormalized === "exclusive";
                      return (
                        <button
                          key="exclusive"
                          type="button"
                          className={`layout-choice-card exclusive-only ${active ? "active" : ""}`}
                          onClick={async () => {
                            prevLayoutBeforeThemeSyncRef.current = null;
                            setConfig(await api.setHomeLayout("exclusive"));
                          }}
                        >
                          <div className="layout-wireframe exclusive-wireframe">
                            {activeSpecialId === "alabaster-wyrm" && (
                              <svg viewBox="0 0 180 64" width="100%" height="100%" aria-hidden="true">
                                <rect x="6" y="4" width="168" height="30" rx="5" fill="var(--accent)" fillOpacity="0.1" stroke="var(--wyrm-gold, #D4AF37)" strokeWidth="1.2" />
                                <rect x="12" y="10" width="44" height="8" rx="2.5" fill="var(--accent-2)" fillOpacity="0.34" />
                                <rect x="12" y="21" width="44" height="8" rx="2.5" fill="var(--accent)" fillOpacity="0.28" />
                                <circle cx="90" cy="19" r="12" fill="var(--accent-2)" fillOpacity="0.28" stroke="var(--wyrm-gold, #D4AF37)" strokeWidth="1.4" />
                                <rect x="124" y="10" width="44" height="8" rx="2.5" fill="var(--accent-2)" fillOpacity="0.34" />
                                <rect x="124" y="21" width="44" height="8" rx="2.5" fill="var(--wyrm-gold, #D4AF37)" fillOpacity="0.38" />
                                <rect x="6" y="38" width="82" height="22" rx="4" fill="var(--border-strong)" opacity="0.42" />
                                <rect x="92" y="38" width="82" height="22" rx="4" fill="var(--accent-2)" fillOpacity="0.22" />
                              </svg>
                            )}
                            {activeSpecialId === "arcane" && (
                              <svg viewBox="0 0 180 64" width="100%" height="100%" aria-hidden="true">
                                <rect x="6" y="4" width="58" height="56" rx="8" fill="#C8A4FF" fillOpacity="0.14" stroke="#34D399" strokeWidth="1.2" />
                                <circle cx="35" cy="21" r="11" fill="#C8A4FF" fillOpacity="0.35" stroke="#34D399" strokeWidth="1.2" />
                                <circle cx="23" cy="44" r="6" fill="none" stroke="#C8A4FF" strokeWidth="1.5" />
                                <circle cx="47" cy="44" r="6" fill="none" stroke="#34D399" strokeWidth="1.5" />
                                <path d="M70,18 Q70,5 86,5 Q102,5 102,18 L102,24 L70,24 Z" fill="#C8A4FF" fillOpacity="0.36" />
                                <path d="M106,18 Q106,5 122,5 Q138,5 138,18 L138,24 L106,24 Z" fill="#34D399" fillOpacity="0.32" />
                                <path d="M142,18 Q142,5 158,5 Q174,5 174,18 L174,24 L142,24 Z" fill="#F472B6" fillOpacity="0.28" />
                                <rect x="70" y="28" width="104" height="14" rx="4" fill="var(--border-strong)" opacity="0.45" />
                                <rect x="70" y="45" width="104" height="15" rx="4" fill="#34D399" fillOpacity="0.2" />
                              </svg>
                            )}
                            {activeSpecialId === "crimson-nocturne" && (
                              <svg viewBox="0 0 180 64" width="100%" height="100%" aria-hidden="true">
                                <rect x="6" y="6" width="48" height="54" rx="4" fill="var(--border-strong)" fillOpacity="0.28" stroke="#F43F5E" strokeOpacity="0.45" strokeWidth="1" />
                                <path d="M58,14 L90,3 L122,14 L122,60 L58,60 Z" fill="#F43F5E" fillOpacity="0.16" stroke="#F43F5E" strokeWidth="1.3" />
                                <circle cx="90" cy="21" r="10" fill="#F43F5E" fillOpacity="0.36" stroke="#EAB308" strokeWidth="1.2" />
                                <rect x="66" y="38" width="8" height="18" rx="3" fill="#F43F5E" opacity="0.85" />
                                <rect x="79" y="41" width="8" height="15" rx="3" fill="#EAB308" opacity="0.8" />
                                <rect x="92" y="36" width="8" height="20" rx="3" fill="#F43F5E" opacity="0.85" />
                                <rect x="105" y="42" width="8" height="14" rx="3" fill="#BE123C" opacity="0.85" />
                                <rect x="126" y="6" width="48" height="54" rx="4" fill="var(--border-strong)" fillOpacity="0.28" stroke="#EAB308" strokeOpacity="0.45" strokeWidth="1" />
                              </svg>
                            )}
                            {activeSpecialId === "abyssal-deep" && (
                              <svg viewBox="0 0 180 64" width="100%" height="100%" aria-hidden="true">
                                <rect x="6" y="4" width="60" height="56" rx="8" fill="#38E8FF" fillOpacity="0.1" stroke="#38E8FF" strokeWidth="1.2" />
                                <circle cx="36" cy="27" r="17" fill="none" stroke="#38E8FF" strokeWidth="1.6" />
                                <circle cx="36" cy="27" r="11" fill="#2DD4BF" fillOpacity="0.32" stroke="#2DD4BF" strokeWidth="1" strokeDasharray="3 2" />
                                <rect x="14" y="49" width="44" height="6" rx="3" fill="#38E8FF" fillOpacity="0.3" />
                                <rect x="71" y="4" width="103" height="26" rx="5" fill="var(--border-strong)" fillOpacity="0.35" stroke="#38E8FF" strokeOpacity="0.4" strokeWidth="1" />
                                <rect x="77" y="10" width="64" height="4" rx="2" fill="#38E8FF" opacity="0.8" />
                                <rect x="77" y="17" width="48" height="4" rx="2" fill="#2DD4BF" opacity="0.7" />
                                <rect x="77" y="24" width="76" height="3" rx="1.5" fill="#38E8FF" opacity="0.55" />
                                <rect x="71" y="34" width="49" height="26" rx="5" fill="#38E8FF" fillOpacity="0.18" />
                                <rect x="125" y="34" width="49" height="26" rx="5" fill="#2DD4BF" fillOpacity="0.18" />
                              </svg>
                            )}
                            {activeSpecialId === "neon-ronin" && (
                              <svg viewBox="0 0 180 64" width="100%" height="100%" aria-hidden="true">
                                <polygon points="10,4 66,4 58,38 6,38" fill="#00F0FF" fillOpacity="0.16" stroke="#00F0FF" strokeWidth="1.3" />
                                <circle cx="36" cy="20" r="10" fill="#FF2A85" fillOpacity="0.34" stroke="#00F0FF" strokeWidth="1.2" />
                                <polygon points="72,4 122,4 118,16 68,16" fill="#00F0FF" fillOpacity="0.34" />
                                <polygon points="127,4 174,4 170,16 123,16" fill="#FF2A85" fillOpacity="0.34" />
                                <polygon points="69,19 119,19 115,31 65,31" fill="#FF2A85" fillOpacity="0.26" />
                                <polygon points="124,19 172,19 168,31 120,31" fill="#00F0FF" fillOpacity="0.26" />
                                <rect x="6" y="42" width="102" height="18" rx="2" fill="#00F0FF" fillOpacity="0.15" stroke="#00F0FF" strokeOpacity="0.5" strokeWidth="1" />
                                <rect x="112" y="42" width="62" height="18" rx="2" fill="#FF2A85" fillOpacity="0.18" stroke="#FF2A85" strokeOpacity="0.5" strokeWidth="1" />
                              </svg>
                            )}
                          </div>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                            <span style={{ fontSize: 13, fontWeight: 800, display: "inline-flex", alignItems: "center", gap: 5 }}>
                              <Sparkles size={12} style={{ color: "var(--accent)" }} />
                              {activeExclusiveDash.title}
                            </span>
                            <span
                              style={{
                                fontSize: 9,
                                fontWeight: 800,
                                padding: "2px 7px",
                                borderRadius: 999,
                                background: active ? "var(--accent)" : "color-mix(in srgb, var(--accent) 22%, var(--bg-card))",
                                color: active ? "#090C12" : "var(--accent)",
                                textTransform: "uppercase",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {active ? "Active" : activeExclusiveDash.badge}
                            </span>
                          </div>
                          <div style={{ fontSize: 11, color: "var(--text-muted)", lineHeight: 1.35 }}>
                            {activeExclusiveDash.desc}
                          </div>
                        </button>
                      );
                    })()}
                    {(
                      [
                        {
                          id: "classic" as HomeLayout,
                          title: "Arcane Altar",
                          badge: "Classic",
                          desc: "Dual clickable CPU/GPU gauges flanking the centerpiece, 5 sculpted glass dock cards & luminous utility bar.",
                        },
                        {
                          id: "focus" as HomeLayout,
                          title: "G-Helper Focus",
                          badge: "Bento Studio",
                          desc: "Asymmetric precision Bento deck: spotlight monolith, micro-arcs, 2×3 switches, live GPU path & RGB studio.",
                        },
                        {
                          id: "grimoire" as HomeLayout,
                          title: "Fantasy Grimoire",
                          badge: "Fantasy",
                          desc: "Illuminated open 2-page royal tome with gilded spine seam, astrolabe halo, RPG vitality bars & inset chronicle.",
                        },
                        {
                          id: "cyber" as HomeLayout,
                          title: "Cyber Cockpit",
                          badge: "Futuristic",
                          desc: "Aerospace reticle HUD visor, integrated Holo-Guardian bay, 4 digital telemetry cells, LED bus & 01–04 command rails.",
                        },
                        {
                          id: "zen" as HomeLayout,
                          title: "Zen Minimal",
                          badge: "Minimal",
                          desc: "Editorial atelier with integrated portrait hero, giant hairline-separated numerals, 4-col command bar & whisper pills.",
                        },
                      ]
                    ).map((opt) => {
                      const active = currentHomeLayoutNormalized === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          className={`layout-choice-card ${active ? "active" : ""}`}
                          onClick={async () => {
                            prevLayoutBeforeThemeSyncRef.current = null;
                            setConfig(await api.setHomeLayout(opt.id));
                          }}
                        >
                          <div className="layout-wireframe">
                            {opt.id === "classic" && (
                              <svg viewBox="0 0 180 64" width="100%" height="100%" aria-hidden="true">
                                <circle cx="34" cy="19" r="11" fill="none" stroke="var(--accent)" strokeWidth="2" opacity="0.85" />
                                <circle cx="90" cy="19" r="13" fill="var(--accent)" fillOpacity="0.22" stroke="var(--accent)" strokeWidth="1.6" />
                                <circle cx="146" cy="19" r="11" fill="none" stroke="var(--accent-2)" strokeWidth="2" opacity="0.85" />
                                <line x1="47" y1="19" x2="75" y2="19" stroke="var(--accent)" strokeWidth="1.2" opacity="0.55" />
                                <line x1="105" y1="19" x2="133" y2="19" stroke="var(--accent-2)" strokeWidth="1.2" opacity="0.55" />
                                <rect x="6" y="37" width="31" height="11" rx="3" fill="var(--border-strong)" opacity="0.55" />
                                <rect x="40" y="37" width="31" height="11" rx="3" fill="var(--accent-2)" opacity="0.35" />
                                <rect x="74" y="37" width="31" height="11" rx="3" fill="var(--border-strong)" opacity="0.55" />
                                <rect x="108" y="37" width="31" height="11" rx="3" fill="var(--border-strong)" opacity="0.55" />
                                <rect x="142" y="37" width="32" height="11" rx="3" fill="var(--border-strong)" opacity="0.55" />
                                <rect x="6" y="51" width="168" height="8" rx="4" fill="var(--accent)" fillOpacity="0.24" />
                              </svg>
                            )}
                            {opt.id === "focus" && (
                              <svg viewBox="0 0 180 64" width="100%" height="100%" aria-hidden="true">
                                <rect x="6" y="4" width="54" height="56" rx="6" fill="var(--accent)" fillOpacity="0.14" stroke="var(--accent)" strokeWidth="1.2" />
                                <circle cx="33" cy="18" r="9" fill="var(--accent)" fillOpacity="0.32" stroke="var(--accent)" strokeWidth="1.2" />
                                <circle cx="21" cy="35" r="5" fill="none" stroke="var(--accent)" strokeWidth="1.4" />
                                <circle cx="45" cy="35" r="5" fill="none" stroke="var(--accent-2)" strokeWidth="1.4" />
                                <rect x="12" y="44" width="12" height="11" rx="2.5" fill="var(--accent)" fillOpacity="0.45" />
                                <rect x="27" y="44" width="12" height="11" rx="2.5" fill="var(--border-strong)" opacity="0.5" />
                                <rect x="42" y="44" width="12" height="11" rx="2.5" fill="var(--accent-2)" fillOpacity="0.4" />
                                <rect x="65" y="4" width="34" height="17" rx="4" fill="var(--border-strong)" opacity="0.5" />
                                <rect x="102" y="4" width="34" height="17" rx="4" fill="var(--accent)" fillOpacity="0.34" stroke="var(--accent)" strokeWidth="1" />
                                <rect x="139" y="4" width="35" height="17" rx="4" fill="var(--border-strong)" opacity="0.5" />
                                <rect x="65" y="25" width="58" height="16" rx="4" fill="var(--border-strong)" opacity="0.45" />
                                <rect x="126" y="25" width="48" height="16" rx="4" fill="var(--accent-2)" fillOpacity="0.28" />
                                <rect x="65" y="44" width="48" height="16" rx="4" fill="var(--border-strong)" opacity="0.4" />
                                <rect x="116" y="44" width="58" height="16" rx="4" fill="var(--accent)" fillOpacity="0.22" />
                              </svg>
                            )}
                            {opt.id === "grimoire" && (
                              <svg viewBox="0 0 180 64" width="100%" height="100%" aria-hidden="true">
                                <rect x="6" y="4" width="76" height="56" rx="5" fill="var(--accent)" fillOpacity="0.14" stroke="var(--accent)" strokeWidth="1.2" />
                                <line x1="86" y1="6" x2="86" y2="58" stroke="var(--accent)" strokeWidth="1.4" strokeDasharray="3 2" opacity="0.8" />
                                <circle cx="44" cy="19" r="10" fill="none" stroke="var(--accent)" strokeWidth="1.3" strokeDasharray="3 2" />
                                <circle cx="44" cy="19" r="6" fill="var(--accent-2)" fillOpacity="0.45" />
                                <rect x="14" y="34" width="60" height="4" rx="2" fill="var(--accent)" opacity="0.7" />
                                <rect x="14" y="41" width="50" height="4" rx="2" fill="var(--accent-2)" opacity="0.6" />
                                <rect x="14" y="48" width="54" height="4" rx="2" fill="var(--border-strong)" opacity="0.65" />
                                <rect x="90" y="4" width="84" height="56" rx="5" fill="var(--border-strong)" fillOpacity="0.22" stroke="var(--border-strong)" strokeWidth="1" />
                                <rect x="96" y="10" width="22" height="10" rx="3" fill="var(--accent)" fillOpacity="0.34" />
                                <rect x="121" y="10" width="22" height="10" rx="3" fill="var(--border-strong)" opacity="0.55" />
                                <rect x="146" y="10" width="22" height="10" rx="3" fill="var(--border-strong)" opacity="0.55" />
                                <rect x="96" y="24" width="72" height="12" rx="3" fill="var(--border-strong)" opacity="0.45" />
                                <rect x="96" y="40" width="72" height="15" rx="3" fill="var(--accent-2)" fillOpacity="0.24" />
                              </svg>
                            )}
                            {opt.id === "cyber" && (
                              <svg viewBox="0 0 180 64" width="100%" height="100%" aria-hidden="true">
                                <rect x="6" y="4" width="168" height="17" rx="2" fill="var(--accent)" fillOpacity="0.14" stroke="var(--accent)" strokeWidth="1.1" />
                                <rect x="12" y="8" width="10" height="9" fill="var(--accent-2)" fillOpacity="0.55" />
                                <rect x="74" y="7" width="22" height="11" fill="var(--border-strong)" opacity="0.65" />
                                <rect x="99" y="7" width="22" height="11" fill="var(--accent-2)" opacity="0.45" />
                                <rect x="124" y="7" width="22" height="11" fill="var(--border-strong)" opacity="0.65" />
                                <rect x="149" y="7" width="21" height="11" fill="var(--border-strong)" opacity="0.65" />
                                <rect x="6" y="25" width="88" height="35" rx="2" fill="var(--accent-2)" fillOpacity="0.14" stroke="var(--border-strong)" strokeWidth="1" />
                                <polyline points="12,46 30,42 46,48 64,34 86,38" fill="none" stroke="var(--accent)" strokeWidth="1.8" />
                                <rect x="99" y="25" width="75" height="7" fill="var(--accent)" fillOpacity="0.38" />
                                <rect x="99" y="34" width="75" height="7" fill="var(--border-strong)" opacity="0.55" />
                                <rect x="99" y="43" width="75" height="7" fill="var(--border-strong)" opacity="0.5" />
                                <rect x="99" y="52" width="75" height="8" fill="var(--accent-2)" opacity="0.32" />
                              </svg>
                            )}
                            {opt.id === "zen" && (
                              <svg viewBox="0 0 180 64" width="100%" height="100%" aria-hidden="true">
                                {/* Editorial Hero Banner */}
                                <rect x="6" y="4" width="168" height="22" rx="6" fill="var(--accent)" fillOpacity="0.1" stroke="var(--border-strong)" strokeWidth="0.9" />
                                <circle cx="19" cy="15" r="7" fill="var(--accent)" fillOpacity="0.34" />
                                <rect x="30" y="11" width="32" height="4" rx="2" fill="var(--text-primary)" opacity="0.7" />
                                <rect x="30" y="17" width="22" height="2.5" rx="1.2" fill="var(--text-muted)" opacity="0.5" />
                                <line x1="86" y1="8" x2="86" y2="22" stroke="var(--border-strong)" strokeWidth="0.8" opacity="0.5" />
                                <rect x="91" y="10" width="16" height="9" rx="2" fill="var(--accent)" opacity="0.5" />
                                <line x1="112" y1="8" x2="112" y2="22" stroke="var(--border-strong)" strokeWidth="0.8" opacity="0.5" />
                                <rect x="117" y="10" width="16" height="9" rx="2" fill="var(--accent-2)" opacity="0.45" />
                                <line x1="138" y1="8" x2="138" y2="22" stroke="var(--border-strong)" strokeWidth="0.8" opacity="0.5" />
                                <rect x="143" y="10" width="24" height="9" rx="2" fill="var(--border-strong)" opacity="0.55" />
                                {/* Unified 4-Col Hairline Command Bar */}
                                <rect x="6" y="30" width="168" height="17" rx="5" fill="var(--border-strong)" fillOpacity="0.22" stroke="var(--border-subtle)" strokeWidth="0.9" />
                                <line x1="48" y1="33" x2="48" y2="44" stroke="var(--border-strong)" strokeWidth="0.8" opacity="0.55" />
                                <line x1="90" y1="33" x2="90" y2="44" stroke="var(--border-strong)" strokeWidth="0.8" opacity="0.55" />
                                <line x1="132" y1="33" x2="132" y2="44" stroke="var(--border-strong)" strokeWidth="0.8" opacity="0.55" />
                                <rect x="11" y="35" width="32" height="7" rx="3" fill="var(--accent)" fillOpacity="0.4" />
                                <rect x="53" y="35" width="32" height="7" rx="3" fill="var(--accent-2)" fillOpacity="0.32" />
                                <rect x="95" y="35" width="32" height="7" rx="3" fill="var(--border-strong)" opacity="0.48" />
                                <rect x="137" y="35" width="32" height="7" rx="3" fill="var(--border-strong)" opacity="0.48" />
                                {/* Minimal Thermal Horizon */}
                                <rect x="6" y="51" width="168" height="9" rx="4" fill="var(--accent)" fillOpacity="0.16" />
                                <polyline points="12,57 44,54 88,56 126,53 168,55" fill="none" stroke="var(--accent)" strokeWidth="1.4" opacity="0.8" />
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

                {/* REGULAR THEMES (3) — GOOGLE SANS + SYSTEM / DARK / LIGHT */}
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
                    <div>
                      <span>Regular Themes (3)</span>
                      <span style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 500, marginLeft: 8 }}>
                        Google Sans · Adaptive System / Dark / Light
                      </span>
                    </div>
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

                  <div className="regular-themes-grid-3">
                    {regularCards.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        className={`theme-card ${t.active ? "active" : ""}`}
                        onClick={t.onSelect}
                      >
                        <div className="theme-swatch" style={{ height: 54, background: t.gradient }}>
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

                {/* EXCLUSIVE SIGNATURE THEMES (5) — DARK-CRAFTED WORLDS WITH PAINTERLY ART, BESPOKE INTRO, SOUND & 1 SIGNATURE RGB */}
                <div className="card">
                  <div
                    className="card-title"
                    style={{
                      marginBottom: 12,
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 10,
                    }}
                  >
                    <div>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <Sparkles size={15} style={{ color: "var(--accent)" }} />
                        Exclusive Signature Themes (5)
                      </span>
                      <span style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 500, marginLeft: 8 }}>
                        Dark-crafted worlds · custom art, startup intro, sound &amp; exclusive keyboard effect
                      </span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <div
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 8,
                          padding: "4px 10px",
                          borderRadius: 999,
                          background: "var(--bg-sunken)",
                          border: "1px solid var(--border-subtle)",
                        }}
                        title="Automatically switch the Home Dashboard to each Exclusive Theme's matching signature layout"
                      >
                        <span style={{ fontSize: 11, fontWeight: 700, color: "var(--text-secondary)" }}>
                          Auto-Match Dashboard
                        </span>
                        <button
                          type="button"
                          className={`toggle ${themeDashboardSync ? "on" : ""}`}
                          onClick={() => void handleToggleThemeDashboardSync()}
                        />
                      </div>
                      <div
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 8,
                          padding: "4px 10px",
                          borderRadius: 999,
                          background: "var(--bg-sunken)",
                          border: "1px solid var(--border-subtle)",
                        }}
                        title="Automatically switch keyboard lighting to each Exclusive Theme's signature effect when applied"
                      >
                        <span style={{ fontSize: 11, fontWeight: 700, color: "var(--text-secondary)" }}>
                          Auto-Sync Theme Lighting
                        </span>
                        <button
                          type="button"
                          className={`toggle ${themeLightingSync ? "on" : ""}`}
                          onClick={() => void handleToggleThemeLightingSync()}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="exclusive-themes-grid-5">
                    {exclusiveCards.map((t) => {
                      const dashDef = SPECIAL_THEME_DASHBOARD[t.id];
                      return (
                      <button
                        key={t.id}
                        type="button"
                        className={`theme-card exclusive-theme-card ${t.active ? "active" : ""}`}
                        onClick={t.onSelect}
                      >
                        <div className="theme-swatch" style={{ height: 74, background: t.gradient, overflow: "hidden" }}>
                          <img
                            src={t.art}
                            alt={t.name}
                            style={{
                              position: "absolute",
                              inset: 0,
                              width: "100%",
                              height: "100%",
                              objectFit: "cover",
                              objectPosition: t.artPos,
                              opacity: t.active ? 0.88 : 0.72,
                              transition: "opacity 0.2s ease, transform 0.3s ease",
                            }}
                          />
                          <div
                            style={{
                              position: "absolute",
                              inset: 0,
                              background: "linear-gradient(180deg, rgba(6,8,14,0.18) 0%, rgba(6,8,14,0.72) 100%)",
                            }}
                          />
                          <span
                            style={{
                              position: "absolute",
                              top: 6,
                              left: 7,
                              zIndex: 2,
                              fontSize: 8.5,
                              fontWeight: 800,
                              letterSpacing: "0.07em",
                              padding: "2px 6px",
                              borderRadius: 999,
                              background: t.id === "alabaster-wyrm" ? "rgba(212, 175, 55, 0.3)" : "rgba(0,0,0,0.58)",
                              border: t.id === "alabaster-wyrm" ? "1px solid rgba(212, 175, 55, 0.76)" : `1px solid ${t.accent}77`,
                              color: t.id === "alabaster-wyrm" ? "#F5DE8A" : "#FFFFFF",
                              textTransform: "uppercase",
                            }}
                          >
                            {t.badge}
                          </span>
                          <span
                            style={{
                              position: "absolute",
                              top: 6,
                              right: 7,
                              zIndex: 2,
                              fontSize: 8,
                              fontWeight: 700,
                              letterSpacing: "0.04em",
                              padding: "2px 6px",
                              borderRadius: 999,
                              background: "rgba(4, 7, 14, 0.74)",
                              border: "1px solid rgba(255, 255, 255, 0.16)",
                              color: "rgba(255, 255, 255, 0.88)",
                            }}
                            title={`Paired Signature Dashboard: ${dashDef.title}`}
                          >
                            {dashDef.shortTag}
                          </span>
                          <div className="theme-dots" style={{ zIndex: 2 }}>
                            <span className="theme-dot" style={{ background: t.accent }} />
                            <span className="theme-dot" style={{ background: t.secondary }} />
                            {t.id === "alabaster-wyrm" && (
                              <span className="theme-dot" style={{ background: wyrmOverrides.goldHex }} />
                            )}
                          </div>
                        </div>
                        <div style={{ fontSize: 13, fontWeight: 800 }}>{t.name}</div>
                        <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginTop: 1 }}>{t.subtitle}</div>
                      </button>
                      );
                    })}
                  </div>

                  {/* ACTIVE EXCLUSIVE THEME CONTROLS: REPLAY INTRO + MATCHED DASHBOARD + SINGLE EXCLUSIVE LIGHTING */}
                  {activeSpecialId && activeSpecialLight && (() => {
                    const activeDash = SPECIAL_THEME_DASHBOARD[activeSpecialId];
                    const dashMatched = normalizeHomeLayout(config.home_layout) === activeDash.layout;
                    return (
                    <div
                      style={{
                        marginTop: 12,
                        padding: "11px 13px",
                        borderRadius: 11,
                        background: "var(--bg-sunken)",
                        border: `1px solid color-mix(in srgb, ${activeSpecialLight.badgeColor} 45%, var(--border-subtle))`,
                        display: "flex",
                        flexDirection: "column",
                        gap: 10,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <span style={{ fontSize: 12.5, fontWeight: 800, color: "var(--accent)", display: "inline-flex", alignItems: "center", gap: 6 }}>
                            <Sparkles size={13} style={{ color: activeSpecialLight.badgeColor }} />
                            {activeSpecialLight.themeName} · Exclusive Suite
                          </span>
                          <span className="status-pill" style={{ fontSize: 10 }}>
                            ✦ {activeDash.title}
                          </span>
                          <span className="status-pill" style={{ fontSize: 10 }}>
                            ✦ {activeSpecialLight.effectName} RGB
                          </span>
                        </div>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                          {!dashMatched && (
                            <button
                              type="button"
                              className="seg-btn"
                              style={{ padding: "4px 10px", fontSize: 11 }}
                              onClick={async () => {
                                const nextCfg = await api.setHomeLayout(activeDash.layout);
                                setConfig(nextCfg);
                                setThemeStudioMsg(`Applied ${activeDash.title} dashboard for ${activeSpecialLight.themeName}.`);
                              }}
                            >
                              <LayoutGrid size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                              Apply {activeDash.shortTag}
                            </button>
                          )}
                          <button
                            type="button"
                            className="seg-btn"
                            style={{ padding: "4px 10px", fontSize: 11 }}
                            onClick={() => {
                              setIntroPreviewTheme(activeSpecialId);
                              setShowIntro(true);
                            }}
                          >
                            <PlayCircle size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                            Replay Intro &amp; Sound
                          </button>
                          <button
                            type="button"
                            className="seg-btn active"
                            style={{ padding: "4px 10px", fontSize: 11 }}
                            onClick={async () => {
                              await applySpecialThemeLight(activeSpecialId, config);
                              setThemeStudioMsg(`Applied ${activeSpecialLight.themeName} exclusive ${activeSpecialLight.effectName} keyboard RGB.`);
                            }}
                          >
                            ✦ Apply {activeSpecialLight.effectName}
                          </button>
                          {wyrmActive && (
                            <button
                              type="button"
                              className="seg-btn"
                              style={{ padding: "4px 9px", fontSize: 11 }}
                              onClick={() => updateWyrmOverrides({ ...DEFAULT_WYRM_OVERRIDES })}
                            >
                              <RotateCcw size={11} style={{ verticalAlign: "middle", marginRight: 4 }} />
                              Reset Colours
                            </button>
                          )}
                        </div>
                      </div>

                      {/* ALABASTER WYRM EXCLUSIVE COLOUR OVERRIDES */}
                      {wyrmActive && (
                        <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", paddingTop: 2 }}>
                          <span style={{ fontSize: 11, fontWeight: 700, color: "var(--text-muted)" }}>Dragon Palette:</span>
                          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--text-secondary)" }}>
                            <span>Pearl</span>
                            <input
                              type="color"
                              value={wyrmOverrides.pearlHex}
                              onChange={(e) => updateWyrmOverrides({ pearlHex: e.target.value.toUpperCase() })}
                              style={{ width: 26, height: 22, border: "none", background: "transparent", cursor: "pointer" }}
                            />
                          </label>
                          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--text-secondary)" }}>
                            <span>Glacial Cyan</span>
                            <input
                              type="color"
                              value={wyrmOverrides.cyanHex}
                              onChange={(e) => updateWyrmOverrides({ cyanHex: e.target.value.toUpperCase() })}
                              style={{ width: 26, height: 22, border: "none", background: "transparent", cursor: "pointer" }}
                            />
                          </label>
                          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--text-secondary)" }}>
                            <span>Antique Gold</span>
                            <input
                              type="color"
                              value={wyrmOverrides.goldHex}
                              onChange={(e) => updateWyrmOverrides({ goldHex: e.target.value.toUpperCase() })}
                              style={{ width: 26, height: 22, border: "none", background: "transparent", cursor: "pointer" }}
                            />
                          </label>
                        </div>
                      )}

                      {/* CRIMSON NOCTURNE EXCLUSIVE BLOOD & GOTHIC TYPOGRAPHY SWITCHER */}
                      {vampireActive && (
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", paddingTop: 2 }}>
                          <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-secondary)" }}>
                            Vampire Display Font:
                          </span>
                          <div className="seg-group" style={{ flexWrap: "wrap" }}>
                            {(
                              [
                                { id: "blood", label: "Blood Drip" },
                                { id: "gothic", label: "Gothic Blackletter" },
                                { id: "royal", label: "Blood Serif" },
                                { id: "velvet", label: "Velvet" },
                                { id: "sans", label: "Google Sans" },
                              ] as { id: VampireFontStyle; label: string }[]
                            ).map((f) => (
                              <button
                                key={f.id}
                                type="button"
                                className={`seg-btn ${vampireFont === f.id ? "active" : ""}`}
                                style={{
                                  padding: "4px 10px",
                                  fontSize: f.id === "blood" ? 10 : 11.5,
                                  fontFamily: vampireFontStack(f.id),
                                }}
                                onClick={() => handleVampireFontChange(f.id)}
                              >
                                {f.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                    );
                  })()}

                  <div
                    className="setting-row"
                    style={{ marginTop: 12, paddingTop: 11, borderTop: "1px solid var(--border-subtle)", borderBottom: "none", paddingBottom: 0 }}
                  >
                    <div>
                      <div className="setting-label" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <Dices size={13} style={{ color: "var(--accent)" }} />
                        Random Theme on Launch
                      </div>
                      <div className="setting-desc">
                        Keep your active theme, shuffle saved themes, or roll a brand-new look every time Spellbook opens
                      </div>
                    </div>
                    <div className="seg-group">
                      {(
                        [
                          { id: "keep", label: "Keep Current" },
                          { id: "shuffle-saved", label: "Shuffle Saved" },
                          { id: "fresh-random", label: "Fresh Random" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`seg-btn ${startupThemeMode === opt.id ? "active" : ""}`}
                          style={{ padding: "4px 10px", fontSize: 11 }}
                          onClick={() => handleStartupThemeMode(opt.id)}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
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
                        title="Generate a fresh harmonious procedural theme with matching Code Mage & particles"
                        onClick={handleRollRandomTheme}
                      >
                        <Dices size={13} style={{ verticalAlign: "middle", marginRight: 4 }} />
                        Random Theme
                      </button>
                      <button
                        type="button"
                        className="seg-btn"
                        style={{ padding: "6px 11px", fontSize: 11.5 }}
                        title="Jump to a random built-in or saved custom theme"
                        onClick={() => void handleShuffleSavedTheme()}
                      >
                        <Shuffle size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                        Shuffle Saved
                      </button>
                      <button
                        type="button"
                        className="seg-btn"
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
                        Create Theme
                      </button>
                      <button
                        type="button"
                        className="seg-btn"
                        style={{ padding: "6px 11px", fontSize: 11.5 }}
                        onClick={async () => {
                          setThemeStudioMsg(null);
                          try {
                            const imported = await api.importCustomTheme();
                            if (imported) {
                              let updated = imported;
                              const importedCt = findCustomTheme(updated.theme, updated.custom_themes);
                              if (isValidSharedHomeLayout(importedCt?.home_layout)) {
                                updated = await api.setHomeLayout(importedCt.home_layout);
                              }
                              setRandomPreviewTheme(null);
                              setConfig(updated);
                              applyThemeToDocument(
                                updated.theme,
                                updated.custom_accent_hex,
                                caps.windows_accent_hex,
                                surfaceAppearanceRef.current,
                                updated.custom_themes,
                              );
                              const dashNote = isValidSharedHomeLayout(importedCt?.home_layout)
                                ? ` · matched ${DASHBOARD_LABELS[importedCt.home_layout]} dashboard`
                                : "";
                              setThemeStudioMsg(`Imported and applied custom theme${dashNote}.`);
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
                                {isValidSharedHomeLayout(ct.home_layout) ? ` · ${DASHBOARD_LABELS[ct.home_layout]}` : ""}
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
                                <optgroup label="Regular Themes">
                                  <option value="dark">Classic Dark</option>
                                  <option value="light">Classic Light</option>
                                  <option value="system">System</option>
                                  <option value="material">Material</option>
                                  <option value="liquid-glass">Liquid Glass Dark</option>
                                  <option value="liquid-glass-light">Liquid Glass Light</option>
                                </optgroup>
                                <optgroup label="Exclusive Signature Themes">
                                  <option value="alabaster-wyrm">Alabaster Wyrm</option>
                                  <option value="arcane">Arcane</option>
                                  <option value="crimson-nocturne">Crimson Nocturne</option>
                                  <option value="abyssal-deep">Abyssal Deep</option>
                                  <option value="neon-ronin">Neon Ronin</option>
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
                          ? "Task Scheduler logon task (Admin, battery-safe, unlimited runtime, zero UAC)"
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
                      <div className="setting-desc">Auto-hibernates UI (~20 MB RAM) while Fn-keys, Sleep/Wake recovery &amp; HUD stay active</div>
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
                  <div className="setting-row" style={{ borderBottom: "none", paddingBottom: 0 }}>
                    <div>
                      <div className="setting-label">Clamshell Mode (Keep Awake on Lid Close · AC)</div>
                      <div className="setting-desc">Keeps laptop awake when lid is closed on AC power for external monitor setups</div>
                    </div>
                    <button
                      className={`toggle ${config.clamshell_mode ? "on" : ""}`}
                      onClick={async () => {
                        setStartupMsg(null);
                        try {
                          const updated = await api.setGhelperExtras({
                            clamshellMode: !config.clamshell_mode,
                          });
                          setConfig(updated);
                          setStartupMsg(
                            updated.clamshell_mode
                              ? "Clamshell Mode enabled — closing lid on AC stays awake."
                              : "Clamshell Mode disabled — closing lid on AC sleeps normally.",
                          );
                        } catch (err) {
                          setStartupMsg(String(err));
                        }
                      }}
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
                          Spellbook v{appUpdate?.current_version ?? APP_VERSION}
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
                        <div className="setting-label">Tray Memory Saver &amp; Listeners</div>
                        <div className="setting-desc">WebView2 hibernation (~20 MB idle), Sleep/Wake recovery, Fn-keys, ETW FPS &amp; Game Auto-Boost</div>
                      </div>
                      <span className="status-pill">{config.minimize_to_tray ? "Tray Hibernation" : "Direct Close"}</span>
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
          </div>
        )}
        </div>
      </main>

      {/* FLOATING LIVE RANDOM THEME PREVIEW BAR (works across Home, Games, Battery, etc.) */}
      {randomPreviewTheme && (
        <div className="random-theme-dock">
          <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
            <span
              style={{
                width: 24,
                height: 24,
                borderRadius: 999,
                background: `linear-gradient(135deg, ${randomPreviewTheme.accent}, ${randomPreviewTheme.secondary})`,
                border: "1.5px solid rgba(255,255,255,0.4)",
                flexShrink: 0,
                display: "grid",
                placeItems: "center",
                color: "#090C12",
              }}
            >
              <Dices size={13} />
            </span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12.5, fontWeight: 800, color: "var(--text-primary)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {randomPreviewTheme.name}
              </div>
              <div style={{ fontSize: 10.5, color: "var(--text-muted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {randomPreviewTheme.subtitle} · Live Preview
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
            <button
              type="button"
              className="seg-btn"
              style={{ padding: "5px 10px", fontSize: 11.5 }}
              onClick={handleRollRandomTheme}
            >
              <Dices size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
              Roll Again
            </button>
            <button
              type="button"
              className="seg-btn"
              style={{ padding: "5px 10px", fontSize: 11.5 }}
              onClick={() => {
                setThemeEditor({ draft: { ...randomPreviewTheme }, isEditing: false });
              }}
            >
              <Pencil size={11} style={{ verticalAlign: "middle", marginRight: 4 }} />
              Customize
            </button>
            <button
              type="button"
              className="seg-btn active"
              style={{ padding: "5px 12px", fontSize: 11.5 }}
              onClick={() => void handleSaveRandomPreview()}
            >
              <CheckCircle2 size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
              Save Theme
            </button>
            <button
              type="button"
              className="seg-btn"
              style={{ padding: "5px 7px", fontSize: 11.5 }}
              title="Discard preview and revert to previous theme"
              onClick={handleDiscardRandomPreview}
            >
              <X size={12} />
            </button>
          </div>
        </div>
      )}

      {/* CUSTOM THEME CREATOR / EDITOR MODAL */}
      {themeEditor && (
        <CustomThemeStudioModal
          initialTheme={themeEditor.draft}
          isEditing={themeEditor.isEditing}
          onClose={() => setThemeEditor(null)}
          onSaved={async (saved) => {
            setRandomPreviewTheme(null);
            let updated = await api.saveCustomTheme(saved, true);
            if (isValidSharedHomeLayout(saved.home_layout)) {
              if (configRef.current) {
                rememberStandardLayout(normalizeHomeLayout(configRef.current.home_layout));
              }
              updated = await api.setHomeLayout(saved.home_layout);
            } else if (normalizeHomeLayout(updated.home_layout) === "exclusive") {
              const restored = prevLayoutBeforeThemeSyncRef.current ?? "classic";
              prevLayoutBeforeThemeSyncRef.current = null;
              updated = await api.setHomeLayout(restored);
            }
            setConfig(updated);
            applyThemeToDocument(
              updated.theme,
              updated.custom_accent_hex,
              caps.windows_accent_hex,
              surfaceAppearanceRef.current,
              updated.custom_themes,
            );
            setThemeEditor(null);
            const dashNote = isValidSharedHomeLayout(saved.home_layout)
              ? ` · matched ${DASHBOARD_LABELS[saved.home_layout]} dashboard`
              : "";
            setThemeStudioMsg(`Saved and applied "${saved.name}"${dashNote}.`);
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
