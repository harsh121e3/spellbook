//! `spellbook-core` — Pure-Rust ASUS hardware control backend modeled on `seerge/g-helper`.

pub mod acpi;
pub mod asus_events;
pub mod audio;
pub mod aura;
pub mod automation;
pub mod config;
pub mod display;
pub mod fan;
pub mod fps;
pub mod game_covers;
pub mod gamepad_hid;
pub mod intel;
pub mod light_engine;
pub mod nvml;
pub mod pawn;
pub mod power;
pub mod ryzen;
pub mod services;
pub mod system_info;
pub mod telemetry;
pub mod updates;
pub mod visual;

use std::collections::VecDeque;
use std::fs::OpenOptions;
use std::io::Write;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime};

use hidapi::HidApi;
use serde::{Deserialize, Serialize};
use sysinfo::System;

use crate::acpi::{dev, AsusAcpi, FanChannel, GpuMode, PerformanceMode};
use crate::aura::{apply_aura, has_aura_hid_device, set_keyboard_brightness_only, AuraMode};
use crate::automation::{AutoApplyAction, AutomationEngine};
use crate::config::{
    AuraConfig, AutomationConfig, CustomTheme, HotkeyBindings, HudOverlayConfig,
    NotificationConfig, PowerProfileConfig, SpellbookConfig, ThemeId,
};
use crate::display::{query_primary_display, set_primary_refresh_rate, DisplayInfo};
use crate::fan::FanCurve;
use crate::pawn::{PawnIo, PawnStatus};
use crate::services::AsusServicesStatus;
use crate::system_info::{
    browse_for_game_exe, ensure_high_perf_gpu_preference, get_lcd_brightness,
    get_start_with_windows, get_user_idle_secs, is_process_elevated, is_process_running_by_name,
    is_protected_system_process, launch_game_exe, list_running_app_exes,
    pin_lively_wallpaper_to_igpu, pin_self_to_igpu, query_battery_health,
    query_device_model_and_bios, query_gpu_inventory, query_nvidia_dgpu_pnp_status,
    query_process_name_by_pid, query_windows_accent_hex, recover_nvidia_dgpu_pnp,
    repair_autostart_task_if_needed, restart_nvidia_container_services,
    resume_lively_after_gpu_switch, scan_installed_games, set_clamshell_mode, set_lcd_brightness,
    set_start_with_windows, stop_nvidia_container_services, suspend_lively_for_gpu_switch,
    terminate_user_process, BatteryHealthInfo, GpuInventory, InstalledGame,
};
use crate::telemetry::{
    logical_drives_bitmask, open_drive_in_explorer, read_power_source, sample_storage_and_drives,
    sample_telemetry_with_visibility, ExternalDriveInfo, PowerSource, TelemetrySnapshot,
    TempSample,
};
use crate::visual::{apply_visual, is_splendid_available, VisualMode};

pub fn append_log(line: &str) {
    let base = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    let dir = base.join("Spellbook");
    let _ = std::fs::create_dir_all(&dir);
    if let Ok(mut f) = OpenOptions::new()
        .create(true)
        .append(true)
        .open(dir.join("spellbook.log"))
    {
        let _ = writeln!(f, "{line}");
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DetectedDevice {
    pub name: String,
    pub vendor_id: String,
    pub product_id: String,
    pub kind: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HardwareCapabilities {
    pub acpi_connected: bool,
    pub is_admin: bool,
    pub is_amd_cpu: bool,
    pub is_tuf_device: bool,
    pub is_nvidia_gpu: bool,
    pub is_amd_dgpu: bool,
    pub igpu_name: String,
    pub dgpu_name: Option<String>,
    pub device_model: String,
    pub bios_version: String,
    pub windows_accent_hex: String,
    pub aura_hid_present: bool,
    pub supports_gpu_eco: bool,
    pub supports_gpu_mux: bool,
    pub supports_mid_fan: bool,
    pub supports_overdrive: bool,
    pub supports_miniled: bool,
    pub supports_visual: bool,
    pub pawn_status: String,
    pub cpu_brand: String,
    pub display: DisplayInfo,
    pub battery_health: BatteryHealthInfo,
    pub detected_devices: Vec<DetectedDevice>,
}

/// Active process holding the dedicated GPU awake (prevents Eco power-off).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GpuLockingApp {
    pub pid: u32,
    pub name: String,
    pub vram_mb: u32,
    pub can_terminate: bool,
}

/// Detailed outcome returned when switching GPU modes (Eco / Standard / Optimized / Ultimate).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GpuSwitchResult {
    pub config: SpellbookConfig,
    pub message: String,
    pub requires_reboot: bool,
    pub confirmed_eco: Option<bool>,
    pub hw_mux_ultimate: Option<bool>,
}

/// Notification payload emitted by background watchers (Optimized GPU, Auto Refresh, Charge Once).
#[derive(Debug, Clone)]
pub struct WatcherNotice {
    pub key: String,
    pub category: String,
    pub title: String,
    pub detail: String,
    pub progress_pct: Option<u8>,
    pub target_page: String,
    pub updated_config: SpellbookConfig,
}

struct StorageCache {
    primary_gb: (f32, f32),
    external_drives: Vec<ExternalDriveInfo>,
    last_mask: u32,
    last_refresh: Instant,
}

#[derive(Debug, Clone)]
struct PreGameSnapshot {
    mode: PerformanceMode,
    apply_custom_fans: bool,
    cpu_fan: FanCurve,
    gpu_fan: FanCurve,
    refresh_rate_hz: u32,
    screen_overdrive: bool,
    aura: AuraConfig,
    visual_mode: VisualMode,
    color_temp: u8,
    theme: ThemeId,
}

struct GpuSwitchGuard<'a>(&'a AtomicBool);
impl Drop for GpuSwitchGuard<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

/// Thread-safe backend state shared across Tauri commands, HUD, hotkeys, and automation.
pub struct SpellbookBackend {
    pub acpi: AsusAcpi,
    config: Mutex<SpellbookConfig>,
    sys: Mutex<System>,
    history: Mutex<VecDeque<TempSample>>,
    fps_history: Mutex<VecDeque<u32>>,
    automation: Mutex<AutomationEngine>,
    pre_game_snapshot: Mutex<Option<PreGameSnapshot>>,
    last_windows_accent: Mutex<String>,
    storage_cache: Mutex<StorageCache>,
    latest_telemetry: Mutex<Option<TelemetrySnapshot>>,
    cached_capabilities: Mutex<Option<HardwareCapabilities>>,
    last_power_on_ac: Mutex<Option<bool>>,
    last_power_source: Mutex<Option<PowerSource>>,
    pending_eco_switch: Mutex<Option<(bool, Instant)>>,
    gpu_switch_in_progress: AtomicBool,
    last_cap_assert: Mutex<Instant>,
    boot_cap_reasserted: Mutex<bool>,
    last_wall_tick: Mutex<(SystemTime, Instant)>,
    kb_idle_dimmed: Mutex<bool>,
    started_at: Instant,
    is_amd_cpu: bool,
    gpu_inventory: GpuInventory,
}

impl SpellbookBackend {
    /// Returns whether Optimized GPU mode should engage Eco for a given power source
    /// (always on Battery; also on USB-C PD chargers when `optimized_usbc` is enabled).
    pub fn should_use_eco_in_optimized(cfg: &SpellbookConfig, ps: PowerSource) -> bool {
        ps == PowerSource::Battery || (cfg.optimized_usbc && ps == PowerSource::UsbC)
    }

    pub fn new() -> Self {
        let acpi = AsusAcpi::connect();
        let mut config = SpellbookConfig::load();
        // Never leave the Floating HUD stuck in drag/move mode across restarts
        config.hud.move_mode = false;
        config.start_with_windows = get_start_with_windows();

        let mut sys = System::new();
        sys.refresh_cpu_all();
        sys.refresh_memory();
        let cpu_brand = sys
            .cpus()
            .first()
            .map(|c| c.brand().trim().to_string())
            .unwrap_or_default();
        let is_amd_cpu = cpu_brand.to_ascii_lowercase().contains("amd")
            || cpu_brand.to_ascii_lowercase().contains("ryzen");
        let gpu_inventory = query_gpu_inventory(is_amd_cpu);

        // Background startup hygiene:
        // 1) Pin Spellbook.exe & Lively Wallpaper executables to Power Saving (iGPU)
        // 2) Auto-repair legacy Task Scheduler autostart tasks that blocked startup on battery!
        let startup_enabled = config.start_with_windows;
        let startup_minimized = config.start_minimized;
        std::thread::spawn(move || {
            let _ = pin_self_to_igpu();
            let pinned = pin_lively_wallpaper_to_igpu(None);
            if pinned > 0 {
                append_log(&format!(
                    "Pinned {pinned} Lively Wallpaper executable(s) to Power Saving (iGPU)"
                ));
            }
            if startup_enabled && repair_autostart_task_if_needed(startup_minimized) {
                append_log(
                    "Auto-repaired Windows Autostart task (enabled battery startup + unlimited runtime)",
                );
            }
        });

        let (initial_ps, _) = read_power_source(&acpi);
        let initial_on_ac = initial_ps != PowerSource::Battery;

        if acpi.is_connected() {
            let _ = acpi.device_init();
            let mux_ult = acpi.get_gpu_mux_ultimate();
            let eco_flag = acpi.get_gpu_eco();
            // Match g-helper GPUModeControl.InitGPUMode: MUX=0 means Ultimate takes precedence
            if mux_ult == Some(true) {
                config.gpu_mode = GpuMode::Ultimate;
            } else if config.gpu_mode == GpuMode::Optimized {
                // Enforce Optimized state on startup: Eco on battery (and optional USB-C), Standard on AC
                let want_eco = Self::should_use_eco_in_optimized(&config, initial_ps);
                if eco_flag != Some(want_eco) {
                    if want_eco {
                        crate::nvml::shutdown_for_eco();
                    }
                    let _ = acpi.set_gpu_eco(want_eco);
                }
            } else if eco_flag == Some(true) {
                config.gpu_mode = GpuMode::Eco;
            } else if eco_flag == Some(false)
                && (config.gpu_mode == GpuMode::Eco || config.gpu_mode == GpuMode::Ultimate)
            {
                config.gpu_mode = GpuMode::Standard;
            }

            let target_cap = if config.charge_once_to_100 {
                100
            } else {
                config.charge_limit_percent
            };
            let _ = acpi.set_battery_limit(target_cap);

            if !config.aura.accent_sync && config.aura.mode == AuraMode::KeypressRipple {
                light_engine::ensure_keypress_hook_started();
            }
            if config.aura.accent_sync {
                config.aura.mode = AuraMode::Static;
                config.aura.color1_hex = query_windows_accent_hex();
                let _ = apply_aura(
                    &acpi,
                    AuraMode::Static,
                    config.aura.speed,
                    config.aura.brightness,
                    &config.aura.color1_hex,
                    &config.aura.color2_hex,
                    config.aura.awake_keyboard,
                    config.aura.boot_keyboard,
                    config.aura.sleep_keyboard,
                );
            }
            append_log(&format!(
                "Startup: ATKACPI connected, admin={}, amd={}, eco={eco_flag:?}, mux_ult={mux_ult:?}, gpu_mode={:?}, charge_limit={}% (once100={})",
                is_process_elevated(),
                is_amd_cpu,
                config.gpu_mode,
                config.charge_limit_percent,
                config.charge_once_to_100
            ));
        } else {
            append_log("Startup: ATKACPI not connected");
        }
        if let Some(b) = get_lcd_brightness() {
            config.screen_brightness = b;
        }
        if let Some(tp) = crate::system_info::get_touchpad_enabled() {
            config.touchpad_enabled = tp;
        }
        let _ = config.save();

        let (disk, external_drives) = sample_storage_and_drives();
        let initial_mask = logical_drives_bitmask();
        crate::fps::ensure_started();

        let initial_win_accent = query_windows_accent_hex();
        light_engine::set_software_fn_lock(config.fn_lock);

        Self {
            acpi,
            config: Mutex::new(config),
            sys: Mutex::new(sys),
            history: Mutex::new(VecDeque::with_capacity(64)),
            fps_history: Mutex::new(VecDeque::with_capacity(32)),
            automation: Mutex::new(AutomationEngine::new()),
            pre_game_snapshot: Mutex::new(None),
            last_windows_accent: Mutex::new(initial_win_accent),
            storage_cache: Mutex::new(StorageCache {
                primary_gb: disk,
                external_drives,
                last_mask: initial_mask,
                last_refresh: Instant::now(),
            }),
            latest_telemetry: Mutex::new(None),
            cached_capabilities: Mutex::new(None),
            last_power_on_ac: Mutex::new(Some(initial_on_ac)),
            last_power_source: Mutex::new(Some(initial_ps)),
            pending_eco_switch: Mutex::new(None),
            gpu_switch_in_progress: AtomicBool::new(false),
            last_cap_assert: Mutex::new(Instant::now()),
            boot_cap_reasserted: Mutex::new(false),
            last_wall_tick: Mutex::new((SystemTime::now(), Instant::now())),
            kb_idle_dimmed: Mutex::new(false),
            started_at: Instant::now(),
            is_amd_cpu,
            gpu_inventory,
        }
    }

