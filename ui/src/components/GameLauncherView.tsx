import { useEffect, useMemo, useState } from "react";
import {
  Eye,
  EyeOff,
  FolderOpen,
  Gamepad2,
  PauseCircle,
  Play,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { api } from "../api";
import type {
  AppAutomationRule,
  GameArtBundle,
  HardwareCapabilities,
  InstalledGame,
  PerformanceMode,
  SpellbookConfig,
  TelemetrySnapshot,
} from "../types";

const BRIGHTNESS_LABELS = ["Off", "Low", "Med", "Max"];

interface UnifiedGameCard {
  key: string;
  name: string;
  exe_name: string;
  exe_path: string | null;
  source: string;
  cover_data_url: string | null;
  hero_data_url: string | null;
  logo_data_url: string | null;
  rule: AppAutomationRule | null;
  hidden: boolean;
}

interface GameLauncherViewProps {
  config: SpellbookConfig;
  caps: HardwareCapabilities;
  tel: TelemetrySnapshot;
  installedGames: InstalledGame[];
  gameArts: Record<string, GameArtBundle>;
  runningApps: string[];
  shufflingCovers: Record<string, boolean>;
  gameRuleMsg: string | null;
  onSetConfig: (cfg: SpellbookConfig) => void;
  onSetInstalledGames: (list: InstalledGame[]) => void;
  onSetRunningApps: (apps: string[]) => void;
  onSetGameRuleMsg: (msg: string | null) => void;
  onUpsertAppRule: (rule: AppAutomationRule) => Promise<void>;
  onRemoveAppRule: (procName: string) => Promise<void>;
  onShuffleGameCover: (name: string, exeName: string, shuffle: boolean) => Promise<void>;
  onClearCoverCache: () => void;
}

function renderLauncherGlyph(source: string, size = 14) {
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
        <path d="M5 3.5H19V15.8L12 20.8L5 15.8V3.5Z" stroke="#F8FAFC" strokeWidth="1.8" strokeLinejoin="round" />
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
}

function bannerGradient(src: string) {
  if (src === "Steam") return "linear-gradient(135deg, #1b3b5a 0%, #111c2d 62%, #0b111c 100%)";
  if (src === "Epic") return "linear-gradient(135deg, #2d3142 0%, #171a26 62%, #0c0e16 100%)";
  if (src === "Xbox") return "linear-gradient(135deg, #134e2a 0%, #0d2418 65%, #09130e 100%)";
  return "linear-gradient(135deg, color-mix(in srgb, var(--accent) 30%, #131828) 0%, #0d111d 100%)";
}

function prettyNameFromPath(raw: string): string {
  const file = raw.split(/[\\/]/).pop() ?? raw;
  return file.replace(/\.(exe|lnk|bat)$/i, "").replace(/[_-]+/g, " ").trim() || file;
}

export function GameLauncherView({
  config,
  caps,
  tel,
  installedGames,
  gameArts,
  runningApps,
  shufflingCovers,
  gameRuleMsg,
  onSetConfig,
  onSetInstalledGames,
  onSetRunningApps,
  onSetGameRuleMsg,
  onUpsertAppRule,
  onRemoveAppRule,
  onShuffleGameCover,
  onClearCoverCache,
}: GameLauncherViewProps) {
  const [selectedExe, setSelectedExe] = useState<string | null>(null);
  const [editingExe, setEditingExe] = useState<string | null>(null);
  const [showAddBar, setShowAddBar] = useState(false);
  const [addPathInput, setAddPathInput] = useState("");
  const [addNameInput, setAddNameInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [showHiddenDrawer, setShowHiddenDrawer] = useState(false);
  const [launchingKey, setLaunchingKey] = useState<string | null>(null);
  const [launchSplash, setLaunchSplash] = useState<UnifiedGameCard | null>(null);

  const hiddenSet = useMemo(
    () => new Set((config.automation.hidden_games ?? []).map((x) => x.toLowerCase())),
    [config.automation.hidden_games],
  );

  const allCards = useMemo<UnifiedGameCard[]>(() => {
    const map = new Map<string, UnifiedGameCard>();
    for (const g of installedGames) {
      const k = g.exe_name.toLowerCase();
      const rule = config.automation.app_rules.find((r) => r.process_name.toLowerCase() === k) ?? null;
      const art = gameArts[k];
      map.set(k, {
        key: k,
        name: rule?.display_name || g.name,
        exe_name: g.exe_name,
        exe_path: rule?.exe_path || g.exe_path || null,
        source: g.source,
        cover_data_url: art?.cover_data_url ?? g.cover_data_url ?? null,
        hero_data_url: art?.hero_data_url ?? g.hero_data_url ?? null,
        logo_data_url: art?.logo_data_url ?? g.logo_data_url ?? null,
        rule,
        hidden: hiddenSet.has(k),
      });
    }
    for (const r of config.automation.app_rules) {
      const k = r.process_name.toLowerCase();
      if (!map.has(k)) {
        const pretty = r.display_name || r.process_name.replace(/\.(exe|lnk|bat)$/i, "");
        const art = gameArts[k];
        map.set(k, {
          key: k,
          name: pretty,
          exe_name: r.process_name,
          exe_path: r.exe_path || null,
          source: "Custom",
          cover_data_url: art?.cover_data_url ?? null,
          hero_data_url: art?.hero_data_url ?? null,
          logo_data_url: art?.logo_data_url ?? null,
          rule: r,
          hidden: hiddenSet.has(k),
        });
      }
    }
    return Array.from(map.values());
  }, [installedGames, config.automation.app_rules, gameArts, hiddenSet]);

  const visibleCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allCards.filter((c) => {
      if (c.hidden) return false;
      if (sourceFilter !== "all" && c.source.toLowerCase() !== sourceFilter) return false;
      if (q && !c.name.toLowerCase().includes(q) && !c.exe_name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allCards, searchQuery, sourceFilter]);

  const hiddenCards = useMemo(() => allCards.filter((c) => c.hidden), [allCards]);

  const availableSources = useMemo(() => {
    const set = new Set(allCards.filter((c) => !c.hidden).map((c) => c.source));
    return Array.from(set);
  }, [allCards]);

  const liveCard =
    tel.active_auto_rule != null
      ? visibleCards.find((c) => c.exe_name.toLowerCase() === tel.active_auto_rule!.toLowerCase()) ?? null
      : null;

  const featuredCard =
    (selectedExe ? visibleCards.find((c) => c.exe_name.toLowerCase() === selectedExe.toLowerCase()) ?? null : null) ??
    liveCard ??
    visibleCards[0] ??
    null;

  const editingCard = editingExe
    ? allCards.find((c) => c.exe_name.toLowerCase() === editingExe.toLowerCase()) ?? null
    : null;

  const buildBaseRule = (card: UnifiedGameCard): AppAutomationRule => {
    const panelMaxHz = caps.display.available_hz.length ? Math.max(...caps.display.available_hz) : 0;
    return (
      card.rule ?? {
        process_name: card.exe_name,
        display_name: card.name,
        exe_path: card.exe_path,
        mode: "turbo",
        fan_preset: null,
        refresh_rate_hz: panelMaxHz > 60 ? panelMaxHz : null,
        keyboard_brightness: null,
        light_mode: null,
        light_color_hex: null,
        visual_mode: null,
        theme: null,
      }
    );
  };

  const updateCardRule = async (card: UnifiedGameCard, patch: Partial<AppAutomationRule>) => {
    await onUpsertAppRule({ ...buildBaseRule(card), ...patch });
  };

  const handlePlayCard = async (card: UnifiedGameCard, allowBrowsePrompt = true) => {
    let launchPath = card.exe_path;
    if (!launchPath) {
      if (!allowBrowsePrompt) {
        // Double-clicking an unlinked custom card opens Configure instead of ambushing with an OS file dialog
        setSelectedExe(card.exe_name);
        setEditingExe(card.exe_name);
        onSetGameRuleMsg(`Link the .exe path for "${card.name}" once in Configure to launch directly on double-click.`);
        return;
      }
      const picked = await api.browseGameExe();
      if (!picked) {
        onSetGameRuleMsg(`Pick the .exe file for "${card.name}" to enable 1-click Play.`);
        return;
      }
      launchPath = picked;
      await updateCardRule(card, { exe_path: picked });
    }
    setSelectedExe(card.exe_name);
    setLaunchingKey(card.key);
    setLaunchSplash(card);
    onSetGameRuleMsg(`Launching ${card.name}…`);
    try {
      await api.launchGame(launchPath);
    } catch (err) {
      setLaunchSplash(null);
      onSetGameRuleMsg(String(err));
    } finally {
      window.setTimeout(() => setLaunchingKey(null), 1400);
      window.setTimeout(() => {
        setLaunchSplash((cur) => (cur?.key === card.key ? null : cur));
      }, 2150);
    }
  };

  const handleToggleHide = async (card: UnifiedGameCard, hide: boolean) => {
    const cur = config.automation.hidden_games ?? [];
    const k = card.exe_name.toLowerCase();
    const next = hide
      ? Array.from(new Set([...cur, k]))
      : cur.filter((x) => x.toLowerCase() !== k);
    const updated = await api.setAutomation({ ...config.automation, hidden_games: next });
    onSetConfig(updated);
    onSetGameRuleMsg(hide ? `Hidden "${card.name}" (restore anytime via Hidden).` : `Restored "${card.name}" to library.`);
  };

  const handleAddCustomGame = async () => {
    const raw = addPathInput.trim().replace(/^"+|"+$/g, "");
    if (!raw) {
      onSetGameRuleMsg("Click Browse .exe or enter a game executable path first.");
      return;
    }
    const isFullPath = raw.includes("\\") || raw.includes("/") || raw.includes(":");
    const baseName = raw.split(/[\\/]/).pop() ?? raw;
    const processName = /\.(exe|lnk|bat)$/i.test(baseName) ? baseName : `${baseName}.exe`;
    const displayName = addNameInput.trim() || prettyNameFromPath(baseName);
    const panelMaxHz = caps.display.available_hz.length ? Math.max(...caps.display.available_hz) : 0;

    await onUpsertAppRule({
      process_name: processName,
      display_name: displayName,
      exe_path: isFullPath ? raw : null,
      mode: "turbo",
      fan_preset: null,
      refresh_rate_hz: panelMaxHz > 60 ? panelMaxHz : null,
      keyboard_brightness: null,
      light_mode: null,
      light_color_hex: null,
      visual_mode: null,
      theme: null,
    });
    setSelectedExe(processName);
    setAddPathInput("");
    setAddNameInput("");
    setShowAddBar(false);
    onSetGameRuleMsg(
      isFullPath
        ? `Added "${displayName}" — Play & Auto-Boost ready!`
        : `Added "${displayName}" — click Play or Edit to link its .exe path for 1-click launch.`,
    );
  };

  // Smooth keyboard game-picker navigation (Left / Right arrows + Enter to launch)
  useEffect(() => {
    if (editingExe || showAddBar || visibleCards.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "Enter" && tag === "BUTTON") return;
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "Enter") return;
      const idx = featuredCard ? visibleCards.findIndex((c) => c.key === featuredCard.key) : 0;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        const next = visibleCards[(Math.max(0, idx) + 1) % visibleCards.length];
        setSelectedExe(next.exe_name);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        const prev = visibleCards[(Math.max(0, idx) - 1 + visibleCards.length) % visibleCards.length];
        setSelectedExe(prev.exe_name);
      } else if (e.key === "Enter" && featuredCard) {
        e.preventDefault();
        void handlePlayCard(featuredCard);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editingExe, showAddBar, visibleCards, featuredCard]);

  return (
    <div className="launcher-root">
      {/* CINEMATIC GAME LAUNCH TRANSITION OVERLAY */}
      {launchSplash && (
        <div
          className="game-launch-overlay"
          onClick={() => setLaunchSplash(null)}
          role="status"
          aria-live="polite"
        >
          {(launchSplash.hero_data_url || launchSplash.cover_data_url) && (
            <img
              className="game-launch-bg"
              src={launchSplash.hero_data_url ?? launchSplash.cover_data_url ?? ""}
              alt=""
            />
          )}
          <div className="game-launch-scrim" />
          <div className="game-launch-beam" />
          <div className="game-launch-content">
            <div className="game-launch-kicker">
              {renderLauncherGlyph(launchSplash.source, 14)}
              <span>LAUNCHING GAME · HIGH-PERF GPU READY</span>
            </div>
            {launchSplash.logo_data_url ? (
              <img className="game-launch-logo" src={launchSplash.logo_data_url} alt={launchSplash.name} />
            ) : (
              <div className="game-launch-title">{launchSplash.name}</div>
            )}
            <div className="game-launch-bar-track">
              <div className="game-launch-bar-fill" />
            </div>
            <div className="game-launch-sub">
              {launchSplash.rule
                ? `${launchSplash.rule.mode.toUpperCase()} BOOST${launchSplash.rule.refresh_rate_hz ? ` · ${launchSplash.rule.refresh_rate_hz} Hz` : ""}`
                : "Starting executable…"}
            </div>
          </div>
        </div>
      )}

      {/* CLEAN LAUNCHER TOP TOOLBAR */}
      <div className="launcher-topbar">
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <h1 className="page-title" style={{ margin: 0 }}>Games</h1>
          <span className="status-pill" style={{ fontSize: 11 }}>
            {visibleCards.length} game{visibleCards.length === 1 ? "" : "s"}
          </span>
          {availableSources.length > 1 && (
            <div className="seg-group" style={{ marginLeft: 4 }}>
              <button
                type="button"
                className={`seg-btn ${sourceFilter === "all" ? "active" : ""}`}
                style={{ padding: "4px 9px", fontSize: 11 }}
                onClick={() => setSourceFilter("all")}
              >
                All
              </button>
              {availableSources.map((src) => (
                <button
                  key={src}
                  type="button"
                  className={`seg-btn ${sourceFilter === src.toLowerCase() ? "active" : ""}`}
                  style={{ padding: "4px 9px", fontSize: 11 }}
                  onClick={() => setSourceFilter(src.toLowerCase())}
                >
                  {src}
                </button>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
          <div style={{ position: "relative", width: 175 }}>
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
              style={{ width: "100%", padding: "5px 9px 5px 27px", fontSize: 11.5 }}
              placeholder="Find a game…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <button
            type="button"
            className={`seg-btn ${showAddBar ? "active" : ""}`}
            style={{ padding: "6px 11px", fontSize: 11.5 }}
            onClick={async () => {
              const next = !showAddBar;
              setShowAddBar(next);
              if (next) onSetRunningApps(await api.listRunningApps());
            }}
          >
            <Plus size={12} style={{ verticalAlign: "middle", marginRight: 4 }} /> Add Game
          </button>

          <button
            type="button"
            className="seg-btn"
            style={{ padding: "6px 10px", fontSize: 11.5 }}
            title="Rescan Steam, Epic, Xbox & Local folders"
            onClick={async () => {
              onClearCoverCache();
              const list = await api.scanInstalledGames();
              onSetInstalledGames(list);
              onSetGameRuleMsg(`Scanned library: ${list.length} game(s) found.`);
            }}
          >
            <RefreshCw size={12} style={{ verticalAlign: "middle", marginRight: 4 }} /> Rescan
          </button>

          {hiddenCards.length > 0 && (
            <button
              type="button"
              className={`seg-btn ${showHiddenDrawer ? "active" : ""}`}
              style={{ padding: "6px 10px", fontSize: 11.5 }}
              onClick={() => setShowHiddenDrawer((v) => !v)}
            >
              <EyeOff size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
              Hidden ({hiddenCards.length})
            </button>
          )}

          <button
            type="button"
            className={`seg-btn ${config.automation.immersive_mode ? "active" : ""}`}
            style={{ padding: "6px 11px", fontSize: 11.5 }}
            title="In-Game Immersive Mode: automatically engages screen-reactive AmbientSync RGB (or dim/off), boosts refresh rate & Overdrive in any fullscreen game, and restores on exit"
            onClick={async () => {
              const nextOn = !config.automation.immersive_mode;
              onSetConfig(
                await api.setAutomation({
                  ...config.automation,
                  enabled: nextOn ? true : config.automation.enabled,
                  paused: nextOn ? false : config.automation.paused,
                  immersive_mode: nextOn,
                  immersive_lighting: config.automation.immersive_lighting ?? "ambient",
                }),
              );
              onSetGameRuleMsg(
                nextOn
                  ? "Immersive Mode enabled — fullscreen games auto-engage AmbientSync RGB, max Hz & Overdrive."
                  : "Immersive Mode turned off.",
              );
            }}
          >
            <Sparkles size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
            Immersive {config.automation.immersive_mode ? "On" : "Off"}
          </button>

          {config.automation.immersive_mode && (
            <button
              type="button"
              className="seg-btn"
              style={{ padding: "6px 9px", fontSize: 11 }}
              title="Cycle keyboard lighting behavior during In-Game Immersive Mode"
              onClick={async () => {
                const order = ["ambient", "dim", "off", "keep"] as const;
                const cur = config.automation.immersive_lighting ?? "ambient";
                const next = order[(order.indexOf(cur) + 1) % order.length];
                onSetConfig(
                  await api.setAutomation({
                    ...config.automation,
                    immersive_lighting: next,
                  }),
                );
              }}
            >
              RGB:{" "}
              {config.automation.immersive_lighting === "dim"
                ? "Dim"
                : config.automation.immersive_lighting === "off"
                  ? "Off"
                  : config.automation.immersive_lighting === "keep"
                    ? "Keep"
                    : "Ambient"}
            </button>
          )}

          <button
            type="button"
            className={`seg-btn ${config.automation.enabled && !config.automation.paused ? "active" : ""}`}
            style={{ padding: "6px 11px", fontSize: 11.5 }}
            title="Automatically boost performance & fans while a configured game is running"
            onClick={async () =>
              onSetConfig(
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

      {/* ADD CUSTOM .EXE GAME BAR */}
      {showAddBar && (
        <div className="card launcher-add-bar">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <button
              type="button"
              className="seg-btn active"
              style={{ padding: "6px 11px", fontSize: 11.5 }}
              onClick={async () => {
                const picked = await api.browseGameExe();
                if (picked) {
                  setAddPathInput(picked);
                  if (!addNameInput.trim()) setAddNameInput(prettyNameFromPath(picked));
                }
              }}
            >
              <FolderOpen size={12} style={{ verticalAlign: "middle", marginRight: 4 }} /> Browse .exe
            </button>
            <input
              className="text-input"
              style={{ flex: "1 1 220px", fontSize: 12 }}
              placeholder="Full path to game .exe or shortcut (e.g. D:\Games\Bloodborne\Bloodborne.exe)"
              value={addPathInput}
              onChange={(e) => setAddPathInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleAddCustomGame();
              }}
            />
            <input
              className="text-input"
              style={{ width: 170, fontSize: 12 }}
              placeholder="Game title (optional)"
              value={addNameInput}
              onChange={(e) => setAddNameInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleAddCustomGame();
              }}
            />
            {runningApps.length > 0 && (
              <select
                className="select-input"
                style={{ maxWidth: 165, fontSize: 11.5 }}
                value=""
                onChange={(e) => {
                  if (e.target.value) {
                    setAddPathInput(e.target.value);
                    if (!addNameInput.trim()) setAddNameInput(prettyNameFromPath(e.target.value));
                  }
                }}
              >
                <option value="">Running apps…</option>
                {runningApps.map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            )}
            <button type="button" className="seg-btn active" onClick={() => void handleAddCustomGame()}>
              <Plus size={12} style={{ verticalAlign: "middle", marginRight: 3 }} /> Add
            </button>
            <button type="button" className="seg-btn" style={{ padding: "6px 8px" }} onClick={() => setShowAddBar(false)}>
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      {/* HIDDEN GAMES RESTORE DRAWER */}
      {showHiddenDrawer && hiddenCards.length > 0 && (
        <div className="card" style={{ padding: "11px 14px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-secondary)" }}>
              Hidden Games ({hiddenCards.length})
            </span>
            <button type="button" className="seg-btn" style={{ padding: "3px 8px", fontSize: 11 }} onClick={() => setShowHiddenDrawer(false)}>
              Close
            </button>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
            {hiddenCards.map((hc) => (
              <div
                key={hc.key}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "5px 10px",
                  borderRadius: 10,
                  background: "var(--bg-sunken)",
                  border: "1px solid var(--border-subtle)",
                  fontSize: 11.5,
                }}
              >
                <span style={{ fontWeight: 600 }}>{hc.name}</span>
                <button
                  type="button"
                  className="seg-btn active"
                  style={{ padding: "2px 8px", fontSize: 10.5 }}
                  onClick={() => void handleToggleHide(hc, false)}
                >
                  <Eye size={10} style={{ verticalAlign: "middle", marginRight: 3 }} /> Unhide
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {gameRuleMsg && (
        <div style={{ fontSize: 11.5, color: "var(--accent)", fontWeight: 600 }}>
          {gameRuleMsg}
        </div>
      )}

      {/* EMPTY STATE */}
      {visibleCards.length === 0 ? (
        <div className="card" style={{ textAlign: "center", padding: "36px 20px", color: "var(--text-muted)" }}>
          <Gamepad2 size={30} style={{ color: "var(--accent)", marginBottom: 8, opacity: 0.85 }} />
          <div style={{ fontSize: 15, fontWeight: 700, color: "var(--text-primary)", marginBottom: 4 }}>
            {allCards.length > 0 ? "No games match your filter" : "Your Game Library is ready"}
          </div>
          <div style={{ fontSize: 12 }}>
            Click <strong>Rescan</strong> to detect Steam / Epic / Xbox games, or <strong>+ Add Game</strong> to pick any .exe file.
          </div>
        </div>
      ) : (
        <>
          {/* CINEMATIC FULL-BLEED GAME LAUNCHER HERO STAGE */}
          {featuredCard && (() => {
            const fr = featuredCard.rule;
            const isLive =
              tel.active_auto_rule != null &&
              tel.active_auto_rule.toLowerCase() === featuredCard.exe_name.toLowerCase();
            const heroBg = featuredCard.hero_data_url ?? featuredCard.cover_data_url;
            const isLaunching = launchingKey === featuredCard.key;
            return (
              <section
                key={featuredCard.key}
                className={`launcher-hero-stage ${isLive ? "live" : ""}`}
                style={{ background: bannerGradient(featuredCard.source) }}
              >
                {heroBg && (
                  <img
                    key={heroBg.slice(0, 64)}
                    className="launcher-hero-bg"
                    src={heroBg}
                    alt={featuredCard.name}
                  />
                )}
                <div className="launcher-hero-scrim" />

                <div className="launcher-hero-inner">
                  <div className="launcher-hero-meta">
                    <div className="game-hero-kicker">
                      <span className="game-launcher-pill">
                        {renderLauncherGlyph(featuredCard.source, 13)}
                        <span>{featuredCard.source}</span>
                      </span>
                      {isLive ? (
                        <span className="game-live-badge">● PLAYING NOW</span>
                      ) : fr ? (
                        <span className="game-armed-badge">✓ {fr.mode.toUpperCase()} BOOST</span>
                      ) : null}
                      <span className="game-hero-exe">{featuredCard.exe_name}</span>
                    </div>

                    {featuredCard.logo_data_url ? (
                      <div className="game-hero-logo-wrap">
                        <img className="game-hero-logo" src={featuredCard.logo_data_url} alt={featuredCard.name} />
                      </div>
                    ) : (
                      <div className="game-hero-title-fallback">{featuredCard.name}</div>
                    )}

                    <div className="game-hero-chips">
                      {fr ? (
                        <>
                          <span className="status-pill accent">{fr.mode.toUpperCase()}</span>
                          {fr.refresh_rate_hz != null && <span className="status-pill">{fr.refresh_rate_hz} Hz</span>}
                          {fr.fan_preset && <span className="status-pill">{fr.fan_preset.replace("_", " ")}</span>}
                        </>
                      ) : (
                        <span style={{ fontSize: 12, color: "rgba(226,232,240,0.78)" }}>
                          Use ← / → arrows to browse · Press Enter or click Play to launch
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="launcher-hero-actions">
                    <button
                      type="button"
                      className="launcher-play-btn"
                      disabled={isLaunching}
                      onClick={() => void handlePlayCard(featuredCard)}
                    >
                      <Play size={16} fill="currentColor" />
                      <span>
                        {isLaunching
                          ? "Launching…"
                          : featuredCard.exe_path
                            ? "Play"
                            : "Link .exe & Play"}
                      </span>
                    </button>

                    <button
                      type="button"
                      className="launcher-ghost-btn"
                      onClick={() => setEditingExe(featuredCard.exe_name)}
                    >
                      <Settings size={14} />
                      <span>Configure</span>
                    </button>

                    <button
                      type="button"
                      className="launcher-ghost-btn"
                      disabled={Boolean(shufflingCovers[featuredCard.key])}
                      title="Try different cover/banner art"
                      onClick={() => void onShuffleGameCover(featuredCard.name, featuredCard.exe_name, true)}
                    >
                      <Sparkles size={14} style={{ color: "var(--accent)" }} />
                      <span>{shufflingCovers[featuredCard.key] ? "…" : "Art"}</span>
                    </button>

                    <button
                      type="button"
                      className="launcher-ghost-btn"
                      title="Hide this game from the library"
                      onClick={() => void handleToggleHide(featuredCard, true)}
                    >
                      <EyeOff size={14} />
                    </button>
                  </div>
                </div>
              </section>
            );
          })()}

          {/* FLUID INTERACTIVE GAME LAUNCHER POSTER SHELF */}
          <section className="launcher-poster-grid">
            {visibleCards.map((card) => {
              const r = card.rule;
              const isLive =
                tel.active_auto_rule != null &&
                tel.active_auto_rule.toLowerCase() === card.exe_name.toLowerCase();
              const isSelected = featuredCard?.key === card.key;
              const posterImg = card.cover_data_url ?? card.hero_data_url;

              return (
                <div
                  key={card.key}
                  className={`launcher-card ${isSelected ? "selected" : ""} ${isLive ? "live" : ""}`}
                  onMouseEnter={() => setSelectedExe(card.exe_name)}
                  onClick={() => setSelectedExe(card.exe_name)}
                  onDoubleClick={(e) => {
                    if ((e.target as HTMLElement).closest("button")) return;
                    void handlePlayCard(card, false);
                  }}
                >
                  <div className="launcher-card-media" style={{ background: bannerGradient(card.source) }}>
                    {posterImg ? (
                      <img className="launcher-card-img" src={posterImg} alt={card.name} />
                    ) : (
                      <div className="game-poster-placeholder">
                        <Gamepad2 size={30} style={{ color: "var(--accent)", opacity: 0.72 }} />
                        <span>{card.name}</span>
                      </div>
                    )}
                    <div className="launcher-card-sheen" />
                    <div className="game-poster-vignette" />

                    <div className="game-poster-top">
                      <span className="game-launcher-icon" title={card.source}>
                        {renderLauncherGlyph(card.source, 13)}
                      </span>
                      {isLive ? (
                        <span className="game-live-badge" style={{ fontSize: 9, padding: "2px 7px" }}>● LIVE</span>
                      ) : r ? (
                        <span className="game-armed-badge" style={{ fontSize: 9, padding: "2px 7px" }}>{r.mode.toUpperCase()}</span>
                      ) : null}
                    </div>

                    <div className="game-poster-bottom">
                      <div className="game-poster-caption" title={card.name}>{card.name}</div>
                      <div className="game-poster-meta">
                        {r ? (
                          <span>
                            {r.refresh_rate_hz ? `${r.refresh_rate_hz} Hz` : "Auto Hz"}
                            {r.fan_preset ? ` · ${r.fan_preset.replace("_", " ")}` : ""}
                          </span>
                        ) : (
                          <span>{card.exe_path ? "Ready to play" : "Click Play to link .exe"}</span>
                        )}
                      </div>
                      <div className="game-poster-hover-actions">
                        <button
                          type="button"
                          className="game-mini-btn primary"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handlePlayCard(card);
                          }}
                        >
                          <Play size={10} fill="currentColor" />
                          <span>{card.exe_path ? "Play" : "Link"}</span>
                        </button>
                        <button
                          type="button"
                          className="game-mini-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingExe(card.exe_name);
                          }}
                        >
                          <Settings size={10} />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          className="game-mini-btn icon-only"
                          title="Hide game"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleToggleHide(card, true);
                          }}
                        >
                          <EyeOff size={10} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </section>
        </>
      )}

      {/* CLEAN, FOCUSED PER-GAME PROFILE MODAL (NO COLOUR CLUTTER) */}
      {editingCard && (
        <div className="game-modal-backdrop" onClick={() => setEditingExe(null)}>
          <div className="game-modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                position: "relative",
                height: 150,
                background: bannerGradient(editingCard.source),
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
                  style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0.9 }}
                />
              )}
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  background: "linear-gradient(180deg, rgba(6,9,16,0.45) 0%, rgba(6,9,16,0.94) 100%)",
                }}
              />
              <div style={{ position: "relative", zIndex: 1, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span className="status-pill accent" style={{ background: "rgba(0,0,0,0.68)", fontSize: 10.5 }}>
                  {editingCard.source.toUpperCase()} · AUTO-RESTORES ON EXIT
                </span>
                <button
                  type="button"
                  className="seg-btn"
                  style={{ padding: "4px 8px", background: "rgba(0,0,0,0.65)", color: "#FFF" }}
                  onClick={() => setEditingExe(null)}
                >
                  <X size={14} />
                </button>
              </div>
              <div style={{ position: "relative", zIndex: 1 }}>
                <div style={{ fontFamily: "var(--font-display)", fontSize: 22, fontWeight: 800, color: "#FFFFFF" }}>
                  {editingCard.name}
                </div>
                <div style={{ fontSize: 11, fontFamily: "monospace", color: "rgba(226,232,240,0.8)" }}>
                  {editingCard.exe_path || editingCard.exe_name}
                </div>
              </div>
            </div>

            <div style={{ padding: "16px 20px", display: "flex", flexDirection: "column", gap: 13 }}>
              {/* Executable Path Linker (fixes custom .exe Play button!) */}
              <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                <span style={{ color: "var(--text-secondary)", fontSize: 11.5, fontWeight: 700 }}>
                  Game Executable (.exe / .lnk)
                </span>
                <div style={{ display: "flex", gap: 7 }}>
                  <input
                    className="text-input"
                    style={{ flex: 1, fontSize: 11.5 }}
                    placeholder="No path linked yet — click Browse to enable Play"
                    value={editingCard.exe_path ?? ""}
                    onChange={(e) => void updateCardRule(editingCard, { exe_path: e.target.value || null })}
                  />
                  <button
                    type="button"
                    className="seg-btn active"
                    style={{ padding: "6px 11px", fontSize: 11.5 }}
                    onClick={async () => {
                      const picked = await api.browseGameExe();
                      if (picked) {
                        await updateCardRule(editingCard, { exe_path: picked });
                      }
                    }}
                  >
                    <FolderOpen size={12} style={{ verticalAlign: "middle", marginRight: 4 }} /> Browse
                  </button>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                  <span style={{ color: "var(--text-secondary)", fontSize: 11.5, fontWeight: 700 }}>Power Mode</span>
                  <select
                    className="select-input"
                    value={editingCard.rule?.mode ?? "turbo"}
                    onChange={(e) => void updateCardRule(editingCard, { mode: e.target.value as PerformanceMode })}
                  >
                    <option value="silent">Silent</option>
                    <option value="balanced">Balanced</option>
                    <option value="turbo">Turbo</option>
                    <option value="custom">Custom</option>
                  </select>
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                  <span style={{ color: "var(--text-secondary)", fontSize: 11.5, fontWeight: 700 }}>Fan Cooling</span>
                  <select
                    className="select-input"
                    value={editingCard.rule?.fan_preset ?? ""}
                    onChange={(e) => void updateCardRule(editingCard, { fan_preset: e.target.value || null })}
                  >
                    <option value="">Keep Current</option>
                    <option value="bios">ASUS BIOS Auto</option>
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
                    onChange={(e) => void updateCardRule(editingCard, { refresh_rate_hz: Number(e.target.value) || null })}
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
                      void updateCardRule(editingCard, { keyboard_brightness: v < 0 ? null : v });
                    }}
                  >
                    <option value={-1}>Keep Current</option>
                    {[0, 1, 2, 3].map((l) => (
                      <option key={l} value={l}>{BRIGHTNESS_LABELS[l]}</option>
                    ))}
                  </select>
                </label>
              </div>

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
                <div style={{ display: "flex", gap: 7 }}>
                  <button
                    type="button"
                    className="seg-btn"
                    style={{ padding: "6px 11px", fontSize: 11.5 }}
                    onClick={() => {
                      void handleToggleHide(editingCard, true);
                      setEditingExe(null);
                    }}
                  >
                    <EyeOff size={12} style={{ verticalAlign: "middle", marginRight: 4 }} /> Hide
                  </button>
                  {editingCard.rule && (
                    <button
                      type="button"
                      className="seg-btn"
                      style={{ color: "#FF7D75", padding: "6px 11px", fontSize: 11.5 }}
                      onClick={() => {
                        void onRemoveAppRule(editingCard.rule!.process_name);
                        setEditingExe(null);
                      }}
                    >
                      <Trash2 size={12} style={{ verticalAlign: "middle", marginRight: 4 }} /> Remove
                    </button>
                  )}
                </div>

                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    className="seg-btn"
                    style={{ padding: "7px 13px", fontSize: 12 }}
                    onClick={() => void handlePlayCard(editingCard)}
                  >
                    ▶ {editingCard.exe_path ? "Play Now" : "Link .exe & Play"}
                  </button>
                  <button
                    type="button"
                    className="seg-btn active"
                    style={{ padding: "7px 18px", fontSize: 12 }}
                    onClick={() => setEditingExe(null)}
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
}
