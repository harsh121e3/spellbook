export type BuiltinThemeId =
  | "system"
  | "dark"
  | "light"
  | "material"
  | "liquid-glass"
  | "liquid-glass-light"
  | "neon-ronin"
  | "arcane"
  | "alabaster-wyrm"
  | "abyssal-deep"
  | "crimson-nocturne";

export type HomeLayout = "classic" | "focus" | "grimoire" | "cyber" | "zen" | "exclusive";

export type ThemeId = string;

export type CustomCardStyle = "minimal" | "glass" | "sharp" | "bordered" | "neon";
export type CustomParticleKind =
  | "none"
  | "sparks"
  | "embers"
  | "rain"
  | "ash"
  | "arcane"
  | "fireflies"
  | "data"
  | "glass"
  | "frost-scales"
  | "bubbles"
  | "petals";
export type CustomBatteryStyle = "standard" | "potion" | "core" | "minimal";
export type CustomFontStyle = "sans" | "geometric" | "serif" | "mono" | "blood" | "gothic" | "velvet" | "cyber";
export type CustomEmblemShape = "ring" | "hex" | "shield" | "diamond" | "star" | "none";
export type CustomEmblemAnim = "pulse" | "float" | "orbit" | "aura" | "spin" | "glitch" | "none";
export type BgGradientStyle = "radial" | "linear" | "mesh" | "solid";
export type BgPatternKind = "none" | "grid" | "dots" | "scanlines" | "hexgrid" | "diagonal";
export type CenterpieceMode = "mage-ring" | "mage" | "emblem";
export type MageVariant = "classic" | "cyber" | "hooded" | "royal";
export type MageHairStyle = "long" | "spiky" | "bob" | "hood";
export type MageHeadgear = "witch-hat" | "headband" | "horns" | "horns-headband" | "crown" | "visor" | "hood" | "none";
export type MageBackFx = "ribbons" | "devil-wings" | "halo" | "none";
export type MageWeapon = "staff" | "greatsword" | "katana" | "orb" | "none";
export type MageFaceMark = "none" | "anti-magic" | "scar" | "rune";
export type MageFamiliar = "none" | "wisp" | "dragon" | "fox" | "drone" | "slime";
export type MageExpression = "auto" | "calm" | "fierce" | "smug" | "sleepy";

export interface CustomTheme {
  id: string;
  name: string;
  subtitle: string;
  mode: "dark" | "light";
  accent: string;
  secondary: string;
  bg_base: string;
  bg_end?: string;
  bg_gradient_style?: BgGradientStyle;
  bg_gradient_angle?: number;
  bg_surface: string;
  text_primary_override?: string;
  text_muted_override?: string;
  border_color_override?: string;
  card_style: CustomCardStyle;
  card_opacity?: number;
  card_blur?: number;
  card_radius?: number;
  control_radius?: number;
  border_width?: number;
  border_opacity?: number;
  glow_intensity?: number;
  bg_pattern?: BgPatternKind;
  pattern_opacity?: number;
  particles: CustomParticleKind;
  particle_density?: number;
  particle_speed?: number;
  battery_style: CustomBatteryStyle;
  font_style: CustomFontStyle;
  custom_font_family?: string;
  wallpaper_file: string | null;
  wallpaper_opacity: number;
  wallpaper_blur: number;
  emblem_file: string | null;
  emblem_shape: CustomEmblemShape;
  emblem_anim?: CustomEmblemAnim;
  centerpiece_mode?: CenterpieceMode;
  mage_variant?: MageVariant;
  mage_hair_style?: MageHairStyle | "";
  mage_hair_hex?: string;
  mage_headgear?: MageHeadgear | "";
  mage_back_fx?: MageBackFx | "";
  mage_weapon?: MageWeapon | "";
  mage_face_mark?: MageFaceMark | "";
  mage_eye_left_hex?: string;
  mage_eye_right_hex?: string;
  mage_cloak_hex?: string;
  mage_trim_hex?: string;
  mage_familiar?: MageFamiliar | "";
  mage_expression?: MageExpression | "";
  mage_overdrive_enabled?: boolean;
  mage_overdrive_headgear?: MageHeadgear | "";
  mage_overdrive_back_fx?: MageBackFx | "";
  mage_overdrive_weapon?: MageWeapon | "";
  mage_overdrive_face_mark?: MageFaceMark | "";
  mage_overdrive_eye_hex?: string;
  label_silent?: string;
  label_balanced?: string;
  label_turbo?: string;
  label_ram?: string;
  label_storage?: string;
  label_battery?: string;
  label_cooling?: string;
  custom_css?: string;
  tagline: string;
  home_layout?: HomeLayout | "";
}

