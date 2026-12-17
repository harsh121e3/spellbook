//! Native Windows CoreAudio (WASAPI COM) microphone mute toggle & status query,
//! matching `seerge/g-helper` / `Arsenal-1.2.5` `Audio.cs` (zero extra crates).

use std::ffi::c_void;

use windows::core::{BOOL, GUID, HRESULT};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED,
};

// CLSID_MMDeviceEnumerator = {BCDE0395-E52F-467C-8E3D-C4579291692E}
const CLSID_MM_DEVICE_ENUMERATOR: GUID = GUID::from_u128(0xBCDE0395_E52F_467C_8E3D_C4579291692E);
// IID_IMMDeviceEnumerator = {A95664D2-9614-4F35-A746-DE8DB63617E6}
const IID_IMM_DEVICE_ENUMERATOR: GUID = GUID::from_u128(0xA95664D2_9614_4F35_A746_DE8DB63617E6);
// IID_IAudioEndpointVolume = {5CDF2C82-841E-4546-9722-0CF74078229A}
const IID_IAUDIO_ENDPOINT_VOLUME: GUID = GUID::from_u128(0x5CDF2C82_841E_4546_9722_0CF74078229A);

const E_CAPTURE: u32 = 1;
const E_CONSOLE: u32 = 0;
const E_MULTIMEDIA: u32 = 1;
const E_COMMUNICATIONS: u32 = 2;

#[repr(C)]
struct ComObj {
    vtable: *const *const c_void,
}

type FnRelease = unsafe extern "system" fn(*mut c_void) -> u32;
type FnGetDefaultAudioEndpoint =
    unsafe extern "system" fn(*mut c_void, u32, u32, *mut *mut c_void) -> HRESULT;
type FnActivate = unsafe extern "system" fn(
    *mut c_void,
    *const GUID,
    u32,
    *mut c_void,
    *mut *mut c_void,
) -> HRESULT;
type FnSetMute = unsafe extern "system" fn(*mut c_void, BOOL, *const GUID) -> HRESULT;
type FnGetMute = unsafe extern "system" fn(*mut c_void, *mut BOOL) -> HRESULT;

unsafe fn open_capture_endpoint_volume(
    enum_raw: *mut c_void,
    role: u32,
) -> Option<*mut c_void> {
    unsafe {
        let enum_vt = (*(enum_raw as *const ComObj)).vtable;
        // IMMDeviceEnumerator vtable: 4 = GetDefaultAudioEndpoint
        let get_default: FnGetDefaultAudioEndpoint = std::mem::transmute(*enum_vt.add(4));
        let mut dev_raw: *mut c_void = std::ptr::null_mut();
        if get_default(enum_raw, E_CAPTURE, role, &mut dev_raw).is_err() || dev_raw.is_null() {
            return None;
        }
        let dev_vt = (*(dev_raw as *const ComObj)).vtable;
        // IMMDevice vtable: 2 = Release, 3 = Activate
        let activate: FnActivate = std::mem::transmute(*dev_vt.add(3));
        let release_dev: FnRelease = std::mem::transmute(*dev_vt.add(2));

        let mut vol_raw: *mut c_void = std::ptr::null_mut();
        let hr = activate(
            dev_raw,
            &IID_IAUDIO_ENDPOINT_VOLUME,
            CLSCTX_ALL.0,
            std::ptr::null_mut(),
            &mut vol_raw,
        );
        let _ = release_dev(dev_raw);
        if hr.is_ok() && !vol_raw.is_null() {
            Some(vol_raw)
        } else {
            None
        }
    }
}

unsafe fn endpoint_get_mute(vol_raw: *mut c_void) -> Option<bool> {
    unsafe {
        let vt = (*(vol_raw as *const ComObj)).vtable;
        // Verified against windows-0.61.3 IAudioEndpointVolume_Vtbl: 15 = GetMute
        let get_mute: FnGetMute = std::mem::transmute(*vt.add(15));
        let mut muted = BOOL(0);
        if get_mute(vol_raw, &mut muted).is_ok() {
            Some(muted.as_bool())
        } else {
            None
        }
    }
}