    pub fn capabilities(&self) -> HardwareCapabilities {
        if let Ok(guard) = self.cached_capabilities.lock() {
            if let Some(mut cached) = guard.clone() {
                cached.display = query_primary_display();
                cached.windows_accent_hex = query_windows_accent_hex();
                return cached;
            }
        }
        let caps = self.probe_capabilities();
        if let Ok(mut guard) = self.cached_capabilities.lock() {
            *guard = Some(caps.clone());
        }
        caps
    }

    /// Re-probes live hardware & optional driver status (e.g. immediately after installing PawnIO).
    pub fn refresh_capabilities(&self) -> HardwareCapabilities {
        crate::ryzen::reset_backoff();
        crate::intel::reset_backoff();
        let caps = self.probe_capabilities();
        if let Ok(mut guard) = self.cached_capabilities.lock() {
            *guard = Some(caps.clone());
        }
        caps
    }

    pub fn refresh_battery_health(&self) -> BatteryHealthInfo {
        let health = query_battery_health();
        if let Ok(mut guard) = self.cached_capabilities.lock() {
            if let Some(caps) = guard.as_mut() {
                caps.battery_health = health.clone();
            }
        }
        health
    }

    fn probe_capabilities(&self) -> HardwareCapabilities {
        let cpu_brand = self
            .sys
            .lock()
            .ok()
            .and_then(|s| s.cpus().first().map(|c| c.brand().trim().to_string()))
            .filter(|b| !b.is_empty())
            .unwrap_or_else(|| "Windows x64 Processor".to_string());

        let (device_model, bios_version) = query_device_model_and_bios();

        let pawn_status = match PawnIo::probe() {
            PawnStatus::Available => "available",
            PawnStatus::NotInstalled => "not_installed",
            PawnStatus::AccessDenied => "access_denied",
        }
        .to_string();

        let mut detected_devices = Vec::new();
        if let Ok(api) = HidApi::new() {
            let mut seen = std::collections::HashSet::new();
            for dev in api.device_list() {
                if dev.vendor_id() == crate::aura::ASUS_VID {
                    let key = (dev.vendor_id(), dev.product_id());
                    if seen.insert(key) {
                        detected_devices.push(DetectedDevice {
                            name: dev
                                .product_string()
                                .unwrap_or("ASUS HID Peripheral")
                                .to_string(),
                            vendor_id: format!("0x{:04X}", dev.vendor_id()),
                            product_id: format!("0x{:04X}", dev.product_id()),
                            kind: if crate::aura::AURA_PIDS.contains(&dev.product_id()) {
                                "Keyboard / Chassis Light".to_string()
                            } else {
                                "ASUS Peripheral".to_string()
                            },
                        });
                    }
                }
            }
        }
        if detected_devices.is_empty() && self.acpi.is_connected() {
            detected_devices.push(DetectedDevice {
                name: format!("{device_model} Integrated Keyboard"),
                vendor_id: "ACPI".to_string(),
                product_id: "TUF_KB".to_string(),
                kind: "Chassis Light (ACPI)".to_string(),
            });
        }

        let is_tuf_device = {
            let m = device_model.to_ascii_lowercase();
            m.contains("tuf")
                || m.starts_with("fa4")
                || m.starts_with("fa5")
                || m.starts_with("fa6")
                || m.starts_with("fa7")
                || m.starts_with("fa8")
                || m.starts_with("fx5")
                || m.starts_with("fx6")
                || m.starts_with("fx7")
        };

        HardwareCapabilities {
            acpi_connected: self.acpi.is_connected(),
            is_admin: is_process_elevated(),
            is_amd_cpu: self.is_amd_cpu,
            is_tuf_device,
            is_nvidia_gpu: self.gpu_inventory.is_nvidia_gpu,
            is_amd_dgpu: self.gpu_inventory.is_amd_dgpu,
            igpu_name: self.gpu_inventory.igpu_name.clone(),
            dgpu_name: self.gpu_inventory.dgpu_name.clone(),
            device_model,
            bios_version,
            windows_accent_hex: query_windows_accent_hex(),
            aura_hid_present: has_aura_hid_device(),
            supports_gpu_eco: self.acpi.is_supported(dev::GPU_ECO_ROG)
                || self.acpi.is_supported(dev::GPU_ECO_VIVO),
            supports_gpu_mux: self.acpi.is_supported(dev::GPU_MUX_ROG)
                || self.acpi.is_supported(dev::GPU_MUX_VIVO),
            supports_mid_fan: self.acpi.get_fan_rpm(FanChannel::Mid).is_some(),
            supports_overdrive: self.acpi.is_supported(dev::SCREEN_OVERDRIVE_SUPPORT),
            supports_miniled: self.acpi.is_supported(dev::SCREEN_MINILED1)
                || self.acpi.is_supported(dev::SCREEN_MINILED2),
            supports_visual: is_splendid_available(),
            pawn_status,
            cpu_brand,
            display: query_primary_display(),
            battery_health: query_battery_health(),
            detected_devices,
        }
    }

    pub fn get_config(&self) -> SpellbookConfig {
        self.config.lock().map(|c| c.clone()).unwrap_or_default()
    }

    pub fn cached_telemetry(&self) -> TelemetrySnapshot {
        if let Ok(guard) = self.latest_telemetry.lock() {
            if let Some(snap) = guard.clone() {
                return snap;
            }
        }
        self.telemetry()
    }

    pub fn telemetry(&self) -> TelemetrySnapshot {
        self.telemetry_with_visibility(true)
    }

    pub fn telemetry_with_visibility(&self, ui_visible: bool) -> TelemetrySnapshot {
        let (mode, gpu, brightness, need_cpu_temp) = self
            .config
            .lock()
            .map(|c| {
                let need_temp = c.aura.brightness > 0
                    && !c.aura.accent_sync
                    && c.aura.mode == AuraMode::TempGradient;
                (c.performance_mode, c.gpu_mode, c.screen_brightness, need_temp)
            })
            .unwrap_or((PerformanceMode::Balanced, GpuMode::Standard, 75, false));

        let (active_rule, manual_override) = self
            .automation
            .lock()
            .map(|a| (a.active_rule_name(), a.is_manual_override()))
            .unwrap_or((None, false));

        let (storage, external_drives) = if ui_visible {
            let current_mask = logical_drives_bitmask();
            let mut cache = self.storage_cache.lock().expect("storage cache poisoned");
            if current_mask != cache.last_mask || cache.last_refresh.elapsed() >= Duration::from_secs(12) {
                let (primary, externals) = sample_storage_and_drives();
                cache.primary_gb = primary;
                cache.external_drives = externals;
                cache.last_mask = current_mask;
                cache.last_refresh = Instant::now();
            }
            (cache.primary_gb, cache.external_drives.clone())
        } else {
            let cache = self.storage_cache.lock().expect("storage cache poisoned");
            (cache.primary_gb, cache.external_drives.clone())
        };
        let snap = {
            let mut sys = self.sys.lock().expect("sysinfo mutex poisoned");
            let mut history = self.history.lock().expect("history mutex poisoned");
            let mut fps_history = self.fps_history.lock().expect("fps history mutex poisoned");
            sample_telemetry_with_visibility(
                &mut sys,
                &self.acpi,
                &mut history,
                &mut fps_history,
                mode,
                gpu,
                brightness,
                storage,
                external_drives,
                active_rule,
                manual_override,
                self.is_amd_cpu,
                self.gpu_inventory.is_nvidia_gpu,
                ui_visible,
                need_cpu_temp,
            )
        };
        if let Ok(mut guard) = self.latest_telemetry.lock() {
            *guard = Some(snap.clone());
        }
        snap
    }

    /// Fast lock-free power source query used by WMI ChargerEvent so it never races `nvml.dll` mid-unplug.
    pub fn read_power_status_fast(&self) -> (PowerSource, Option<u8>, bool) {
        let (ps, pct) = read_power_source(&self.acpi);
        let fullscreen = self
            .latest_telemetry
            .lock()
            .ok()
            .and_then(|g| g.as_ref().map(|t| t.is_fullscreen_active))
            .unwrap_or(false);
        (ps, pct, fullscreen)
    }

    pub fn theme_accent_hex(
        theme: &str,
        custom_accent: &str,
        custom_themes: &[CustomTheme],
    ) -> String {
        if let Some(ct) = custom_themes.iter().find(|t| t.id == theme) {
            return ct.accent.clone();
        }
        match theme {
            "arcane" => "#DAB9FF".to_string(),
            "liquid-glass" => "#A8DCFF".to_string(),
            "liquid-glass-light" => "#2B7FFF".to_string(),
            "material" => custom_accent.to_string(),
            _ => query_windows_accent_hex(),
        }
    }

    pub fn set_theme(&self, theme: ThemeId, custom_accent_hex: Option<String>) -> SpellbookConfig {
        let mut cfg = self.config.lock().expect("config mutex poisoned");
        cfg.theme = theme;
        if let Some(hex) = custom_accent_hex {
            cfg.custom_accent_hex = hex;
        }
        let _ = cfg.save();
        cfg.clone()
    }

    pub fn save_custom_theme(&self, mut theme: CustomTheme, activate: bool) -> SpellbookConfig {
        let mut cfg = self.config.lock().expect("config mutex poisoned");
        let clean_id: String = theme
            .id
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
            .collect();
        theme.id = if clean_id.is_empty() {
            format!(
                "custom-{}",
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map(|d| d.as_secs())
                    .unwrap_or(1)
            )
        } else {
            clean_id
        };
        if theme.name.trim().is_empty() {
            theme.name = "Untitled Theme".to_string();
        }
        if let Some(existing) = cfg.custom_themes.iter_mut().find(|t| t.id == theme.id) {
            *existing = theme.clone();
        } else {
            cfg.custom_themes.push(theme.clone());
        }
        if activate {
            cfg.theme = theme.id.clone();
        }
        let _ = cfg.save();
        cfg.clone()
    }

    pub fn delete_custom_theme(&self, id: &str) -> SpellbookConfig {
        let mut cfg = self.config.lock().expect("config mutex poisoned");
        cfg.custom_themes.retain(|t| t.id != id);
        if cfg.theme == id {
            cfg.theme = "dark".to_string();
        }
        let _ = cfg.save();
        cfg.clone()
    }

    /// Checks whether the Windows OS accent colour changed and pushes it to the keyboard when Accent Sync is active.
    pub fn sync_windows_accent_if_changed(&self) -> Option<SpellbookConfig> {
        let win_hex = query_windows_accent_hex();
        let changed = if let Ok(mut prev) = self.last_windows_accent.lock() {
            if !prev.eq_ignore_ascii_case(&win_hex) {
                *prev = win_hex.clone();
                true
            } else {
                false
            }
        } else {
            false
        };
        if !changed {
            return None;
        }
        let cfg = self.get_config();
        if cfg.aura.accent_sync && !cfg.aura.color1_hex.eq_ignore_ascii_case(&win_hex) {
            let mut next_aura = cfg.aura;
            next_aura.color1_hex = win_hex;
            if let Ok(updated) = self.set_aura(next_aura) {
                return Some(updated);
            }
        }
        None
    }

