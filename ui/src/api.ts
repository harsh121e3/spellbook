import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type {
  AppUpdateInfo,
  AsusServicesStatus,
  AsusUpdatesReport,
  AuraConfig,
  AutomationConfig,
  BatteryHealthInfo,
  CoalescedToast,
  CommunityThemeEntry,
  CustomTheme,
  DisplayInfo,
  FanChannel,
  FanCurve,
  GameArtBundle,
  GpuLockingApp,
  GpuMode,
  GpuSwitchResult,
  HardwareCapabilities,
  HidGamepadInfo,
  HomeLayout,
  HotkeyBindings,
  HudOverlayConfig,
  InstalledGame,
  NotificationConfig,
  PerformanceMode,
  PowerProfileConfig,
  PrerequisiteInstallResult,
  PrerequisitesStatus,
  SpellbookConfig,
  TelemetrySnapshot,
  ThemeId,
  VisualMode,
} from "./types";

export const APP_VERSION = "1.10.3";

export const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

const defaultCurve = (pairs: [number, number][]): FanCurve => ({
  points: pairs.map(([temp_c, speed_pct]) => ({ temp_c, speed_pct })),
});

let mockConfig: SpellbookConfig = {
  theme: "dark",
  home_layout: "classic",
  custom_accent_hex: "#7AAEFF",
  custom_themes: [],
  performance_mode: "balanced",
  gpu_mode: "eco",
  optimized_usbc: false,
  charge_limit_percent: 80,
  charge_once_to_100: false,
  screen_brightness: 75,
  screen_auto_refresh: true,
  screen_overdrive: true,
  miniled_multizone: false,
  visual_mode: "default",
  color_temp: 50,
  touchpad_enabled: true,
  fn_lock: false,
  boot_sound: false,
  clamshell_mode: false,
  kb_timeout_battery_secs: 0,
  kb_timeout_ac_secs: 0,
  start_with_windows: false,
  start_minimized: false,
  minimize_to_tray: true,
  startup_animation: false,
  startup_sound: false,
  silent_profile: {
    spl_watts: 35,
    sppt_watts: 45,
    fppt_watts: 55,
    cpu_temp_limit_c: 82,
    gpu_boost_watts: 5,
    gpu_temp_target_c: 78,
    cpu_undervolt_mv: 0,
    cpu_boost: "disabled",
    gpu_clock_limit_mhz: 0,
    apply_custom_fans: false,
    cpu_fan: defaultCurve([[30, 0], [40, 0], [50, 8], [60, 18], [70, 32], [80, 48], [90, 66], [98, 82]]),
    gpu_fan: defaultCurve([[30, 0], [40, 8], [50, 18], [60, 34], [70, 52], [80, 72], [87, 90], [95, 100]]),
  },
  balanced_profile: {
    spl_watts: 65,
    sppt_watts: 80,
    fppt_watts: 95,
    cpu_temp_limit_c: 90,
    gpu_boost_watts: 15,
    gpu_temp_target_c: 82,
    cpu_undervolt_mv: 0,
    cpu_boost: "efficient_aggressive",
    gpu_clock_limit_mhz: 0,
    apply_custom_fans: false,
    cpu_fan: defaultCurve([[30, 0], [40, 10], [50, 20], [60, 32], [70, 48], [80, 65], [90, 82], [98, 95]]),
    gpu_fan: defaultCurve([[30, 0], [40, 8], [50, 18], [60, 34], [70, 52], [80, 72], [87, 90], [95, 100]]),
  },
  turbo_profile: {
    spl_watts: 90,
    sppt_watts: 115,
    fppt_watts: 135,
    cpu_temp_limit_c: 95,
    gpu_boost_watts: 25,
    gpu_temp_target_c: 87,
    cpu_undervolt_mv: 0,
    cpu_boost: "aggressive",
    gpu_clock_limit_mhz: 0,
    apply_custom_fans: false,
    cpu_fan: defaultCurve([[30, 15], [40, 25], [50, 38], [60, 52], [70, 68], [80, 84], [90, 96], [98, 100]]),
    gpu_fan: defaultCurve([[30, 0], [40, 8], [50, 18], [60, 34], [70, 52], [80, 72], [87, 90], [95, 100]]),
  },
  custom_profile: {
    spl_watts: 70,
    sppt_watts: 90,
    fppt_watts: 110,
    cpu_temp_limit_c: 90,
    gpu_boost_watts: 15,
    gpu_temp_target_c: 84,
    cpu_undervolt_mv: 0,
    cpu_boost: "efficient_aggressive",
    gpu_clock_limit_mhz: 0,
    apply_custom_fans: true,
    cpu_fan: defaultCurve([[30, 0], [40, 12], [50, 24], [60, 38], [70, 52], [80, 70], [90, 88], [98, 100]]),
    gpu_fan: defaultCurve([[30, 0], [40, 10], [50, 22], [60, 36], [70, 54], [80, 72], [87, 90], [95, 100]]),
  },
  aura: {
    mode: "keypressripple",
    speed: "normal",
    brightness: 2,
    color1_hex: "#FFFFFF",
    color2_hex: "#FF2E4C",
    accent_sync: false,
    keycap_glow: true,
    keyboard_numpad: true,
    keyboard_iso: false,
    awake_keyboard: true,
    sleep_keyboard: false,
    boot_keyboard: true,
    lightbar_enabled: true,
  },
  hud: {
    enabled: false,
    game_only: false,
    move_mode: false,
    corner: "top-right",
    show_fps: true,
    show_temps: true,
    show_fans: true,
    show_ram_ring: true,
    show_mode: true,
    show_battery: true,
    scale_percent: 100,
    opacity_percent: 92,
    offset_x: 24,
    offset_y: 24,
    exclude_apps: ["chrome.exe", "msedge.exe", "firefox.exe", "brave.exe", "opera.exe", "vlc.exe", "mpv.exe", "explorer.exe"],
  },
  notifications: {
    enabled: true,
    location: "bottom-right",
    duration_secs: 3,
    show_progress: true,
    suppress_fullscreen: true,
    category_power: true,
    category_display: true,
    category_light: true,
    category_devices: true,
  },
  hotkeys: {
    toggle_window: "Ctrl+Alt+S",
    toggle_flyout: "Ctrl+Alt+Q",
    cycle_performance: "Ctrl+Alt+F5",
    cycle_gpu: "Ctrl+Alt+G",
    toggle_refresh_rate: "Ctrl+Alt+R",
    cycle_light_brightness: "Ctrl+Alt+L",
    toggle_hud: "Ctrl+Alt+O",
    toggle_battery_cap: "Ctrl+Alt+B",
  },
  automation: {
    enabled: true,
    paused: false,
    auto_switch_on_power: false,
    ac_profile: { mode: "balanced", refresh_rate_hz: 144, light_brightness: 2 },
    battery_profile: { mode: "silent", refresh_rate_hz: 60, light_brightness: 1 },
    app_rules: [],
    hidden_games: [],
  },
};