export type ScreenCorner = "top-left" | "top-right" | "bottom-left" | "bottom-right";
export type PerformanceMode = "balanced" | "turbo" | "silent" | "custom";
export type GpuMode = "eco" | "standard" | "ultimate" | "optimized";
export type FanChannel = "cpu" | "gpu" | "mid";
export type PowerSource = "battery" | "barrel" | "usbc";
export type VisualMode =
  | "default"
  | "racing"
  | "scenery"
  | "rts"
  | "fps"
  | "cinema"
  | "vivid"
  | "eyecare"
  | "disabled";

export type AuraMode =
  | "static"
  | "breathe"
  | "colorcycle"
  | "rainbow"
  | "star"
  | "rain"
  | "highlight"
  | "laser"
  | "ripple"
  | "strobe"
  | "comet"
  | "flash"
  | "heatmap"
  | "gpumode"
  | "battery"
  | "keypressripple"
  | "dualwave"
  | "tempgradient"
  | "ambientsync"
  | "audiopulse"
  | "aurora"
  | "heartbeat"
  | "ember"
  | "cyberflicker"
  | "typingheat";

export type CpuBoostMode =
  | "disabled"
  | "enabled"
  | "aggressive"
  | "efficient_enabled"
  | "efficient_aggressive";

export type AuraSpeed = "slow" | "normal" | "fast";

export interface FanPoint {
  temp_c: number;
  speed_pct: number;
}

export interface FanCurve {
  points: FanPoint[];
}

export interface PowerProfileConfig {
  spl_watts: number;
  sppt_watts: number;
  fppt_watts: number;
  cpu_temp_limit_c: number;
  gpu_boost_watts: number;
  gpu_temp_target_c: number;
  cpu_undervolt_mv: number;
  cpu_boost: CpuBoostMode;
  gpu_clock_limit_mhz: number;
  apply_custom_fans: boolean;
  cpu_fan: FanCurve;
  gpu_fan: FanCurve;
}

export interface AuraConfig {
  mode: AuraMode;
  speed: AuraSpeed;
  brightness: number;
  color1_hex: string;
  color2_hex: string;
  accent_sync: boolean;
  keycap_glow: boolean;
  keyboard_numpad: boolean;
  keyboard_iso: boolean;
  awake_keyboard: boolean;
  sleep_keyboard: boolean;
  boot_keyboard: boolean;
  lightbar_enabled: boolean;
}

export interface HudOverlayConfig {
  enabled: boolean;
  game_only: boolean;
  move_mode: boolean;
  corner: ScreenCorner;
  show_fps: boolean;
  show_temps: boolean;
  show_fans: boolean;
  show_ram_ring: boolean;
  show_mode: boolean;
  show_battery: boolean;
  scale_percent: number;
  opacity_percent: number;
  offset_x: number;
  offset_y: number;
  exclude_apps?: string[];
}

export interface NotificationConfig {
  enabled: boolean;
  location: ScreenCorner;
  duration_secs: number;
  show_progress: boolean;
  suppress_fullscreen: boolean;
  category_power: boolean;
  category_display: boolean;
  category_light: boolean;
  category_devices: boolean;
}

export interface HotkeyBindings {
  toggle_window: string;
  toggle_flyout: string;
  cycle_performance: string;
  cycle_gpu: string;
  toggle_refresh_rate: string;
  cycle_light_brightness: string;
  toggle_hud: string;
  toggle_battery_cap: string;
}

export interface PowerSourceAutoProfile {
  mode: PerformanceMode;
  refresh_rate_hz: number;
  light_brightness: number;
}