    fn apply_profile_hardware(
        &self,
        profile: &PowerProfileConfig,
        prev_undervolt: i16,
        prev_gpu_clk: u32,
        gpu_mode: GpuMode,
    ) {
        let boost_res = power::set_cpu_boost_mode(profile.cpu_boost);
        if let Err(e) = &boost_res {
            append_log(&format!("set_cpu_boost_mode({:?}) failed: {e}", profile.cpu_boost));
        }

        if self.acpi.is_connected() {
            let _ = self.acpi.set_power_limits(
                profile.spl_watts,
                profile.sppt_watts,
                Some(profile.fppt_watts),
                self.is_amd_cpu,
            );
            let _ = self.acpi.set_cpu_temp_limit(profile.cpu_temp_limit_c);
            let _ = self.acpi.set_gpu_dynamic_boost(profile.gpu_boost_watts);
            let _ = self.acpi.set_gpu_temp_target(profile.gpu_temp_target_c);
            if profile.apply_custom_fans {
                let _ = self
                    .acpi
                    .set_fan_curve(FanChannel::Cpu, &profile.cpu_fan.to_acpi_bytes());
                let _ = self
                    .acpi
                    .set_fan_curve(FanChannel::Gpu, &profile.gpu_fan.to_acpi_bytes());
            }
        }

        if self.is_amd_cpu && (profile.cpu_undervolt_mv != 0 || prev_undervolt != 0) {
            if let Err(e) = ryzen::apply_ryzen_undervolt(profile.cpu_undervolt_mv) {
                append_log(&format!("apply_ryzen_undervolt({}) skipped: {e}", profile.cpu_undervolt_mv));
            }
        }

        if self.gpu_inventory.is_nvidia_gpu
            && gpu_mode != GpuMode::Eco
            && (profile.gpu_clock_limit_mhz != 0 || prev_gpu_clk != 0)
        {
            if let Err(e) = nvml::apply_gpu_clock_cap(profile.gpu_clock_limit_mhz) {
                append_log(&format!(
                    "apply_gpu_clock_cap({}) skipped: {e}",
                    profile.gpu_clock_limit_mhz
                ));
            }
        }
    }

    fn profile_for(cfg: &SpellbookConfig, mode: PerformanceMode) -> &PowerProfileConfig {
        match mode {
            PerformanceMode::Silent => &cfg.silent_profile,
            PerformanceMode::Turbo => &cfg.turbo_profile,
            PerformanceMode::Custom => &cfg.custom_profile,
            PerformanceMode::Balanced => &cfg.balanced_profile,
        }
    }

    fn profile_for_mut(cfg: &mut SpellbookConfig, mode: PerformanceMode) -> &mut PowerProfileConfig {
        match mode {
            PerformanceMode::Silent => &mut cfg.silent_profile,
            PerformanceMode::Turbo => &mut cfg.turbo_profile,
            PerformanceMode::Custom => &mut cfg.custom_profile,
            PerformanceMode::Balanced => &mut cfg.balanced_profile,
        }
    }

    pub fn set_performance_mode_internal(
        &self,
        mode: PerformanceMode,
        is_manual: bool,
    ) -> SpellbookConfig {
        if is_manual {
            if let Ok(mut auto) = self.automation.lock() {
                auto.mark_manual_override();
            }
        }
        let (prev_uv, prev_clk, profile, gpu_mode, cfg_clone) = {
            let mut cfg = self.config.lock().expect("config mutex poisoned");
            let prev_prof = Self::profile_for(&cfg, cfg.performance_mode);
            let prev_uv = prev_prof.cpu_undervolt_mv;
            let prev_clk = prev_prof.gpu_clock_limit_mhz;
            cfg.performance_mode = mode;
            let prof = Self::profile_for(&cfg, mode).clone();
            let gm = cfg.gpu_mode;
            let _ = cfg.save();
            (prev_uv, prev_clk, prof, gm, cfg.clone())
        };

        let win_res = power::apply_windows_power_overlay(mode);
        if self.acpi.is_connected() {
            let acpi_res = self.acpi.set_performance_mode(mode);
            append_log(&format!(
                "set_performance_mode({mode:?}, manual={is_manual}): acpi={acpi_res:?}, win_overlay={win_res}, boost={:?}",
                profile.cpu_boost
            ));
        }
        self.apply_profile_hardware(&profile, prev_uv, prev_clk, gpu_mode);
        cfg_clone
    }

    pub fn set_performance_mode(&self, mode: PerformanceMode) -> SpellbookConfig {
        self.set_performance_mode_internal(mode, true)
    }

    pub fn update_power_profile(
        &self,
        mode: PerformanceMode,
        mut profile: PowerProfileConfig,
    ) -> SpellbookConfig {
        profile.cpu_undervolt_mv = profile.cpu_undervolt_mv.clamp(-30, 0);
        if profile.gpu_clock_limit_mhz > 0 {
            profile.gpu_clock_limit_mhz = profile.gpu_clock_limit_mhz.clamp(600, 2800);
        }

        let (is_active, prev_uv, prev_clk, prev_custom_fans, gpu_mode, cfg_clone) = {
            let mut cfg = self.config.lock().expect("config mutex poisoned");
            let is_active = cfg.performance_mode == mode;
            let slot = Self::profile_for_mut(&mut cfg, mode);
            let prev_uv = slot.cpu_undervolt_mv;
            let prev_clk = slot.gpu_clock_limit_mhz;
            let prev_custom_fans = slot.apply_custom_fans;
            *slot = profile.clone();
            let gm = cfg.gpu_mode;
            let _ = cfg.save();
            (is_active, prev_uv, prev_clk, prev_custom_fans, gm, cfg.clone())
        };

        if is_active {
            // If user just turned OFF custom fans, re-apply ACPI performance mode to restore BIOS fan tables
            if prev_custom_fans && !profile.apply_custom_fans && self.acpi.is_connected() {
                let _ = self.acpi.set_performance_mode(mode);
            }
            self.apply_profile_hardware(&profile, prev_uv, prev_clk, gpu_mode);
        }
        cfg_clone
    }

    pub fn apply_fan_preset(&self, preset: &str) -> SpellbookConfig {
        let (mode, profile, cfg_clone) = {
            let mut cfg = self.config.lock().expect("config mutex poisoned");
            let mode = cfg.performance_mode;
            let slot = Self::profile_for_mut(&mut cfg, mode);
            match preset {
                "whisper" => {
                    slot.cpu_fan = FanCurve::silent_cpu();
                    slot.gpu_fan = FanCurve::whisper_gpu();
                    slot.apply_custom_fans = true;
                }
                "balanced" => {
                    slot.cpu_fan = FanCurve::balanced_cpu();
                    slot.gpu_fan = FanCurve::balanced_gpu();
                    slot.apply_custom_fans = true;
                }
                "gaming_chill" => {
                    slot.cpu_fan = FanCurve::gaming_chill_cpu();
                    slot.gpu_fan = FanCurve::gaming_chill_gpu();
                    slot.apply_custom_fans = true;
                }
                "max_cool" => {
                    slot.cpu_fan = FanCurve::max_cool_cpu();
                    slot.gpu_fan = FanCurve::max_cool_gpu();
                    slot.apply_custom_fans = true;
                }
                "full_blast" => {
                    slot.cpu_fan = FanCurve::full_blast_cpu();
                    slot.gpu_fan = FanCurve::full_blast_gpu();
                    slot.apply_custom_fans = true;
                }
                _ => {
                    // "bios" / factory default
                    slot.apply_custom_fans = false;
                }
            }
            let prof = slot.clone();
            let _ = cfg.save();
            (mode, prof, cfg.clone())
        };

        if self.acpi.is_connected() {
            if profile.apply_custom_fans {
                let _ = self
                    .acpi
                    .set_fan_curve(FanChannel::Cpu, &profile.cpu_fan.to_acpi_bytes());
                let _ = self
                    .acpi
                    .set_fan_curve(FanChannel::Gpu, &profile.gpu_fan.to_acpi_bytes());
            } else {
                let _ = self.acpi.set_performance_mode(mode);
            }
        }
        append_log(&format!("Fan preset applied: {preset} (mode={mode:?})"));
        cfg_clone
    }

    pub fn set_fan_curve(&self, channel: FanChannel, mut curve: FanCurve) -> SpellbookConfig {
        curve.sanitize();
        let mut cfg = self.config.lock().expect("config mutex poisoned");
        let active = cfg.performance_mode;
        let profile = Self::profile_for_mut(&mut cfg, active);
        match channel {
            FanChannel::Cpu => profile.cpu_fan = curve.clone(),
            FanChannel::Gpu | FanChannel::Mid => profile.gpu_fan = curve.clone(),
        }
        profile.apply_custom_fans = true;
        if self.acpi.is_connected() {
            let _ = self.acpi.set_fan_curve(channel, &curve.to_acpi_bytes());
        }
        let _ = cfg.save();
        cfg.clone()
    }