export const api = {
  async getConfig(): Promise<SpellbookConfig> {
    if (!isTauri()) return structuredClone(mockConfig);
    return invoke<SpellbookConfig>("get_config");
  },
  async getCapabilities(): Promise<HardwareCapabilities> {
    if (!isTauri()) {
      return {
        acpi_connected: true,
        is_admin: true,
        is_amd_cpu: true,
        is_tuf_device: true,
        is_nvidia_gpu: true,
        is_amd_dgpu: false,
        igpu_name: "AMD Radeon(TM) Graphics",
        dgpu_name: "NVIDIA GeForce RTX 4050 Laptop GPU",
        device_model: "TUF Gaming A16 FA607NUQ",
        bios_version: "BIOS 314",
        windows_accent_hex: "#7AAEFF",
        aura_hid_present: false,
        supports_gpu_eco: true,
        supports_gpu_mux: true,
        supports_mid_fan: false,
        supports_overdrive: true,
        supports_miniled: false,
        supports_visual: true,
        pawn_status: "available",
        cpu_brand: "AMD Ryzen 7 170 with Radeon Graphics",
        display: { width: 1920, height: 1200, current_hz: 144, available_hz: [60, 144] },
        battery_health: { design_capacity_mwh: 90005, full_charge_capacity_mwh: 85120, health_percent: 94.6, cycle_count: 42 },
        detected_devices: [
          { name: "TUF Gaming A16 Integrated Keyboard", vendor_id: "ACPI", product_id: "TUF_KB", kind: "Chassis Light (ACPI)" },
        ],
      };
    }
    return invoke<HardwareCapabilities>("get_capabilities");
  },
  async getTelemetry(): Promise<TelemetrySnapshot> {
    if (!isTauri()) {
      return {
        cpu_temp_c: 52,
        gpu_temp_c: null,
        cpu_watts: 12,
        gpu_watts: 0,
        cpu_watts_real: true,
        gpu_watts_real: true,
        cpu_usage_pct: 22,
        gpu_usage_pct: null,
        gpu_core_clock_mhz: null,
        gpu_mem_clock_mhz: null,
        cpu_fan_rpm: 2400,
        gpu_fan_rpm: 0,
        mid_fan_rpm: null,
        ram_used_mb: 8090,
        ram_total_mb: 14131,
        storage_used_gb: 604.6,
        storage_total_gb: 924.1,
        external_drives: [],
        battery_percent: 68,
        battery_watts: 0,
        battery_rate_watts: 0,
        battery_remaining_mwh: 57880,
        battery_max_mwh: 85120,
        battery_time_remaining_secs: null,
        battery_is_charging: false,
        battery_is_discharging: false,
        power_source: "barrel",
        screen_brightness: mockConfig.screen_brightness,
        fps: 118,
        fps_source: "etw",
        fps_history: Array.from({ length: 16 }, (_, i) => Math.round(110 + Math.sin(i / 2) * 14)),
        live_light_hex: null,
        audio_peak_pct: 0,
        performance_mode: mockConfig.performance_mode,
        gpu_mode: mockConfig.gpu_mode,
        hw_gpu_eco: mockConfig.gpu_mode === "eco",
        hw_gpu_mux_ultimate: mockConfig.gpu_mode === "ultimate",
        acpi_connected: true,
        is_fullscreen_active: false,
        foreground_process: null,
        active_auto_rule: null,
        manual_override_active: false,
        temp_history: Array.from({ length: 24 }, (_, i) => ({ cpu_c: 48 + Math.sin(i / 3) * 6, gpu_c: 38 + Math.cos(i / 4) * 3 })),
      };
    }
    return invoke<TelemetrySnapshot>("get_telemetry");
  },
  async setTheme(theme: ThemeId, customAccentHex?: string): Promise<SpellbookConfig> {
    if (!isTauri()) {
      mockConfig = { ...mockConfig, theme, custom_accent_hex: customAccentHex ?? mockConfig.custom_accent_hex };
      return structuredClone(mockConfig);
    }
    return invoke<SpellbookConfig>("set_theme", { theme, customAccentHex: customAccentHex ?? null });
  },
  async setHomeLayout(layout: HomeLayout): Promise<SpellbookConfig> {
    if (!isTauri()) {
      mockConfig = { ...mockConfig, home_layout: layout };
      return structuredClone(mockConfig);
    }
    return invoke<SpellbookConfig>("set_home_layout", { layout });
  },
  async setPerformanceMode(mode: PerformanceMode): Promise<SpellbookConfig> {
    if (!isTauri()) {
      mockConfig = { ...mockConfig, performance_mode: mode };
      return structuredClone(mockConfig);
    }
    return invoke<SpellbookConfig>("set_performance_mode", { mode });
  },
  async updatePowerProfile(mode: PerformanceMode, profile: PowerProfileConfig): Promise<SpellbookConfig> {
    if (!isTauri()) return structuredClone(mockConfig);
    return invoke<SpellbookConfig>("update_power_profile", { mode, profile });
  },
  async setFanCurve(channel: FanChannel, curve: FanCurve): Promise<SpellbookConfig> {
    if (!isTauri()) return structuredClone(mockConfig);
    return invoke<SpellbookConfig>("set_fan_curve", { channel, curve });
  },
  async setGpuMode(mode: GpuMode): Promise<GpuSwitchResult> {
    if (!isTauri()) {
      mockConfig = { ...mockConfig, gpu_mode: mode };
      return {
        config: structuredClone(mockConfig),
        message: mode === "ultimate" ? "BIOS MUX scheduled for Ultimate — restart Windows to apply." : `GPU mode set to ${mode}`,
        requires_reboot: mode === "ultimate",
        confirmed_eco: mode === "eco",
        hw_mux_ultimate: mode === "ultimate",
      };
    }
    return invoke<GpuSwitchResult>("set_gpu_mode", { mode });
  },
  async restartWindows(): Promise<void> {
    if (isTauri()) await invoke("restart_windows");
  },
  async recoverDgpu(): Promise<GpuSwitchResult> {
    if (!isTauri()) {
      return {
        config: structuredClone(mockConfig),
        message: "Dedicated GPU recovered & verified online.",
        requires_reboot: false,
        confirmed_eco: false,
        hw_mux_ultimate: false,
      };
    }
    return invoke<GpuSwitchResult>("recover_dgpu");
  },
  async setGhelperExtras(opts: {
    optimizedUsbc?: boolean;
    clamshellMode?: boolean;
    kbTimeoutBatterySecs?: number;
    kbTimeoutAcSecs?: number;
  }): Promise<SpellbookConfig> {
    if (!isTauri()) {
      mockConfig = {
        ...mockConfig,
        optimized_usbc: opts.optimizedUsbc ?? mockConfig.optimized_usbc,
        clamshell_mode: opts.clamshellMode ?? mockConfig.clamshell_mode,
        kb_timeout_battery_secs: opts.kbTimeoutBatterySecs ?? mockConfig.kb_timeout_battery_secs,
        kb_timeout_ac_secs: opts.kbTimeoutAcSecs ?? mockConfig.kb_timeout_ac_secs,
      };
      return structuredClone(mockConfig);
    }
    return invoke<SpellbookConfig>("set_ghelper_extras", {
      optimizedUsbc: opts.optimizedUsbc ?? null,
      clamshellMode: opts.clamshellMode ?? null,
      kbTimeoutBatterySecs: opts.kbTimeoutBatterySecs ?? null,
      kbTimeoutAcSecs: opts.kbTimeoutAcSecs ?? null,
    });
  },
  async setBatteryLimit(percent: number): Promise<SpellbookConfig> {
    if (!isTauri()) {
      mockConfig = { ...mockConfig, charge_limit_percent: percent };
      return structuredClone(mockConfig);
    }
    return invoke<SpellbookConfig>("set_battery_limit", { percent });
  },
  async setScreenBrightness(percent: number): Promise<SpellbookConfig> {
    if (!isTauri()) {
      mockConfig = { ...mockConfig, screen_brightness: percent };
      return structuredClone(mockConfig);
    }
    return invoke<SpellbookConfig>("set_screen_brightness", { percent });
  },
  async setAura(aura: AuraConfig): Promise<SpellbookConfig> {
    if (!isTauri()) {
      mockConfig = { ...mockConfig, aura };
      return structuredClone(mockConfig);
    }
    return invoke<SpellbookConfig>("set_aura", { aura });
  },
  async setRefreshRate(hz: number): Promise<DisplayInfo> {
    if (!isTauri()) return { width: 1920, height: 1200, current_hz: hz, available_hz: [60, 144] };
    return invoke<DisplayInfo>("set_refresh_rate", { hz });
  },
  async setDisplayFlags(overdrive: boolean, miniled: boolean, autoRefresh: boolean): Promise<SpellbookConfig> {
    if (!isTauri()) {
      mockConfig = { ...mockConfig, screen_overdrive: overdrive, miniled_multizone: miniled, screen_auto_refresh: autoRefresh };
      return structuredClone(mockConfig);
    }
    return invoke<SpellbookConfig>("set_display_flags", { overdrive, miniled, autoRefresh });
  },
  async setVisual(mode: VisualMode, colorTemp: number): Promise<SpellbookConfig> {
    if (!isTauri()) {
      mockConfig = { ...mockConfig, visual_mode: mode, color_temp: colorTemp };
      return structuredClone(mockConfig);
    }
    return invoke<SpellbookConfig>("set_visual", { mode, colorTemp });
  },
  async setSystemFlags(opts: {
    fnLock: boolean;
    bootSound: boolean;
    touchpadEnabled?: boolean;
    startupAnimation?: boolean;
    startupSound?: boolean;
    minimizeToTray?: boolean;
  }): Promise<SpellbookConfig> {
    if (!isTauri()) {
      mockConfig = {
        ...mockConfig,
        fn_lock: opts.fnLock,
        boot_sound: opts.bootSound,
        touchpad_enabled: opts.touchpadEnabled ?? mockConfig.touchpad_enabled,
        startup_animation: opts.startupAnimation ?? mockConfig.startup_animation,
        startup_sound: opts.startupSound ?? mockConfig.startup_sound,
        minimize_to_tray: opts.minimizeToTray ?? mockConfig.minimize_to_tray,
      };
      return structuredClone(mockConfig);
    }
    return invoke<SpellbookConfig>("set_system_flags", {
      fnLock: opts.fnLock,
      bootSound: opts.bootSound,
      touchpadEnabled: opts.touchpadEnabled ?? null,
      startupAnimation: opts.startupAnimation ?? null,
      startupSound: opts.startupSound ?? null,
      minimizeToTray: opts.minimizeToTray ?? null,
    });
  },
  async setHudConfig(hud: HudOverlayConfig): Promise<SpellbookConfig> {
    if (!isTauri()) {
      mockConfig = { ...mockConfig, hud };
      return structuredClone(mockConfig);
    }
    return invoke<SpellbookConfig>("set_hud_config", { hud });
  },
  async finishHudMove(): Promise<void> {
    if (isTauri()) await invoke("finish_hud_move");
  },
  async setNotifications(notifications: NotificationConfig): Promise<SpellbookConfig> {
    if (!isTauri()) {
      mockConfig = { ...mockConfig, notifications };
      return structuredClone(mockConfig);
    }
    return invoke<SpellbookConfig>("set_notifications", { notifications });
  },
  async setHotkeys(hotkeys: HotkeyBindings): Promise<SpellbookConfig> {
    if (!isTauri()) {
      mockConfig = { ...mockConfig, hotkeys };
      return structuredClone(mockConfig);
    }
    return invoke<SpellbookConfig>("set_hotkeys", { hotkeys });
  },
  async resetHotkeys(): Promise<SpellbookConfig> {
    if (!isTauri()) return structuredClone(mockConfig);
    return invoke<SpellbookConfig>("reset_hotkeys");
  },
  async setAutomation(automation: AutomationConfig): Promise<SpellbookConfig> {
    if (!isTauri()) {
      mockConfig = { ...mockConfig, automation };
      return structuredClone(mockConfig);
    }
    return invoke<SpellbookConfig>("set_automation", { automation });
  },
  async resumeAutomation(): Promise<SpellbookConfig> {
    if (!isTauri()) return structuredClone(mockConfig);
    return invoke<SpellbookConfig>("resume_automation");
  },
  async applyFanPreset(
    preset: "whisper" | "balanced" | "gaming_chill" | "max_cool" | "full_blast" | "bios",
  ): Promise<SpellbookConfig> {
    if (!isTauri()) return structuredClone(mockConfig);
    return invoke<SpellbookConfig>("apply_fan_preset", { preset });
  },
  async setChargeOnceTo100(enabled: boolean): Promise<SpellbookConfig> {
    if (!isTauri()) {
      mockConfig = { ...mockConfig, charge_once_to_100: enabled };
      return structuredClone(mockConfig);
    }
    return invoke<SpellbookConfig>("set_charge_once_to_100", { enabled });
  },
  async refreshBatteryHealth(): Promise<BatteryHealthInfo> {
    if (!isTauri()) {
      return { design_capacity_mwh: 90005, full_charge_capacity_mwh: 85120, health_percent: 94.6, cycle_count: 42 };
    }
    return invoke<BatteryHealthInfo>("refresh_battery_health");
  },
  async getAsusServices(): Promise<AsusServicesStatus> {
    if (!isTauri()) {
      return { running_count: 0, installed_count: 0, services: [] };
    }
    return invoke<AsusServicesStatus>("get_asus_services");
  },
  async stopAsusServices(): Promise<[AsusServicesStatus, string]> {
    if (!isTauri()) return [{ running_count: 0, installed_count: 0, services: [] }, "Preview mode"];
    return invoke<[AsusServicesStatus, string]>("stop_asus_services");
  },
  async startAsusServices(): Promise<[AsusServicesStatus, string]> {
    if (!isTauri()) return [{ running_count: 0, installed_count: 0, services: [] }, "Preview mode"];
    return invoke<[AsusServicesStatus, string]>("start_asus_services");
  },
  async listRunningApps(): Promise<string[]> {
    if (!isTauri()) return ["eldenring.exe", "Cyberpunk2077.exe", "chrome.exe"];
    return invoke<string[]>("list_running_apps");
  },
  async scanInstalledGames(): Promise<InstalledGame[]> {
    if (!isTauri()) return [];
    return invoke<InstalledGame[]>("scan_installed_games");
  },
  async browseGameExe(): Promise<string | null> {
    if (!isTauri()) return null;
    return invoke<string | null>("browse_game_exe");
  },
  async launchGame(exePath: string): Promise<void> {
    if (isTauri()) await invoke("launch_game", { exePath });
  },
  async fetchGameCover(gameName: string, exeName: string, shuffle = false): Promise<string> {
    if (!isTauri()) return "";
    return invoke<string>("fetch_game_cover", { gameName, exeName, shuffle });
  },
  async fetchGameArt(gameName: string, exeName: string, shuffle = false): Promise<GameArtBundle> {
    if (!isTauri()) return { cover_data_url: null, hero_data_url: null, logo_data_url: null };
    return invoke<GameArtBundle>("fetch_game_art", { gameName, exeName, shuffle });
  },
  async getStartupVideo(theme: string): Promise<ArrayBuffer | null> {
    if (!isTauri()) return null;
    try {
      const buf = await invoke<ArrayBuffer>("get_startup_video", { theme });
      return buf && buf.byteLength >= 16_000 ? buf : null;
    } catch {
      return null;
    }
  },
  async getStartupVideoInfo(
    theme: string,
  ): Promise<{ exists: boolean; size_kb: number; has_ytdlp: boolean; has_ffmpeg: boolean }> {
    if (!isTauri()) return { exists: false, size_kb: 0, has_ytdlp: false, has_ffmpeg: false };
    return invoke("get_startup_video_info", { theme });
  },
  async importStartupVideo(theme: string, startSecs = 0, durationSecs = 6): Promise<string> {
    if (!isTauri()) return "";
    return invoke<string>("import_startup_video", { theme, startSecs, durationSecs });
  },
  async importStartupVideoYoutube(
    theme: string,
    url: string,
    startSecs: number,
    durationSecs: number,
  ): Promise<string> {
    if (!isTauri()) return "";
    return invoke<string>("import_startup_video_youtube", { theme, url, startSecs, durationSecs });
  },
  async clearStartupVideo(theme: string): Promise<boolean> {
    if (!isTauri()) return false;
    return invoke<boolean>("clear_startup_video", { theme });
  },
  async setStartWithWindows(enabled: boolean, startMinimized: boolean): Promise<[SpellbookConfig, string]> {
    if (!isTauri()) {
      mockConfig = { ...mockConfig, start_with_windows: enabled, start_minimized: startMinimized };
      return [structuredClone(mockConfig), "Preview mode"];
    }
    return invoke<[SpellbookConfig, string]>("set_start_with_windows", { enabled, startMinimized });
  },
  async checkAsusUpdates(): Promise<AsusUpdatesReport> {
    if (!isTauri()) {
      return {
        model_short: "FA607NUQ",
        current_bios: "300",
        latest_bios: "300",
        bios_update_available: false,
        outdated_count: 0,
        up_to_date_count: 1,
        download_folder: "Downloads\\Spellbook Drivers",
        items: [],
      };
    }
    return invoke<AsusUpdatesReport>("check_asus_updates");
  },
  async downloadAsusUpdate(url: string): Promise<string> {
    if (!isTauri()) return "Downloads\\Spellbook Drivers\\preview.exe";
    return invoke<string>("download_asus_update", { url });
  },
  async openDownloadedUpdate(path: string): Promise<void> {
    if (isTauri()) await invoke("open_downloaded_update", { path });
  },
  async openDriversFolder(): Promise<void> {
    if (isTauri()) await invoke("open_drivers_folder");
  },
  async hideToTray(): Promise<void> {
    if (isTauri()) await invoke("hide_to_tray");
  },
  async openDrive(driveLetter: string): Promise<void> {
    if (isTauri()) await invoke("open_drive", { driveLetter });
  },
  async toggleMicMute(): Promise<boolean> {
    if (!isTauri()) return false;
    return invoke<boolean>("toggle_mic_mute");
  },
  async getMicMuted(): Promise<boolean> {
    if (!isTauri()) return false;
    return invoke<boolean>("get_mic_muted");
  },
  async getHidGamepads(): Promise<HidGamepadInfo[]> {
    if (!isTauri()) return [];
    return invoke<HidGamepadInfo[]>("get_hid_gamepads");
  },
  async openMainWindow(): Promise<void> {
    if (isTauri()) await invoke("open_main_window");
  },
  async navigateMainPage(page: string): Promise<void> {
    if (isTauri()) await invoke("navigate_main_page", { page });
  },
  async quitApp(): Promise<void> {
    if (isTauri()) await invoke("quit_app");
  },
  async getLatestToast(): Promise<CoalescedToast | null> {
    if (!isTauri()) return null;
    return invoke<CoalescedToast | null>("get_latest_toast");
  },
  async hideToastWindow(): Promise<void> {
    if (isTauri()) await invoke("hide_toast_window");
  },
  async previewToast(toast: CoalescedToast): Promise<void> {
    if (isTauri()) await invoke("preview_toast", { toast });
  },
  async saveCustomTheme(theme: CustomTheme, activate = true): Promise<SpellbookConfig> {
    if (!isTauri()) {
      const rest = mockConfig.custom_themes.filter((t) => t.id !== theme.id);
      mockConfig = {
        ...mockConfig,
        custom_themes: [...rest, theme],
        theme: activate ? theme.id : mockConfig.theme,
      };
      return structuredClone(mockConfig);
    }
    return invoke<SpellbookConfig>("save_custom_theme", { theme, activate });
  },
  async deleteCustomTheme(id: string): Promise<SpellbookConfig> {
    if (!isTauri()) {
      mockConfig = {
        ...mockConfig,
        custom_themes: mockConfig.custom_themes.filter((t) => t.id !== id),
        theme: mockConfig.theme === id ? "dark" : mockConfig.theme,
      };
      return structuredClone(mockConfig);
    }
    return invoke<SpellbookConfig>("delete_custom_theme", { id });
  },
  async pickThemeAsset(themeId: string, kind: "wallpaper" | "emblem"): Promise<string> {
    if (!isTauri()) return "";
    return invoke<string>("pick_theme_asset", { themeId, kind });
  },
  async getThemeAssetUrl(themeId: string, filename: string): Promise<string | null> {
    if (!isTauri() || !filename) return null;
    try {
      const raw = await invoke<ArrayBuffer | Uint8Array | number[]>("get_theme_asset", { themeId, filename });
      const bytes = raw instanceof Uint8Array ? raw : raw instanceof ArrayBuffer ? new Uint8Array(raw) : new Uint8Array(raw);
      if (bytes.byteLength === 0) return null;
      const ext = filename.split(".").pop()?.toLowerCase() ?? "png";
      const mime =
        ext === "svg"
          ? "image/svg+xml"
          : ext === "jpg" || ext === "jpeg"
            ? "image/jpeg"
            : ext === "webp"
              ? "image/webp"
              : ext === "gif"
                ? "image/gif"
                : "image/png";
      const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: mime });
      return URL.createObjectURL(blob);
    } catch {
      return null;
    }
  },
  async clearThemeAsset(themeId: string, filename: string): Promise<boolean> {
    if (!isTauri() || !filename) return false;
    return invoke<boolean>("clear_theme_asset", { themeId, filename });
  },
  async exportCustomTheme(themeId: string): Promise<string> {
    if (!isTauri()) return "";
    return invoke<string>("export_custom_theme", { themeId });
  },
  async importCustomTheme(): Promise<SpellbookConfig | null> {
    if (!isTauri()) return null;
    return invoke<SpellbookConfig | null>("import_custom_theme");
  },
  async getPrerequisitesStatus(): Promise<[PrerequisitesStatus, HardwareCapabilities]> {
    if (!isTauri()) {
      const caps = await this.getCapabilities();
      return [
        {
          acpi_connected: caps.acpi_connected,
          is_admin: caps.is_admin,
          pawn_status: caps.pawn_status,
          has_ytdlp: true,
          has_ffmpeg: true,
          has_winget: true,
          supports_visual: caps.supports_visual,
        },
        caps,
      ];
    }
    return invoke<[PrerequisitesStatus, HardwareCapabilities]>("get_prerequisites_status");
  },
  async installPrerequisite(
    component: "asus-driver" | "pawnio" | "ytdlp" | "ffmpeg" | "media-tools",
  ): Promise<PrerequisiteInstallResult> {
    if (!isTauri()) {
      const [status, capabilities] = await this.getPrerequisitesStatus();
      return { ok: true, message: `Preview mode: ${component} ready`, status, capabilities };
    }
    return invoke<PrerequisiteInstallResult>("install_prerequisite", { component });
  },
  async checkAppUpdate(): Promise<AppUpdateInfo> {
    if (!isTauri()) {
      return {
        current_version: APP_VERSION,
        latest_version: APP_VERSION,
        update_available: false,
        release_name: `Spellbook v${APP_VERSION}`,
        release_notes: "## Spellbook v1.7.1 — Rate-Limit-Free GitHub Self-Updater Fix (No More 403) + Accurate Version Badge",
        release_url: `https://github.com/harsh121e3/spellbook/releases/tag/v${APP_VERSION}`,
        asset_name: `Spellbook-v${APP_VERSION}-win64.exe`,
        download_url: null,
        asset_size_bytes: 12_350_000,
        published_at: "2026-12-27",
      };
    }
    return invoke<AppUpdateInfo>("check_app_update");
  },
  async installAppUpdate(downloadUrl: string, assetName: string): Promise<string> {
    if (!isTauri()) return "Preview mode: skipped self-update.";
    return invoke<string>("install_app_update", { downloadUrl, assetName });
  },
  async openReleasePage(url: string): Promise<void> {
    if (!isTauri()) {
      window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    await invoke<void>("open_release_page", { url });
  },
  async getGpuLockingApps(): Promise<GpuLockingApp[]> {
    if (!isTauri()) return [];
    return invoke<GpuLockingApp[]>("get_gpu_locking_apps");
  },
  async closeGpuLockingApp(pid: number): Promise<string> {
    if (!isTauri()) return `Closed PID ${pid}`;
    return invoke<string>("close_gpu_locking_app", { pid });
  },
  async closeGpuAppsAndEco(): Promise<GpuSwitchResult> {
    if (!isTauri()) {
      mockConfig = { ...mockConfig, gpu_mode: "eco" };
      return {
        config: structuredClone(mockConfig),
        message: "Closed GPU apps — Eco verified.",
        requires_reboot: false,
        confirmed_eco: true,
        hw_mux_ultimate: false,
      };
    }
    return invoke<GpuSwitchResult>("close_gpu_apps_and_eco");
  },
  async fetchCommunityThemes(): Promise<CommunityThemeEntry[]> {
    if (!isTauri()) {
      return [
        {
          id: "crimson-devil-union",
          name: "Crimson Devil Union",
          subtitle: "Ash-blond knight with Shadow Dragon familiar & Turbo Devil Awakening",
          author: "harsh121e3",
          tags: ["dark", "awakened", "fantasy"],
          mode: "dark",
          accent: "#EF233C",
          secondary: "#F59E0B",
          bg_base: "#09060A",
          bg_surface: "#150D12",
          familiar: "dragon",
          has_overdrive: true,
          size_kb: 2,
          download_url: "https://raw.githubusercontent.com/harsh121e3/spellbook-themes/main/themes/crimson-devil-union.spelltheme.json",
        },
      ];
    }
    return invoke<CommunityThemeEntry[]>("fetch_community_themes");
  },
  async installCommunityTheme(downloadUrl: string): Promise<SpellbookConfig> {
    if (!isTauri()) return structuredClone(mockConfig);
    return invoke<SpellbookConfig>("install_community_theme", { downloadUrl });
  },
  subscribeTelemetry(cb: (snap: TelemetrySnapshot) => void): () => void {
    if (!isTauri()) {
      const id = window.setInterval(async () => cb(await api.getTelemetry()), 1200);
      return () => window.clearInterval(id);
    }
    let disposed = false;
    let unlisten: (() => void) | null = null;
    listen<TelemetrySnapshot>("telemetry-tick", (ev) => !disposed && cb(ev.payload)).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  },
  subscribeConfig(cb: (cfg: SpellbookConfig) => void): () => void {
    if (!isTauri()) return () => {};
    let disposed = false;
    let unlisten: (() => void) | null = null;
    listen<SpellbookConfig>("config-changed", (ev) => !disposed && cb(ev.payload)).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  },
  subscribeDisplay(cb: (info: DisplayInfo) => void): () => void {
    if (!isTauri()) return () => {};
    let disposed = false;
    let unlisten: (() => void) | null = null;
    listen<DisplayInfo>("display-changed", (ev) => !disposed && cb(ev.payload)).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  },
  subscribeToast(cb: (toast: CoalescedToast) => void): () => void {
    if (!isTauri()) return () => {};
    let disposed = false;
    let unlisten: (() => void) | null = null;
    listen<CoalescedToast>("toast-event", (ev) => !disposed && cb(ev.payload)).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  },
  subscribeNavigate(cb: (page: string) => void): () => void {
    if (!isTauri()) return () => {};
    let disposed = false;
    let unlisten: (() => void) | null = null;
    listen<string>("navigate-page", (ev) => !disposed && cb(ev.payload)).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  },
  subscribeReplayAnimation(cb: () => void): () => void {
    if (!isTauri()) return () => {};
    let disposed = false;
    let unlisten: (() => void) | null = null;
    listen<boolean>("replay-startup-animation", () => !disposed && cb()).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  },
  subscribeStopAnimation(cb: () => void): () => void {
    if (!isTauri()) return () => {};
    let disposed = false;
    let unlisten: (() => void) | null = null;
    listen<boolean>("stop-startup-animation", () => !disposed && cb()).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  },
};