unsafe fn endpoint_set_mute(vol_raw: *mut c_void, mute: bool) -> bool {
    unsafe {
        let vt = (*(vol_raw as *const ComObj)).vtable;
        // Verified against windows-0.61.3 IAudioEndpointVolume_Vtbl: 14 = SetMute
        let set_mute: FnSetMute = std::mem::transmute(*vt.add(14));
        set_mute(vol_raw, BOOL::from(mute), std::ptr::null()).is_ok()
    }
}

unsafe fn com_release(raw: *mut c_void) {
    unsafe {
        if !raw.is_null() {
            let vt = (*(raw as *const ComObj)).vtable;
            let release: FnRelease = std::mem::transmute(*vt.add(2));
            let _ = release(raw);
        }
    }
}

/// Reads whether the default Windows capture (microphone) endpoint is currently muted.
pub fn is_mic_muted() -> Option<bool> {
    unsafe {
        let com_inited = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();
        let res = (|| -> Option<bool> {
            let unk: windows::core::IUnknown =
                CoCreateInstance(&CLSID_MM_DEVICE_ENUMERATOR, None, CLSCTX_ALL).ok()?;
            let mut enum_raw: *mut c_void = std::ptr::null_mut();
            if windows::core::Interface::query(&unk, &IID_IMM_DEVICE_ENUMERATOR, &mut enum_raw)
                .is_err()
                || enum_raw.is_null()
            {
                return None;
            }
            let vol = open_capture_endpoint_volume(enum_raw, E_COMMUNICATIONS)
                .or_else(|| open_capture_endpoint_volume(enum_raw, E_CONSOLE))
                .or_else(|| open_capture_endpoint_volume(enum_raw, E_MULTIMEDIA));
            com_release(enum_raw);
            let vol = vol?;
            let state = endpoint_get_mute(vol);
            com_release(vol);
            state
        })();
        if com_inited {
            CoUninitialize();
        }
        res
    }
}

/// Toggles mute on all default Windows capture roles (Communications, Console, Multimedia)
/// and returns the resulting muted state (`true` = muted, `false` = unmuted).
pub fn toggle_mic_mute() -> Result<bool, String> {
    unsafe {
        let com_inited = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();
        let res = (|| -> Result<bool, String> {
            let unk: windows::core::IUnknown =
                CoCreateInstance(&CLSID_MM_DEVICE_ENUMERATOR, None, CLSCTX_ALL)
                    .map_err(|e| format!("MMDeviceEnumerator failed: {e}"))?;
            let mut enum_raw: *mut c_void = std::ptr::null_mut();
            if windows::core::Interface::query(&unk, &IID_IMM_DEVICE_ENUMERATOR, &mut enum_raw)
                .is_err()
                || enum_raw.is_null()
            {
                return Err("Failed to query IMMDeviceEnumerator".to_string());
            }

            let roles = [E_COMMUNICATIONS, E_CONSOLE, E_MULTIMEDIA];
            let mut vols = Vec::new();
            for role in roles {
                if let Some(v) = open_capture_endpoint_volume(enum_raw, role) {
                    vols.push(v);
                }
            }
            com_release(enum_raw);

            if vols.is_empty() {
                return Err("No active microphone capture device found".to_string());
            }

            let current_muted = endpoint_get_mute(vols[0]).unwrap_or(false);
            let next_muted = !current_muted;
            let mut any_ok = false;
            for &v in &vols {
                if endpoint_set_mute(v, next_muted) {
                    any_ok = true;
                }
                com_release(v);
            }

            if any_ok {
                Ok(next_muted)
            } else {
                Err("Failed to toggle microphone mute state".to_string())
            }
        })();
        if com_inited {
            CoUninitialize();
        }
        res
    }
}