    /// Safely switches GPU mode without ever powering off an active MUX-Ultimate dGPU
    /// and without holding the config mutex across slow ACPI calls.
    /// Returns `(updated_config, status_detail)`.
    /// Switches GPU routing (`Eco`, `Standard`, `Optimized`, `Ultimate`) with live hardware verification
    /// and explicit `requires_reboot` signaling for BIOS MUX changes.
    pub fn set_gpu_mode_detailed(&self, mode: GpuMode) -> GpuSwitchResult {
        self.gpu_switch_in_progress.store(true, Ordering::SeqCst);
        let _switch_guard = GpuSwitchGuard(&self.gpu_switch_in_progress);

        if !self.acpi.is_connected() {
            let mut cfg = self.config.lock().expect("config mutex poisoned");
            cfg.gpu_mode = mode;
            let _ = cfg.save();
            return GpuSwitchResult {
                config: cfg.clone(),
                message: format!("GPU mode set to {mode:?} (software)"),
                requires_reboot: mode == GpuMode::Ultimate,
                confirmed_eco: None,
                hw_mux_ultimate: None,
            };
        }

        let hw_mux_ultimate = self.acpi.get_gpu_mux_ultimate() == Some(true);
        let hw_eco = self.acpi.get_gpu_eco() == Some(true);

        if let Ok(mut pending) = self.pending_eco_switch.lock() {
            *pending = None;
        }

        // SAFETY: Never call GPU_ECO=1 while BIOS MUX is in Ultimate (dGPU drives the screen directly!).
        if hw_mux_ultimate && mode != GpuMode::Ultimate {
            let r = self.acpi.set_gpu_mux(false);
            append_log(&format!(
                "set_gpu_mode({mode:?}) from Ultimate: switched MUX->Standard (no live Eco cut), mux_res={r:?}"
            ));
            let mut cfg = self.config.lock().expect("config mutex poisoned");
            cfg.gpu_mode = if mode == GpuMode::Optimized {
                GpuMode::Optimized
            } else {
                GpuMode::Standard
            };
            let _ = cfg.save();
            let msg = if mode == GpuMode::Eco {
                "BIOS MUX switched from Ultimate to Hybrid Standard — restart Windows first, then Eco mode can power off the dGPU.".to_string()
            } else {
                "BIOS MUX switched from Ultimate to Hybrid Standard — restart Windows to apply.".to_string()
            };
            return GpuSwitchResult {
                config: cfg.clone(),
                message: msg,
                requires_reboot: true,
                confirmed_eco: self.acpi.get_gpu_eco(),
                hw_mux_ultimate: self.acpi.get_gpu_mux_ultimate(),
            };
        }

        match mode {
            GpuMode::Eco => {
                let supports_eco = self.acpi.is_supported(dev::GPU_ECO_ROG)
                    || self.acpi.is_supported(dev::GPU_ECO_VIVO);
                if !supports_eco {
                    let cfg = self.get_config();
                    return GpuSwitchResult {
                        config: cfg,
                        message: "Hardware GPU Eco power-cut is not supported by this laptop's BIOS.".to_string(),
                        requires_reboot: false,
                        confirmed_eco: None,
                        hw_mux_ultimate: self.acpi.get_gpu_mux_ultimate(),
                    };
                }
                let suspended_lively = suspend_lively_for_gpu_switch();
                if self.gpu_inventory.is_nvidia_gpu {
                    crate::nvml::shutdown_for_eco();
                    stop_nvidia_container_services();
                }
                let r = self.acpi.set_gpu_eco(true);
                let mut confirmed_eco = false;
                for attempt in 0..7 {
                    std::thread::sleep(Duration::from_millis(320));
                    if self.acpi.get_gpu_eco() == Some(true) {
                        confirmed_eco = true;
                        break;
                    }
                    if attempt == 2 || attempt == 4 {
                        let _ = self.acpi.set_gpu_eco(true);
                    }
                }
                if !confirmed_eco && self.gpu_inventory.is_nvidia_gpu {
                    restart_nvidia_container_services();
                    crate::nvml::resume_from_eco();
                }
                let lively_restarted = suspended_lively.is_some();
                if let Some(lively_exe) = suspended_lively {
                    resume_lively_after_gpu_switch(lively_exe);
                }
                // Reset sleep/wake wall clock after blocking GPU switch so it never triggers a false sleep-resume loop
                if let Ok(mut last) = self.last_wall_tick.lock() {
                    *last = (SystemTime::now(), Instant::now());
                }
                append_log(&format!(
                    "set_gpu_mode(Eco): acpi={r:?}, confirmed_eco={confirmed_eco}, lively_restarted={lively_restarted}"
                ));
                let mut cfg = self.config.lock().expect("config mutex poisoned");
                cfg.gpu_mode = if confirmed_eco {
                    GpuMode::Eco
                } else {
                    GpuMode::Standard
                };
                let _ = cfg.save();
                if let Ok(mut pending) = self.pending_eco_switch.lock() {
                    *pending = None;
                }
                let msg = if confirmed_eco {
                    if lively_restarted {
                        "Dedicated dGPU physically powered OFF (Eco verified) — Lively Wallpaper pinned to iGPU & resumed.".to_string()
                    } else {
                        "Dedicated dGPU physically powered OFF — Eco mode verified active.".to_string()
                    }
                } else {
                    "Could not power off the dGPU — an open app (game, browser, or external HDMI/USB-C display) is holding it awake. Close GPU apps and click Eco again.".to_string()
                };
                GpuSwitchResult {
                    config: cfg.clone(),
                    message: msg,
                    requires_reboot: false,
                    confirmed_eco: Some(confirmed_eco),
                    hw_mux_ultimate: self.acpi.get_gpu_mux_ultimate(),
                }
            }
            GpuMode::Standard => {
                let mut dgpu_attached = true;
                let (_, nv_healthy_before, nv_prob_before) = if self.gpu_inventory.is_nvidia_gpu {
                    query_nvidia_dgpu_pnp_status()
                } else {
                    (None, true, 0)
                };
                let mut lively_restarted = false;
                let r = if hw_eco || !nv_healthy_before {
                    let suspended_lively = suspend_lively_for_gpu_switch();
                    lively_restarted = suspended_lively.is_some();
                    let res = self.acpi.set_gpu_eco(false);
                    for attempt in 0..8 {
                        std::thread::sleep(Duration::from_millis(320));
                        if self.acpi.get_gpu_eco() == Some(false) {
                            break;
                        }
                        if attempt == 2 || attempt == 5 {
                            let _ = self.acpi.set_gpu_eco(false);
                        }
                    }
                    std::thread::sleep(Duration::from_millis(450));
                    dgpu_attached = self.ensure_dgpu_present_after_wake();
                    if self.gpu_inventory.is_nvidia_gpu {
                        // Restart NVIDIA Display & LocalSystem containers (matching G-Helper) so
                        // Windows Optimus / DXGI immediately binds the woken RTX dGPU for games.
                        restart_nvidia_container_services();
                        std::thread::sleep(Duration::from_millis(350));
                        if !dgpu_attached {
                            dgpu_attached = self.ensure_dgpu_present_after_wake();
                        }
                        crate::nvml::resume_from_eco();
                    }
                    if let Some(lively_exe) = suspended_lively {
                        resume_lively_after_gpu_switch(lively_exe);
                    }
                    res
                } else {
                    let _ = pin_lively_wallpaper_to_igpu(None);
                    Ok(1)
                };
                let live_eco = self.acpi.get_gpu_eco();
                append_log(&format!(
                    "set_gpu_mode(Standard): hw_eco_before={hw_eco}, nv_healthy_before={nv_healthy_before}(prob={nv_prob_before}), eco_off={r:?}, live_eco={live_eco:?}, dgpu_attached={dgpu_attached}, lively_restarted={lively_restarted}"
                ));
                let mut cfg = self.config.lock().expect("config mutex poisoned");
                cfg.gpu_mode = GpuMode::Standard;
                let _ = cfg.save();
                let hybrid_label = if !dgpu_attached {
                    "Standard set, but Windows still reports the NVIDIA dGPU disconnected/stalled after waking from Eco — restart Windows to re-attach it cleanly."
                } else if self.gpu_inventory.is_amd_dgpu {
                    "Hybrid AMD SmartShift (Standard) active — Radeon dGPU wakes for games and sleeps when idle."
                } else if self.gpu_inventory.is_nvidia_gpu {
                    if lively_restarted {
                        "Hybrid NVIDIA Optimus (Standard) active — RTX dGPU woken, NVIDIA services refreshed & Lively Wallpaper pinned to iGPU."
                    } else {
                        "Hybrid NVIDIA Optimus (Standard) active — RTX dGPU verified online & ready for games."
                    }
                } else {
                    "Hybrid Graphics (Standard) active — dGPU wakes for games and sleeps when idle."
                };
                GpuSwitchResult {
                    config: cfg.clone(),
                    message: hybrid_label.to_string(),
                    requires_reboot: !dgpu_attached,
                    confirmed_eco: live_eco,
                    hw_mux_ultimate: self.acpi.get_gpu_mux_ultimate(),
                }
            }
            GpuMode::Optimized => {
                let supports_eco = self.acpi.is_supported(dev::GPU_ECO_ROG)
                    || self.acpi.is_supported(dev::GPU_ECO_VIVO);
                if !supports_eco {
                    let cfg = self.get_config();
                    return GpuSwitchResult {
                        config: cfg,
                        message: "Optimized auto-Eco mode is not supported by this laptop's BIOS (Standard Hybrid remains active).".to_string(),
                        requires_reboot: false,
                        confirmed_eco: None,
                        hw_mux_ultimate: self.acpi.get_gpu_mux_ultimate(),
                    };
                }
                let (ps, _) = read_power_source(&self.acpi);
                let cfg_snap = self.get_config();
                let want_eco = Self::should_use_eco_in_optimized(&cfg_snap, ps);
                let mut dgpu_attached = true;
                let mut lively_restarted = false;
                let nv_unhealthy = !want_eco
                    && self.gpu_inventory.is_nvidia_gpu
                    && !query_nvidia_dgpu_pnp_status().1;
                let r = if hw_eco != want_eco || nv_unhealthy {
                    let suspended_lively = suspend_lively_for_gpu_switch();
                    lively_restarted = suspended_lively.is_some();
                    if want_eco && self.gpu_inventory.is_nvidia_gpu {
                        crate::nvml::shutdown_for_eco();
                        stop_nvidia_container_services();
                    }
                    let res = self.acpi.set_gpu_eco(want_eco);
                    for attempt in 0..8 {
                        std::thread::sleep(Duration::from_millis(320));
                        if self.acpi.get_gpu_eco() == Some(want_eco) {
                            break;
                        }
                        if attempt == 2 || attempt == 5 {
                            let _ = self.acpi.set_gpu_eco(want_eco);
                        }
                    }
                    if !want_eco {
                        std::thread::sleep(Duration::from_millis(450));
                        dgpu_attached = self.ensure_dgpu_present_after_wake();
                        if self.gpu_inventory.is_nvidia_gpu {
                            restart_nvidia_container_services();
                            std::thread::sleep(Duration::from_millis(350));
                            if !dgpu_attached {
                                dgpu_attached = self.ensure_dgpu_present_after_wake();
                            }
                            crate::nvml::resume_from_eco();
                        }
                    }
                    if let Some(lively_exe) = suspended_lively {
                        resume_lively_after_gpu_switch(lively_exe);
                    }
                    res
                } else {
                    let _ = pin_lively_wallpaper_to_igpu(None);
                    Ok(1)
                };
                let live_eco = self.acpi.get_gpu_eco();
                append_log(&format!(
                    "set_gpu_mode(Optimized): on_battery={want_eco}, acpi={r:?}, live_eco={live_eco:?}, dgpu_attached={dgpu_attached}, lively_restarted={lively_restarted}"
                ));
                let mut cfg = self.config.lock().expect("config mutex poisoned");
                cfg.gpu_mode = GpuMode::Optimized;
                let _ = cfg.save();
                let msg = if want_eco {
                    if live_eco == Some(true) {
                        "Optimized active — On Battery: dGPU physically powered OFF (Eco).".to_string()
                    } else {
                        "Optimized armed (Battery) — close apps using the dGPU so Eco can power it off.".to_string()
                    }
                } else if !dgpu_attached {
                    "Optimized set (AC), but Windows still reports the NVIDIA dGPU disconnected (CM_PROB_PHANTOM) — restart Windows to re-attach it cleanly.".to_string()
                } else {
                    "Optimized active — On AC Power: Hybrid Standard ready (auto-switches to Eco 3s after unplugging).".to_string()
                };
                GpuSwitchResult {
                    config: cfg.clone(),
                    message: msg,
                    requires_reboot: !want_eco && !dgpu_attached,
                    confirmed_eco: live_eco,
                    hw_mux_ultimate: self.acpi.get_gpu_mux_ultimate(),
                }
            }
            GpuMode::Ultimate => {
                let supports_mux = self.acpi.is_supported(dev::GPU_MUX_ROG)
                    || self.acpi.is_supported(dev::GPU_MUX_VIVO);
                if !supports_mux {
                    let cfg = self.get_config();
                    return GpuSwitchResult {
                        config: cfg,
                        message: "BIOS MUX Ultimate mode is not supported on this laptop.".to_string(),
                        requires_reboot: false,
                        confirmed_eco: self.acpi.get_gpu_eco(),
                        hw_mux_ultimate: None,
                    };
                }
                if hw_eco {
                    let suspended_lively = suspend_lively_for_gpu_switch();
                    let _ = self.acpi.set_gpu_eco(false);
                    std::thread::sleep(Duration::from_millis(700));
                    if self.acpi.get_gpu_eco() == Some(true) {
                        if let Some(lively_exe) = suspended_lively {
                            resume_lively_after_gpu_switch(lively_exe);
                        }
                        append_log("set_gpu_mode(Ultimate) aborted: dGPU stayed in Eco");
                        let cfg = self.get_config();
                        return GpuSwitchResult {
                            config: cfg,
                            message: "Aborted Ultimate switch because dGPU did not wake from Eco (prevents black screen).".to_string(),
                            requires_reboot: false,
                            confirmed_eco: Some(true),
                            hw_mux_ultimate: self.acpi.get_gpu_mux_ultimate(),
                        };
                    }
                }
                let r = self.acpi.set_gpu_mux(true);
                append_log(&format!("set_gpu_mode(Ultimate): mux={r:?}"));
                let mut cfg = self.config.lock().expect("config mutex poisoned");
                cfg.gpu_mode = GpuMode::Ultimate;
                let _ = cfg.save();
                GpuSwitchResult {
                    config: cfg.clone(),
                    message: "BIOS MUX scheduled for Ultimate (dGPU Direct) — restart Windows to apply.".to_string(),
                    requires_reboot: true,
                    confirmed_eco: Some(false),
                    hw_mux_ultimate: self.acpi.get_gpu_mux_ultimate(),
                }
            }
        }
    }

