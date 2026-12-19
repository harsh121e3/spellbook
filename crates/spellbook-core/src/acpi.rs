//! Windows `\\.\ATKACPI` IOCTL interface modeled directly on `seerge/g-helper`.

use std::ffi::OsStr;
use std::os::windows::ffi::OsStrExt;
use std::sync::Mutex;

use thiserror::Error;
use windows::core::PCWSTR;
use windows::Win32::Foundation::{CloseHandle, HANDLE, INVALID_HANDLE_VALUE};
use windows::Win32::Storage::FileSystem::{
    CreateFileW, FILE_ATTRIBUTE_NORMAL, FILE_GENERIC_READ, FILE_GENERIC_WRITE, FILE_SHARE_READ,
    FILE_SHARE_WRITE, OPEN_EXISTING,
};
use windows::Win32::System::IO::DeviceIoControl;

pub const ATKACPI_PATH: &str = r"\\.\ATKACPI";
pub const IOCTL_ATKACPI: u32 = 0x0022_240C;

pub const METHOD_DSTS: u32 = 0x5354_5344;
pub const METHOD_DEVS: u32 = 0x5356_4544;
pub const METHOD_INIT: u32 = 0x5449_4E49;
pub const METHOD_WDOG: u32 = 0x474F_4457;

/// ASUS ATKACPI device endpoint IDs (matching `seerge/g-helper` `AsusACPI.cs`).
pub mod dev {
    pub const CHARGER_MODE: u32 = 0x0012_006C;
    pub const CHARGER_BARREL: i32 = 1;
    pub const CHARGER_USB: i32 = 2;

    pub const CPU_FAN: u32 = 0x0011_0013;
    pub const GPU_FAN: u32 = 0x0011_0014;
    pub const MID_FAN: u32 = 0x0011_0031;

    pub const BATTERY_DISCHARGE: u32 = 0x0012_005A;
    pub const BATTERY_LIMIT: u32 = 0x0012_0057;

    pub const PERFORMANCE_MODE: u32 = 0x0012_0075;
    pub const VIVOBOOK_MODE: u32 = 0x0011_0019;

    pub const GPU_ECO_ROG: u32 = 0x0009_0020;
    pub const GPU_ECO_VIVO: u32 = 0x0009_0120;
    pub const GPU_MUX_ROG: u32 = 0x0009_0016;
    pub const GPU_MUX_VIVO: u32 = 0x0009_0026;
    pub const GPU_XG_CONNECTED: u32 = 0x0009_0018;
    pub const GPU_XG: u32 = 0x0009_0019;

    pub const SCREEN_OVERDRIVE: u32 = 0x0005_0019;
    pub const SCREEN_OVERDRIVE_SUPPORT: u32 = 0x0005_0020;
    pub const SCREEN_MINILED1: u32 = 0x0005_001E;
    pub const SCREEN_MINILED2: u32 = 0x0005_002E;
    pub const SCREEN_FHD: u32 = 0x0005_001C;
    pub const SCREEN_HDR_CONTROL: u32 = 0x0005_0071;

    pub const DEVS_CPU_FAN_CURVE: u32 = 0x0011_0024;
    pub const DEVS_GPU_FAN_CURVE: u32 = 0x0011_0025;
    pub const DEVS_MID_FAN_CURVE: u32 = 0x0011_0032;
    pub const FAN_HYSTERESIS: u32 = 0x0011_0034;

    pub const TEMP_CPU: u32 = 0x0012_0094;
    pub const TEMP_GPU: u32 = 0x0012_0097;

    pub const PPT_APU_SPPT: u32 = 0x0012_00A0; // sPPT / PL2
    pub const PPT_APU_SPL: u32 = 0x0012_00A3;  // SPL / PL1
    pub const PPT_APU_FPPT: u32 = 0x0012_00C1; // fPPT
    pub const PPT_CPU_B0: u32 = 0x0012_00B0;
    pub const PPT_CPU_B1: u32 = 0x0012_00B1;
    pub const PPT_TEMP_LIMIT: u32 = 0x0012_009E;
    pub const PPT_GPU_BOOST: u32 = 0x0012_00C0;
    pub const PPT_GPU_TEMP_TARGET: u32 = 0x0012_00C2;

    pub const TUF_KB_BRIGHTNESS: u32 = 0x0005_0021;
    pub const TUF_KB: u32 = 0x0010_0056;
    pub const TUF_KB2: u32 = 0x0010_005A;
    pub const TUF_KB_STATE: u32 = 0x0010_0057;
    pub const FN_LOCK: u32 = 0x0010_0023;
    pub const BOOT_SOUND: u32 = 0x0013_0022;
    pub const MIC_MUTE_LED: u32 = 0x0004_0017;
}