export interface AppAutomationRule {
  process_name: string;
  display_name?: string | null;
  exe_path?: string | null;
  mode: PerformanceMode;
  fan_preset?: string | null;
  refresh_rate_hz: number | null;
  keyboard_brightness: number | null;
  light_mode?: AuraMode | null;
  light_color_hex?: string | null;
  visual_mode?: VisualMode | null;
  theme?: ThemeId | null;
}

export interface AutomationConfig {
  enabled: boolean;
  paused: boolean;
  auto_switch_on_power: boolean;
  immersive_mode?: boolean;
  immersive_lighting?: "ambient" | "dim" | "off" | "keep";
  ac_profile: PowerSourceAutoProfile;
  battery_profile: PowerSourceAutoProfile;
  app_rules: AppAutomationRule[];
  hidden_games?: string[];
}

export interface SpellbookConfig {
  theme: ThemeId;
  home_layout?: HomeLayout;
  custom_accent_hex: string;
  custom_themes: CustomTheme[];
  performance_mode: PerformanceMode;
  gpu_mode: GpuMode;
  optimized_usbc?: boolean;
  charge_limit_percent: number;
  charge_once_to_100: boolean;
  screen_brightness: number;
  screen_auto_refresh: boolean;
  screen_overdrive: boolean;
  miniled_multizone: boolean;
  visual_mode: VisualMode;
  color_temp: number;
  touchpad_enabled: boolean;
  fn_lock: boolean;
  boot_sound: boolean;
  clamshell_mode?: boolean;
  kb_timeout_battery_secs?: number;
  kb_timeout_ac_secs?: number;
  start_with_windows: boolean;
  start_minimized: boolean;
  minimize_to_tray: boolean;
  startup_animation: boolean;
  startup_sound: boolean;
  silent_profile: PowerProfileConfig;
  balanced_profile: PowerProfileConfig;
  turbo_profile: PowerProfileConfig;
  custom_profile: PowerProfileConfig;
  aura: AuraConfig;
  hud: HudOverlayConfig;
  notifications: NotificationConfig;
  hotkeys: HotkeyBindings;
  automation: AutomationConfig;
}

export interface DisplayInfo {
  width: number;
  height: number;
  current_hz: number;
  available_hz: number[];
}

export interface DetectedDevice {
  name: string;
  vendor_id: string;
  product_id: string;
  kind: string;
}

export interface BatteryHealthInfo {
  design_capacity_mwh: number | null;
  full_charge_capacity_mwh: number | null;
  health_percent: number | null;
  cycle_count: number | null;
}

export interface AsusServiceInfo {
  name: string;
  display_name: string;
  state: string;
  start_mode: string;
  running: boolean;
}

export interface AsusServicesStatus {
  running_count: number;
  installed_count: number;
  services: AsusServiceInfo[];
}

export interface GameArtBundle {
  cover_data_url: string | null;
  hero_data_url: string | null;
  logo_data_url: string | null;
}

export interface InstalledGame {
  name: string;
  exe_name: string;
  exe_path: string;
  source: string;
  cover_data_url: string | null;
  hero_data_url?: string | null;
  logo_data_url?: string | null;
}

export type UpdateStatus = "outdated" | "up_to_date" | "not_installed";

export interface AsusUpdateItem {
  id: string;
  category: string;
  title: string;
  latest_version: string;
  installed_version: string | null;
  status: UpdateStatus;
  is_bios: boolean;
  release_date: string;
  file_size: string;
  download_url: string;
  sha256: string;
  downloaded_path: string | null;
}

export interface AsusUpdatesReport {
  model_short: string;
  current_bios: string;
  latest_bios: string | null;
  bios_update_available: boolean;
  outdated_count: number;
  up_to_date_count: number;
  download_folder: string;
  items: AsusUpdateItem[];
}

export interface HardwareCapabilities {
  acpi_connected: boolean;
  is_admin: boolean;
  is_amd_cpu: boolean;
  is_tuf_device?: boolean;
  is_nvidia_gpu?: boolean;
  is_amd_dgpu?: boolean;
  igpu_name?: string;
  dgpu_name?: string | null;
  device_model: string;
  bios_version: string;
  windows_accent_hex: string;
  aura_hid_present: boolean;
  supports_gpu_eco: boolean;
  supports_gpu_mux: boolean;
  supports_mid_fan: boolean;
  supports_overdrive: boolean;
  supports_miniled: boolean;
  supports_visual: boolean;
  pawn_status: string;
  cpu_brand: string;
  display: DisplayInfo;
  battery_health: BatteryHealthInfo;
  detected_devices: DetectedDevice[];
}