    /// After waking the discrete NVIDIA GPU from Eco mode, verifies the kernel PnP device node is
    /// actually `DN_STARTED` with `CM_PROB_NONE`. If phantom, disabled (Code 22), or stalled (Code 43),
    /// triggers PnP rescan + `pnputil /enable-device` + `pnputil /restart-device` (matching G-Helper).
    fn ensure_dgpu_present_after_wake(&self) -> bool {
        if !self.gpu_inventory.is_nvidia_gpu {
            return true;
        }
        let (inst, healthy, prob) = query_nvidia_dgpu_pnp_status();
        if healthy {
            return true;
        }
        append_log(&format!(
            "NVIDIA dGPU not yet started after Eco wake (inst={inst:?}, prob={prob}) — running PnP rescan + enable/restart recovery"
        ));
        if recover_nvidia_dgpu_pnp() {
            append_log("NVIDIA dGPU recovered cleanly (DN_STARTED, CM_PROB_NONE)");
            return true;
        }
        // Second attempt: re-assert Eco OFF via ACPI and recover PnP node once more
        let _ = self.acpi.set_gpu_eco(false);
        std::thread::sleep(Duration::from_millis(550));
        let ok = recover_nvidia_dgpu_pnp();
        append_log(&format!("NVIDIA dGPU re-attach retry result: healthy={ok}"));
        ok
    }

    /// One-click G-Helper-style discrete GPU recovery: releases wallpaper locks, clears ACPI Eco,
    /// re-scans/enables/restarts the NVIDIA PnP node, and refreshes NVIDIA Display Container services.
    pub fn recover_dgpu(&self) -> GpuSwitchResult {
        self.gpu_switch_in_progress.store(true, Ordering::SeqCst);
        let _switch_guard = GpuSwitchGuard(&self.gpu_switch_in_progress);
        if !self.acpi.is_connected() {
            return GpuSwitchResult {
                config: self.get_config(),
                message: "ATKACPI not connected — cannot re-initialize hardware GPU.".to_string(),
                requires_reboot: false,
                confirmed_eco: None,
                hw_mux_ultimate: None,
            };
        }
        let suspended_lively = suspend_lively_for_gpu_switch();
        let _ = self.acpi.set_gpu_eco(false);
        std::thread::sleep(Duration::from_millis(500));
        let mut attached = self.ensure_dgpu_present_after_wake();
        if self.gpu_inventory.is_nvidia_gpu {
            restart_nvidia_container_services();
            std::thread::sleep(Duration::from_millis(450));
            if !attached {
                attached = self.ensure_dgpu_present_after_wake();
            }
            crate::nvml::resume_from_eco();
        }
        if let Some(lively_exe) = suspended_lively {
            resume_lively_after_gpu_switch(lively_exe);
        }
        let live_eco = self.acpi.get_gpu_eco();
        let mut cfg = self.config.lock().expect("config mutex poisoned");
        if attached && cfg.gpu_mode == GpuMode::Eco {
            cfg.gpu_mode = GpuMode::Standard;
            let _ = cfg.save();
        }
        let out_cfg = cfg.clone();
        drop(cfg);
        append_log(&format!(
            "recover_dgpu(): attached={attached}, live_eco={live_eco:?}"
        ));
        GpuSwitchResult {
            config: out_cfg,
            message: if attached {
                "Dedicated GPU recovered & verified online (NVIDIA services refreshed).".to_string()
            } else {
                "Attempted PnP rescan & driver restart, but Windows still reports the dGPU disconnected — restart Windows to re-attach it cleanly.".to_string()
            },
            requires_reboot: !attached,
            confirmed_eco: live_eco,
            hw_mux_ultimate: self.acpi.get_gpu_mux_ultimate(),
        }
    }

    pub fn set_gpu_mode(&self, mode: GpuMode) -> (SpellbookConfig, String) {
        let res = self.set_gpu_mode_detailed(mode);
        (res.config, res.message)
    }

    /// Lists active user/system processes holding the NVIDIA dGPU awake so Eco Mode Helper
    /// can show exact culprits and let users close them selectively.
    pub fn list_gpu_locking_apps(&self) -> Vec<GpuLockingApp> {
        if !self.gpu_inventory.is_nvidia_gpu {
            return Vec::new();
        }
        if self.acpi.is_connected() && self.acpi.get_gpu_eco() == Some(true) {
            return Vec::new();
        }
        let raw = crate::nvml::list_nvidia_gpu_processes();
        let mut apps: Vec<GpuLockingApp> = raw
            .into_iter()
            .filter_map(|(pid, vram_mb)| {
                let name = query_process_name_by_pid(pid)?;
                let can_terminate = !is_protected_system_process(&name);
                Some(GpuLockingApp {
                    pid,
                    name,
                    vram_mb,
                    can_terminate,
                })
            })
            .collect();
        apps.sort_by(|a, b| {
            b.can_terminate
                .cmp(&a.can_terminate)
                .then(b.vram_mb.cmp(&a.vram_mb))
                .then(a.name.cmp(&b.name))
        });
        apps
    }

    /// Safely terminates a single user-space process holding the dGPU awake.
    pub fn close_gpu_locking_app(&self, pid: u32) -> Result<String, String> {
        let msg = terminate_user_process(pid)?;
        append_log(&format!("Eco Helper closed GPU app: {msg}"));
        Ok(msg)
    }

    /// Closes all closable user-space apps currently locking the dGPU, waits briefly for handles
    /// to release, and switches directly to Eco mode.
    pub fn close_gpu_apps_and_eco(&self) -> GpuSwitchResult {
        let apps = self.list_gpu_locking_apps();
        let mut closed = 0usize;
        for app in apps.into_iter().filter(|a| a.can_terminate) {
            if terminate_user_process(app.pid).is_ok() {
                closed += 1;
            }
        }
        if closed > 0 {
            append_log(&format!(
                "Eco Helper closed {closed} user GPU app(s); retrying Eco switch"
            ));
            std::thread::sleep(Duration::from_millis(900));
        }
        let mut res = self.set_gpu_mode_detailed(GpuMode::Eco);
        if closed > 0 && res.confirmed_eco == Some(true) {
            res.message = format!(
                "Closed {closed} GPU app{} — dGPU physically powered OFF (Eco verified).",
                if closed == 1 { "" } else { "s" }
            );
        }
        res
    }

    /// Triggers an immediate clean Windows restart (`shutdown /r /t 0`) when the user clicks
    /// "Restart Now" inside the GPU MUX confirmation dialog.
    pub fn restart_windows(&self) -> Result<(), String> {
        append_log("User confirmed Windows restart for GPU MUX switch");
        std::process::Command::new("shutdown.exe")
            .args(["/r", "/t", "0"])
            .spawn()
            .map_err(|e| format!("Failed to initiate Windows restart: {e}"))?;
        Ok(())
    }

    pub fn set_battery_limit(&self, percent: u8) -> SpellbookConfig {
        let clamped = percent.clamp(40, 100);
        let mut cfg = self.config.lock().expect("config mutex poisoned");
        cfg.charge_limit_percent = clamped;
        cfg.charge_once_to_100 = false;
        if self.acpi.is_connected() {
            let r = self.acpi.set_battery_limit(clamped);
            append_log(&format!("set_battery_limit({clamped}%): {r:?}"));
        }
        let _ = cfg.save();
        cfg.clone()
    }

    /// Enables or cancels "Charge to 100% Once" (temporarily lifts EC cap to 100% until full,
    /// then automatically restores `charge_limit_percent`).
    pub fn set_charge_once_to_100(&self, enabled: bool) -> SpellbookConfig {
        let mut cfg = self.config.lock().expect("config mutex poisoned");
        cfg.charge_once_to_100 = enabled;
        let target = if enabled { 100 } else { cfg.charge_limit_percent };
        if self.acpi.is_connected() {
            let r = self.acpi.set_battery_limit(target);
            append_log(&format!(
                "set_charge_once_to_100({enabled}): hardware_cap={target}%, res={r:?}"
            ));
        }
        let _ = cfg.save();
        cfg.clone()
    }

    pub fn set_screen_brightness(&self, percent: u8) -> SpellbookConfig {
        let clamped = percent.clamp(0, 100);
        let _ = set_lcd_brightness(clamped);
        let mut cfg = self.config.lock().expect("config mutex poisoned");
        cfg.screen_brightness = clamped;
        let _ = cfg.save();
        cfg.clone()
    }

    pub fn set_aura(&self, mut aura: AuraConfig) -> Result<SpellbookConfig, String> {
        let mut cfg = self.config.lock().expect("config mutex poisoned");
        if aura.accent_sync {
            aura.mode = AuraMode::Static;
            // Always pick the live Windows OS Accent colour from Windows Personalization!
            aura.color1_hex = query_windows_accent_hex();
        }
        if !aura.accent_sync && aura.mode == AuraMode::KeypressRipple {
            light_engine::ensure_keypress_hook_started();
        }
        apply_aura(
            &self.acpi,
            aura.mode,
            aura.speed,
            aura.brightness,
            &aura.color1_hex,
            &aura.color2_hex,
            aura.awake_keyboard,
            aura.boot_keyboard,
            aura.sleep_keyboard,
        )?;
        cfg.aura = aura;
        let _ = cfg.save();
        if let Ok(mut dimmed) = self.kb_idle_dimmed.lock() {
            *dimmed = false;
        }
        Ok(cfg.clone())
    }

    pub fn set_refresh_rate(&self, hz: u32) -> Result<DisplayInfo, String> {
        set_primary_refresh_rate(hz)?;
        append_log(&format!("set_refresh_rate({hz} Hz): OK"));
        Ok(query_primary_display())
    }

    pub fn set_display_flags(
        &self,
        overdrive: bool,
        miniled: bool,
        auto_refresh: bool,
    ) -> SpellbookConfig {
        let mut cfg = self.config.lock().expect("config mutex poisoned");
        cfg.screen_overdrive = overdrive;
        cfg.miniled_multizone = miniled;
        cfg.screen_auto_refresh = auto_refresh;
        if self.acpi.is_connected() {
            let _ = self.acpi.set_screen_overdrive(overdrive);
            let _ = self.acpi.set_miniled(miniled);
        }
        let _ = cfg.save();
        cfg.clone()
    }

    pub fn set_visual(&self, mode: VisualMode, color_temp: u8) -> Result<SpellbookConfig, String> {
        let clamped_temp = color_temp.clamp(0, 100);
        apply_visual(mode, clamped_temp)?;
        let mut cfg = self.config.lock().expect("config mutex poisoned");
        cfg.visual_mode = mode;
        cfg.color_temp = clamped_temp;
        let _ = cfg.save();
        Ok(cfg.clone())
    }

    pub fn cycle_visual_mode(&self) -> Result<SpellbookConfig, String> {
        let cur = self.get_config();
        let order = VisualMode::CYCLE_ORDER;
        let idx = order.iter().position(|&m| m == cur.visual_mode).unwrap_or(0);
        let next = order[(idx + 1) % order.len()];
        self.set_visual(next, cur.color_temp)
    }

    pub fn set_home_layout(&self, layout: String) -> SpellbookConfig {
        let normalized = match layout.trim().to_ascii_lowercase().as_str() {
            "exclusive" | "theme-exclusive" | "signature" => "exclusive",
            "focus" | "bento" => "focus",
            "grimoire" | "fantasy" => "grimoire",
            "cyber" | "futuristic" | "cockpit" => "cyber",
            "zen" | "minimal" | "atelier" => "zen",
            _ => "classic",
        };
        let mut cfg = self.config.lock().expect("config mutex poisoned");
        cfg.home_layout = normalized.to_string();
        let _ = cfg.save();
        cfg.clone()
    }

