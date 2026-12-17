//! Windows Power Mode overlay switching (`PowerSetActiveOverlayScheme`) and
//! Processor Performance Boost Mode control (`powrprof.dll`), matching `seerge/g-helper`.

use serde::{Deserialize, Serialize};
use std::ffi::c_void;
use windows::core::{s, w, GUID};
use windows::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryW};

use crate::acpi::PerformanceMode;

// Standard Windows 10/11 power overlay GUIDs (matching PowerNative.cs):
const OVERLAY_SILENT: GUID = GUID::from_u128(0x961cc777_2547_4f9d_8174_7d86181b8a7a);
const OVERLAY_BALANCED: GUID = GUID::from_u128(0x00000000_0000_0000_0000_000000000000);
const OVERLAY_TURBO: GUID = GUID::from_u128(0xded574b5_45a0_4f42_8737_46345c09c238);

// Processor power settings subgroup + Performance Boost Mode GUIDs:
const GUID_PROCESSOR_SUBGROUP: GUID = GUID::from_u128(0x54533251_82be_4824_96c1_47b60b740d00);
const GUID_PERF_BOOST_MODE: GUID = GUID::from_u128(0xbe337238_0d82_4146_a960_4f3749d470c7);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum CpuBoostMode {
    Disabled = 0,
    Enabled = 1,
    Aggressive = 2,
    EfficientEnabled = 3,
    #[default]
    EfficientAggressive = 4,
}

impl CpuBoostMode {
    pub fn as_index(self) -> u32 {
        self as u32
    }

    pub fn from_index(idx: u32) -> Self {
        match idx {
            0 => Self::Disabled,
            1 => Self::Enabled,
            2 => Self::Aggressive,
            3 => Self::EfficientEnabled,
            _ => Self::EfficientAggressive,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Disabled => "Disabled",
            Self::Enabled => "Enabled",
            Self::Aggressive => "Aggressive",
            Self::EfficientEnabled => "Efficient Enabled",
            Self::EfficientAggressive => "Efficient Aggressive",
        }
    }
}

type FnSetOverlay = unsafe extern "system" fn(GUID) -> u32;
type FnGetActiveScheme = unsafe extern "system" fn(*mut c_void, *mut *mut GUID) -> u32;
type FnSetActiveScheme = unsafe extern "system" fn(*mut c_void, *const GUID) -> u32;
type FnWriteValueIndex =
    unsafe extern "system" fn(*mut c_void, *const GUID, *const GUID, *const GUID, u32) -> u32;
type FnReadValueIndex =
    unsafe extern "system" fn(*mut c_void, *const GUID, *const GUID, *const GUID, *mut u32) -> u32;
type FnLocalFree = unsafe extern "system" fn(*mut c_void) -> *mut c_void;

pub fn apply_windows_power_overlay(mode: PerformanceMode) -> u32 {
    let guid = match mode {
        PerformanceMode::Silent => OVERLAY_SILENT,
        PerformanceMode::Turbo => OVERLAY_TURBO,
        PerformanceMode::Balanced | PerformanceMode::Custom => OVERLAY_BALANCED,
    };
    unsafe {
        let Ok(module) = LoadLibraryW(w!("powrprof.dll")) else {
            return u32::MAX;
        };
        let Some(sym) = GetProcAddress(module, s!("PowerSetActiveOverlayScheme")) else {
            return u32::MAX;
        };
        let func: FnSetOverlay = std::mem::transmute(sym);
        func(guid)
    }
}

fn free_local_guid(ptr: *mut GUID) {
    if ptr.is_null() {
        return;
    }
    unsafe {
        if let Ok(k32) = LoadLibraryW(w!("kernel32.dll")) {
            if let Some(sym) = GetProcAddress(k32, s!("LocalFree")) {
                let local_free: FnLocalFree = std::mem::transmute(sym);
                let _ = local_free(ptr.cast());
            }
        }
    }
}

/// Reads the current AC Processor Performance Boost Mode index from the active Windows power plan.
pub fn get_cpu_boost_mode() -> Option<CpuBoostMode> {
    unsafe {
        let module = LoadLibraryW(w!("powrprof.dll")).ok()?;
        let get_scheme: FnGetActiveScheme =
            std::mem::transmute(GetProcAddress(module, s!("PowerGetActiveScheme"))?);
        let read_ac: FnReadValueIndex =
            std::mem::transmute(GetProcAddress(module, s!("PowerReadACValueIndex"))?);

        let mut scheme_ptr: *mut GUID = std::ptr::null_mut();
        if get_scheme(std::ptr::null_mut(), &mut scheme_ptr) != 0 || scheme_ptr.is_null() {
            return None;
        }
        let scheme = *scheme_ptr;
        free_local_guid(scheme_ptr);

        let mut val: u32 = 0;
        if read_ac(
            std::ptr::null_mut(),
            &scheme,
            &GUID_PROCESSOR_SUBGROUP,
            &GUID_PERF_BOOST_MODE,
            &mut val,
        ) == 0
        {
            Some(CpuBoostMode::from_index(val))
        } else {
            None
        }
    }
}

/// Applies Processor Performance Boost Mode (`Disabled`, `Enabled`, `Aggressive`, `Efficient...`)
/// to both AC & DC entries of the active Windows power scheme immediately.
pub fn set_cpu_boost_mode(mode: CpuBoostMode) -> Result<(), String> {
    unsafe {
        let module =
            LoadLibraryW(w!("powrprof.dll")).map_err(|e| format!("powrprof.dll load failed: {e}"))?;
        let get_scheme: FnGetActiveScheme = std::mem::transmute(
            GetProcAddress(module, s!("PowerGetActiveScheme"))
                .ok_or("PowerGetActiveScheme missing")?,
        );
        let set_scheme: FnSetActiveScheme = std::mem::transmute(
            GetProcAddress(module, s!("PowerSetActiveScheme"))
                .ok_or("PowerSetActiveScheme missing")?,
        );
        let write_ac: FnWriteValueIndex = std::mem::transmute(
            GetProcAddress(module, s!("PowerWriteACValueIndex"))
                .ok_or("PowerWriteACValueIndex missing")?,
        );
        let write_dc: FnWriteValueIndex = std::mem::transmute(
            GetProcAddress(module, s!("PowerWriteDCValueIndex"))
                .ok_or("PowerWriteDCValueIndex missing")?,
        );

        let mut scheme_ptr: *mut GUID = std::ptr::null_mut();
        let rc = get_scheme(std::ptr::null_mut(), &mut scheme_ptr);
        if rc != 0 || scheme_ptr.is_null() {
            return Err(format!("PowerGetActiveScheme failed ({rc})"));
        }
        let scheme = *scheme_ptr;
        free_local_guid(scheme_ptr);

        let idx = mode.as_index();
        let rc_ac = write_ac(
            std::ptr::null_mut(),
            &scheme,
            &GUID_PROCESSOR_SUBGROUP,
            &GUID_PERF_BOOST_MODE,
            idx,
        );
        let rc_dc = write_dc(
            std::ptr::null_mut(),
            &scheme,
            &GUID_PROCESSOR_SUBGROUP,
            &GUID_PERF_BOOST_MODE,
            idx,
        );
        let _ = set_scheme(std::ptr::null_mut(), &scheme);

        if rc_ac != 0 && rc_dc != 0 {
            Err(format!("Failed to write CPU boost mode (AC={rc_ac}, DC={rc_dc})"))
        } else {
            Ok(())
        }
    }
}
