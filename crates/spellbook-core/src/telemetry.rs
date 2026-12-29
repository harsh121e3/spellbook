//! Live hardware telemetry aggregator (sysinfo + Windows power/storage/foreground + NVML + RyzenSMU + ASUS ATKACPI).

use std::collections::VecDeque;
use std::ffi::c_void;
use std::path::Path;
use std::process::Command;

use serde::{Deserialize, Serialize};
use sysinfo::{DiskKind, Disks, System};
use windows::core::PCWSTR;
use windows::Win32::Foundation::CloseHandle;
use windows::Win32::Storage::FileSystem::{
    CreateFileW, GetDriveTypeW, GetLogicalDrives, FILE_FLAGS_AND_ATTRIBUTES, FILE_SHARE_READ,
    FILE_SHARE_WRITE, OPEN_EXISTING,
};
use windows::Win32::System::IO::DeviceIoControl;
use windows::Win32::System::Power::{
    CallNtPowerInformation, GetSystemPowerStatus, SystemBatteryState, SYSTEM_BATTERY_STATE,
    SYSTEM_POWER_STATUS,
};

use crate::acpi::{dev, AsusAcpi, FanChannel, GpuMode, PerformanceMode};
use crate::system_info::{get_lcd_brightness, query_foreground_window_info};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PowerSource {
    Battery,
    Barrel,
    UsbC,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct TempSample {
    pub cpu_c: f32,
    pub gpu_c: f32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ExternalDriveInfo {
    /// Drive letter such as `"E:"`
    pub drive_letter: String,
    /// Volume name (e.g. `"My Passport"`) or friendly fallback (`"USB Drive"` / `"External HDD"`)
    pub label: String,
    /// Friendly badge: `"USB"`, `"USB HDD"`, `"USB SSD"`, `"SD Card"`, `"HDD"`, `"SSD"`, `"Drive"`
    pub kind: String,
    pub file_system: String,
    pub used_gb: f32,
    pub total_gb: f32,
    pub free_gb: f32,
    pub is_usb: bool,
    pub is_removable: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TelemetrySnapshot {
    pub cpu_temp_c: Option<f32>,
    pub gpu_temp_c: Option<f32>,
    pub cpu_watts: Option<f32>,
    pub gpu_watts: Option<f32>,
    pub cpu_watts_real: bool,
    pub gpu_watts_real: bool,
    pub cpu_usage_pct: f32,
    pub gpu_usage_pct: Option<f32>,
    pub gpu_core_clock_mhz: Option<u32>,
    pub gpu_mem_clock_mhz: Option<u32>,
    pub cpu_fan_rpm: Option<u32>,
    pub gpu_fan_rpm: Option<u32>,
    pub mid_fan_rpm: Option<u32>,
    pub ram_used_mb: u64,
    pub ram_total_mb: u64,
    pub storage_used_gb: f32,
    pub storage_total_gb: f32,
    pub external_drives: Vec<ExternalDriveInfo>,
    pub battery_percent: Option<u8>,
    pub battery_watts: Option<f32>,
    pub battery_rate_watts: Option<f32>,
    pub battery_remaining_mwh: Option<u32>,
    pub battery_max_mwh: Option<u32>,
    pub battery_time_remaining_secs: Option<u32>,
    pub battery_is_charging: bool,
    pub battery_is_discharging: bool,
    pub power_source: PowerSource,
    pub screen_brightness: u8,
    pub fps: Option<u32>,
    pub fps_source: String,
    pub fps_history: Vec<u32>,
    pub live_light_hex: Option<String>,
    pub audio_peak_pct: u8,
    pub performance_mode: PerformanceMode,
    pub gpu_mode: GpuMode,
    pub hw_gpu_eco: Option<bool>,
    pub hw_gpu_mux_ultimate: Option<bool>,
    pub acpi_connected: bool,
    pub is_fullscreen_active: bool,
    pub foreground_process: Option<String>,
    pub active_auto_rule: Option<String>,
    pub manual_override_active: bool,
    pub temp_history: Vec<TempSample>,
}

#[derive(Debug, Clone, Copy, Default)]
pub struct BatteryRuntimeDetails {
    pub is_charging: bool,
    pub is_discharging: bool,
    pub rate_watts: Option<f32>,
    pub remaining_mwh: Option<u32>,
    pub max_mwh: Option<u32>,
    pub time_remaining_secs: Option<u32>,
}

/// Queries live Windows kernel battery state via `CallNtPowerInformation(SystemBatteryState)`
/// plus `GetSystemPowerStatus` fallback for exact mWh energy, live W charge/discharge rate,
/// and OS-estimated seconds remaining.
pub fn read_battery_runtime_details(power_source: PowerSource) -> BatteryRuntimeDetails {
    let mut details = BatteryRuntimeDetails::default();

    let mut sbs = SYSTEM_BATTERY_STATE::default();
    let nt_status = unsafe {
        CallNtPowerInformation(
            SystemBatteryState,
            None,
            0,
            Some(&mut sbs as *mut SYSTEM_BATTERY_STATE as *mut c_void),
            std::mem::size_of::<SYSTEM_BATTERY_STATE>() as u32,
        )
    };
    if nt_status.0 == 0 && sbs.BatteryPresent {
        details.is_charging = sbs.Charging;
        details.is_discharging = sbs.Discharging;
        if sbs.MaxCapacity > 0 && sbs.MaxCapacity < 500_000 {
            details.max_mwh = Some(sbs.MaxCapacity);
        }
        if sbs.RemainingCapacity > 0 && sbs.RemainingCapacity < 500_000 {
            details.remaining_mwh = Some(sbs.RemainingCapacity);
        }
        let raw_rate = sbs.Rate as i32;
        if raw_rate != i32::MIN && raw_rate.abs() < 350_000 {
            let mut w = (raw_rate as f32) / 1000.0;
            // Some EC firmware reports unsigned magnitude even while discharging
            if details.is_discharging && w > 0.0 {
                w = -w;
            } else if details.is_charging && w < 0.0 {
                w = -w;
            }
            details.rate_watts = Some((w * 10.0).round() / 10.0);
        }
        if sbs.EstimatedTime > 0 && sbs.EstimatedTime < 60 * 60 * 48 && power_source == PowerSource::Battery {
            details.time_remaining_secs = Some(sbs.EstimatedTime);
        }
    }

    let mut status = SYSTEM_POWER_STATUS::default();
    if unsafe { GetSystemPowerStatus(&mut status).is_ok() } {
        if !details.is_charging && (status.BatteryFlag & 8) != 0 {
            details.is_charging = true;
        }
        if !details.is_discharging && status.ACLineStatus == 0 {
            details.is_discharging = true;
        }
        if details.time_remaining_secs.is_none()
            && status.ACLineStatus != 1
            && status.BatteryLifeTime > 0
            && status.BatteryLifeTime != u32::MAX
            && status.BatteryLifeTime < 60 * 60 * 48
        {
            details.time_remaining_secs = Some(status.BatteryLifeTime);
        }
    }

    details
}

pub fn read_power_source(acpi: &AsusAcpi) -> (PowerSource, Option<u8>) {
    let mut status = SYSTEM_POWER_STATUS::default();
    let ok = unsafe { GetSystemPowerStatus(&mut status).is_ok() };
    if !ok {
        return (PowerSource::Barrel, None);
    }

    let battery_pct = if status.BatteryLifePercent <= 100 {
        Some(status.BatteryLifePercent)
    } else {
        None
    };

    if status.ACLineStatus != 1 {
        return (PowerSource::Battery, battery_pct);
    }

    if let Ok(charger) = acpi.device_get(dev::CHARGER_MODE) {
        if charger > 0 && (charger & dev::CHARGER_BARREL) == 0 {
            return (PowerSource::UsbC, battery_pct);
        }
    }

    (PowerSource::Barrel, battery_pct)
}

/// Fast 1-microsecond Win32 bitmask of currently mounted logical drive letters (`A:`..`Z:`).
pub fn logical_drives_bitmask() -> u32 {
    unsafe { GetLogicalDrives() }
}

const DRIVE_REMOVABLE_TYPE: u32 = 2;
const DRIVE_FIXED_TYPE: u32 = 3;
const DRIVE_REMOTE_TYPE: u32 = 4;
const DRIVE_RAMDISK_TYPE: u32 = 6;

const IOCTL_STORAGE_QUERY_PROPERTY: u32 = 0x002D_1400;
const BUS_TYPE_1394: u32 = 4;
const BUS_TYPE_USB: u32 = 7;
const BUS_TYPE_SD: u32 = 12;
const BUS_TYPE_MMC: u32 = 13;
const BUS_TYPE_VIRTUAL: u32 = 14;
const BUS_TYPE_FILE_BACKED_VIRTUAL: u32 = 15;

#[repr(C)]
struct StoragePropertyQuery {
    property_id: u32,
    query_type: u32,
    additional_parameters: [u8; 4],
}

/// Queries the Windows `STORAGE_BUS_TYPE` of a mounted volume (`\\.\E:`) without requiring admin rights.
fn query_volume_bus_type(letter: char) -> Option<u32> {
    let path: Vec<u16> = format!("\\\\.\\{}:", letter.to_ascii_uppercase())
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect();
    unsafe {
        let handle = CreateFileW(
            PCWSTR(path.as_ptr()),
            0,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
            None,
            OPEN_EXISTING,
            FILE_FLAGS_AND_ATTRIBUTES(0),
            None,
        )
        .ok()?;

        let query = StoragePropertyQuery {
            property_id: 0, // StorageDeviceProperty
            query_type: 0,  // PropertyStandardQuery
            additional_parameters: [0; 4],
        };
        let mut out_buf = [0u8; 128];
        let mut returned: u32 = 0;
        let ok = DeviceIoControl(
            handle,
            IOCTL_STORAGE_QUERY_PROPERTY,
            Some(&query as *const StoragePropertyQuery as *const c_void),
            std::mem::size_of::<StoragePropertyQuery>() as u32,
            Some(out_buf.as_mut_ptr() as *mut c_void),
            out_buf.len() as u32,
            Some(&mut returned),
            None,
        )
        .is_ok();
        let _ = CloseHandle(handle);

        if ok && returned >= 32 {
            Some(u32::from_le_bytes([
                out_buf[28],
                out_buf[29],
                out_buf[30],
                out_buf[31],
            ]))
        } else {
            None
        }
    }
}

fn classify_drive_kind(bus_type: Option<u32>, is_removable: bool, disk_kind: DiskKind) -> (&'static str, bool) {
    match bus_type {
        Some(BUS_TYPE_SD | BUS_TYPE_MMC) => ("SD Card", true),
        Some(BUS_TYPE_USB | BUS_TYPE_1394) => {
            if is_removable {
                ("USB", true)
            } else {
                match disk_kind {
                    DiskKind::HDD => ("USB HDD", true),
                    DiskKind::SSD => ("USB SSD", true),
                    _ => ("USB Drive", true),
                }
            }
        }
        _ if is_removable => ("USB", true),
        _ => match disk_kind {
            DiskKind::HDD => ("HDD", false),
            DiskKind::SSD => ("SSD", false),
            _ => ("External", false),
        },
    }
}

pub fn sample_primary_disk_gb() -> (f32, f32) {
    sample_storage_and_drives().0
}

/// Samples primary `C:` disk usage AND all attached USB sticks, SD cards, and external/secondary HDDs/SSDs.
pub fn sample_storage_and_drives() -> ((f32, f32), Vec<ExternalDriveInfo>) {
    let disks = Disks::new_with_refreshed_list();
    let target = disks
        .iter()
        .find(|d| {
            d.mount_point()
                .to_string_lossy()
                .to_ascii_uppercase()
                .starts_with("C:")
        })
        .or_else(|| disks.first());

    let primary = if let Some(d) = target {
        let total = d.total_space() as f32 / (1024.0 * 1024.0 * 1024.0);
        let avail = d.available_space() as f32 / (1024.0 * 1024.0 * 1024.0);
        ((total - avail).max(0.0), total.max(1.0))
    } else {
        (0.0, 1.0)
    };

    let mut externals = Vec::new();
    for d in disks.iter() {
        let mount = d.mount_point().to_string_lossy();
        let trimmed = mount.trim();
        let Some(first_ch) = trimmed.chars().next() else {
            continue;
        };
        let letter_ch = first_ch.to_ascii_uppercase();
        if !letter_ch.is_ascii_alphabetic() || letter_ch == 'C' {
            continue;
        }
        if d.total_space() == 0 {
            continue;
        }

        let root_w: Vec<u16> = format!("{}:\\", letter_ch)
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();
        let drive_type = unsafe { GetDriveTypeW(PCWSTR(root_w.as_ptr())) };
        // Skip network shares, virtual RAM disks, and unmounted/optical drives
        if drive_type == DRIVE_REMOTE_TYPE || drive_type == DRIVE_RAMDISK_TYPE {
            continue;
        }
        if drive_type != DRIVE_REMOVABLE_TYPE && drive_type != DRIVE_FIXED_TYPE {
            continue;
        }

        let bus_type = query_volume_bus_type(letter_ch);
        if matches!(bus_type, Some(BUS_TYPE_VIRTUAL | BUS_TYPE_FILE_BACKED_VIRTUAL)) {
            continue;
        }

        let is_removable = d.is_removable() || drive_type == DRIVE_REMOVABLE_TYPE;
        let (kind_str, is_usb) = classify_drive_kind(bus_type, is_removable, d.kind());

        let total_gb = (d.total_space() as f64 / (1024.0 * 1024.0 * 1024.0)) as f32;
        let free_gb = (d.available_space() as f64 / (1024.0 * 1024.0 * 1024.0)) as f32;
        let used_gb = (total_gb - free_gb).max(0.0);

        let raw_name = d.name().to_string_lossy().trim().to_string();
        let label = if !raw_name.is_empty() {
            raw_name
        } else if is_usb || is_removable {
            "USB Drive".to_string()
        } else if kind_str == "HDD" {
            "External HDD".to_string()
        } else {
            "External Drive".to_string()
        };

        let fs = d.file_system().to_string_lossy().trim().to_string();
        externals.push(ExternalDriveInfo {
            drive_letter: format!("{}:", letter_ch),
            label,
            kind: kind_str.to_string(),
            file_system: if fs.is_empty() { "FAT".into() } else { fs },
            used_gb: (used_gb * 10.0).round() / 10.0,
            total_gb: (total_gb * 10.0).round() / 10.0,
            free_gb: (free_gb * 10.0).round() / 10.0,
            is_usb,
            is_removable,
        });
    }

    externals.sort_by(|a, b| a.drive_letter.cmp(&b.drive_letter));
    (primary, externals)
}

/// Validates a drive letter (`"E:"` / `"E"` / `"E:\"`) and opens its root in Windows Explorer.
pub fn validate_drive_root(drive_letter: &str) -> Result<String, String> {
    let trimmed = drive_letter.trim();
    let mut chars = trimmed.chars();
    let ch = chars
        .next()
        .filter(|c| c.is_ascii_alphabetic())
        .ok_or_else(|| "Invalid drive letter".to_string())?
        .to_ascii_uppercase();
    let rest: String = chars.collect();
    if !matches!(rest.as_str(), "" | ":" | ":\\" | ":/") {
        return Err("Invalid drive path".to_string());
    }
    Ok(format!("{ch}:\\"))
}

pub fn open_drive_in_explorer(drive_letter: &str) -> Result<(), String> {
    let root = validate_drive_root(drive_letter)?;
    if !Path::new(&root).exists() {
        return Err(format!("Drive {root} is no longer connected"));
    }
    Command::new("explorer.exe")
        .arg(&root)
        .spawn()
        .map_err(|e| format!("Failed to open {root}: {e}"))?;
    Ok(())
}

#[allow(clippy::too_many_arguments)]
pub fn sample_telemetry(
    sys: &mut System,
    acpi: &AsusAcpi,
    history: &mut VecDeque<TempSample>,
    fps_history: &mut VecDeque<u32>,
    performance_mode: PerformanceMode,
    gpu_mode: GpuMode,
    fallback_brightness: u8,
    storage_gb: (f32, f32),
    external_drives: Vec<ExternalDriveInfo>,
    active_auto_rule: Option<String>,
    manual_override_active: bool,
    is_amd_cpu: bool,
    is_nvidia_gpu: bool,
) -> TelemetrySnapshot {
    sample_telemetry_with_visibility(
        sys,
        acpi,
        history,
        fps_history,
        performance_mode,
        gpu_mode,
        fallback_brightness,
        storage_gb,
        external_drives,
        active_auto_rule,
        manual_override_active,
        is_amd_cpu,
        is_nvidia_gpu,
        true,
        true,
    )
}

/// Zero-stutter telemetry sampler: when `ui_visible` is `false` (Spellbook minimized in tray AND
/// floating HUD off), skips NVML, ACPI GPU temp/fan polling, RyzenSMU/RAPL, ETW FPS, and sysinfo
/// refreshes completely so gaming and NVIDIA Optimus never suffer 1-second polling hitches.
#[allow(clippy::too_many_arguments)]
pub fn sample_telemetry_with_visibility(
    sys: &mut System,
    acpi: &AsusAcpi,
    history: &mut VecDeque<TempSample>,
    fps_history: &mut VecDeque<u32>,
    performance_mode: PerformanceMode,
    gpu_mode: GpuMode,
    fallback_brightness: u8,
    storage_gb: (f32, f32),
    external_drives: Vec<ExternalDriveInfo>,
    active_auto_rule: Option<String>,
    manual_override_active: bool,
    is_amd_cpu: bool,
    is_nvidia_gpu: bool,
    ui_visible: bool,
    need_cpu_temp: bool,
) -> TelemetrySnapshot {
    crate::fps::set_fps_needed(ui_visible);
    let (power_source, battery_percent) = read_power_source(acpi);
    let (foreground_process, foreground_pid, is_fullscreen_active) = query_foreground_window_info();
    let hw_gpu_eco = acpi.get_gpu_eco();
    let hw_gpu_mux_ultimate = acpi.get_gpu_mux_ultimate();

    if !ui_visible {
        let cpu_temp_c = if need_cpu_temp {
            acpi.get_cpu_temp()
        } else {
            None
        };
        return TelemetrySnapshot {
            cpu_temp_c,
            gpu_temp_c: None,
            cpu_watts: None,
            gpu_watts: None,
            cpu_watts_real: false,
            gpu_watts_real: false,
            cpu_usage_pct: 0.0,
            gpu_usage_pct: None,
            gpu_core_clock_mhz: None,
            gpu_mem_clock_mhz: None,
            cpu_fan_rpm: None,
            gpu_fan_rpm: None,
            mid_fan_rpm: None,
            ram_used_mb: 0,
            ram_total_mb: 1,
            storage_used_gb: storage_gb.0,
            storage_total_gb: storage_gb.1,
            external_drives,
            battery_percent,
            battery_watts: None,
            battery_rate_watts: None,
            battery_remaining_mwh: None,
            battery_max_mwh: None,
            battery_time_remaining_secs: None,
            battery_is_charging: power_source != PowerSource::Battery,
            battery_is_discharging: power_source == PowerSource::Battery,
            power_source,
            screen_brightness: fallback_brightness,
            fps: None,
            fps_source: if crate::fps::is_etw_active() {
                "etw".to_string()
            } else {
                "dwm".to_string()
            },
            fps_history: fps_history.iter().copied().collect(),
            live_light_hex: crate::light_engine::latest_live_rgb_hex(),
            audio_peak_pct: crate::light_engine::latest_audio_peak_pct(),
            performance_mode,
            gpu_mode,
            hw_gpu_eco,
            hw_gpu_mux_ultimate,
            acpi_connected: acpi.is_connected(),
            is_fullscreen_active,
            foreground_process,
            active_auto_rule,
            manual_override_active,
            temp_history: history.iter().copied().collect(),
        };
    }

    sys.refresh_cpu_usage();
    sys.refresh_memory();

    let cpu_usage_pct = sys.global_cpu_usage();
    let ram_used_mb = sys.used_memory() / (1024 * 1024);
    let ram_total_mb = (sys.total_memory() / (1024 * 1024)).max(1);
    let nv_pnp_state = if is_nvidia_gpu {
        crate::system_info::query_nvidia_dgpu_power_state()
    } else {
        crate::system_info::DgpuPowerState::Unknown
    };
    let nv_sleeping_or_absent = matches!(
        nv_pnp_state,
        crate::system_info::DgpuPowerState::Absent | crate::system_info::DgpuPowerState::SleepingD3
    );
    let dgpu_sleeping = hw_gpu_eco == Some(true)
        || gpu_mode == GpuMode::Eco
        || (gpu_mode == GpuMode::Optimized && power_source == PowerSource::Battery)
        || nv_sleeping_or_absent;

    // Zero-wake Hybrid telemetry:
    // - When Windows PnP reports the NVIDIA dGPU is Absent (Eco/phantom), SleepingD3, or Unknown
    //   in Hybrid mode, skip BOTH NVML and ACPI GPU temp polling so we never wake it or stutter Optimus.
    // - When NVML skips polling intentionally (20s idle desktop backoff or 2s active cache), NEVER
    //   fall back to `acpi.get_gpu_temp()` — doing so defeated the backoff and caused D0/D3 wake hitches.
    let (nv, acpi_gpu_temp) = if dgpu_sleeping {
        if nv_sleeping_or_absent {
            crate::nvml::clear_idle_backoff();
        }
        (crate::nvml::NvmlSample::default(), None)
    } else if is_nvidia_gpu {
        let can_poll_nv = gpu_mode == GpuMode::Ultimate
            || nv_pnp_state == crate::system_info::DgpuPowerState::AwakeD0;
        if !can_poll_nv {
            (crate::nvml::NvmlSample::default(), None)
        } else {
            let allow_frequent = gpu_mode == GpuMode::Ultimate || is_fullscreen_active;
            let (nv_sample, skipped_by_guard) =
                crate::nvml::sample_nvidia_gpu_guarded_ex(allow_frequent);
            let fallback_temp = if !skipped_by_guard && nv_sample.temp_c.is_none() {
                acpi.get_gpu_temp()
            } else {
                None
            };
            (nv_sample, fallback_temp)
        }
    } else {
        (crate::nvml::NvmlSample::default(), acpi.get_gpu_temp())
    };
    let cpu_temp_c = acpi.get_cpu_temp();
    let gpu_temp_c = nv.temp_c.or(acpi_gpu_temp);
    let batt_details = read_battery_runtime_details(power_source);
    let battery_watts = acpi
        .get_battery_discharge_watts()
        .or_else(|| batt_details.rate_watts.map(|w| w.abs()));
    let battery_rate_watts = batt_details.rate_watts.or_else(|| {
        battery_watts.map(|w| {
            if power_source == PowerSource::Battery || batt_details.is_discharging {
                -w.abs()
            } else if batt_details.is_charging {
                w.abs()
            } else {
                0.0
            }
        })
    });
    let screen_brightness = get_lcd_brightness().unwrap_or(fallback_brightness);
    let fps = crate::fps::sample_live_fps(foreground_pid);
    let fps_source = if crate::fps::is_etw_active() {
        "etw".to_string()
    } else {
        "dwm".to_string()
    };
    fps_history.push_back(fps.unwrap_or(0));
    while fps_history.len() > 24 {
        fps_history.pop_front();
    }

    // Real hardware CPU wattage via PawnIO: Ryzen SMU on AMD TUF, Intel RAPL MSR on Intel TUF
    let real_cpu_w = if is_amd_cpu {
        crate::ryzen::sample_ryzen_package_watts()
    } else {
        crate::intel::sample_intel_package_watts()
    };
    let cpu_watts_real = real_cpu_w.is_some();
    let cpu_watts = real_cpu_w.or_else(|| Some((6.0 + cpu_usage_pct * 0.55).round()));

    // Real NVML milliwatt GPU power readout when awake, fallback estimate otherwise
    let gpu_watts_real = nv.power_watts.is_some();
    let gpu_watts = if dgpu_sleeping || gpu_temp_c.is_none() {
        Some(0.0)
    } else {
        nv.power_watts
            .or_else(|| nv.utilization_pct.map(|u| (5.0 + u * 0.85).round()))
    };

    history.push_back(TempSample {
        cpu_c: cpu_temp_c.unwrap_or(0.0),
        gpu_c: gpu_temp_c.unwrap_or(0.0),
    });
    while history.len() > 60 {
        history.pop_front();
    }

    TelemetrySnapshot {
        cpu_temp_c,
        gpu_temp_c,
        cpu_watts,
        gpu_watts,
        cpu_watts_real,
        gpu_watts_real,
        cpu_usage_pct,
        gpu_usage_pct: nv.utilization_pct,
        gpu_core_clock_mhz: nv.core_clock_mhz,
        gpu_mem_clock_mhz: nv.mem_clock_mhz,
        cpu_fan_rpm: acpi.get_fan_rpm(FanChannel::Cpu),
        gpu_fan_rpm: acpi.get_fan_rpm(FanChannel::Gpu),
        mid_fan_rpm: acpi.get_fan_rpm(FanChannel::Mid),
        ram_used_mb,
        ram_total_mb,
        storage_used_gb: storage_gb.0,
        storage_total_gb: storage_gb.1,
        external_drives,
        battery_percent,
        battery_watts,
        battery_rate_watts,
        battery_remaining_mwh: batt_details.remaining_mwh,
        battery_max_mwh: batt_details.max_mwh,
        battery_time_remaining_secs: batt_details.time_remaining_secs,
        battery_is_charging: batt_details.is_charging,
        battery_is_discharging: batt_details.is_discharging,
        power_source,
        screen_brightness,
        fps,
        fps_source,
        fps_history: fps_history.iter().copied().collect(),
        live_light_hex: crate::light_engine::latest_live_rgb_hex(),
        audio_peak_pct: crate::light_engine::latest_audio_peak_pct(),
        performance_mode,
        gpu_mode,
        hw_gpu_eco,
        hw_gpu_mux_ultimate,
        acpi_connected: acpi.is_connected(),
        is_fullscreen_active,
        foreground_process,
        active_auto_rule,
        manual_override_active,
        temp_history: history.iter().copied().collect(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_usb_hdd_and_removable_drives_cleanly() {
        assert_eq!(classify_drive_kind(Some(BUS_TYPE_USB), true, DiskKind::Unknown(-1)), ("USB", true));
        assert_eq!(classify_drive_kind(Some(BUS_TYPE_USB), false, DiskKind::HDD), ("USB HDD", true));
        assert_eq!(classify_drive_kind(Some(BUS_TYPE_USB), false, DiskKind::SSD), ("USB SSD", true));
        assert_eq!(classify_drive_kind(Some(BUS_TYPE_SD), true, DiskKind::Unknown(-1)), ("SD Card", true));
        assert_eq!(classify_drive_kind(None, false, DiskKind::HDD), ("HDD", false));
    }

    #[test]
    fn validates_drive_root_safely() {
        assert_eq!(validate_drive_root("e:").unwrap(), "E:\\");
        assert_eq!(validate_drive_root("D:\\").unwrap(), "D:\\");
        assert!(validate_drive_root("E:\\Windows\\System32").is_err());
        assert!(validate_drive_root("..\\evil").is_err());
    }
}