    pub fn set_system_flags(
        &self,
        fn_lock: bool,
        boot_sound: bool,
        touchpad_enabled: Option<bool>,
        startup_animation: Option<bool>,
        startup_sound: Option<bool>,
        minimize_to_tray: Option<bool>,
    ) -> SpellbookConfig {
        let (prev_fn_lock, prev_boot_sound) = {
            let cfg = self.config.lock().expect("config mutex poisoned");
            (cfg.fn_lock, cfg.boot_sound)
        };

        let resolved_tp = touchpad_enabled.map(|tp| {
            let actual = crate::system_info::set_touchpad_enabled(tp);
            append_log(&format!(
                "set_touchpad_enabled(requested={tp}) -> os_enabled={actual}"
            ));
            actual
        });

        let mut cfg = self.config.lock().expect("config mutex poisoned");
        cfg.fn_lock = fn_lock;
        cfg.boot_sound = boot_sound;
        if let Some(tp) = resolved_tp {
            cfg.touchpad_enabled = tp;
        }
        if let Some(sa) = startup_animation {
            cfg.startup_animation = sa;
        }
        if let Some(ss) = startup_sound {
            cfg.startup_sound = ss;
        }
        if let Some(mt) = minimize_to_tray {
            cfg.minimize_to_tray = mt;
        }

        light_engine::set_software_fn_lock(fn_lock);
        if fn_lock {
            light_engine::ensure_keypress_hook_started();
        }
        if fn_lock != prev_fn_lock {
            let acpi_fn = if self.acpi.is_connected() {
                Some(self.acpi.set_fn_lock(fn_lock))
            } else {
                None
            };
            let hid_fn = crate::aura::set_fn_lock_hid(fn_lock);
            append_log(&format!(
                "set_fn_lock({fn_lock}): acpi={acpi_fn:?}, hid_0x5A={hid_fn}, sw_hook=true"
            ));
        }
        if boot_sound != prev_boot_sound && self.acpi.is_connected() {
            let _ = self.acpi.set_boot_sound(boot_sound);
        }
        let _ = cfg.save();
        cfg.clone()
    }

    pub fn set_ghelper_extras(
        &self,
        optimized_usbc: Option<bool>,
        clamshell_mode: Option<bool>,
        kb_timeout_battery_secs: Option<u16>,
        kb_timeout_ac_secs: Option<u16>,
    ) -> Result<SpellbookConfig, String> {
        if let Some(cs) = clamshell_mode {
            set_clamshell_mode(cs)?;
            append_log(&format!("Clamshell mode updated: enabled={cs}"));
        }
        let mut should_recheck_optimized = false;
        let out = {
            let mut cfg = self.config.lock().expect("config mutex poisoned");
            if let Some(usbc) = optimized_usbc {
                if cfg.optimized_usbc != usbc {
                    cfg.optimized_usbc = usbc;
                    should_recheck_optimized = cfg.gpu_mode == GpuMode::Optimized;
                }
            }
            if let Some(cs) = clamshell_mode {
                cfg.clamshell_mode = cs;
            }
            if let Some(tb) = kb_timeout_battery_secs {
                cfg.kb_timeout_battery_secs = tb.min(3600);
            }
            if let Some(ta) = kb_timeout_ac_secs {
                cfg.kb_timeout_ac_secs = ta.min(3600);
            }
            let _ = cfg.save();
            cfg.clone()
        };
        if should_recheck_optimized && self.acpi.is_connected() {
            let (ps, _) = read_power_source(&self.acpi);
            let want_eco = Self::should_use_eco_in_optimized(&out, ps);
            if self.acpi.get_gpu_eco() != Some(want_eco) {
                if let Ok(mut pending) = self.pending_eco_switch.lock() {
                    *pending = Some((want_eco, Instant::now() + Duration::from_secs(1)));
                }
            }
        }
        Ok(out)
    }

    pub fn set_startup_registration(
        &self,
        enabled: bool,
        start_minimized: bool,
    ) -> Result<(SpellbookConfig, String), String> {
        let msg = set_start_with_windows(enabled, start_minimized)?;
        let mut cfg = self.config.lock().expect("config mutex poisoned");
        cfg.start_with_windows = enabled;
        cfg.start_minimized = start_minimized;
        let _ = cfg.save();
        append_log(&format!("Startup registration updated: enabled={enabled}, minimized={start_minimized} -> {msg}"));
        Ok((cfg.clone(), msg))
    }

    pub fn query_asus_services(&self) -> AsusServicesStatus {
        services::query_asus_services()
    }

    pub fn stop_asus_services(&self) -> Result<(AsusServicesStatus, String), String> {
        services::stop_asus_services()
    }

    pub fn start_asus_services(&self) -> Result<(AsusServicesStatus, String), String> {
        services::start_asus_services()
    }

    pub fn list_running_apps(&self) -> Vec<String> {
        list_running_app_exes()
    }

    pub fn scan_installed_games(&self) -> Vec<InstalledGame> {
        scan_installed_games()
    }

    pub fn browse_game_exe(&self) -> Option<String> {
        browse_for_game_exe()
    }

    pub fn launch_game(&self, exe_path: &str) -> Result<(), String> {
        // Ensure Windows Hybrid/Optimus routes the game to the dedicated GPU (not integrated graphics!)
        // and auto-wake the dGPU if Standard / Optimized (on AC) is active while hardware Eco got stuck.
        let cfg = self.get_config();
        let (ps, _) = read_power_source(&self.acpi);
        let should_use_dgpu = cfg.gpu_mode == GpuMode::Standard
            || cfg.gpu_mode == GpuMode::Ultimate
            || (cfg.gpu_mode == GpuMode::Optimized
                && !Self::should_use_eco_in_optimized(&cfg, ps));
        if should_use_dgpu {
            ensure_high_perf_gpu_preference(exe_path);
            if self.acpi.is_connected()
                && self.acpi.get_gpu_mux_ultimate() != Some(true)
                && (self.acpi.get_gpu_eco() == Some(true)
                    || (self.gpu_inventory.is_nvidia_gpu && !query_nvidia_dgpu_pnp_status().1))
            {
                append_log("Game launch detected dGPU stuck in Eco/unstarted on AC — waking dGPU before launch");
                let _ = self.acpi.set_gpu_eco(false);
                std::thread::sleep(Duration::from_millis(450));
                let _ = self.ensure_dgpu_present_after_wake();
                if self.gpu_inventory.is_nvidia_gpu {
                    crate::nvml::resume_from_eco();
                }
            }
        }
        launch_game_exe(exe_path)
    }

    pub fn fetch_game_cover(
        &self,
        game_name: &str,
        exe_name: &str,
        shuffle: bool,
    ) -> Result<String, String> {
        game_covers::fetch_game_cover(game_name, exe_name, shuffle)
    }

    pub fn fetch_game_art(
        &self,
        game_name: &str,
        exe_name: &str,
        shuffle: bool,
    ) -> Result<game_covers::GameArtBundle, String> {
        game_covers::fetch_game_art_bundle(game_name, exe_name, shuffle)
    }

    /// Handles the ASUS M3 Mic Mute hardware key (`0x7C`):
    /// - If `ASUSOptimization` is running, it already toggles Windows mic mute, so we wait
    ///   briefly and read the authoritative OS mute state (preventing a double-toggle race).
    /// - If `ASUSOptimization` is stopped, Spellbook toggles Windows mic mute directly via
    ///   WASAPI and updates the ASUS Mic Mute LED.
    pub fn toggle_mic_mute(&self) -> Result<bool, String> {
        if services::is_asus_optimization_running() {
            std::thread::sleep(std::time::Duration::from_millis(160));
            let muted = audio::is_mic_muted()
                .ok_or_else(|| "Could not read microphone mute state".to_string())?;
            append_log(&format!(
                "Mic Mute synced from ASUSOptimization (M3) -> muted={muted}"
            ));
            return Ok(muted);
        }

        let muted = audio::toggle_mic_mute()?;
        if self.acpi.is_connected() {
            let _ = self.acpi.set_mic_mute_led(muted);
        }
        append_log(&format!("Mic Mute toggled by Spellbook (M3) -> muted={muted}"));
        Ok(muted)
    }

    pub fn check_asus_updates(&self) -> Result<updates::AsusUpdatesReport, String> {
        let caps = self.capabilities();
        updates::check_asus_updates(&caps.device_model, &caps.bios_version)
    }

    pub fn download_asus_update(&self, url: &str) -> Result<String, String> {
        updates::download_asus_update(url)
    }

    pub fn open_downloaded_update(&self, path: &str) -> Result<(), String> {
        updates::open_downloaded_update(path)
    }

    pub fn open_drivers_folder(&self) -> Result<(), String> {
        updates::open_drivers_folder()
    }

    pub fn set_hud_config(&self, hud: HudOverlayConfig) -> SpellbookConfig {
        let mut cfg = self.config.lock().expect("config mutex poisoned");
        cfg.hud = hud;
        let _ = cfg.save();
        cfg.clone()
    }

    pub fn set_notifications(&self, notifications: NotificationConfig) -> SpellbookConfig {
        let mut cfg = self.config.lock().expect("config mutex poisoned");
        cfg.notifications = notifications;
        let _ = cfg.save();
        cfg.clone()
    }

    pub fn set_hotkeys(&self, hotkeys: HotkeyBindings) -> Result<SpellbookConfig, String> {
        hotkeys.validate()?;
        let mut cfg = self.config.lock().expect("config mutex poisoned");
        cfg.hotkeys = hotkeys;
        let _ = cfg.save();
        Ok(cfg.clone())
    }

    pub fn set_automation(&self, automation: AutomationConfig) -> SpellbookConfig {
        let paths: Vec<String> = automation
            .app_rules
            .iter()
            .filter_map(|r| r.exe_path.clone())
            .filter(|p| !p.trim().is_empty())
            .collect();
        let mut cfg = self.config.lock().expect("config mutex poisoned");
        cfg.automation = automation;
        let _ = cfg.save();
        let out = cfg.clone();
        drop(cfg);
        if !paths.is_empty() {
            std::thread::spawn(move || {
                for p in paths {
                    ensure_high_perf_gpu_preference(&p);
                }
            });
        }
        out
    }

    pub fn clear_manual_override(&self) {
        if let Ok(mut auto) = self.automation.lock() {
            auto.clear_manual_override();
        }
    }

