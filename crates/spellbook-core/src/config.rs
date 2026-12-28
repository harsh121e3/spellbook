//! Persistent configuration, all 11 themes, Light dual-colour & Accent Sync settings,
//! coalesced notifications, custom hotkey bindings with conflict validation, and
//! AC/Battery + Per-App automatic profile rules.

use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use crate::acpi::{GpuMode, PerformanceMode};
use crate::aura::{AuraMode, AuraSpeed};
use crate::fan::FanCurve;
use crate::power::CpuBoostMode;
use crate::visual::VisualMode;

/// Built-in minimal theme IDs (`"system"`, `"dark"`, `"light"`, `"material"`,
/// `"liquid-glass"`, `"liquid-glass-light"`, `"arcane"`) OR any user-created custom
/// theme ID (`"custom-..."`).
pub type ThemeId = String;

pub const BUILTIN_THEME_IDS: &[&str] = &[
    "system",
    "dark",
    "light",
    "material",
    "liquid-glass",
    "liquid-glass-light",
    "neon-ronin",
    "arcane",
    "alabaster-wyrm",
    "abyssal-deep",
    "crimson-nocturne",
];

pub fn is_builtin_theme(id: &str) -> bool {
    BUILTIN_THEME_IDS.contains(&id)
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct CustomTheme {
    pub id: String,
    pub name: String,
    pub subtitle: String,
    /// `"dark"` or `"light"`
    pub mode: String,
    pub accent: String,
    pub secondary: String,
    pub bg_base: String,
    /// Secondary background gradient stop (empty = auto-derived from `bg_base`)
    pub bg_end: String,
    /// `"radial"` | `"linear"` | `"mesh"` | `"solid"`
    pub bg_gradient_style: String,
    /// 0..=360 degrees for linear/mesh background gradient
    pub bg_gradient_angle: u16,
    pub bg_surface: String,
    /// Optional explicit text color overrides (empty = auto high-contrast)
    pub text_primary_override: String,
    pub text_muted_override: String,
    /// Optional explicit border color override (empty = auto from accent)
    pub border_color_override: String,
    /// `"minimal"` | `"glass"` | `"sharp"` | `"bordered"` | `"neon"`
    pub card_style: String,
    /// Power-user surface geometry & glass controls
    pub card_opacity: u8,         // 20..=100%
    pub card_blur: u8,            // 0..=32 px
    pub card_radius: u8,          // 0..=28 px
    pub control_radius: u8,       // 0..=20 px
    pub border_width: u8,         // 0..=30 (tenths of px, e.g. 10 = 1.0px, 15 = 1.5px)
    pub border_opacity: u8,       // 0..=100%
    pub glow_intensity: u8,       // 0..=100%
    /// Background texture pattern: `"none"` | `"grid"` | `"dots"` | `"scanlines"` | `"hexgrid"` | `"diagonal"`
    pub bg_pattern: String,
    pub pattern_opacity: u8,      // 0..=40%
    /// `"none"` | `"sparks"` | `"embers"` | `"rain"` | `"ash"` | `"arcane"` | `"fireflies"` | `"data"` | `"glass"`
    pub particles: String,
    pub particle_density: u8,     // 8..=80
    pub particle_speed: u8,       // 20..=300 (percentage, 100 = 1.0x)
    /// `"standard"` | `"potion"` | `"core"` | `"minimal"`
    pub battery_style: String,
    /// `"sans"` | `"geometric"` | `"serif"` | `"mono"`
    pub font_style: String,
    /// Optional installed Windows font name (e.g. "JetBrains Mono", "Poppins")
    pub custom_font_family: String,
    /// Optional image filename inside `%APPDATA%\Spellbook\themes\<id>\`
    pub wallpaper_file: Option<String>,
    /// 0..=65 percentage opacity for wallpaper overlay
    pub wallpaper_opacity: u8,
    /// 0..=24 px blur for wallpaper
    pub wallpaper_blur: u8,
    /// Optional custom PNG/SVG/WEBP/GIF emblem filename inside `%APPDATA%\Spellbook\themes\<id>\`
    pub emblem_file: Option<String>,
    /// `"ring"` | `"hex"` | `"shield"` | `"diamond"` | `"star"` | `"none"`
    pub emblem_shape: String,
    /// `"pulse"` | `"float"` | `"orbit"` | `"aura"` | `"spin"` | `"glitch"` | `"none"`
    pub emblem_anim: String,
    /// Centerpiece mode: `"mage-ring"` | `"mage"` | `"emblem"`
    pub centerpiece_mode: String,
    /// Code-drawn Spellbook Mage outfit base: `"classic"` | `"cyber"` | `"hooded"` | `"royal"`
    pub mage_variant: String,
    /// Modular theme-driven Code Mage parts (empty = derived from `mage_variant`)
    pub mage_hair_style: String,     // "long" | "spiky" | "bob" | "hood"
    pub mage_hair_hex: String,       // custom hair color hex
    pub mage_headgear: String,       // "witch-hat" | "headband" | "horns" | "horns-headband" | "crown" | "visor" | "hood" | "none"
    pub mage_back_fx: String,        // "ribbons" | "devil-wings" | "halo" | "none"
    pub mage_weapon: String,         // "staff" | "greatsword" | "katana" | "orb" | "none"
    pub mage_face_mark: String,      // "none" | "anti-magic" | "scar" | "rune"
    pub mage_eye_left_hex: String,   // viewer-left eye color override
    pub mage_eye_right_hex: String,  // viewer-right eye color override
    /// Optional custom cloak/hat & trim hex (empty = auto from accent/surface)
    pub mage_cloak_hex: String,
    pub mage_trim_hex: String,
    /// Floating familiar sidekick: "" | "none" | "wisp" | "dragon" | "fox" | "drone" | "slime"
    pub mage_familiar: String,
    /// Facial expression: "" | "auto" | "calm" | "fierce" | "smug" | "sleepy"
    pub mage_expression: String,
    /// Hardware-reactive Awakened / Overdrive form (activates on Turbo / Gaming / high load)
    pub mage_overdrive_enabled: bool,
    pub mage_overdrive_headgear: String,
    pub mage_overdrive_back_fx: String,
    pub mage_overdrive_weapon: String,
    pub mage_overdrive_face_mark: String,
    pub mage_overdrive_eye_hex: String,
    /// Optional custom mode & vitals labels (empty = standard minimal labels)
    pub label_silent: String,
    pub label_balanced: String,
    pub label_turbo: String,
    pub label_ram: String,
    pub label_storage: String,
    pub label_battery: String,
    pub label_cooling: String,
    /// Optional raw CSS overrides for power users
    pub custom_css: String,
    pub tagline: String,
    /// Optional matched Home Dashboard layout (`""` = inherit global, or `"classic"|"focus"|"grimoire"|"cyber"|"zen"`)
    pub home_layout: String,
}

impl Default for CustomTheme {
    fn default() -> Self {
        Self {
            id: "custom-minimal".to_string(),
            name: "Custom Theme".to_string(),
            subtitle: "Personal minimal theme".to_string(),
            mode: "dark".to_string(),
            accent: "#6EA8FF".to_string(),
            secondary: "#5EEAD4".to_string(),
            bg_base: "#0B0E14".to_string(),
            bg_end: String::new(),
            bg_gradient_style: "radial".to_string(),
            bg_gradient_angle: 135,
            bg_surface: "#141924".to_string(),
            text_primary_override: String::new(),
            text_muted_override: String::new(),
            border_color_override: String::new(),
            card_style: "minimal".to_string(),
            card_opacity: 88,
            card_blur: 14,
            card_radius: 14,
            control_radius: 10,
            border_width: 10,
            border_opacity: 22,
            glow_intensity: 34,
            bg_pattern: "none".to_string(),
            pattern_opacity: 10,
            particles: "none".to_string(),
            particle_density: 24,
            particle_speed: 100,
            battery_style: "standard".to_string(),
            font_style: "sans".to_string(),
            custom_font_family: String::new(),
            wallpaper_file: None,
            wallpaper_opacity: 22,
            wallpaper_blur: 2,
            emblem_file: None,
            emblem_shape: "ring".to_string(),
            emblem_anim: "pulse".to_string(),
            centerpiece_mode: "mage-ring".to_string(),
            mage_variant: "classic".to_string(),
            mage_hair_style: String::new(),
            mage_hair_hex: String::new(),
            mage_headgear: String::new(),
            mage_back_fx: String::new(),
            mage_weapon: String::new(),
            mage_face_mark: String::new(),
            mage_eye_left_hex: String::new(),
            mage_eye_right_hex: String::new(),
            mage_cloak_hex: String::new(),
            mage_trim_hex: String::new(),
            mage_familiar: String::new(),
            mage_expression: String::new(),
            mage_overdrive_enabled: false,
            mage_overdrive_headgear: String::new(),
            mage_overdrive_back_fx: String::new(),
            mage_overdrive_weapon: String::new(),
            mage_overdrive_face_mark: String::new(),
            mage_overdrive_eye_hex: String::new(),
            label_silent: String::new(),
            label_balanced: String::new(),
            label_turbo: String::new(),
            label_ram: String::new(),
            label_storage: String::new(),
            label_battery: String::new(),
            label_cooling: String::new(),
            custom_css: String::new(),
            tagline: String::new(),
            home_layout: String::new(),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "kebab-case")]
pub enum ScreenCorner {
    TopLeft,
    #[default]
    TopRight,
    BottomLeft,
    BottomRight,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct PowerProfileConfig {
    pub spl_watts: u16,
    pub sppt_watts: u16,
    pub fppt_watts: u16,
    pub cpu_temp_limit_c: u8,
    pub gpu_boost_watts: u8,
    pub gpu_temp_target_c: u8,
    /// Ryzen Curve Optimizer all-core undervolt offset (`-30..=0`, `0` = off)
    pub cpu_undervolt_mv: i16,
    /// Windows Processor Performance Boost Mode
    pub cpu_boost: CpuBoostMode,
    /// Optional NVIDIA core boost clock cap in MHz (`0` = stock unlimited, `600..=2800`)
    pub gpu_clock_limit_mhz: u32,
    pub apply_custom_fans: bool,
    pub cpu_fan: FanCurve,
    pub gpu_fan: FanCurve,
}

impl Default for PowerProfileConfig {
    fn default() -> Self {
        Self::balanced()
    }
}

impl PowerProfileConfig {
    pub fn silent() -> Self {
        Self {
            spl_watts: 35,
            sppt_watts: 45,
            fppt_watts: 55,
            cpu_temp_limit_c: 82,
            gpu_boost_watts: 5,
            gpu_temp_target_c: 78,
            cpu_undervolt_mv: 0,
            cpu_boost: CpuBoostMode::Disabled,
            gpu_clock_limit_mhz: 0,
            apply_custom_fans: false,
            cpu_fan: FanCurve::silent_cpu(),
            gpu_fan: FanCurve::whisper_gpu(),
        }
    }

    pub fn balanced() -> Self {
        Self {
            spl_watts: 65,
            sppt_watts: 80,
            fppt_watts: 95,
            cpu_temp_limit_c: 90,
            gpu_boost_watts: 15,
            gpu_temp_target_c: 82,
            cpu_undervolt_mv: 0,
            cpu_boost: CpuBoostMode::EfficientAggressive,
            gpu_clock_limit_mhz: 0,
            apply_custom_fans: false,
            cpu_fan: FanCurve::balanced_cpu(),
            gpu_fan: FanCurve::balanced_gpu(),
        }
    }

    pub fn turbo() -> Self {
        Self {
            spl_watts: 90,
            sppt_watts: 115,
            fppt_watts: 135,
            cpu_temp_limit_c: 95,
            gpu_boost_watts: 25,
            gpu_temp_target_c: 87,
            cpu_undervolt_mv: 0,
            cpu_boost: CpuBoostMode::Aggressive,
            gpu_clock_limit_mhz: 0,
            apply_custom_fans: false,
            cpu_fan: FanCurve::turbo_cpu(),
            gpu_fan: FanCurve::balanced_gpu(),
        }
    }
}

fn default_hud_exclude_apps() -> Vec<String> {
    [
        "chrome.exe",
        "msedge.exe",
        "firefox.exe",
        "brave.exe",
        "opera.exe",
        "vlc.exe",
        "mpv.exe",
        "explorer.exe",
    ]
    .into_iter()
    .map(String::from)
    .collect()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct HudOverlayConfig {
    pub enabled: bool,
    pub game_only: bool,
    pub move_mode: bool,
    pub corner: ScreenCorner,
    pub show_fps: bool,
    pub show_temps: bool,
    pub show_fans: bool,
    pub show_ram_ring: bool,
    pub show_mode: bool,
    pub show_battery: bool,
    pub scale_percent: u16,
    pub opacity_percent: u8,
    pub offset_x: i32,
    pub offset_y: i32,
    #[serde(default = "default_hud_exclude_apps")]
    pub exclude_apps: Vec<String>,
}

impl HudOverlayConfig {
    /// Returns true if `foreground_proc` matches any excluded executable (e.g. fullscreen browser/media player).
    pub fn is_excluded_process(&self, foreground_proc: Option<&str>) -> bool {
        let Some(proc_name) = foreground_proc.map(|s| s.trim().to_ascii_lowercase()) else {
            return false;
        };
        if proc_name.is_empty() {
            return false;
        }
        let proc_stem = proc_name.strip_suffix(".exe").unwrap_or(&proc_name);
        self.exclude_apps.iter().any(|entry| {
            let e = entry.trim().to_ascii_lowercase();
            if e.is_empty() {
                return false;
            }
            let e_stem = e.strip_suffix(".exe").unwrap_or(&e);
            proc_name == e || proc_stem == e_stem
        })
    }
}

impl Default for HudOverlayConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            game_only: false,
            move_mode: false,
            corner: ScreenCorner::TopRight,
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
            exclude_apps: default_hud_exclude_apps(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AuraConfig {
    pub mode: AuraMode,
    pub speed: AuraSpeed,
    pub brightness: u8,
    /// Primary (Base) colour
    pub color1_hex: String,
    /// Secondary (Ripple / Target) colour
    pub color2_hex: String,
    /// Sync keyboard colour with active Windows/Material accent
    pub accent_sync: bool,
    /// Subtle halo glow around keycaps in preview & hardware accent
    pub keycap_glow: bool,
    pub keyboard_numpad: bool,
    pub keyboard_iso: bool,
    pub awake_keyboard: bool,
    pub sleep_keyboard: bool,
    pub boot_keyboard: bool,
    pub lightbar_enabled: bool,
}

impl Default for AuraConfig {
    fn default() -> Self {
        Self {
            mode: AuraMode::Static,
            speed: AuraSpeed::Normal,
            brightness: 2,
            color1_hex: "#FFFFFF".to_string(),
            color2_hex: "#FF2E4C".to_string(),
            accent_sync: false,
            keycap_glow: true,
            keyboard_numpad: true,
            keyboard_iso: false,
            awake_keyboard: true,
            sleep_keyboard: false,
            boot_keyboard: true,
            lightbar_enabled: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct NotificationConfig {
    pub enabled: bool,
    pub location: ScreenCorner,
    pub duration_secs: u8,
    pub show_progress: bool,
    pub suppress_fullscreen: bool,
    pub category_power: bool,
    pub category_display: bool,
    pub category_light: bool,
    pub category_devices: bool,
}

impl Default for NotificationConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            location: ScreenCorner::BottomRight,
            duration_secs: 3,
            show_progress: true,
            suppress_fullscreen: true,
            category_power: true,
            category_display: true,
            category_light: true,
            category_devices: true,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct HotkeyBindings {
    pub toggle_window: String,
    pub toggle_flyout: String,
    pub cycle_performance: String,
    pub cycle_gpu: String,
    pub toggle_refresh_rate: String,
    pub cycle_light_brightness: String,
    pub toggle_hud: String,
    pub toggle_battery_cap: String,
}

impl Default for HotkeyBindings {
    fn default() -> Self {
        Self {
            toggle_window: "Ctrl+Alt+S".to_string(),
            toggle_flyout: "Ctrl+Alt+Q".to_string(),
            cycle_performance: "Ctrl+Alt+F5".to_string(),
            cycle_gpu: "Ctrl+Alt+G".to_string(),
            toggle_refresh_rate: "Ctrl+Alt+R".to_string(),
            cycle_light_brightness: "Ctrl+Alt+L".to_string(),
            toggle_hud: "Ctrl+Alt+O".to_string(),
            toggle_battery_cap: "Ctrl+Alt+B".to_string(),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ParsedHotkey {
    pub modifiers: u32, // MOD_ALT=1, MOD_CONTROL=2, MOD_SHIFT=4, MOD_WIN=8
    pub vk: u32,
}

const RESERVED_SHORTCUTS: &[&str] = &[
    "ctrl+c", "ctrl+v", "ctrl+x", "ctrl+z", "ctrl+y", "ctrl+a", "ctrl+s", "ctrl+p", "ctrl+f",
    "ctrl+w", "ctrl+t", "alt+f4", "alt+tab", "ctrl+alt+del",
];

pub fn parse_hotkey_combo(combo: &str) -> Result<ParsedHotkey, String> {
    let trimmed = combo.trim();
    if trimmed.is_empty() {
        return Err("Keybind cannot be empty".to_string());
    }
    let lower = trimmed.to_ascii_lowercase().replace(' ', "");
    if RESERVED_SHORTCUTS.contains(&lower.as_str()) {
        return Err(format!("'{trimmed}' is reserved for standard system/typing shortcuts"));
    }

    let parts: Vec<&str> = trimmed.split('+').map(|s| s.trim()).filter(|s| !s.is_empty()).collect();
    if parts.len() < 2 {
        return Err("Keybind must include at least one modifier (Ctrl, Alt, or Shift) + a key".to_string());
    }

    let mut mods = 0u32;
    for &m in &parts[..parts.len() - 1] {
        match m.to_ascii_lowercase().as_str() {
            "ctrl" | "control" => mods |= 0x0002,
            "alt" => mods |= 0x0001,
            "shift" => mods |= 0x0004,
            "win" | "super" => mods |= 0x0008,
            other => return Err(format!("Unknown modifier '{other}'")),
        }
    }
    if mods == 0 {
        return Err("Keybind must include Ctrl, Alt, or Shift".to_string());
    }

    let key = parts[parts.len() - 1].to_ascii_uppercase();
    let vk = if key.len() == 1 {
        let ch = key.as_bytes()[0];
        if ch.is_ascii_alphanumeric() {
            // Require two modifiers (e.g. Ctrl+Alt or Ctrl+Shift) for alphanumeric keys to protect typing/app shortcuts
            if mods.count_ones() < 2 {
                return Err("Letter/number hotkeys require two modifiers (e.g. Ctrl+Alt+Key) to avoid conflicts".to_string());
            }
            ch as u32
        } else {
            return Err(format!("Unsupported key '{key}'"));
        }
    } else if let Some(num_str) = key.strip_prefix('F') {
        let num: u32 = num_str.parse().map_err(|_| format!("Invalid function key '{key}'"))?;
        if !(1..=12).contains(&num) {
            return Err("Function key must be F1–F12".to_string());
        }
        0x70 + (num - 1) // VK_F1..VK_F12
    } else {
        return Err(format!("Unsupported key '{key}'"));
    };

    Ok(ParsedHotkey { modifiers: mods, vk })
}

impl HotkeyBindings {
    pub fn validate(&self) -> Result<(), String> {
        let all = [
            ("Toggle Spellbook", &self.toggle_window),
            ("Toggle Mini HUD Flyout", &self.toggle_flyout),
            ("Cycle Performance Mode", &self.cycle_performance),
            ("Cycle GPU Mode", &self.cycle_gpu),
            ("Toggle Display Hz", &self.toggle_refresh_rate),
            ("Cycle Light Brightness", &self.cycle_light_brightness),
            ("Toggle Floating HUD", &self.toggle_hud),
            ("Toggle Battery Cap", &self.toggle_battery_cap),
        ];

        let mut seen = HashSet::new();
        for (label, combo) in all {
            if combo.trim().is_empty() {
                continue;
            }
            let parsed = parse_hotkey_combo(combo).map_err(|e| format!("{label}: {e}"))?;
            if !seen.insert((parsed.modifiers, parsed.vk)) {
                return Err(format!("Duplicate hotkey conflict on '{combo}' ({label})"));
            }
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct PowerSourceAutoProfile {
    pub mode: PerformanceMode,
    pub refresh_rate_hz: u32,
    pub light_brightness: u8,
}

impl Default for PowerSourceAutoProfile {
    fn default() -> Self {
        Self {
            mode: PerformanceMode::Balanced,
            refresh_rate_hz: 144,
            light_brightness: 2,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AppAutomationRule {
    pub process_name: String,
    pub display_name: Option<String>,
    /// Full executable or shortcut path so custom games can be launched directly with Play
    pub exe_path: Option<String>,
    pub mode: PerformanceMode,
    pub fan_preset: Option<String>,
    pub refresh_rate_hz: Option<u32>,
    pub keyboard_brightness: Option<u8>,
    pub light_mode: Option<AuraMode>,
    pub light_color_hex: Option<String>,
    pub visual_mode: Option<VisualMode>,
    pub theme: Option<ThemeId>,
}

impl Default for AppAutomationRule {
    fn default() -> Self {
        Self {
            process_name: String::new(),
            display_name: None,
            exe_path: None,
            mode: PerformanceMode::Turbo,
            fan_preset: None,
            refresh_rate_hz: Some(144),
            keyboard_brightness: None,
            light_mode: None,
            light_color_hex: None,
            visual_mode: None,
            theme: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AutomationConfig {
    pub enabled: bool,
    pub paused: bool,
    /// Only switch Power / Refresh Rate / Keyboard Light on AC <-> Battery plug/unplug when true.
    /// Defaults to `false` so unplugging the charger never unexpectedly overrides user settings.
    pub auto_switch_on_power: bool,
    /// In-Game Immersive Mode: automatically syncs/dims keyboard RGB, boosts panel Hz + Overdrive,
    /// and silences distractions whenever ANY fullscreen game runs — then restores cleanly on exit.
    pub immersive_mode: bool,
    /// Keyboard lighting behavior during Immersive Mode: `"ambient"` | `"dim"` | `"off"` | `"keep"`.
    pub immersive_lighting: String,
    pub ac_profile: PowerSourceAutoProfile,
    pub battery_profile: PowerSourceAutoProfile,
    pub app_rules: Vec<AppAutomationRule>,
    /// Lowercased executable names hidden by the user from the Game Library shelf
    pub hidden_games: Vec<String>,
}

impl Default for AutomationConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            paused: false,
            auto_switch_on_power: false,
            immersive_mode: false,
            immersive_lighting: "ambient".to_string(),
            ac_profile: PowerSourceAutoProfile {
                mode: PerformanceMode::Balanced,
                refresh_rate_hz: 144,
                light_brightness: 2,
            },
            battery_profile: PowerSourceAutoProfile {
                mode: PerformanceMode::Silent,
                refresh_rate_hz: 60,
                light_brightness: 1,
            },
            app_rules: vec![],
            hidden_games: vec![],
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct SpellbookConfig {
    pub theme: ThemeId,
    /// Home dashboard layout: `"classic"` | `"focus"` | `"grimoire"` | `"cyber"` | `"zen"`
    pub home_layout: String,
    pub custom_accent_hex: String,
    pub custom_themes: Vec<CustomTheme>,
    pub performance_mode: PerformanceMode,
    pub gpu_mode: GpuMode,
    /// When true, Optimized GPU mode also keeps dGPU in Eco when plugged into a USB-C PD charger
    pub optimized_usbc: bool,
    pub charge_limit_percent: u8,
    /// Temporarily overrides charge limit to 100% until full, then restores `charge_limit_percent`
    pub charge_once_to_100: bool,
    pub screen_brightness: u8,
    pub screen_auto_refresh: bool,
    pub screen_overdrive: bool,
    pub miniled_multizone: bool,
    pub visual_mode: VisualMode,
    pub color_temp: u8,
    pub touchpad_enabled: bool,
    pub fn_lock: bool,
    pub boot_sound: bool,
    /// Keeps laptop awake when lid is closed while plugged into AC power (external monitors stay live)
    pub clamshell_mode: bool,
    /// Automatically turns off keyboard backlight after N idle seconds on Battery (0 = disabled)
    pub kb_timeout_battery_secs: u16,
    /// Automatically turns off keyboard backlight after N idle seconds on AC (0 = disabled)
    pub kb_timeout_ac_secs: u16,
    pub start_with_windows: bool,
    pub start_minimized: bool,
    pub minimize_to_tray: bool,
    pub startup_animation: bool,
    pub startup_sound: bool,
    pub silent_profile: PowerProfileConfig,
    pub balanced_profile: PowerProfileConfig,
    pub turbo_profile: PowerProfileConfig,
    pub custom_profile: PowerProfileConfig,
    #[serde(alias = "light")]
    pub aura: AuraConfig,
    pub hud: HudOverlayConfig,
    pub notifications: NotificationConfig,
    pub hotkeys: HotkeyBindings,
    pub automation: AutomationConfig,
}

impl Default for SpellbookConfig {
    fn default() -> Self {
        Self {
            theme: "dark".to_string(),
            home_layout: "classic".to_string(),
            custom_accent_hex: "#7AAEFF".to_string(),
            custom_themes: Vec::new(),
            performance_mode: PerformanceMode::Balanced,
            gpu_mode: GpuMode::Standard,
            optimized_usbc: false,
            charge_limit_percent: 80,
            charge_once_to_100: false,
            screen_brightness: 75,
            screen_auto_refresh: false,
            screen_overdrive: true,
            miniled_multizone: false,
            visual_mode: VisualMode::Default,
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
            silent_profile: PowerProfileConfig::silent(),
            balanced_profile: PowerProfileConfig::balanced(),
            turbo_profile: PowerProfileConfig::turbo(),
            custom_profile: PowerProfileConfig::balanced(),
            aura: AuraConfig::default(),
            hud: HudOverlayConfig::default(),
            notifications: NotificationConfig::default(),
            hotkeys: HotkeyBindings::default(),
            automation: AutomationConfig::default(),
        }
    }
}

impl SpellbookConfig {
    pub fn config_path() -> PathBuf {
        let base = std::env::var_os("APPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from("."));
        base.join("Spellbook").join("config.json")
    }

    pub fn load() -> Self {
        let path = Self::config_path();
        let mut cfg: Self = match fs::read_to_string(&path) {
            Ok(raw) => serde_json::from_str(raw.trim_start_matches('\u{feff}')).unwrap_or_default(),
            Err(_) => Self::default(),
        };
        let valid_theme = is_builtin_theme(&cfg.theme)
            || cfg.custom_themes.iter().any(|t| t.id == cfg.theme);
        if !valid_theme {
            cfg.theme = "dark".to_string();
        }
        cfg
    }

    pub fn save(&self) -> Result<(), String> {
        let path = Self::config_path();
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let json = serde_json::to_string_pretty(self).map_err(|e| e.to_string())?;
        let tmp = path.with_extension("json.tmp");
        fs::write(&tmp, &json).map_err(|e| e.to_string())?;
        fs::rename(&tmp, &path)
            .or_else(|_| fs::write(&path, &json))
            .map_err(|e| e.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn all_themes_serialize_roundtrip() {
        for &theme in BUILTIN_THEME_IDS {
            let mut cfg = SpellbookConfig::default();
            cfg.theme = theme.to_string();
            let raw = serde_json::to_string(&cfg).unwrap();
            let parsed: SpellbookConfig = serde_json::from_str(&raw).unwrap();
            assert_eq!(parsed.theme, theme);
        }

        let mut cfg = SpellbookConfig::default();
        let ct = CustomTheme {
            id: "custom-tokyo".to_string(),
            name: "Tokyo Minimal".to_string(),
            ..CustomTheme::default()
        };
        cfg.custom_themes.push(ct.clone());
        cfg.theme = ct.id.clone();
        let raw = serde_json::to_string(&cfg).unwrap();
        let parsed: SpellbookConfig = serde_json::from_str(&raw).unwrap();
        assert_eq!(parsed.theme, "custom-tokyo");
        assert_eq!(parsed.custom_themes.len(), 1);
        assert_eq!(parsed.custom_themes[0].name, "Tokyo Minimal");
    }

    #[test]
    fn hotkey_conflict_and_typing_guard_work() {
        assert!(HotkeyBindings::default().validate().is_ok());
        assert!(parse_hotkey_combo("Ctrl+C").is_err());
        assert!(parse_hotkey_combo("A").is_err());
        assert!(parse_hotkey_combo("Ctrl+S").is_err());
        assert!(parse_hotkey_combo("Ctrl+Alt+K").is_ok());
        assert!(parse_hotkey_combo("Alt+F6").is_ok());

        let mut dup = HotkeyBindings::default();
        dup.toggle_hud = dup.toggle_window.clone();
        assert!(dup.validate().is_err());
    }

    #[test]
    fn hud_exclude_list_matches_case_insensitively() {
        let hud = HudOverlayConfig::default();
        assert!(hud.is_excluded_process(Some("Chrome.EXE")));
        assert!(hud.is_excluded_process(Some("msedge")));
        assert!(hud.is_excluded_process(Some("vlc.exe")));
        assert!(!hud.is_excluded_process(Some("EldenRing.exe")));
        assert!(!hud.is_excluded_process(None));
    }
}