#[derive(Debug, Error)]
pub enum AcpiError {
    #[error("ATKACPI device is not available on this machine")]
    NotConnected,
    #[error("DeviceIoControl failed: {0}")]
    IoctlFailed(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PerformanceMode {
    Balanced = 0,
    Turbo = 1,
    Silent = 2,
    Custom = 3,
}

impl PerformanceMode {
    pub fn acpi_code(self) -> i32 {
        match self {
            PerformanceMode::Balanced => 0,
            PerformanceMode::Turbo => 1,
            PerformanceMode::Silent => 2,
            PerformanceMode::Custom => 0,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum GpuMode {
    Eco = 0,
    Standard = 1,
    Ultimate = 2,
    Optimized = 3,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FanChannel {
    Cpu = 0,
    Gpu = 1,
    Mid = 2,
}

/// Thread-safe handle to `\\.\ATKACPI`.
pub struct AsusAcpi {
    handle: Mutex<Option<usize>>,
}

impl AsusAcpi {
    pub fn connect() -> Self {
        let wide: Vec<u16> = OsStr::new(ATKACPI_PATH)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();

        let handle = unsafe {
            CreateFileW(
                PCWSTR(wide.as_ptr()),
                (FILE_GENERIC_READ | FILE_GENERIC_WRITE).0,
                FILE_SHARE_READ | FILE_SHARE_WRITE,
                None,
                OPEN_EXISTING,
                FILE_ATTRIBUTE_NORMAL,
                None,
            )
        };

        let raw = match handle {
            Ok(h) if h != INVALID_HANDLE_VALUE && !h.is_invalid() => Some(h.0 as usize),
            _ => None,
        };

        Self {
            handle: Mutex::new(raw),
        }
    }

    pub fn is_connected(&self) -> bool {
        self.handle.lock().map(|g| g.is_some()).unwrap_or(false)
    }

    pub fn call_method(&self, method_id: u32, args: &[u8]) -> Result<[u8; 16], AcpiError> {
        let guard = self.handle.lock().map_err(|_| AcpiError::NotConnected)?;
        let raw = guard.ok_or(AcpiError::NotConnected)?;
        let handle = HANDLE(raw as *mut core::ffi::c_void);

        let mut in_buf = Vec::with_capacity(8 + args.len());
        in_buf.extend_from_slice(&method_id.to_le_bytes());
        in_buf.extend_from_slice(&(args.len() as u32).to_le_bytes());
        in_buf.extend_from_slice(args);

        let mut out_buf = [0u8; 16];
        let mut bytes_returned: u32 = 0;

        let ok = unsafe {
            DeviceIoControl(
                handle,
                IOCTL_ATKACPI,
                Some(in_buf.as_ptr().cast()),
                in_buf.len() as u32,
                Some(out_buf.as_mut_ptr().cast()),
                out_buf.len() as u32,
                Some(&mut bytes_returned),
                None,
            )
        };

        match ok {
            Ok(()) => Ok(out_buf),
            Err(e) => Err(AcpiError::IoctlFailed(e.to_string())),
        }
    }

    pub fn device_init(&self) -> Result<[u8; 16], AcpiError> {
        self.call_method(METHOD_INIT, &[0u8; 8])
    }

    pub fn device_get_buffer(&self, device_id: u32, status: u32) -> Result<[u8; 16], AcpiError> {
        let mut args = [0u8; 8];
        args[0..4].copy_from_slice(&device_id.to_le_bytes());
        args[4..8].copy_from_slice(&status.to_le_bytes());
        self.call_method(METHOD_DSTS, &args)
    }

    pub fn device_get(&self, device_id: u32) -> Result<i32, AcpiError> {
        let out = self.device_get_buffer(device_id, 0)?;
        let raw = i32::from_le_bytes([out[0], out[1], out[2], out[3]]);
        Ok(raw - 65536)
    }

    pub fn is_supported(&self, device_id: u32) -> bool {
        self.device_get(device_id).map(|v| v >= 0).unwrap_or(false)
    }

    pub fn device_set(&self, device_id: u32, status: i32) -> Result<i32, AcpiError> {
        let mut args = [0u8; 8];
        args[0..4].copy_from_slice(&device_id.to_le_bytes());
        args[4..8].copy_from_slice(&(status as u32).to_le_bytes());
        let out = self.call_method(METHOD_DEVS, &args)?;
        Ok(i32::from_le_bytes([out[0], out[1], out[2], out[3]]))
    }

    pub fn device_set_bytes(&self, device_id: u32, params: &[u8]) -> Result<i32, AcpiError> {
        let mut args = Vec::with_capacity(4 + params.len());
        args.extend_from_slice(&device_id.to_le_bytes());
        args.extend_from_slice(params);
        let out = self.call_method(METHOD_DEVS, &args)?;
        Ok(i32::from_le_bytes([out[0], out[1], out[2], out[3]]))
    }

    pub fn set_performance_mode(&self, mode: PerformanceMode) -> Result<i32, AcpiError> {
        let code = mode.acpi_code();
        if self.is_supported(dev::PERFORMANCE_MODE) {
            return self.device_set(dev::PERFORMANCE_MODE, code);
        }
        if self.is_supported(dev::VIVOBOOK_MODE) {
            let vivo = match code {
                1 => 2,
                2 => 1,
                other => other,
            };
            return self.device_set(dev::VIVOBOOK_MODE, vivo);
        }
        self.device_set(dev::PERFORMANCE_MODE, code)
    }

    pub fn set_battery_limit(&self, percent: u8) -> Result<i32, AcpiError> {
        let clamped = percent.clamp(40, 100) as i32;
        self.device_set(dev::BATTERY_LIMIT, clamped)
    }

    pub fn set_gpu_eco(&self, eco: bool) -> Result<i32, AcpiError> {
        let endpoint = if self.is_supported(dev::GPU_ECO_ROG) {
            dev::GPU_ECO_ROG
        } else {
            dev::GPU_ECO_VIVO
        };
        self.device_set(endpoint, if eco { 1 } else { 0 })
    }

    pub fn get_gpu_eco(&self) -> Option<bool> {
        self.device_get(dev::GPU_ECO_ROG)
            .ok()
            .filter(|&v| v >= 0)
            .or_else(|| self.device_get(dev::GPU_ECO_VIVO).ok().filter(|&v| v >= 0))
            .map(|v| v == 1)
    }

    /// Returns `Some(true)` if MUX is in Ultimate (dGPU-direct) mode, `Some(false)` for MSHybrid/Standard.
    pub fn get_gpu_mux_ultimate(&self) -> Option<bool> {
        self.device_get(dev::GPU_MUX_ROG)
            .ok()
            .filter(|&v| v >= 0)
            .or_else(|| self.device_get(dev::GPU_MUX_VIVO).ok().filter(|&v| v >= 0))
            .map(|v| v == 0)
    }

    pub fn set_gpu_mux(&self, ultimate: bool) -> Result<i32, AcpiError> {
        let endpoint = if self.is_supported(dev::GPU_MUX_ROG) {
            dev::GPU_MUX_ROG
        } else {
            dev::GPU_MUX_VIVO
        };
        // ASUS MUX: 0 = Ultimate (dGPU direct), 1 = Standard (MSHybrid/Optimus)
        self.device_set(endpoint, if ultimate { 0 } else { 1 })
    }

    pub fn get_fan_rpm(&self, fan: FanChannel) -> Option<u32> {
        let endpoint = match fan {
            FanChannel::Cpu => dev::CPU_FAN,
            FanChannel::Gpu => dev::GPU_FAN,
            FanChannel::Mid => dev::MID_FAN,
        };
        let raw = self.device_get(endpoint).ok()?;
        let val = raw & 0xFFFF;
        if val > 120 || (val == 0 && raw < 0) {
            return None;
        }
        Some((val as u32) * 100)
    }

    pub fn get_cpu_temp(&self) -> Option<f32> {
        let raw = self.device_get(dev::TEMP_CPU).ok()?;
        let t = raw & 0xFFFF;
        if (1..=130).contains(&t) {
            Some(t as f32)
        } else {
            None
        }
    }

    pub fn get_gpu_temp(&self) -> Option<f32> {
        let raw = self.device_get(dev::TEMP_GPU).ok()?;
        let t = raw & 0xFFFF;
        if (1..=130).contains(&t) {
            Some(t as f32)
        } else {
            None
        }
    }

    pub fn get_battery_discharge_watts(&self) -> Option<f32> {
        let mut buf = self.device_get_buffer(dev::BATTERY_DISCHARGE, 0).ok()?;
        if buf[2] > 0 {
            buf[2] = 0;
            let raw = i16::from_le_bytes([buf[0], buf[1]]);
            Some((raw as f32) / 100.0)
        } else {
            None
        }
    }

    pub fn set_fan_curve(&self, fan: FanChannel, curve_bytes: &[u8; 16]) -> Result<i32, AcpiError> {
        let endpoint = match fan {
            FanChannel::Cpu => dev::DEVS_CPU_FAN_CURVE,
            FanChannel::Gpu => dev::DEVS_GPU_FAN_CURVE,
            FanChannel::Mid => dev::DEVS_MID_FAN_CURVE,
        };
        self.device_set_bytes(endpoint, curve_bytes)
    }

    pub fn set_power_limits(
        &self,
        spl_watts: u16,
        sppt_watts: u16,
        fppt_watts: Option<u16>,
        is_amd_cpu: bool,
    ) -> Result<(), AcpiError> {
        let spl = spl_watts.clamp(5, 175) as i32;
        let sppt = sppt_watts.clamp(spl as u16, 200) as i32;
        if is_amd_cpu {
            self.device_set(dev::PPT_APU_SPL, spl)?;
            self.device_set(dev::PPT_APU_SPPT, sppt)?;
            if let Some(fppt) = fppt_watts {
                let _ = self.device_set(dev::PPT_APU_FPPT, fppt.clamp(sppt as u16, 250) as i32);
            }
        } else {
            // Modern Intel TUF F15/F16/F17 use PPT_APU_SPL/SPPT while older Intel TUF/Dash F15
            // boards use PPT_CPU_B0 (PL1) & PPT_CPU_B1 (PL2). Push both safely when supported.
            let r1 = self.device_set(dev::PPT_APU_SPL, spl);
            let r2 = self.device_set(dev::PPT_APU_SPPT, sppt);
            let b0 = self.device_set(dev::PPT_CPU_B0, spl);
            let b1 = self.device_set(dev::PPT_CPU_B1, sppt);
            if r1.is_err() && r2.is_err() && b0.is_err() && b1.is_err() {
                r1?;
            }
        }
        Ok(())
    }

    pub fn set_cpu_temp_limit(&self, temp_c: u8) -> Result<i32, AcpiError> {
        self.device_set(dev::PPT_TEMP_LIMIT, temp_c.clamp(70, 98) as i32)
    }

    pub fn set_gpu_dynamic_boost(&self, watts: u8) -> Result<i32, AcpiError> {
        self.device_set(dev::PPT_GPU_BOOST, watts.clamp(0, 25) as i32)
    }

    pub fn set_gpu_temp_target(&self, temp_c: u8) -> Result<i32, AcpiError> {
        self.device_set(dev::PPT_GPU_TEMP_TARGET, temp_c.clamp(70, 87) as i32)
    }

    pub fn set_tuf_keyboard_power(&self, awake: bool, boot: bool, sleep: bool) -> Result<i32, AcpiError> {
        let mut state: i32 = 0xBD | (0x01 << 8);
        if boot {
            state |= 0x03 << 16;
        }
        if awake {
            state |= 0x0C << 16;
        }
        if sleep {
            state |= 0x30 << 16;
        }
        let res = self.device_set(dev::TUF_KB_STATE, state)?;
        if res == 0 {
            // 2025 TUF A14 (FA401KM) rejects the 0x01 << 8 save bit (matching g-helper 11f1a02)
            return self.device_set(dev::TUF_KB_STATE, state & !(0x01 << 8));
        }
        Ok(res)
    }

    pub fn set_screen_overdrive(&self, enabled: bool) -> Result<i32, AcpiError> {
        self.device_set(dev::SCREEN_OVERDRIVE, if enabled { 1 } else { 0 })
    }

    pub fn set_miniled(&self, multizone: bool) -> Result<i32, AcpiError> {
        let endpoint = if self.is_supported(dev::SCREEN_MINILED2) {
            dev::SCREEN_MINILED2
        } else {
            dev::SCREEN_MINILED1
        };
        self.device_set(endpoint, if multizone { 1 } else { 0 })
    }

    pub fn set_fn_lock(&self, enabled: bool) -> Result<i32, AcpiError> {
        self.device_set(dev::FN_LOCK, if enabled { 1 } else { 0 })
    }

    pub fn set_boot_sound(&self, enabled: bool) -> Result<i32, AcpiError> {
        self.device_set(dev::BOOT_SOUND, if enabled { 1 } else { 0 })
    }

    pub fn set_mic_mute_led(&self, muted: bool) -> Result<i32, AcpiError> {
        self.device_set(dev::MIC_MUTE_LED, if muted { 1 } else { 0 })
    }
}

impl Drop for AsusAcpi {
    fn drop(&mut self) {
        if let Ok(mut guard) = self.handle.lock() {
            if let Some(raw) = guard.take() {
                unsafe {
                    let _ = CloseHandle(HANDLE(raw as *mut core::ffi::c_void));
                }
            }
        }
    }
}