    /// Runs 1 Hz background watchers that should work independently of Per-App Automation:
    /// - Sleep / Hibernate Wake auto-recovery (re-applies Battery Cap, Profile/Fans, Aura, Fn-Lock)
    /// - Keyboard Backlight Idle Auto-Timeout (Battery & AC)
    /// - Charge Once to 100% auto-restore when battery reaches >= 99%
    /// - GPU `Optimized` auto Eco on battery (and optional USB-C) / Standard on AC
    /// - Display `Auto Refresh on AC / Battery` when Automation isn't already managing Hz
    pub fn tick_power_watchers(&self, snap: &TelemetrySnapshot) -> Vec<WatcherNotice> {
        let mut notices = Vec::new();
        let cfg = self.get_config();
        let on_ac = snap.power_source != PowerSource::Battery;
        let want_eco_now = Self::should_use_eco_in_optimized(&cfg, snap.power_source);

        // 0. Sleep / Hibernate Wake Detection & Automatic Hardware Recovery (G-Helper style)
        let resumed_from_sleep = if let Ok(mut last) = self.last_wall_tick.lock() {
            let now_sys = SystemTime::now();
            let now_inst = Instant::now();
            let wall_delta = now_sys
                .duration_since(last.0)
                .unwrap_or_else(|_| Duration::from_secs(0));
            *last = (now_sys, now_inst);
            wall_delta >= Duration::from_secs(25)
        } else {
            false
        };

        if resumed_from_sleep {
            append_log("Sleep/Wake resume detected — restoring battery cap, power profile, fans & keyboard light");
            std::thread::sleep(Duration::from_millis(1100));
            if self.acpi.is_connected() {
                let target_cap = if cfg.charge_once_to_100 {
                    100
                } else {
                    cfg.charge_limit_percent
                };
                let _ = self.acpi.set_battery_limit(target_cap);
                let _ = self.acpi.set_performance_mode(cfg.performance_mode);
                let prof = Self::profile_for(&cfg, cfg.performance_mode);
                self.apply_profile_hardware(prof, 0, 0, cfg.gpu_mode);
                let _ = self.acpi.set_fn_lock(cfg.fn_lock);
                let _ = apply_aura(
                    &self.acpi,
                    cfg.aura.mode,
                    cfg.aura.speed,
                    cfg.aura.brightness,
                    &cfg.aura.color1_hex,
                    &cfg.aura.color2_hex,
                    cfg.aura.awake_keyboard,
                    cfg.aura.boot_keyboard,
                    cfg.aura.sleep_keyboard,
                );
                if let Ok(mut dimmed) = self.kb_idle_dimmed.lock() {
                    *dimmed = false;
                }
                if !want_eco_now
                    && cfg.gpu_mode == GpuMode::Optimized
                    && self.acpi.get_gpu_mux_ultimate() != Some(true)
                    && self.acpi.get_gpu_eco() == Some(true)
                {
                    if let Ok(mut pending) = self.pending_eco_switch.lock() {
                        *pending = Some((false, Instant::now() + Duration::from_secs(2)));
                    }
                }
            }
        }

        // 0b. Keyboard Backlight Auto-Timeout on Idle (Battery & AC, zero-CPU Win32 GetLastInputInfo)
        let kb_timeout = if on_ac {
            cfg.kb_timeout_ac_secs
        } else {
            cfg.kb_timeout_battery_secs
        };
        if let Ok(mut dimmed) = self.kb_idle_dimmed.lock() {
            if kb_timeout > 0 && cfg.aura.brightness > 0 {
                let idle_secs = get_user_idle_secs();
                if !*dimmed && idle_secs >= u32::from(kb_timeout) {
                    *dimmed = true;
                    set_keyboard_brightness_only(&self.acpi, 0);
                } else if *dimmed && idle_secs < 2 {
                    *dimmed = false;
                    set_keyboard_brightness_only(&self.acpi, cfg.aura.brightness);
                }
            } else if *dimmed {
                *dimmed = false;
                set_keyboard_brightness_only(&self.acpi, cfg.aura.brightness);
            }
        }

        // 1. Charge Once to 100% completion watcher
        if cfg.charge_once_to_100 && snap.battery_percent.unwrap_or(0) >= 99 {
            let updated = self.set_charge_once_to_100(false);
            notices.push(WatcherNotice {
                key: "battery_cap".into(),
                category: "devices".into(),
                title: format!("Full Charge Reached — Cap {}% Restored", updated.charge_limit_percent),
                detail: "One-time 100% charge completed automatically".into(),
                progress_pct: snap.battery_percent,
                target_page: "battery".into(),
                updated_config: updated,
            });
        }

        // 2. AC / USB-C / Battery power source transition watcher
        let transitioned = if let Ok(mut prev) = self.last_power_on_ac.lock() {
            let changed = *prev != Some(on_ac);
            *prev = Some(on_ac);
            changed
        } else {
            false
        };
        let ps_changed = if let Ok(mut prev_ps) = self.last_power_source.lock() {
            let changed = *prev_ps != Some(snap.power_source);
            *prev_ps = Some(snap.power_source);
            changed
        } else {
            false
        };

        if transitioned || ps_changed {
            // Re-assert active battery cap on charger plug/unplug
            if self.acpi.is_connected() {
                let target_cap = if cfg.charge_once_to_100 {
                    100
                } else {
                    cfg.charge_limit_percent
                };
                let _ = self.acpi.set_battery_limit(target_cap);
            }

            // GPU Optimized mode: debounce & stagger Eco switch so PCIe power cut never
            // collides with Windows/Optimus AC-unplug transition or ChangeDisplaySettingsExW!
            if cfg.gpu_mode == GpuMode::Optimized
                && self.acpi.is_connected()
                && self.acpi.get_gpu_mux_ultimate() != Some(true)
            {
                let want_eco = want_eco_now;
                if self.acpi.get_gpu_eco() != Some(want_eco) {
                    if want_eco {
                        crate::nvml::shutdown_for_eco();
                    }
                    let settle = if want_eco {
                        Duration::from_secs(3)
                    } else {
                        Duration::from_secs(2)
                    };
                    if let Ok(mut pending) = self.pending_eco_switch.lock() {
                        *pending = Some((want_eco, Instant::now() + settle));
                    }
                    append_log(&format!(
                        "Scheduled Optimized GPU switch after {}s settle: ps={:?} -> eco={want_eco}",
                        settle.as_secs(),
                        snap.power_source
                    ));
                }
            }

            // Standalone Auto Refresh ONLY if explicitly enabled alongside AC/Battery switching
            if transitioned
                && cfg.screen_auto_refresh
                && cfg.automation.auto_switch_on_power
                && (!cfg.automation.enabled || cfg.automation.paused)
            {
                let disp = query_primary_display();
                if disp.available_hz.len() >= 2 {
                    let target_hz = if on_ac {
                        *disp.available_hz.last().unwrap_or(&144)
                    } else {
                        *disp.available_hz.first().unwrap_or(&60)
                    };
                    if disp.current_hz != target_hz && set_primary_refresh_rate(target_hz).is_ok() {
                        append_log(&format!(
                            "Auto Refresh on AC/Battery: on_ac={on_ac} -> {target_hz} Hz"
                        ));
                        notices.push(WatcherNotice {
                            key: "display_hz".into(),
                            category: "display".into(),
                            title: format!("Auto Refresh: {target_hz} Hz"),
                            detail: if on_ac {
                                "High refresh restored on AC power".into()
                            } else {
                                "Power-saving refresh on battery".into()
                            },
                            progress_pct: Some(if target_hz > 75 { 100 } else { 45 }),
                            target_page: "display".into(),
                            updated_config: self.get_config(),
                        });
                    }
                }
            }
        }

        // Enforce Battery Charge Limit reliably on ASUS EC:
        // 1) Re-apply once 6s after startup so we win any boot race against ASUSOptimization.
        // 2) Re-assert every 45s while on AC power (and immediately if battery >= cap) so BIOS/sleep never resets it.
        if self.acpi.is_connected() && on_ac {
            let target_cap = if cfg.charge_once_to_100 {
                100
            } else {
                cfg.charge_limit_percent
            };
            let need_boot_reassert = self.started_at.elapsed() >= Duration::from_secs(6)
                && self
                    .boot_cap_reasserted
                    .lock()
                    .map(|mut done| {
                        if !*done {
                            *done = true;
                            true
                        } else {
                            false
                        }
                    })
                    .unwrap_or(false);
            let need_periodic = self
                .last_cap_assert
                .lock()
                .map(|mut ts| {
                    if ts.elapsed() >= Duration::from_secs(45) {
                        *ts = Instant::now();
                        true
                    } else {
                        false
                    }
                })
                .unwrap_or(false);
            if need_boot_reassert || need_periodic {
                let res = self.acpi.set_battery_limit(target_cap);
                if need_boot_reassert {
                    append_log(&format!(
                        "Post-boot battery charge limit re-asserted: {target_cap}% -> {res:?}"
                    ));
                }
            }
        }

        // Self-healing Optimized guard: if AC should be in Standard yet hardware Eco is still stuck ON
        // (e.g. after sleep/wake or driver stall), automatically queue an Eco OFF wake.
        if !self.gpu_switch_in_progress.load(Ordering::SeqCst)
            && !transitioned
            && !want_eco_now
            && cfg.gpu_mode == GpuMode::Optimized
            && self.acpi.is_connected()
            && self.acpi.get_gpu_mux_ultimate() != Some(true)
            && self.acpi.get_gpu_eco() == Some(true)
        {
            if let Ok(mut pending) = self.pending_eco_switch.lock() {
                if pending.is_none() {
                    *pending = Some((false, Instant::now() + Duration::from_secs(1)));
                    append_log("Optimized self-heal: on AC but hw_eco=true — scheduling dGPU wake");
                }
            }
        }

        // Execute any settled Optimized GPU Eco/Standard switch cleanly after power transition finishes
        let due_eco = if let Ok(mut pending) = self.pending_eco_switch.lock() {
            match *pending {
                Some((want_eco, ready_at)) if Instant::now() >= ready_at => {
                    *pending = None;
                    Some(want_eco)
                }
                _ => None,
            }
        } else {
            None
        };

        if let Some(want_eco) = due_eco {
            let still_matches = want_eco == want_eco_now;
            if still_matches
                && cfg.gpu_mode == GpuMode::Optimized
                && self.acpi.is_connected()
                && self.acpi.get_gpu_mux_ultimate() != Some(true)
            {
                let suspended_lively = suspend_lively_for_gpu_switch();
                let lively_restarted = suspended_lively.is_some();
                if want_eco && self.gpu_inventory.is_nvidia_gpu {
                    crate::nvml::shutdown_for_eco();
                    stop_nvidia_container_services();
                }
                let r = self.acpi.set_gpu_eco(want_eco);
                for attempt in 0..6 {
                    std::thread::sleep(Duration::from_millis(300));
                    if self.acpi.get_gpu_eco() == Some(want_eco) {
                        break;
                    }
                    if attempt == 2 {
                        let _ = self.acpi.set_gpu_eco(want_eco);
                    }
                }
                if want_eco && self.acpi.get_gpu_eco() != Some(true) && self.gpu_inventory.is_nvidia_gpu {
                    restart_nvidia_container_services();
                    crate::nvml::resume_from_eco();
                }
                if !want_eco {
                    std::thread::sleep(Duration::from_millis(450));
                    let _ = self.ensure_dgpu_present_after_wake();
                    if self.gpu_inventory.is_nvidia_gpu {
                        restart_nvidia_container_services();
                        std::thread::sleep(Duration::from_millis(300));
                        let _ = self.ensure_dgpu_present_after_wake();
                        crate::nvml::resume_from_eco();
                    }
                }
                if let Some(lively_exe) = suspended_lively {
                    resume_lively_after_gpu_switch(lively_exe);
                }
                // Reset sleep/wake wall clock after blocking GPU switch so it never triggers a false sleep-resume loop
                if let Ok(mut last) = self.last_wall_tick.lock() {
                    *last = (SystemTime::now(), Instant::now());
                }
                append_log(&format!(
                    "Optimized GPU AC/Battery switch: on_ac={on_ac} -> eco={want_eco}, res={r:?}, lively_restarted={lively_restarted}"
                ));
                notices.push(WatcherNotice {
                    key: "gpu_mode".into(),
                    category: "display".into(),
                    title: if want_eco {
                        "Optimized GPU: Eco (Battery)".into()
                    } else {
                        "Optimized GPU: Standard (AC)".into()
                    },
                    detail: if want_eco {
                        "dGPU powered down for maximum battery life".into()
                    } else {
                        "Hybrid NVIDIA Optimus ready on AC power".into()
                    },
                    progress_pct: None,
                    target_page: "display".into(),
                    updated_config: self.get_config(),
                });
            }
        }

        notices
    }

