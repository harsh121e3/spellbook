//! Windows display refresh-rate inspection and switching (strictly filtered to verified supported rates).

use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};
use windows::Win32::Graphics::Gdi::{
    ChangeDisplaySettingsExW, EnumDisplaySettingsW, CDS_TEST, CDS_UPDATEREGISTRY, DEVMODEW,
    DISP_CHANGE_SUCCESSFUL, DM_DISPLAYFREQUENCY, ENUM_CURRENT_SETTINGS,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DisplayInfo {
    pub width: u32,
    pub height: u32,
    pub current_hz: u32,
    pub available_hz: Vec<u32>,
}

pub fn query_primary_display() -> DisplayInfo {
    let mut current = DEVMODEW::default();
    current.dmSize = std::mem::size_of::<DEVMODEW>() as u16;

    let ok = unsafe { EnumDisplaySettingsW(None, ENUM_CURRENT_SETTINGS, &mut current).as_bool() };
    if !ok {
        return DisplayInfo {
            width: 1920,
            height: 1080,
            current_hz: 60,
            available_hz: vec![60],
        };
    }

    let width = current.dmPelsWidth;
    let height = current.dmPelsHeight;
    let bpp = current.dmBitsPerPel;
    let current_hz = current.dmDisplayFrequency;

    let mut candidates = BTreeSet::new();
    if current_hz > 0 {
        candidates.insert(current_hz);
    }

    let mut mode_num = 0u32;
    loop {
        let mut mode = DEVMODEW::default();
        mode.dmSize = std::mem::size_of::<DEVMODEW>() as u16;
        let has_more = unsafe {
            EnumDisplaySettingsW(
                None,
                windows::Win32::Graphics::Gdi::ENUM_DISPLAY_SETTINGS_MODE(mode_num),
                &mut mode,
            )
            .as_bool()
        };
        if !has_more {
            break;
        }
        if mode.dmPelsWidth == width
            && mode.dmPelsHeight == height
            && mode.dmBitsPerPel == bpp
            && mode.dmDisplayFrequency >= 48
        {
            candidates.insert(mode.dmDisplayFrequency);
        }
        mode_num += 1;
        if mode_num > 512 {
            break;
        }
    }

    // Verify each candidate refresh rate against Windows driver via CDS_TEST
    let mut verified = Vec::new();
    for hz in candidates {
        if hz == current_hz {
            verified.push(hz);
            continue;
        }
        let mut test_mode = current;
        test_mode.dmDisplayFrequency = hz;
        test_mode.dmFields = DM_DISPLAYFREQUENCY;
        let res = unsafe { ChangeDisplaySettingsExW(None, Some(&test_mode), None, CDS_TEST, None) };
        if res == DISP_CHANGE_SUCCESSFUL {
            verified.push(hz);
        }
    }
    if verified.is_empty() && current_hz > 0 {
        verified.push(current_hz);
    }

    DisplayInfo {
        width,
        height,
        current_hz,
        available_hz: verified,
    }
}

pub fn set_primary_refresh_rate(hz: u32) -> Result<(), String> {
    let mut mode = DEVMODEW::default();
    mode.dmSize = std::mem::size_of::<DEVMODEW>() as u16;
    let ok = unsafe { EnumDisplaySettingsW(None, ENUM_CURRENT_SETTINGS, &mut mode).as_bool() };
    if !ok {
        return Err("Failed to query current display mode".to_string());
    }
    if mode.dmDisplayFrequency == hz {
        return Ok(());
    }

    mode.dmDisplayFrequency = hz;
    mode.dmFields = DM_DISPLAYFREQUENCY;

    let res = unsafe { ChangeDisplaySettingsExW(None, Some(&mode), None, CDS_UPDATEREGISTRY, None) };
    if res == DISP_CHANGE_SUCCESSFUL {
        Ok(())
    } else {
        Err(format!("ChangeDisplaySettingsExW returned code {}", res.0))
    }
}