export interface GpuSwitchResult {
  config: SpellbookConfig;
  message: string;
  requires_reboot: boolean;
  confirmed_eco: boolean | null;
  hw_mux_ultimate: boolean | null;
}

export interface TempSample {
  cpu_c: number;
  gpu_c: number;
}

export interface ExternalDriveInfo {
  drive_letter: string;
  label: string;
  kind: string;
  file_system: string;
  used_gb: number;
  total_gb: number;
  free_gb: number;
  is_usb: boolean;
  is_removable: boolean;
}

export interface TelemetrySnapshot {
  cpu_temp_c: number | null;
  gpu_temp_c: number | null;
  cpu_watts: number | null;
  gpu_watts: number | null;
  cpu_watts_real: boolean;
  gpu_watts_real: boolean;
  cpu_usage_pct: number;
  gpu_usage_pct: number | null;
  gpu_core_clock_mhz: number | null;
  gpu_mem_clock_mhz: number | null;
  cpu_fan_rpm: number | null;
  gpu_fan_rpm: number | null;
  mid_fan_rpm: number | null;
  ram_used_mb: number;
  ram_total_mb: number;
  storage_used_gb: number;
  storage_total_gb: number;
  external_drives: ExternalDriveInfo[];
  battery_percent: number | null;
  battery_watts: number | null;
  battery_rate_watts: number | null;
  battery_remaining_mwh: number | null;
  battery_max_mwh: number | null;
  battery_time_remaining_secs: number | null;
  battery_is_charging: boolean;
  battery_is_discharging: boolean;
  power_source: PowerSource;
  screen_brightness: number;
  fps: number | null;
  fps_source: string;
  fps_history: number[];
  live_light_hex: string | null;
  audio_peak_pct: number;
  performance_mode: PerformanceMode;
  gpu_mode: GpuMode;
  hw_gpu_eco: boolean | null;
  hw_gpu_mux_ultimate: boolean | null;
  acpi_connected: boolean;
  is_fullscreen_active: boolean;
  foreground_process: string | null;
  active_auto_rule: string | null;
  manual_override_active: boolean;
  temp_history: TempSample[];
}

export interface CoalescedToast {
  key: string;
  category: "power" | "display" | "light" | "devices" | string;
  title: string;
  detail: string;
  progress_pct: number | null;
  target_page: string;
}

export interface HidGamepadInfo {
  path_key: string;
  product_name: string;
  manufacturer: string;
  vendor_id: string;
  product_id: string;
  family: string;
  connection_hint: string;
  usage_page: number;
  usage: number;
  known_macros: string[];
  raw_report_hex: string | null;
  active_hid_signals: string[];
}

export interface PrerequisitesStatus {
  acpi_connected: boolean;
  is_admin: boolean;
  pawn_status: string;
  has_ytdlp: boolean;
  has_ffmpeg: boolean;
  has_winget: boolean;
  supports_visual: boolean;
}

export interface PrerequisiteInstallResult {
  ok: boolean;
  message: string;
  status: PrerequisitesStatus;
  capabilities: HardwareCapabilities;
}

export interface AppUpdateInfo {
  current_version: string;
  latest_version: string;
  update_available: boolean;
  release_name: string;
  release_notes: string;
  release_url: string;
  asset_name: string | null;
  download_url: string | null;
  asset_size_bytes: number | null;
  published_at: string;
}

export interface GpuLockingApp {
  pid: number;
  name: string;
  vram_mb: number;
  can_terminate: boolean;
}

export interface CommunityThemeEntry {
  id: string;
  name: string;
  subtitle: string;
  author: string;
  tags: string[];
  mode: string;
  accent: string;
  secondary: string;
  bg_base: string;
  bg_surface: string;
  familiar: string;
  has_overdrive: boolean;
  size_kb: number;
  download_url: string;
}