    /// Runs one tick of the Per-Game & optional AC/Battery automation engine.
    /// Per-game rules snapshot the user's exact pre-game state (Power Mode, Fan Curves, Refresh Rate,
    /// Keyboard Light Effect & Colour, GameVisual & Theme) and restore it cleanly upon exiting the game!
    pub fn tick_automation(&self, snap: &TelemetrySnapshot) -> Option<(AutoApplyAction, SpellbookConfig)> {
        let full_cfg = self.get_config();
        let auto_cfg = full_cfg.automation;
        let is_system_or_launcher_ui = snap
            .foreground_process
            .as_deref()
            .map(|p| {
                let low = p.trim().to_ascii_lowercase();
                let stem = low.strip_suffix(".exe").unwrap_or(&low);
                matches!(
                    stem,
                    "spellbook"
                        | "lockapp"
                        | "searchhost"
                        | "searchapp"
                        | "shellexperiencehost"
                        | "startmenuexperiencehost"
                        | "applicationframehost"
                        | "textinputhost"
                        | "dwm"
                        | "logonui"
                        | "systemsettings"
                        | "steam"
                        | "steamwebhelper"
                        | "epicgameslauncher"
                        | "discord"
                        | "code"
                        | "antigravity"
                        | "cursor"
                        | "electron"
                        | "windhawk"
                        | "windowsterminal"
                        | "powershell"
                        | "pwsh"
                        | "cmd"
                        | "taskmgr"
                        | "snippingtool"
                        | "spotify"
                        | "obsidian"
                        | "notion"
                        | "zoom"
                        | "teams"
                        | "ms-teams"
                        | "slack"
                        | "telegram"
                        | "whatsapp"
                        | "abdownloadmanager"
                ) || low.contains("spellbook")
            })
            .unwrap_or(true);
        let is_fullscreen_game = snap.is_fullscreen_active
            && !is_system_or_launcher_ui
            && !full_cfg
                .hud
                .is_excluded_process(snap.foreground_process.as_deref());
        let max_panel_hz = if auto_cfg.immersive_mode {
            query_primary_display().available_hz.into_iter().max()
        } else {
            None
        };
        let active_rule_exe = self
            .automation
            .lock()
            .ok()
            .and_then(|e| e.active_rule_name());
        // Only query running process list when a game profile is active AND foreground left it
        // (prevents Alt-Tabbing to Spellbook/Discord from falsely exiting the game profile!)
        let active_game_still_running = match active_rule_exe.as_deref() {
            Some(rule_exe) => {
                let fg_matches = snap
                    .foreground_process
                    .as_deref()
                    .map(|fg| {
                        let a = fg.trim().to_ascii_lowercase();
                        let b = rule_exe.trim().to_ascii_lowercase();
                        a == b || a == format!("{b}.exe") || format!("{a}.exe") == b
                    })
                    .unwrap_or(false);
                if fg_matches {
                    true
                } else {
                    is_process_running_by_name(rule_exe)
                }
            }
            None => false,
        };
        let action = {
            let mut engine = self.automation.lock().ok()?;
            engine.evaluate_with_immersive(
                &auto_cfg,
                snap.power_source,
                snap.foreground_process.as_deref(),
                active_game_still_running,
                is_fullscreen_game,
                max_panel_hz,
                full_cfg.performance_mode,
            )?
        };

        // Case 1: Exiting a game -> restore exact pre-game snapshot!
        if action.is_game_exit {
            let saved = self.pre_game_snapshot.lock().ok().and_then(|mut g| g.take());
            if let Some(prev) = saved {
                let _ = self.set_performance_mode_internal(prev.mode, false);
                let mut updated: SpellbookConfig;
                {
                    let mut cfg = self.config.lock().expect("config mutex poisoned");
                    let prof = match prev.mode {
                        PerformanceMode::Silent => &mut cfg.silent_profile,
                        PerformanceMode::Balanced => &mut cfg.balanced_profile,
                        PerformanceMode::Turbo => &mut cfg.turbo_profile,
                        PerformanceMode::Custom => &mut cfg.custom_profile,
                    };
                    prof.apply_custom_fans = prev.apply_custom_fans;
                    prof.cpu_fan = prev.cpu_fan.clone();
                    prof.gpu_fan = prev.gpu_fan.clone();
                    if self.acpi.is_connected() && prev.apply_custom_fans {
                        let _ = self
                            .acpi
                            .set_fan_curve(FanChannel::Cpu, &prev.cpu_fan.to_acpi_bytes());
                        let _ = self
                            .acpi
                            .set_fan_curve(FanChannel::Gpu, &prev.gpu_fan.to_acpi_bytes());
                    }
                    let _ = cfg.save();
                    updated = cfg.clone();
                }
                let _ = set_primary_refresh_rate(prev.refresh_rate_hz);
                if updated.screen_overdrive != prev.screen_overdrive {
                    if self.acpi.is_connected() {
                        let _ = self.acpi.set_screen_overdrive(prev.screen_overdrive);
                    }
                    if let Ok(mut cfg) = self.config.lock() {
                        cfg.screen_overdrive = prev.screen_overdrive;
                        let _ = cfg.save();
                        updated = cfg.clone();
                    }
                }
                if let Ok(next) = self.set_aura(prev.aura) {
                    updated = next;
                }
                if let Ok(next) = self.set_visual(prev.visual_mode, prev.color_temp) {
                    updated = next;
                }
                if updated.theme != prev.theme {
                    updated = self.set_theme(prev.theme, None);
                }
                append_log(&format!("Restored exact pre-game state after {}", action.reason));
                return Some((action, updated));
            }
        }

        // Case 2: Entering a game -> save exact pre-game snapshot first!
        if action.is_game_enter {
            let cur = self.get_config();
            let cur_prof = match cur.performance_mode {
                PerformanceMode::Silent => cur.silent_profile.clone(),
                PerformanceMode::Balanced => cur.balanced_profile.clone(),
                PerformanceMode::Turbo => cur.turbo_profile.clone(),
                PerformanceMode::Custom => cur.custom_profile.clone(),
            };
            let cur_hz = query_primary_display().current_hz;
            if let Ok(mut guard) = self.pre_game_snapshot.lock() {
                if guard.is_none() {
                    *guard = Some(PreGameSnapshot {
                        mode: cur.performance_mode,
                        apply_custom_fans: cur_prof.apply_custom_fans,
                        cpu_fan: cur_prof.cpu_fan,
                        gpu_fan: cur_prof.gpu_fan,
                        refresh_rate_hz: cur_hz,
                        screen_overdrive: cur.screen_overdrive,
                        aura: cur.aura,
                        visual_mode: cur.visual_mode,
                        color_temp: cur.color_temp,
                        theme: cur.theme,
                    });
                }
            }
        }

        let mut updated = self.set_performance_mode_internal(action.mode, false);
        if let Some(ref fan_preset) = action.fan_preset {
            if !fan_preset.is_empty() {
                updated = self.apply_fan_preset(fan_preset);
            }
        }
        if let Some(hz) = action.refresh_rate_hz {
            let _ = set_primary_refresh_rate(hz);
        }
        if action.is_game_enter && auto_cfg.immersive_mode && !updated.screen_overdrive {
            if self.acpi.is_connected() {
                let _ = self.acpi.set_screen_overdrive(true);
            }
            if let Ok(mut cfg) = self.config.lock() {
                cfg.screen_overdrive = true;
                let _ = cfg.save();
                updated = cfg.clone();
            }
        }
        if action.light_brightness.is_some()
            || action.light_mode.is_some()
            || action.light_color_hex.is_some()
        {
            let mut light = updated.aura.clone();
            if let Some(bright) = action.light_brightness {
                light.brightness = bright.clamp(0, 3);
            }
            if let Some(lm) = action.light_mode {
                light.accent_sync = false;
                light.mode = lm;
            }
            if let Some(ref hex) = action.light_color_hex {
                if !hex.trim().is_empty() {
                    light.accent_sync = false;
                    if action.light_mode.is_none() {
                        light.mode = AuraMode::Static;
                    }
                    light.color1_hex = hex.clone();
                }
            }
            if let Ok(next) = self.set_aura(light) {
                updated = next;
            }
        }
        if let Some(vm) = action.visual_mode {
            if let Ok(next) = self.set_visual(vm, updated.color_temp) {
                updated = next;
            }
        }
        if let Some(ref th) = action.theme {
            updated = self.set_theme(th.clone(), None);
        }

        // Always re-assert the configured Battery Cap on power transitions
        if self.acpi.is_connected() {
            let target_cap = if updated.charge_once_to_100 {
                100
            } else {
                updated.charge_limit_percent
            };
            let _ = self.acpi.set_battery_limit(target_cap);
        }
        append_log(&format!(
            "Automation applied ({}): mode={:?}, fan={:?}, hz={:?}, light={:?}/{:?}",
            action.reason, action.mode, action.fan_preset, action.refresh_rate_hz, action.light_mode, action.light_color_hex
        ));
        Some((action, updated))
    }

    /// Runs one tick of software-driven dynamic Light modes
    /// (Keypress Ripple, Dual Wave, Temp Gradient, Heatmap, GPU Mode, Battery, Ambient Sync, Audio Pulse).
    pub fn tick_dynamic_light(
        &self,
        cpu_temp: Option<f32>,
        gpu_temp: Option<f32>,
        gpu_mode: GpuMode,
        battery_pct: Option<u8>,
    ) {
        if self.kb_idle_dimmed.lock().map(|d| *d).unwrap_or(false) {
            return;
        }
        let light = self.get_config().aura;
        let _ = light_engine::tick_dynamic_light(
            &self.acpi,
            &light,
            cpu_temp,
            gpu_temp,
            gpu_mode,
            battery_pct,
        );
    }

    /// Steps keyboard backlight brightness (`delta`: -1, +1, or >=4 to wrap 0..=3) and applies to hardware.
    pub fn step_keyboard_brightness(&self, delta: i8) -> Result<SpellbookConfig, String> {
        let mut aura = self.get_config().aura;
        let next = if delta >= 4 {
            (aura.brightness + 1) % 4
        } else {
            (aura.brightness as i16 + delta as i16).clamp(0, 3) as u8
        };
        aura.brightness = next;
        self.set_aura(aura)
    }

    /// Cycles the active Light effect forward (+1) or backward (-1) and applies to hardware.
    pub fn cycle_light_mode(&self, delta: i8) -> Result<SpellbookConfig, String> {
        const ORDER: &[AuraMode] = &[
            AuraMode::Static,
            AuraMode::Breathe,
            AuraMode::ColorCycle,
            AuraMode::Strobe,
            AuraMode::KeypressRipple,
            AuraMode::DualWave,
            AuraMode::TempGradient,
            AuraMode::AmbientSync,
            AuraMode::AudioPulse,
        ];
        let mut aura = self.get_config().aura;
        let idx = ORDER.iter().position(|&m| m == aura.mode).unwrap_or(0) as isize;
        let len = ORDER.len() as isize;
        let next_idx = ((idx + delta as isize) % len + len) % len;
        aura.accent_sync = false;
        aura.mode = ORDER[next_idx as usize];
        self.set_aura(aura)
    }

    /// Opens a connected external USB / HDD drive root (`"E:"`) in Windows File Explorer.
    pub fn open_drive(&self, drive_letter: &str) -> Result<(), String> {
        open_drive_in_explorer(drive_letter)
    }

    /// Directly toggles the default Windows microphone mute + ASUS M3 LED (used by Home quick tile).
    pub fn toggle_mic_mute_direct(&self) -> Result<bool, String> {
        let muted = crate::audio::toggle_mic_mute().map_err(|e| {
            append_log(&format!("Mic Mute UI toggle error: {e}"));
            e
        })?;
        if self.acpi.is_connected() {
            let _ = self.acpi.set_mic_mute_led(muted);
        }
        append_log(&format!("Mic Mute toggled via UI -> muted={muted}"));
        Ok(muted)
    }

    pub fn is_mic_muted(&self) -> bool {
        crate::audio::is_mic_muted().unwrap_or(false)
    }

    /// Syncs touchpad status from Windows Precision TouchPad registry into saved config.
    pub fn sync_touchpad_from_os(&self) -> (bool, SpellbookConfig) {
        let enabled = crate::system_info::get_touchpad_enabled()
            .unwrap_or_else(|| !self.get_config().touchpad_enabled);
        let mut cfg = self.config.lock().expect("config mutex poisoned");
        cfg.touchpad_enabled = enabled;
        let _ = cfg.save();
        (enabled, cfg.clone())
    }
}

impl Default for SpellbookBackend {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn optimized_usbc_controls_eco_on_usbc_power() {
        let mut cfg = SpellbookConfig::default();
        cfg.optimized_usbc = false;
        assert!(SpellbookBackend::should_use_eco_in_optimized(&cfg, PowerSource::Battery));
        assert!(!SpellbookBackend::should_use_eco_in_optimized(&cfg, PowerSource::UsbC));
        assert!(!SpellbookBackend::should_use_eco_in_optimized(&cfg, PowerSource::Barrel));

        cfg.optimized_usbc = true;
        assert!(SpellbookBackend::should_use_eco_in_optimized(&cfg, PowerSource::Battery));
        assert!(SpellbookBackend::should_use_eco_in_optimized(&cfg, PowerSource::UsbC));
        assert!(!SpellbookBackend::should_use_eco_in_optimized(&cfg, PowerSource::Barrel));
    }
}
