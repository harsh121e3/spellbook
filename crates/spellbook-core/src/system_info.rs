//! Native Windows system queries: BIOS/model info, DWM accent colour, elevation check,
//! fullscreen detection, foreground process lookup, and LCD panel brightness via `\\.\LCD`.

use std::collections::BTreeSet;
use std::ffi::OsStr;
use std::os::windows::ffi::OsStrExt;
use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::Command;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use windows::core::{s, w, BOOL, BSTR, GUID, PCWSTR, PWSTR};
use windows::Win32::Foundation::{CloseHandle, HANDLE, HMODULE, HWND, INVALID_HANDLE_VALUE, LPARAM, RECT};
use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST};
use windows::Win32::Security::{GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY};
use windows::Win32::Storage::FileSystem::{
    CreateFileW, FILE_ATTRIBUTE_NORMAL, FILE_GENERIC_READ, FILE_GENERIC_WRITE, FILE_SHARE_READ,
    FILE_SHARE_WRITE, OPEN_EXISTING,
};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoSetProxyBlanket, CoUninitialize, CLSCTX_INPROC_SERVER,
    COINIT_MULTITHREADED, EOAC_NONE, RPC_C_AUTHN_LEVEL_CALL, RPC_C_IMP_LEVEL_IMPERSONATE,
};
use windows::Win32::System::IO::DeviceIoControl;
use windows::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryW};
use windows::Win32::System::Registry::{
    RegCloseKey, RegCreateKeyExW, RegDeleteValueW, RegOpenKeyExW, RegQueryValueExW,
    RegSetValueExW, HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, KEY_SET_VALUE,
    KEY_WRITE, REG_DWORD, REG_OPTION_NON_VOLATILE, REG_SZ, REG_VALUE_TYPE,
};
use windows::Win32::System::SystemInformation::GetTickCount;
use windows::Win32::System::Threading::{
    GetCurrentProcess, OpenProcess, OpenProcessToken, QueryFullProcessImageNameW, TerminateProcess,
    PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SET_QUOTA, PROCESS_TERMINATE,
};
use windows::Win32::System::Variant::{
    VariantClear, VARIANT, VT_BSTR, VT_I2, VT_I4, VT_UI1, VT_UI2, VT_UI4,
};
use windows::Win32::System::Wmi::{
    IWbemClassObject, IWbemLocator, IWbemServices, WbemLocator, WBEM_FLAG_FORWARD_ONLY,
    WBEM_FLAG_RETURN_IMMEDIATELY, WBEM_GENERIC_FLAG_TYPE,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetLastInputInfo, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP,
    LASTINPUTINFO, VIRTUAL_KEY, VK_F24, VK_LCONTROL, VK_LWIN,
};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetClassNameW, GetForegroundWindow, GetWindowRect, GetWindowTextLengthW,
    GetWindowThreadProcessId, IsWindowVisible,
};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const AUTOSTART_TASK_NAME: &str = "SpellbookAutostart";

const RPC_C_AUTHN_WINNT: u32 = 10;
const RPC_C_AUTHZ_NONE: u32 = 0;

static BRIGHTNESS_CACHE: Mutex<Option<(u8, Instant)>> = Mutex::new(None);

const IOCTL_VIDEO_QUERY_DISPLAY_BRIGHTNESS: u32 = 0x0023_0498;
const IOCTL_VIDEO_SET_DISPLAY_BRIGHTNESS: u32 = 0x0023_049C;

#[repr(C)]
#[derive(Default, Clone, Copy)]
struct DisplayBrightness {
    display_policy: u8,
    ac_brightness: u8,
    dc_brightness: u8,
}

fn read_reg_string(root: HKEY, subkey: PCWSTR, value: PCWSTR) -> Option<String> {
    unsafe {
        let mut hkey = HKEY::default();
        if RegOpenKeyExW(root, subkey, Some(0), KEY_READ, &mut hkey).is_err() {
            return None;
        }
        let mut ty = REG_VALUE_TYPE::default();
        let mut len: u32 = 0;
        let ok = RegQueryValueExW(hkey, value, None, Some(&mut ty), None, Some(&mut len)).is_ok();
        if !ok || len < 2 || ty != REG_SZ {
            let _ = RegCloseKey(hkey);
            return None;
        }
        let mut buf = vec![0u16; (len as usize) / 2];
        let ok2 = RegQueryValueExW(
            hkey,
            value,
            None,
            Some(&mut ty),
            Some(buf.as_mut_ptr().cast()),
            Some(&mut len),
        )
        .is_ok();
        let _ = RegCloseKey(hkey);
        if !ok2 {
            return None;
        }
        let nul = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        let s = String::from_utf16_lossy(&buf[..nul]).trim().to_string();
        if s.is_empty() { None } else { Some(s) }
    }
}

fn read_reg_dword(root: HKEY, subkey: PCWSTR, value: PCWSTR) -> Option<u32> {
    unsafe {
        let mut hkey = HKEY::default();
        if RegOpenKeyExW(root, subkey, Some(0), KEY_READ, &mut hkey).is_err() {
            return None;
        }
        let mut ty = REG_VALUE_TYPE::default();
        let mut data: u32 = 0;
        let mut len: u32 = std::mem::size_of::<u32>() as u32;
        let ok = RegQueryValueExW(
            hkey,
            value,
            None,
            Some(&mut ty),
            Some((&mut data as *mut u32).cast()),
            Some(&mut len),
        )
        .is_ok();
        let _ = RegCloseKey(hkey);
        if ok && ty == REG_DWORD {
            Some(data)
        } else {
            None
        }
    }
}

pub fn query_device_model_and_bios() -> (String, String) {
    let model = read_reg_string(
        HKEY_LOCAL_MACHINE,
        w!(r"HARDWARE\DESCRIPTION\System\BIOS"),
        w!("SystemProductName"),
    )
    .unwrap_or_else(|| "ASUS ROG / TUF Laptop".to_string());

    let bios_raw = read_reg_string(
        HKEY_LOCAL_MACHINE,
        w!(r"HARDWARE\DESCRIPTION\System\BIOS"),
        w!("BIOSVersion"),
    )
    .unwrap_or_else(|| "BIOS".to_string());

    let bios = if let Some((_, ver)) = bios_raw.rsplit_once('.') {
        format!("BIOS {ver}")
    } else {
        bios_raw
    };

    (model, bios)
}

/// Reads the live Windows DWM accent colour (`#RRGGBB`) from Windows Personalization.
/// Prefers `DWM\AccentColor` (ABGR format — exact Windows 11 accent) and falls back to `ColorizationColor`.
pub fn query_windows_accent_hex() -> String {
    if let Some(abgr) = read_reg_dword(
        HKEY_CURRENT_USER,
        w!(r"Software\Microsoft\Windows\DWM"),
        w!("AccentColor"),
    ) {
        let r = (abgr & 0xFF) as u8;
        let g = ((abgr >> 8) & 0xFF) as u8;
        let b = ((abgr >> 16) & 0xFF) as u8;
        return format!("#{r:02X}{g:02X}{b:02X}");
    }
    if let Some(argb) = read_reg_dword(
        HKEY_CURRENT_USER,
        w!(r"Software\Microsoft\Windows\DWM"),
        w!("ColorizationColor"),
    ) {
        let r = ((argb >> 16) & 0xFF) as u8;
        let g = ((argb >> 8) & 0xFF) as u8;
        let b = (argb & 0xFF) as u8;
        return format!("#{r:02X}{g:02X}{b:02X}");
    }
    "#7AAEFF".to_string()
}

/// Checks if the current process is running elevated (Administrator).
pub fn is_process_elevated() -> bool {
    unsafe {
        let mut token = HANDLE::default();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token).is_err() {
            return false;
        }
        let mut elevation = TOKEN_ELEVATION::default();
        let mut ret_len = 0u32;
        let ok = GetTokenInformation(
            token,
            TokenElevation,
            Some((&mut elevation as *mut TOKEN_ELEVATION).cast()),
            std::mem::size_of::<TOKEN_ELEVATION>() as u32,
            &mut ret_len,
        )
        .is_ok();
        let _ = CloseHandle(token);
        ok && elevation.TokenIsElevated != 0
    }
}

/// Returns `(foreground_process_exe, foreground_pid_if_app, is_fullscreen_covering_monitor)`.
pub fn query_foreground_window_info() -> (Option<String>, Option<u32>, bool) {
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.0.is_null() {
            return (None, None, false);
        }

        let mut class_buf = [0u16; 128];
        let class_len = GetClassNameW(hwnd, &mut class_buf) as usize;
        let class_name = String::from_utf16_lossy(&class_buf[..class_len]);
        let is_shell = matches!(
            class_name.as_str(),
            "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd"
        );

        let mut pid: u32 = 0;
        let _ = GetWindowThreadProcessId(hwnd, Some(&mut pid));
        let proc_name = if pid > 0 {
            query_process_name_by_pid(pid)
        } else {
            None
        };

        let is_self = proc_name
            .as_deref()
            .map(|n| n.eq_ignore_ascii_case("spellbook.exe"))
            .unwrap_or(false);

        if is_shell || is_self {
            return (proc_name, None, false);
        }

        let mut rect = RECT::default();
        let got_rect = GetWindowRect(hwnd, &mut rect).is_ok();
        let monitor = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
        let mut mi = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        let got_mi = GetMonitorInfoW(monitor, &mut mi).as_bool();

        let fullscreen = got_rect
            && got_mi
            && rect.left <= mi.rcMonitor.left + 2
            && rect.top <= mi.rcMonitor.top + 2
            && rect.right >= mi.rcMonitor.right - 2
            && rect.bottom >= mi.rcMonitor.bottom - 2;

        (proc_name, if pid > 0 { Some(pid) } else { None }, fullscreen)
    }
}

pub fn query_process_name_by_pid(pid: u32) -> Option<String> {
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 512];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(
            handle,
            PROCESS_NAME_WIN32,
            PWSTR(buf.as_mut_ptr()),
            &mut len,
        )
        .is_ok();
        let _ = CloseHandle(handle);
        if !ok || len == 0 {
            return None;
        }
        let full = String::from_utf16_lossy(&buf[..len as usize]);
        Path::new(&full)
            .file_name()
            .and_then(|s| s.to_str())
            .map(|s| s.to_string())
    }
}

fn open_lcd_device() -> Option<HANDLE> {
    let wide: Vec<u16> = OsStr::new(r"\\.\LCD")
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    unsafe {
        match CreateFileW(
            PCWSTR(wide.as_ptr()),
            (FILE_GENERIC_READ | FILE_GENERIC_WRITE).0,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
            None,
            OPEN_EXISTING,
            FILE_ATTRIBUTE_NORMAL,
            None,
        ) {
            Ok(h) if h != INVALID_HANDLE_VALUE && !h.is_invalid() => Some(h),
            _ => None,
        }
    }
}

unsafe fn connect_root_wmi() -> Result<IWbemServices, String> {
    unsafe {
        let locator: IWbemLocator = CoCreateInstance(&WbemLocator, None, CLSCTX_INPROC_SERVER)
            .map_err(|e| format!("WbemLocator: {e}"))?;
        let services = locator
            .ConnectServer(
                &BSTR::from(r"root\wmi"),
                &BSTR::new(),
                &BSTR::new(),
                &BSTR::new(),
                0,
                &BSTR::new(),
                None,
            )
            .map_err(|e| format!("ConnectServer(root\\wmi): {e}"))?;
        let _ = CoSetProxyBlanket(
            &services,
            RPC_C_AUTHN_WINNT,
            RPC_C_AUTHZ_NONE,
            None,
            RPC_C_AUTHN_LEVEL_CALL,
            RPC_C_IMP_LEVEL_IMPERSONATE,
            None,
            EOAC_NONE,
        );
        Ok(services)
    }
}

fn get_wmi_brightness() -> Option<u8> {
    unsafe {
        let com_inited = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();
        let result = (|| -> Option<u8> {
            let services = connect_root_wmi().ok()?;
            let enumerator = services
                .ExecQuery(
                    &BSTR::from("WQL"),
                    &BSTR::from("SELECT CurrentBrightness FROM WmiMonitorBrightness"),
                    WBEM_FLAG_FORWARD_ONLY | WBEM_FLAG_RETURN_IMMEDIATELY,
                    None,
                )
                .ok()?;
            let mut objs: [Option<IWbemClassObject>; 1] = [None];
            let mut returned = 0u32;
            if enumerator.Next(1500, &mut objs, &mut returned).is_err() || returned == 0 {
                return None;
            }
            let obj = objs[0].take()?;
            let mut val = VARIANT::default();
            if obj.Get(w!("CurrentBrightness"), 0, &mut val, None, None).is_err() {
                return None;
            }
            let raw = variant_to_i32(&val);
            let _ = VariantClear(&mut val);
            raw.map(|v| v.clamp(0, 100) as u8)
        })();
        if com_inited {
            CoUninitialize();
        }
        result
    }
}

fn set_wmi_brightness(percent: u8) -> Result<(), String> {
    let clamped = percent.clamp(0, 100);
    unsafe {
        let com_inited = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();
        let res = (|| -> Result<(), String> {
            let services = connect_root_wmi()?;
            let enumerator = services
                .ExecQuery(
                    &BSTR::from("WQL"),
                    &BSTR::from("SELECT InstanceName FROM WmiMonitorBrightnessMethods"),
                    WBEM_FLAG_FORWARD_ONLY | WBEM_FLAG_RETURN_IMMEDIATELY,
                    None,
                )
                .map_err(|e| format!("Query WmiMonitorBrightnessMethods: {e}"))?;

            let mut objs: [Option<IWbemClassObject>; 1] = [None];
            let mut returned = 0u32;
            let hr = enumerator.Next(1500, &mut objs, &mut returned);
            if hr.is_err() {
                return Err(format!("Next WmiMonitorBrightnessMethods: {hr:?}"));
            }
            if returned == 0 {
                return Err("No WmiMonitorBrightnessMethods instance found".to_string());
            }
            let obj = objs[0]
                .take()
                .ok_or_else(|| "Missing WmiMonitorBrightnessMethods object".to_string())?;
            let mut inst_var = VARIANT::default();
            obj.Get(w!("InstanceName"), 0, &mut inst_var, None, None)
                .map_err(|e| format!("Get InstanceName: {e}"))?;
            let inst_str = variant_to_string(&inst_var)
                .ok_or_else(|| "InstanceName is not a BSTR".to_string())?;
            let _ = VariantClear(&mut inst_var);

            let mut class_obj: Option<IWbemClassObject> = None;
            services
                .GetObject(
                    &BSTR::from("WmiMonitorBrightnessMethods"),
                    WBEM_GENERIC_FLAG_TYPE(0),
                    None,
                    Some(&mut class_obj),
                    None,
                )
                .map_err(|e| format!("GetObject WmiMonitorBrightnessMethods: {e}"))?;
            let class_obj = class_obj.ok_or("Missing class object")?;

            let mut in_def: Option<IWbemClassObject> = None;
            class_obj
                .GetMethod(w!("WmiSetBrightness"), 0, &mut in_def, std::ptr::null_mut())
                .map_err(|e| format!("GetMethod WmiSetBrightness: {e}"))?;
            let in_params = in_def
                .ok_or("Missing WmiSetBrightness in_params")?
                .SpawnInstance(0)
                .map_err(|e| format!("SpawnInstance: {e}"))?;

            let timeout_v = VARIANT::from(1u32);
            let mut bright_v = VARIANT::default();
            (*bright_v.Anonymous.Anonymous).vt = VT_UI1;
            (*bright_v.Anonymous.Anonymous).Anonymous.bVal = clamped;
            in_params
                .Put(w!("Timeout"), 0, &timeout_v, 0)
                .map_err(|e| format!("Put Timeout: {e}"))?;
            in_params
                .Put(w!("Brightness"), 0, &bright_v, 0)
                .map_err(|e| format!("Put Brightness: {e}"))?;

            let escaped = inst_str.replace('\\', "\\\\").replace('\'', "\\'");
            let obj_path = BSTR::from(format!(
                "WmiMonitorBrightnessMethods.InstanceName='{escaped}'"
            ));
            services
                .ExecMethod(
                    &obj_path,
                    &BSTR::from("WmiSetBrightness"),
                    WBEM_GENERIC_FLAG_TYPE(0),
                    None,
                    &in_params,
                    None,
                    None,
                )
                .map_err(|e| format!("ExecMethod WmiSetBrightness: {e}"))?;
            Ok(())
        })();
        if com_inited {
            CoUninitialize();
        }
        res
    }
}

unsafe fn variant_to_i32(v: &VARIANT) -> Option<i32> {
    unsafe {
        let vt = v.Anonymous.Anonymous.vt;
        if vt == VT_UI1 {
            Some(v.Anonymous.Anonymous.Anonymous.bVal as i32)
        } else if vt == VT_I2 {
            Some(v.Anonymous.Anonymous.Anonymous.iVal as i32)
        } else if vt == VT_UI2 {
            Some(v.Anonymous.Anonymous.Anonymous.uiVal as i32)
        } else if vt == VT_I4 {
            Some(v.Anonymous.Anonymous.Anonymous.lVal)
        } else if vt == VT_UI4 {
            Some(v.Anonymous.Anonymous.Anonymous.ulVal as i32)
        } else {
            i32::try_from(v).ok()
        }
    }
}

unsafe fn variant_to_string(v: &VARIANT) -> Option<String> {
    unsafe {
        if v.Anonymous.Anonymous.vt == VT_BSTR {
            Some(v.Anonymous.Anonymous.Anonymous.bstrVal.to_string())
        } else {
            None
        }
    }
}

/// Queries internal laptop LCD panel brightness (`0..=100`) via native WMI (works without admin!)
/// with `\\.\LCD` IOCTL fallback and 2-second caching to keep telemetry fast.
pub fn get_lcd_brightness() -> Option<u8> {
    if let Ok(guard) = BRIGHTNESS_CACHE.lock() {
        if let Some((val, ts)) = *guard {
            if ts.elapsed() < Duration::from_secs(2) {
                return Some(val);
            }
        }
    }
    let fresh = get_wmi_brightness().or_else(get_ioctl_brightness);
    if let (Some(v), Ok(mut guard)) = (fresh, BRIGHTNESS_CACHE.lock()) {
        *guard = Some((v, Instant::now()));
    }
    fresh
}

fn get_ioctl_brightness() -> Option<u8> {
    let h = open_lcd_device()?;
    let mut out = DisplayBrightness::default();
    let mut returned = 0u32;
    let ok = unsafe {
        DeviceIoControl(
            h,
            IOCTL_VIDEO_QUERY_DISPLAY_BRIGHTNESS,
            None,
            0,
            Some((&mut out as *mut DisplayBrightness).cast()),
            std::mem::size_of::<DisplayBrightness>() as u32,
            Some(&mut returned),
            None,
        )
        .is_ok()
    };
    unsafe {
        let _ = CloseHandle(h);
    }
    if ok {
        Some(out.ac_brightness.max(out.dc_brightness).min(100))
    } else {
        None
    }
}

/// Sets internal laptop LCD panel brightness (`0..=100`) via WMI `WmiMonitorBrightnessMethods`
/// (works elevated AND non-elevated!) with `\\.\LCD` fallback.
pub fn set_lcd_brightness(percent: u8) -> Result<(), String> {
    let val = percent.clamp(0, 100);
    let wmi_res = set_wmi_brightness(val);
    if wmi_res.is_ok() {
        if let Ok(mut guard) = BRIGHTNESS_CACHE.lock() {
            *guard = Some((val, Instant::now()));
        }
        return Ok(());
    }

    let h = open_lcd_device().ok_or_else(|| {
        format!(
            "WMI brightness failed ({}); LCD device unavailable",
            wmi_res.unwrap_err()
        )
    })?;
    let payload = DisplayBrightness {
        display_policy: 3, // Both AC and DC
        ac_brightness: val,
        dc_brightness: val,
    };
    let mut returned = 0u32;
    let res = unsafe {
        DeviceIoControl(
            h,
            IOCTL_VIDEO_SET_DISPLAY_BRIGHTNESS,
            Some((&payload as *const DisplayBrightness).cast()),
            std::mem::size_of::<DisplayBrightness>() as u32,
            None,
            0,
            Some(&mut returned),
            None,
        )
    };
    unsafe {
        let _ = CloseHandle(h);
    }
    if res.is_ok() {
        if let Ok(mut guard) = BRIGHTNESS_CACHE.lock() {
            *guard = Some((val, Instant::now()));
        }
    }
    res.map_err(|e| format!("Failed to set LCD brightness: {e}"))
}

/// Reads Windows Precision TouchPad enabled state (`true` = enabled).
pub fn get_touchpad_enabled() -> Option<bool> {
    read_reg_dword(
        HKEY_CURRENT_USER,
        w!(r"SOFTWARE\Microsoft\Windows\CurrentVersion\PrecisionTouchPad\Status"),
        w!("Enabled"),
    )
    .map(|v| v != 0)
}

/// Toggles the Windows 10/11 Precision TouchPad via the native OS shortcut (`Ctrl + Win + F24`,
/// identical to Windows Settings and `seerge/g-helper`) when the current OS state differs from
/// `desired`, then returns the confirmed resulting state.
pub fn set_touchpad_enabled(desired: bool) -> bool {
    if let Some(current) = get_touchpad_enabled() {
        if current == desired {
            return current;
        }
    }

    let make_key = |vk: VIRTUAL_KEY, up: bool| INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: vk,
                wScan: 0,
                dwFlags: if up { KEYEVENTF_KEYUP } else { Default::default() },
                time: 0,
                dwExtraInfo: 0,
            },
        },
    };

    let seq = [
        make_key(VK_LCONTROL, false),
        make_key(VK_LWIN, false),
        make_key(VK_F24, false),
        make_key(VK_F24, true),
        make_key(VK_LWIN, true),
        make_key(VK_LCONTROL, true),
    ];

    unsafe {
        let _ = SendInput(&seq, std::mem::size_of::<INPUT>() as i32);
    }
    std::thread::sleep(Duration::from_millis(110));
    get_touchpad_enabled().unwrap_or(desired)
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct BatteryHealthInfo {
    pub design_capacity_mwh: Option<u32>,
    pub full_charge_capacity_mwh: Option<u32>,
    pub health_percent: Option<f32>,
    pub cycle_count: Option<u32>,
}

unsafe fn query_wmi_u32(services: &IWbemServices, wql: &str, field: PCWSTR) -> Option<u32> {
    unsafe {
        let enumerator = services
            .ExecQuery(
                &BSTR::from("WQL"),
                &BSTR::from(wql),
                WBEM_FLAG_FORWARD_ONLY | WBEM_FLAG_RETURN_IMMEDIATELY,
                None,
            )
            .ok()?;
        let mut objs: [Option<IWbemClassObject>; 1] = [None];
        let mut returned = 0u32;
        if enumerator.Next(1500, &mut objs, &mut returned).is_err() || returned == 0 {
            return None;
        }
        let obj = objs[0].take()?;
        let mut val = VARIANT::default();
        if obj.Get(field, 0, &mut val, None, None).is_err() {
            return None;
        }
        let raw = variant_to_i32(&val);
        let _ = VariantClear(&mut val);
        raw.filter(|&v| v >= 0).map(|v| v as u32)
    }
}

/// Reads real laptop battery health (`DesignCapacity`, `FullChargedCapacity`, `CycleCount`)
/// from native Windows `root\wmi` battery classes.
pub fn query_battery_health() -> BatteryHealthInfo {
    unsafe {
        let com_inited = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();
        let info = (|| -> BatteryHealthInfo {
            let Ok(services) = connect_root_wmi() else {
                return BatteryHealthInfo::default();
            };
            let design = query_wmi_u32(
                &services,
                "SELECT DesignedCapacity FROM BatteryStaticData",
                w!("DesignedCapacity"),
            )
            .filter(|&v| v > 1000);
            let full = query_wmi_u32(
                &services,
                "SELECT FullChargedCapacity FROM BatteryFullChargedCapacity",
                w!("FullChargedCapacity"),
            )
            .filter(|&v| v > 1000);
            let cycles = query_wmi_u32(
                &services,
                "SELECT CycleCount FROM BatteryCycleCount",
                w!("CycleCount"),
            );
            let health_percent = match (design, full) {
                (Some(d), Some(f)) if d > 0 => {
                    let pct = ((f as f32 / d as f32) * 1000.0).round() / 10.0;
                    Some(pct.clamp(1.0, 105.0))
                }
                _ => None,
            };
            BatteryHealthInfo {
                design_capacity_mwh: design,
                full_charge_capacity_mwh: full,
                health_percent,
                cycle_count: cycles,
            }
        })();
        if com_inited {
            CoUninitialize();
        }
        info
    }
}

/// Enumerates clean `.exe` names of currently visible desktop windows for the Per-App rule picker.
pub fn list_running_app_exes() -> Vec<String> {
    unsafe extern "system" fn enum_cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
        unsafe {
            if !IsWindowVisible(hwnd).as_bool() || GetWindowTextLengthW(hwnd) == 0 {
                return BOOL(1);
            }
            let mut pid: u32 = 0;
            let _ = GetWindowThreadProcessId(hwnd, Some(&mut pid));
            if pid > 0 {
                if let Some(exe) = query_process_name_by_pid(pid) {
                    let lower = exe.to_ascii_lowercase();
                    let ignore = matches!(
                        lower.as_str(),
                        "spellbook.exe"
                            | "explorer.exe"
                            | "textinputhost.exe"
                            | "applicationframehost.exe"
                            | "shellexperiencehost.exe"
                            | "searchhost.exe"
                            | "startmenuexperiencehost.exe"
                            | "systemsettings.exe"
                            | "lockapp.exe"
                    );
                    if !ignore {
                        let set = &mut *(lparam.0 as *mut BTreeSet<String>);
                        set.insert(exe);
                    }
                }
            }
            BOOL(1)
        }
    }

    let mut set: BTreeSet<String> = BTreeSet::new();
    unsafe {
        let _ = EnumWindows(Some(enum_cb), LPARAM((&mut set as *mut BTreeSet<String>) as isize));
    }
    set.into_iter().collect()
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct InstalledGame {
    pub name: String,
    pub exe_name: String,
    pub exe_path: String,
    pub source: String,
    pub cover_data_url: Option<String>,
    pub hero_data_url: Option<String>,
    pub logo_data_url: Option<String>,
}

fn encode_base64(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((bytes.len() + 2) / 3 * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((triple >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3F) as usize] as char);
        if chunk.len() > 1 {
            out.push(TABLE[((triple >> 6) & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(TABLE[(triple & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}

fn load_local_image_data_url(path: &std::path::Path) -> Option<String> {
    let bytes = std::fs::read(path).ok()?;
    if bytes.len() < 1_000 || bytes.len() > 2_500_000 {
        return None;
    }
    let mime = if bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
        "image/png"
    } else if bytes.len() >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF {
        "image/jpeg"
    } else {
        return None;
    };
    Some(format!("data:{mime};base64,{}", encode_base64(&bytes)))
}

fn load_steam_local_art(
    steam_root: &std::path::Path,
    app_id: &str,
) -> (Option<String>, Option<String>, Option<String>) {
    let cache_dir = steam_root.join("appcache").join("librarycache");
    let app_dir = cache_dir.join(app_id);

    // Modern Steam (2025/2026) may nest artwork inside a 40-char hash subfolder under librarycache/<appid>/
    let mut subdirs: Vec<std::path::PathBuf> = vec![app_dir.clone()];
    if let Ok(entries) = std::fs::read_dir(&app_dir) {
        for e in entries.flatten() {
            if e.path().is_dir() {
                subdirs.push(e.path());
            }
        }
    }

    let find_in = |names: &[&str], flat_names: &[String]| -> Option<String> {
        for dir in &subdirs {
            for n in names {
                if let Some(url) = load_local_image_data_url(&dir.join(n)) {
                    return Some(url);
                }
            }
        }
        for f in flat_names {
            if let Some(url) = load_local_image_data_url(&cache_dir.join(f)) {
                return Some(url);
            }
        }
        None
    };

    let cover = find_in(
        &["library_600x900_2x.jpg", "library_600x900.jpg", "library_capsule.jpg", "header.jpg"],
        &[format!("{app_id}_library_600x900.jpg"), format!("{app_id}_header.jpg")],
    );
    let hero = find_in(
        &["library_hero.jpg", "header.jpg"],
        &[format!("{app_id}_library_hero.jpg"), format!("{app_id}_header.jpg")],
    );
    let logo = find_in(
        &["logo.png", "library_logo.png"],
        &[format!("{app_id}_logo.png")],
    );
    (cover, hero, logo)
}

fn is_helper_exe(name_lower: &str) -> bool {
    name_lower.contains("unins")
        || name_lower.contains("crash")
        || name_lower.contains("redist")
        || name_lower.contains("setup")
        || name_lower.contains("install")
        || name_lower.contains("dxweb")
        || name_lower.contains("vcredist")
        || name_lower.contains("cleanup")
        || name_lower.contains("updater")
        || name_lower.contains("launcher")
        || name_lower.contains("anticheat")
        || name_lower.contains("easyanticheat")
        || name_lower.contains("battleye")
        || name_lower.contains("ue4prereq")
        || name_lower.contains("ueprereq")
}

/// Finds the primary game executable inside an installation directory (largest non-helper `.exe`).
fn find_primary_exe(dir: &std::path::Path, depth: u8) -> Option<(String, String, u64)> {
    let mut budget: usize = 120;
    find_primary_exe_budgeted(dir, depth, &mut budget)
}

fn find_primary_exe_budgeted(
    dir: &std::path::Path,
    depth: u8,
    budget: &mut usize,
) -> Option<(String, String, u64)> {
    if *budget == 0 {
        return None;
    }
    *budget -= 1;
    let entries = std::fs::read_dir(dir).ok()?;
    let mut best: Option<(String, String, u64)> = None;
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_file() {
            if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
                if ext.eq_ignore_ascii_case("exe") {
                    if let Some(fname) = path.file_name().and_then(|f| f.to_str()) {
                        let lower = fname.to_ascii_lowercase();
                        if !is_helper_exe(&lower) {
                            let sz = entry.metadata().map(|m| m.len()).unwrap_or(0);
                            if sz > 120_000 && best.as_ref().map(|b| sz > b.2).unwrap_or(true) {
                                best = Some((fname.to_string(), path.to_string_lossy().to_string(), sz));
                            }
                        }
                    }
                }
            }
        } else if path.is_dir() && depth > 0 && *budget > 0 {
            let dname = path
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("")
                .to_ascii_lowercase();
            let is_numeric_chunk = dname.len() >= 3 && dname.bytes().all(|b| b.is_ascii_digit());
            if !is_numeric_chunk
                && dname != "_commonredist"
                && dname != "directx"
                && dname != "redist"
                && dname != "support"
            {
                if let Some(sub) = find_primary_exe_budgeted(&path, depth - 1, budget) {
                    if best.as_ref().map(|b| sub.2 > b.2).unwrap_or(true) {
                        best = Some(sub);
                    }
                }
            }
        }
    }
    best
}

fn prettify_folder_game_name(raw: &str) -> String {
    // Split PascalCase folder names like "HogwartsLegacy" -> "Hogwarts Legacy"
    let mut out = String::with_capacity(raw.len() + 6);
    let chars: Vec<char> = raw.chars().collect();
    for (i, &c) in chars.iter().enumerate() {
        if i > 0
            && c.is_uppercase()
            && chars[i - 1].is_lowercase()
            && !out.ends_with(' ')
        {
            out.push(' ');
        }
        out.push(c);
    }
    out
}

fn extract_vdf_value(line: &str, key: &str) -> Option<String> {
    let trimmed = line.trim();
    let needle = format!("\"{key}\"");
    let lower = trimmed.to_ascii_lowercase();
    if !lower.starts_with(&needle.to_ascii_lowercase()) {
        return None;
    }
    let rest = trimmed[needle.len()..].trim();
    let start = rest.find('"')? + 1;
    let end = rest[start..].find('"')? + start;
    Some(rest[start..end].replace("\\\\", "\\"))
}

/// Automatically scans Steam libraries, Epic Games manifests, and common game folders for installed games.
pub fn scan_installed_games() -> Vec<InstalledGame> {
    let mut results: Vec<InstalledGame> = Vec::new();
    let mut seen_exes: std::collections::HashSet<String> = std::collections::HashSet::new();

    // 1) Steam libraries (registry SteamPath + default + libraryfolders.vdf)
    let mut steam_roots: Vec<std::path::PathBuf> = Vec::new();
    for reg_root in [
        read_reg_string(HKEY_CURRENT_USER, w!(r"Software\Valve\Steam"), w!("SteamPath")),
        read_reg_string(
            HKEY_LOCAL_MACHINE,
            w!(r"SOFTWARE\WOW6432Node\Valve\Steam"),
            w!("InstallPath"),
        ),
    ]
    .into_iter()
    .flatten()
    {
        let pb = std::path::PathBuf::from(reg_root.replace('/', "\\"));
        if pb.is_dir() && !steam_roots.contains(&pb) {
            steam_roots.push(pb);
        }
    }
    let default_steam = std::path::PathBuf::from(r"C:\Program Files (x86)\Steam");
    if default_steam.is_dir() && !steam_roots.contains(&default_steam) {
        steam_roots.push(default_steam);
    }
    let initial_roots = steam_roots.clone();
    for sr in initial_roots {
        let vdf = sr.join("steamapps").join("libraryfolders.vdf");
        if let Ok(text) = std::fs::read_to_string(&vdf) {
            for line in text.lines() {
                if let Some(p) = extract_vdf_value(line, "path") {
                    let pb = std::path::PathBuf::from(p);
                    if pb.is_dir() && !steam_roots.contains(&pb) {
                        steam_roots.push(pb);
                    }
                }
            }
        }
    }

    let primary_steam_root = steam_roots.first().cloned();

    for root in &steam_roots {
        let steamapps = root.join("steamapps");
        if let Ok(entries) = std::fs::read_dir(&steamapps) {
            for entry in entries.flatten() {
                let fname = entry.file_name().to_string_lossy().to_string();
                if !fname.starts_with("appmanifest_") || !fname.ends_with(".acf") {
                    continue;
                }
                let Ok(text) = std::fs::read_to_string(entry.path()) else {
                    continue;
                };
                let mut appid = None;
                let mut name = None;
                let mut installdir = None;
                for line in text.lines() {
                    if appid.is_none() {
                        appid = extract_vdf_value(line, "appid");
                    }
                    if name.is_none() {
                        name = extract_vdf_value(line, "name");
                    }
                    if installdir.is_none() {
                        installdir = extract_vdf_value(line, "installdir");
                    }
                }
                if let (Some(game_name), Some(dir_name)) = (name, installdir) {
                    let lower_name = game_name.to_ascii_lowercase();
                    if lower_name.contains("steamworks") || lower_name.contains("proton") || lower_name.contains("redistributable") {
                        continue;
                    }
                    let game_dir = steamapps.join("common").join(&dir_name);
                    if let Some((exe, full_path, _)) = find_primary_exe(&game_dir, 5) {
                        let key = exe.to_ascii_lowercase();
                        if seen_exes.insert(key) {
                            let (mut cover, mut hero, mut logo) = appid
                                .as_deref()
                                .map(|aid| load_steam_local_art(root, aid))
                                .unwrap_or((None, None, None));
                            if (cover.is_none() || hero.is_none() || logo.is_none())
                                && primary_steam_root.is_some()
                            {
                                if let (Some(aid), Some(psr)) = (appid.as_deref(), primary_steam_root.as_deref()) {
                                    let (c2, h2, l2) = load_steam_local_art(psr, aid);
                                    if cover.is_none() { cover = c2; }
                                    if hero.is_none() { hero = h2; }
                                    if logo.is_none() { logo = l2; }
                                }
                            }
                            results.push(InstalledGame {
                                name: game_name,
                                exe_name: exe,
                                exe_path: full_path,
                                source: "Steam".into(),
                                cover_data_url: cover,
                                hero_data_url: hero,
                                logo_data_url: logo,
                            });
                        }
                    }
                }
            }
        }
    }

    // 2) Epic Games Launcher manifests (both ProgramData & per-user LocalAppData)
    let mut epic_manifest_dirs = vec![
        std::path::PathBuf::from(r"C:\ProgramData\Epic\EpicGamesLauncher\Data\Manifests"),
    ];
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        epic_manifest_dirs.push(std::path::PathBuf::from(&local).join(r"EpicGamesLauncher\Saved\Data\Manifests"));
        epic_manifest_dirs.push(std::path::PathBuf::from(&local).join(r"Epic Games\EpicGamesLauncher\Data\Manifests"));
    }
    for epic_dir in epic_manifest_dirs {
        if let Ok(entries) = std::fs::read_dir(&epic_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.extension().and_then(|e| e.to_str()) != Some("item") {
                    continue;
                }
                if let Ok(raw) = std::fs::read_to_string(&path) {
                    if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
                        let display = val.get("DisplayName").and_then(|v| v.as_str()).unwrap_or("").trim();
                        let loc = val.get("InstallLocation").and_then(|v| v.as_str()).unwrap_or("").trim();
                        let launch = val.get("LaunchExecutable").and_then(|v| v.as_str()).unwrap_or("").trim();
                        if !display.is_empty() && !launch.is_empty() {
                            let exe = std::path::Path::new(launch)
                                .file_name()
                                .and_then(|n| n.to_str())
                                .unwrap_or(launch)
                                .to_string();
                            let full = if !loc.is_empty() {
                                std::path::Path::new(loc).join(launch).to_string_lossy().to_string()
                            } else {
                                launch.to_string()
                            };
                            if exe.to_ascii_lowercase().ends_with(".exe") && seen_exes.insert(exe.to_ascii_lowercase()) {
                                results.push(InstalledGame {
                                    name: display.to_string(),
                                    exe_name: exe,
                                    exe_path: full,
                                    source: "Epic".into(),
                                    cover_data_url: None,
                                    hero_data_url: None,
                                    logo_data_url: None,
                                });
                            }
                        }
                    }
                }
            }
        }
    }

    // 2b) Epic Games LauncherInstalled.dat fallback
    let epic_installed = std::path::Path::new(r"C:\ProgramData\Epic\UnrealEngineLauncher\LauncherInstalled.dat");
    if let Ok(raw) = std::fs::read_to_string(epic_installed) {
        if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
            if let Some(arr) = val.get("InstallationList").and_then(|v| v.as_array()) {
                for item in arr {
                    let loc = item.get("InstallLocation").and_then(|v| v.as_str()).unwrap_or("").trim();
                    let app_name = item.get("AppName").and_then(|v| v.as_str()).unwrap_or("").trim();
                    if loc.is_empty() {
                        continue;
                    }
                    let dir = std::path::Path::new(loc);
                    let display = dir
                        .file_name()
                        .and_then(|n| n.to_str())
                        .filter(|s| !s.is_empty())
                        .map(prettify_folder_game_name)
                        .unwrap_or_else(|| app_name.to_string());
                    if let Some((exe, full_path, _)) = find_primary_exe(dir, 5) {
                        if seen_exes.insert(exe.to_ascii_lowercase()) {
                            results.push(InstalledGame {
                                name: display,
                                exe_name: exe,
                                exe_path: full_path,
                                source: "Epic".into(),
                                cover_data_url: None,
                                hero_data_url: None,
                                logo_data_url: None,
                            });
                        }
                    }
                }
            }
        }
    }

    // 3) Common & per-user game install folders (includes %USERPROFILE%\Epic Games for per-user Epic installs!)
    let mut game_folders: Vec<(std::path::PathBuf, &'static str)> = vec![
        (std::path::PathBuf::from(r"C:\Program Files\Epic Games"), "Epic"),
        (std::path::PathBuf::from(r"C:\Program Files (x86)\Epic Games"), "Epic"),
        (std::path::PathBuf::from(r"D:\Epic Games"), "Epic"),
        (std::path::PathBuf::from(r"E:\Epic Games"), "Epic"),
        (std::path::PathBuf::from(r"C:\XboxGames"), "Xbox"),
        (std::path::PathBuf::from(r"D:\XboxGames"), "Xbox"),
        (std::path::PathBuf::from(r"C:\Riot Games"), "Riot"),
        (std::path::PathBuf::from(r"C:\Games"), "Local"),
        (std::path::PathBuf::from(r"D:\Games"), "Local"),
    ];
    if let Ok(profile) = std::env::var("USERPROFILE") {
        game_folders.push((std::path::PathBuf::from(&profile).join("Epic Games"), "Epic"));
        game_folders.push((std::path::PathBuf::from(&profile).join("Games"), "Local"));
    }

    for (root, src) in game_folders {
        if let Ok(entries) = std::fs::read_dir(&root) {
            for entry in entries.flatten() {
                let p = entry.path();
                if !p.is_dir() {
                    continue;
                }
                let raw_name = entry.file_name().to_string_lossy().to_string();
                let lower = raw_name.to_ascii_lowercase();
                if lower.contains("online services") || lower == "launcher" || lower == "gamesave" || lower == "directxredist" {
                    continue;
                }
                if let Some((exe, full_path, _)) = find_primary_exe(&p, 5) {
                    let key = exe.to_ascii_lowercase();
                    if seen_exes.insert(key) {
                        results.push(InstalledGame {
                            name: prettify_folder_game_name(&raw_name),
                            exe_name: exe,
                            exe_path: full_path,
                            source: src.into(),
                            cover_data_url: None,
                            hero_data_url: None,
                            logo_data_url: None,
                        });
                    }
                }
            }
        }
    }

    for g in &mut results {
        // Hydrate cached v3 studio poster, hero banner & transparent logo when available
        let cached = crate::game_covers::load_cached_art_bundle(&g.exe_name, &g.name);
        if cached.cover_data_url.is_some() {
            g.cover_data_url = cached.cover_data_url;
        }
        if cached.hero_data_url.is_some() {
            g.hero_data_url = cached.hero_data_url;
        }
        if cached.logo_data_url.is_some() {
            g.logo_data_url = cached.logo_data_url;
        }
    }
    results.sort_by(|a, b| a.name.to_ascii_lowercase().cmp(&b.name.to_ascii_lowercase()));
    results
}

/// Resolves a Windows `.lnk` shortcut to `(target_path, arguments, working_dir)` via `WScript.Shell`.
fn resolve_lnk_shortcut(lnk_path: &str) -> Option<(String, String, String)> {
    let escaped = lnk_path.replace('\'', "''");
    let script = format!(
        "$s = (New-Object -ComObject WScript.Shell).CreateShortcut('{escaped}'); Write-Output ($s.TargetPath + '|' + $s.Arguments + '|' + $s.WorkingDirectory)"
    );
    let out = Command::new("powershell.exe")
        .args(["-NoProfile", "-Command", &script])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    let line = String::from_utf8_lossy(&out.stdout).trim().to_string();
    let mut parts = line.splitn(3, '|');
    let target = parts.next()?.trim().to_string();
    let args = parts.next().unwrap_or("").trim().to_string();
    let workdir = parts.next().unwrap_or("").trim().to_string();
    if target.is_empty() {
        None
    } else {
        Some((target, args, workdir))
    }
}

/// Registers an executable for Windows 10/11 High-Performance GPU (`GpuPreference=2;`) in
/// `HKCU\Software\Microsoft\DirectX\UserGpuPreferences` so Hybrid/Optimus runs games on the
/// discrete NVIDIA/AMD GPU instead of defaulting to integrated graphics.
/// Sets Windows Graphics Settings GPU preference for a given executable in
/// `HKCU\Software\Microsoft\DirectX\UserGpuPreferences`:
/// - `1` = Power Saving (integrated GPU — AMD Radeon / Intel Graphics)
/// - `2` = High Performance (discrete GPU — NVIDIA RTX / AMD dGPU)
pub fn set_app_gpu_preference(exe_path: &str, preference: u8) -> bool {
    let trimmed = exe_path.trim().trim_matches('"');
    if !trimmed.to_ascii_lowercase().ends_with(".exe") || !std::path::Path::new(trimmed).exists() {
        return false;
    }
    let canonical = std::fs::canonicalize(trimmed)
        .ok()
        .and_then(|p| p.to_str().map(|s| s.trim_start_matches(r"\\?\").to_string()))
        .unwrap_or_else(|| trimmed.to_string());
    let key_path = w!(r"Software\Microsoft\DirectX\UserGpuPreferences");
    let name_w: Vec<u16> = canonical.encode_utf16().chain(std::iter::once(0)).collect();
    let val_str = format!("GpuPreference={preference};\0");
    let val_w: Vec<u16> = val_str.encode_utf16().collect();
    unsafe {
        let mut hkey = HKEY::default();
        if RegCreateKeyExW(
            HKEY_CURRENT_USER,
            key_path,
            Some(0),
            None,
            REG_OPTION_NON_VOLATILE,
            KEY_WRITE,
            None,
            &mut hkey,
            None,
        )
        .is_ok()
        {
            let bytes = std::slice::from_raw_parts(val_w.as_ptr() as *const u8, val_w.len() * 2);
            let ok = RegSetValueExW(hkey, PCWSTR(name_w.as_ptr()), Some(0), REG_SZ, Some(bytes)).is_ok();
            let _ = RegCloseKey(hkey);
            return ok;
        }
    }
    false
}

/// Pins all installed Lively Wallpaper executables (UI + WebView2/CEF/MPV/VLC wallpaper players)
/// to Power Saving (iGPU, `GpuPreference=1;`) so animated wallpapers never wake, lock, or block
/// Eco ↔ Standard/Optimized discrete GPU switching.
pub fn pin_lively_wallpaper_to_igpu(lively_dir_override: Option<&Path>) -> usize {
    let mut candidate_roots: Vec<std::path::PathBuf> = Vec::new();
    if let Some(dir) = lively_dir_override {
        candidate_roots.push(dir.to_path_buf());
    }
    candidate_roots.push(std::path::PathBuf::from(r"C:\Program Files\Lively Wallpaper"));
    candidate_roots.push(std::path::PathBuf::from(r"C:\Program Files (x86)\Lively Wallpaper"));
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        candidate_roots.push(Path::new(&local).join("Programs").join("Lively Wallpaper"));
    }

    let rel_exes = [
        "Lively.exe",
        r"Plugins\WebView2\Lively.Player.WebView2.exe",
        r"Plugins\Cef\Lively.Player.CefSharp.exe",
        r"Plugins\Cef\CefSharp.BrowserSubprocess.exe",
        r"Plugins\Mpv\mpv.exe",
        r"Plugins\libvlc\Lively.Player.Vlc.exe",
        r"Plugins\UI\Lively.UI.WinUI.exe",
    ];

    let mut pinned = 0usize;
    let mut visited = BTreeSet::new();
    for root in candidate_roots {
        if !root.is_dir() {
            continue;
        }
        let norm_root = root.to_string_lossy().to_ascii_lowercase();
        if !visited.insert(norm_root) {
            continue;
        }
        for rel in rel_exes {
            let full = root.join(rel);
            if full.is_file() {
                if let Some(s) = full.to_str() {
                    if set_app_gpu_preference(s, 1) {
                        pinned += 1;
                    }
                }
            }
        }
    }
    pinned
}

/// Detects whether Lively Wallpaper is currently running, pins all of its executables to iGPU,
/// and cleanly releases its desktop `WorkerW` DXGI/WebView2/MPV handles before an ACPI/PnP
/// GPU hardware switch. Returns `Some(lively_exe_path)` if Lively was active so it can be
/// automatically resumed right after the GPU switch finishes.
pub fn suspend_lively_for_gpu_switch() -> Option<String> {
    use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};

    let mut sys = System::new();
    sys.refresh_processes_specifics(
        ProcessesToUpdate::All,
        true,
        ProcessRefreshKind::nothing().with_exe(UpdateKind::OnlyIfNotSet),
    );

    let mut lively_exe_path: Option<String> = None;
    let mut lively_dir: Option<std::path::PathBuf> = None;
    let mut watchdog_pids: Vec<u32> = Vec::new();
    let mut lively_core_pids: Vec<u32> = Vec::new();
    let mut lively_child_pids: Vec<u32> = Vec::new();

    for (pid, proc_info) in sys.processes() {
        let name_lower = proc_info.name().to_string_lossy().to_ascii_lowercase();
        let exe_str = proc_info
            .exe()
            .and_then(|p| p.to_str())
            .unwrap_or("")
            .to_string();
        let exe_lower = exe_str.to_ascii_lowercase();
        let in_lively_dir = exe_lower.contains("lively wallpaper") || exe_lower.contains(r"\lively\");

        if name_lower == "lively.watchdog.exe" {
            watchdog_pids.push(pid.as_u32());
        } else if name_lower == "lively.exe" {
            lively_core_pids.push(pid.as_u32());
            if !exe_str.is_empty() {
                lively_dir = Path::new(&exe_str).parent().map(|p| p.to_path_buf());
                lively_exe_path = Some(exe_str);
            }
        } else if name_lower.starts_with("lively.") || in_lively_dir {
            lively_child_pids.push(pid.as_u32());
            if lively_dir.is_none() && in_lively_dir {
                // Walk up from Plugins/<player>/... to find Lively.exe root
                let mut cur = Path::new(&exe_str).parent();
                while let Some(d) = cur {
                    if d.join("Lively.exe").is_file() {
                        lively_dir = Some(d.to_path_buf());
                        if lively_exe_path.is_none() {
                            lively_exe_path = d.join("Lively.exe").to_str().map(|s| s.to_string());
                        }
                        break;
                    }
                    cur = d.parent();
                }
            }
        }
    }

    if watchdog_pids.is_empty() && lively_core_pids.is_empty() && lively_child_pids.is_empty() {
        let _ = pin_lively_wallpaper_to_igpu(None);
        return None;
    }

    // Recursively collect ALL multi-level descendant subprocesses (children, grandchildren,
    // great-grandchildren — e.g. Lively.exe -> Lively.Player.WebView2.exe -> msedgewebview2.exe
    // -> msedgewebview2.exe --type=gpu-process) so no hidden GPU child survives to block Eco!
    let self_pid = std::process::id();
    let mut lively_tree: BTreeSet<u32> = lively_core_pids
        .iter()
        .chain(lively_child_pids.iter())
        .copied()
        .collect();
    let mut descendant_pids: Vec<u32> = Vec::new();
    for _depth in 0..6 {
        let mut added_any = false;
        for (pid, proc_info) in sys.processes() {
            let pid_u32 = pid.as_u32();
            if pid_u32 == self_pid || lively_tree.contains(&pid_u32) {
                continue;
            }
            if let Some(parent) = proc_info.parent() {
                if lively_tree.contains(&parent.as_u32()) {
                    let n = proc_info.name().to_string_lossy();
                    if !is_protected_system_process(&n) {
                        lively_tree.insert(pid_u32);
                        descendant_pids.push(pid_u32);
                        added_any = true;
                    }
                }
            }
        }
        if !added_any {
            break;
        }
    }

    // Pin Lively executables to Power Saving (iGPU) before restarting it
    let _ = pin_lively_wallpaper_to_igpu(lively_dir.as_deref());

    // Stop Watchdog first so it doesn't interfere, then Lively core, players, and all descendants
    let all_targets: Vec<u32> = watchdog_pids
        .into_iter()
        .chain(lively_core_pids)
        .chain(lively_child_pids)
        .chain(descendant_pids)
        .collect();
    for &pid in &all_targets {
        let _ = terminate_user_process(pid);
    }

    // Actively wait (up to 2.0s) until every terminated Lively / WebView2 GPU process actually exits
    let target_set: BTreeSet<u32> = all_targets.into_iter().collect();
    let deadline = Instant::now() + Duration::from_millis(2000);
    while Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(150));
        sys.refresh_processes_specifics(
            ProcessesToUpdate::All,
            true,
            sysinfo::ProcessRefreshKind::nothing(),
        );
        let any_alive = sys
            .processes()
            .keys()
            .any(|p| target_set.contains(&p.as_u32()));
        if !any_alive {
            break;
        }
    }
    // Brief DWM/DXGI settle after all WorkerW GPU swapchains close
    std::thread::sleep(Duration::from_millis(220));

    lively_exe_path.or_else(|| {
        let fallback = Path::new(r"C:\Program Files\Lively Wallpaper\Lively.exe");
        fallback.is_file().then(|| fallback.to_string_lossy().to_string())
    })
}

/// Pins Spellbook's own executable to Power Saving (iGPU, `GpuPreference=1;`) so its WebView2 UI
/// never wakes or locks the discrete RTX/Radeon GPU.
pub fn pin_self_to_igpu() -> bool {
    let Ok(exe) = std::env::current_exe() else {
        return false;
    };
    exe.to_str()
        .map(|s| set_app_gpu_preference(s, 1))
        .unwrap_or(false)
}

/// Returns seconds since the last keyboard or mouse input using Win32 `GetLastInputInfo` (zero CPU).
pub fn get_user_idle_secs() -> u32 {
    unsafe {
        let mut lii = LASTINPUTINFO {
            cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
            dwTime: 0,
        };
        if GetLastInputInfo(&mut lii).as_bool() {
            let now = GetTickCount();
            return now.wrapping_sub(lii.dwTime) / 1000;
        }
    }
    0
}

/// Toggles Clamshell Mode on AC power: when enabled, closing the laptop lid on AC keeps the system
/// awake (`LIDACTION = 0`) so external monitors stay active; when disabled, restores Sleep (`1`).
pub fn set_clamshell_mode(enabled: bool) -> Result<(), String> {
    let val = if enabled { "0" } else { "1" };
    let out = Command::new("powercfg.exe")
        .args([
            "/SETACVALUEINDEX",
            "SCHEME_CURRENT",
            "SUB_BUTTONS",
            "LIDACTION",
            val,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("powercfg.exe failed: {e}"))?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        return Err(format!("powercfg LIDACTION failed: {}", err.trim()));
    }
    let _ = Command::new("powercfg.exe")
        .args(["/SETACTIVE", "SCHEME_CURRENT"])
        .creation_flags(CREATE_NO_WINDOW)
        .output();
    Ok(())
}

/// Hints Windows to trim idle/cold pages from Spellbook's own working set.
pub fn trim_process_working_set() {
    type FnSetProcessWorkingSetSize = unsafe extern "system" fn(HANDLE, usize, usize) -> i32;
    unsafe {
        if let Ok(hmod) = LoadLibraryW(w!("kernel32.dll")) {
            if let Some(p) = GetProcAddress(hmod, s!("SetProcessWorkingSetSize")) {
                let func: FnSetProcessWorkingSetSize = std::mem::transmute(p);
                let _ = func(GetCurrentProcess(), usize::MAX, usize::MAX);
            }
        }
    }
}

/// Gently trims cold unused pages (e.g. unreferenced Edge PDF/WebRTC/ICU DLL pages) from
/// Spellbook AND its own descendant `msedgewebview2.exe` child processes using standard Win32
/// `SetProcessWorkingSetSize(h, -1, -1)`. Hot UI/GPU pages remain resident with zero stutter,
/// keeping total Task Manager memory lean (~70–105 MB open, ~15–22 MB hibernated in tray).
pub fn trim_spellbook_process_tree_working_set() {
    use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System};
    type FnSetProcessWorkingSetSize = unsafe extern "system" fn(HANDLE, usize, usize) -> i32;

    let trim_fn: Option<FnSetProcessWorkingSetSize> = unsafe {
        LoadLibraryW(w!("kernel32.dll"))
            .ok()
            .and_then(|h| GetProcAddress(h, s!("SetProcessWorkingSetSize")))
            .map(|p| std::mem::transmute(p))
    };
    let Some(func) = trim_fn else {
        return;
    };

    unsafe {
        let _ = func(GetCurrentProcess(), usize::MAX, usize::MAX);
    }

    let self_pid = std::process::id();
    let mut sys = System::new();
    sys.refresh_processes_specifics(
        ProcessesToUpdate::All,
        true,
        ProcessRefreshKind::nothing(),
    );

    let mut tree: BTreeSet<u32> = BTreeSet::new();
    tree.insert(self_pid);
    for _depth in 0..5 {
        let mut added = false;
        for (pid, info) in sys.processes() {
            let pid_u32 = pid.as_u32();
            if tree.contains(&pid_u32) {
                continue;
            }
            if let Some(parent) = info.parent() {
                if tree.contains(&parent.as_u32()) {
                    let n = info.name().to_string_lossy().to_ascii_lowercase();
                    if n.contains("webview2") || n.contains("spellbook") {
                        tree.insert(pid_u32);
                        added = true;
                    }
                }
            }
        }
        if !added {
            break;
        }
    }

    for pid in tree {
        if pid == self_pid {
            continue;
        }
        unsafe {
            if let Ok(handle) = OpenProcess(
                PROCESS_SET_QUOTA | PROCESS_QUERY_LIMITED_INFORMATION,
                false,
                pid,
            ) {
                let _ = func(handle, usize::MAX, usize::MAX);
                let _ = CloseHandle(handle);
            }
        }
    }
}

/// Lightweight check for whether an executable (e.g. `nightreign.exe`) is currently running in Windows.
pub fn is_process_running_by_name(target_exe: &str) -> bool {
    use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System};
    let norm = target_exe.trim().to_ascii_lowercase();
    if norm.is_empty() {
        return false;
    }
    let with_exe = if norm.ends_with(".exe") {
        norm.clone()
    } else {
        format!("{norm}.exe")
    };
    let mut sys = System::new();
    sys.refresh_processes_specifics(
        ProcessesToUpdate::All,
        true,
        ProcessRefreshKind::nothing(),
    );
    sys.processes().values().any(|p| {
        let n = p.name().to_string_lossy().to_ascii_lowercase();
        n == norm || n == with_exe
    })
}

/// Smoothly relaunches Lively Wallpaper in the standard (unelevated) desktop Explorer session
/// after a GPU hardware switch completes, so animated wallpapers resume cleanly on the iGPU.
pub fn resume_lively_after_gpu_switch(lively_exe: String) {
    if lively_exe.trim().is_empty() || !Path::new(&lively_exe).is_file() {
        return;
    }
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(900));
        // Launching via explorer.exe delegates to the unelevated desktop shell token!
        let _ = Command::new("explorer.exe")
            .arg(&lively_exe)
            .creation_flags(CREATE_NO_WINDOW)
            .spawn();
    });
}

/// Stops NVIDIA Display & LocalSystem container services cleanly before entering Eco mode
/// (matching G-Helper's `StopNVService`), releasing driver locks so ACPI `GPU_ECO=1` succeeds.
pub fn stop_nvidia_container_services() {
    for svc in ["NvContainerLocalSystem", "NVDisplay.ContainerLocalSystem"] {
        let _ = Command::new("net.exe")
            .args(["stop", svc, "/y"])
            .creation_flags(CREATE_NO_WINDOW)
            .output();
    }
}

/// Restarts NVIDIA Display & LocalSystem container services after waking the dGPU from Eco
/// (matching G-Helper's `RestartNVService`) so NVIDIA Optimus immediately binds the woken RTX dGPU
/// and routes newly launched games to the discrete GPU without requiring a Windows reboot.
pub fn restart_nvidia_container_services() {
    for svc in ["NVDisplay.ContainerLocalSystem", "NvContainerLocalSystem"] {
        let _ = Command::new("net.exe")
            .args(["stop", svc, "/y"])
            .creation_flags(CREATE_NO_WINDOW)
            .output();
    }
    std::thread::sleep(Duration::from_millis(350));
    for svc in ["NVDisplay.ContainerLocalSystem", "NvContainerLocalSystem"] {
        let _ = Command::new("net.exe")
            .args(["start", svc])
            .creation_flags(CREATE_NO_WINDOW)
            .output();
    }
}

pub fn ensure_high_perf_gpu_preference(exe_or_lnk_path: &str) {
    let trimmed = exe_or_lnk_path.trim().trim_matches('"');
    if trimmed.is_empty() {
        return;
    }
    let resolved = if trimmed.to_ascii_lowercase().ends_with(".lnk") {
        resolve_lnk_shortcut(trimmed)
            .map(|(t, _, _)| t)
            .unwrap_or_default()
    } else {
        trimmed.to_string()
    };
    let _ = set_app_gpu_preference(&resolved, 2);
}

/// Launches a game executable or `.lnk`/`.url` shortcut directly (resolving `.lnk` target,
/// arguments & working directory so Windows never pops open a folder/file menu).
pub fn launch_game_exe(exe_path: &str) -> Result<(), String> {
    let trimmed = exe_path.trim().trim_matches('"');
    let p = std::path::Path::new(trimmed);
    if !p.exists() {
        return Err(format!("Game executable not found: {trimmed}"));
    }
    if p.is_dir() {
        return Err(format!("Expected a game .exe file, got folder: {trimmed}"));
    }
    let ext = p
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();

    if ext == "lnk" {
        if let Some((target, args, workdir)) = resolve_lnk_shortcut(trimmed) {
            let tp = std::path::Path::new(&target);
            if tp.exists() && !tp.is_dir() {
                ensure_high_perf_gpu_preference(&target);
                let mut cmd = Command::new(tp);
                if !workdir.is_empty() && std::path::Path::new(&workdir).is_dir() {
                    cmd.current_dir(&workdir);
                } else if let Some(dir) = tp.parent() {
                    cmd.current_dir(dir);
                }
                if !args.is_empty() {
                    cmd.raw_arg(&args);
                }
                if cmd.spawn().is_ok() {
                    return Ok(());
                }
            }
        }
        // Fallback: Start-Process launches the shortcut target directly without opening Explorer
        let escaped = trimmed.replace('\'', "''");
        return Command::new("powershell.exe")
            .args(["-NoProfile", "-Command", &format!("Start-Process -FilePath '{escaped}'")])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Failed to launch shortcut {trimmed}: {e}"));
    }

    if ext == "url" {
        let escaped = trimmed.replace('\'', "''");
        return Command::new("powershell.exe")
            .args(["-NoProfile", "-Command", &format!("Start-Process -FilePath '{escaped}'")])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Failed to launch shortcut {trimmed}: {e}"));
    }

    ensure_high_perf_gpu_preference(trimmed);
    let mut cmd = Command::new(p);
    if let Some(dir) = p.parent() {
        cmd.current_dir(dir);
    }
    match cmd.spawn() {
        Ok(_) => Ok(()),
        Err(_) => {
            // Fallback via PowerShell Start-Process (handles games with elevation manifests / .bat)
            let escaped = trimmed.replace('\'', "''");
            let work = p
                .parent()
                .and_then(|d| d.to_str())
                .map(|d| format!(" -WorkingDirectory '{}'", d.replace('\'', "''")))
                .unwrap_or_default();
            Command::new("powershell.exe")
                .args([
                    "-NoProfile",
                    "-Command",
                    &format!("Start-Process -FilePath '{escaped}'{work}"),
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn()
                .map(|_| ())
                .map_err(|e| format!("Failed to launch {trimmed}: {e}"))
        }
    }
}

/// Opens a native Windows file dialog so the user can pick any game/app `.exe` or shortcut from disk,
/// returning the FULL path so Spellbook can launch it with 1 click AND auto-detect its process name.
pub fn browse_for_game_exe() -> Option<String> {
    let script = r#"Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.OpenFileDialog; $d.Title = 'Select Game Executable (.exe) or Shortcut (.lnk)'; $d.Filter = 'Games & Shortcuts (*.exe;*.lnk;*.bat)|*.exe;*.lnk;*.bat|All Files (*.*)|*.*'; $d.Multiselect = $false; if ($d.ShowDialog() -eq 'OK') { $d.FileName }"#;
    let out = Command::new("powershell.exe")
        .args(["-NoProfile", "-STA", "-Command", script])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    let picked = String::from_utf8_lossy(&out.stdout).trim().to_string();
    let lower = picked.to_ascii_lowercase();
    if lower.ends_with(".exe") || lower.ends_with(".lnk") || lower.ends_with(".bat") {
        Some(picked)
    } else {
        None
    }
}

/// Checks whether Spellbook is registered to start automatically with Windows
/// (via Task Scheduler `\SpellbookAutostart` or `HKCU\...\Run\Spellbook`).
pub fn get_start_with_windows() -> bool {
    let task_exists = Command::new("schtasks.exe")
        .args(["/Query", "/TN", AUTOSTART_TASK_NAME])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false);
    if task_exists {
        return true;
    }
    read_reg_string(
        HKEY_CURRENT_USER,
        w!(r"Software\Microsoft\Windows\CurrentVersion\Run"),
        w!("Spellbook"),
    )
    .is_some()
}

fn delete_hkcu_run_entry() {
    unsafe {
        let mut hkey = HKEY::default();
        if RegOpenKeyExW(
            HKEY_CURRENT_USER,
            w!(r"Software\Microsoft\Windows\CurrentVersion\Run"),
            Some(0),
            KEY_SET_VALUE,
            &mut hkey,
        )
        .is_ok()
        {
            let _ = RegDeleteValueW(hkey, w!("Spellbook"));
            let _ = RegCloseKey(hkey);
        }
    }
}

fn set_hkcu_run_entry(cmd: &str) -> Result<(), String> {
    unsafe {
        let mut hkey = HKEY::default();
        RegOpenKeyExW(
            HKEY_CURRENT_USER,
            w!(r"Software\Microsoft\Windows\CurrentVersion\Run"),
            Some(0),
            KEY_SET_VALUE,
            &mut hkey,
        )
        .ok()
        .map_err(|e| format!("RegOpenKeyExW(Run): {e}"))?;
        let wide: Vec<u16> = OsStr::new(cmd)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        let bytes = std::slice::from_raw_parts(wide.as_ptr().cast::<u8>(), wide.len() * 2);
        let res = RegSetValueExW(hkey, w!("Spellbook"), Some(0), REG_SZ, Some(bytes));
        let _ = RegCloseKey(hkey);
        res.ok().map_err(|e| format!("RegSetValueExW(Run): {e}"))
    }
}

fn xml_escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

fn current_windows_principal() -> String {
    if let Ok(out) = Command::new("whoami.exe")
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    {
        let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if !s.is_empty() && s.contains('\\') {
            return s;
        }
    }
    let domain = std::env::var("USERDOMAIN").unwrap_or_default();
    let user = std::env::var("USERNAME").unwrap_or_default();
    if !domain.is_empty() && !user.is_empty() {
        format!("{domain}\\{user}")
    } else {
        user
    }
}

/// Builds a laptop-safe Windows Task Scheduler v1.2 XML definition for `\SpellbookAutostart`:
/// - `DisallowStartIfOnBatteries = false` (starts reliably when booting unplugged!)
/// - `StopIfGoingOnBatteries = false` (never killed when unplugging AC!)
/// - `ExecutionTimeLimit = PT0S` (never killed after 72 hours!)
/// - `StartWhenAvailable = true`, `Delay = PT2S` (waits 2s for Explorer tray), `HighestAvailable`.
pub fn build_autostart_task_xml(
    exe_path: &str,
    start_minimized: bool,
    principal_user: &str,
) -> String {
    let exe_esc = xml_escape(exe_path);
    let work_dir = Path::new(exe_path)
        .parent()
        .and_then(|p| p.to_str())
        .map(xml_escape)
        .unwrap_or_default();
    let args_tag = if start_minimized {
        "\r\n      <Arguments>--minimized</Arguments>"
    } else {
        ""
    };
    let workdir_tag = if work_dir.is_empty() {
        String::new()
    } else {
        format!("\r\n      <WorkingDirectory>{work_dir}</WorkingDirectory>")
    };
    let user_tag = if principal_user.trim().is_empty() {
        String::new()
    } else {
        format!("\r\n      <UserId>{}</UserId>", xml_escape(principal_user.trim()))
    };

    let trigger_user_tag = if principal_user.trim().is_empty() {
        String::new()
    } else {
        format!("\r\n      <UserId>{}</UserId>", xml_escape(principal_user.trim()))
    };

    format!(
        "<?xml version=\"1.0\" encoding=\"UTF-16\"?>\r\n\
<Task version=\"1.2\" xmlns=\"http://schemas.microsoft.com/windows/2004/02/mit/task\">\r\n\
  <RegistrationInfo>\r\n\
    <Description>Spellbook ASUS Hardware Control Autostart</Description>\r\n\
    <URI>\\{AUTOSTART_TASK_NAME}</URI>\r\n\
  </RegistrationInfo>\r\n\
  <Triggers>\r\n\
    <LogonTrigger>\r\n\
      <Enabled>true</Enabled>{trigger_user_tag}\r\n\
      <Delay>PT3S</Delay>\r\n\
    </LogonTrigger>\r\n\
  </Triggers>\r\n\
  <Principals>\r\n\
    <Principal id=\"Author\">{user_tag}\r\n\
      <LogonType>InteractiveToken</LogonType>\r\n\
      <RunLevel>HighestAvailable</RunLevel>\r\n\
    </Principal>\r\n\
  </Principals>\r\n\
  <Settings>\r\n\
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>\r\n\
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>\r\n\
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>\r\n\
    <AllowHardTerminate>false</AllowHardTerminate>\r\n\
    <StartWhenAvailable>true</StartWhenAvailable>\r\n\
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>\r\n\
    <AllowStartOnDemand>true</AllowStartOnDemand>\r\n\
    <Enabled>true</Enabled>\r\n\
    <Hidden>false</Hidden>\r\n\
    <RunOnlyIfIdle>false</RunOnlyIfIdle>\r\n\
    <WakeToRun>false</WakeToRun>\r\n\
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>\r\n\
    <Priority>7</Priority>\r\n\
  </Settings>\r\n\
  <Actions Context=\"Author\">\r\n\
    <Exec>\r\n\
      <Command>{exe_esc}</Command>{args_tag}{workdir_tag}\r\n\
    </Exec>\r\n\
  </Actions>\r\n\
</Task>\r\n"
    )
}

/// Enables or disables Run-on-Windows-Startup.
/// When running elevated, creates a laptop-safe, battery-enabled, infinite-runtime no-UAC `HIGHEST`
/// Task Scheduler logon entry via XML; otherwise uses per-user `HKCU\Run`.
pub fn set_start_with_windows(enabled: bool, start_minimized: bool) -> Result<String, String> {
    let exe = std::env::current_exe().map_err(|e| format!("Cannot resolve executable path: {e}"))?;
    let exe_str = exe.to_string_lossy().to_string();
    let args = if start_minimized { "--minimized" } else { "" };

    // Always clean up prior entries before writing the desired state
    let _ = Command::new("schtasks.exe")
        .args(["/Delete", "/TN", AUTOSTART_TASK_NAME, "/F"])
        .creation_flags(CREATE_NO_WINDOW)
        .output();
    delete_hkcu_run_entry();

    if !enabled {
        return Ok("Disabled Windows auto-startup.".to_string());
    }

    if is_process_elevated() {
        let principal = current_windows_principal();
        let xml = build_autostart_task_xml(&exe_str, start_minimized, &principal);
        let tmp_xml = std::env::temp_dir().join("spellbook_autostart.xml");

        // Write UTF-16LE with BOM so schtasks.exe parses encoding="UTF-16" reliably
        let mut utf16_bytes = Vec::with_capacity(2 + xml.len() * 2);
        utf16_bytes.extend_from_slice(&[0xFF, 0xFE]);
        for unit in xml.encode_utf16() {
            utf16_bytes.extend_from_slice(&unit.to_le_bytes());
        }

        let mut xml_err = String::new();
        if std::fs::write(&tmp_xml, &utf16_bytes).is_ok() {
            let tmp_str = tmp_xml.to_string_lossy().to_string();
            let out = Command::new("schtasks.exe")
                .args(["/Create", "/TN", AUTOSTART_TASK_NAME, "/XML", &tmp_str, "/F"])
                .creation_flags(CREATE_NO_WINDOW)
                .output();
            let _ = std::fs::remove_file(&tmp_xml);
            match out {
                Ok(o) if o.status.success() => {
                    crate::append_log(&format!(
                        "Autostart task registered (XML): exe={exe_str}, minimized={start_minimized}"
                    ));
                    return Ok(
                        "Enabled elevated auto-startup (battery-safe, no UAC prompt).".to_string(),
                    );
                }
                Ok(o) => {
                    xml_err = String::from_utf8_lossy(&o.stderr).trim().to_string();
                }
                Err(e) => {
                    xml_err = e.to_string();
                }
            }
        }

        // Fallback: direct schtasks /Create (never silently fall back to HKCU\Run for elevated apps,
        // because Windows silently blocks requireAdministrator binaries in HKCU\Run at logon!)
        let tr_cmd = if args.is_empty() {
            format!("\"{exe_str}\"")
        } else {
            format!("\"{exe_str}\" {args}")
        };
        if let Ok(o) = Command::new("schtasks.exe")
            .args([
                "/Create",
                "/TN",
                AUTOSTART_TASK_NAME,
                "/SC",
                "ONLOGON",
                "/RL",
                "HIGHEST",
                "/TR",
                &tr_cmd,
                "/F",
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        {
            if o.status.success() {
                crate::append_log(&format!(
                    "Autostart task registered (CLI fallback after XML error '{xml_err}'): exe={exe_str}"
                ));
                return Ok("Enabled elevated auto-startup (no UAC prompt).".to_string());
            }
            let cli_err = String::from_utf8_lossy(&o.stderr).trim().to_string();
            crate::append_log(&format!(
                "Autostart Task Scheduler registration failed: xml='{xml_err}', cli='{cli_err}'"
            ));
            return Err(format!(
                "Windows Task Scheduler failed to register autostart ({cli_err})"
            ));
        }
    }

    let reg_cmd = if args.is_empty() {
        format!("\"{exe_str}\"")
    } else {
        format!("\"{exe_str}\" {args}")
    };
    set_hkcu_run_entry(&reg_cmd)?;
    Ok("Enabled per-user Windows auto-startup.".to_string())
}

/// Checks if an existing `\SpellbookAutostart` scheduled task still carries Microsoft's
/// laptop-hostile defaults (`DisallowStartIfOnBatteries=true`, `StopIfGoingOnBatteries=true`,
/// or missing `ExecutionTimeLimit=PT0S`), and silently upgrades it in place!
pub fn repair_autostart_task_if_needed(start_minimized: bool) -> bool {
    if !is_process_elevated() {
        return false;
    }
    let Ok(out) = Command::new("schtasks.exe")
        .args(["/Query", "/TN", AUTOSTART_TASK_NAME, "/XML"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    else {
        return false;
    };
    if !out.status.success() {
        return false;
    }
    let xml_text = String::from_utf8_lossy(&out.stdout);
    let current_exe = std::env::current_exe()
        .ok()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();
    let exe_mismatch = !current_exe.is_empty()
        && !xml_text
            .to_ascii_lowercase()
            .contains(&current_exe.to_ascii_lowercase());
    let needs_repair = exe_mismatch
        || xml_text.contains("<DisallowStartIfOnBatteries>true</DisallowStartIfOnBatteries>")
        || xml_text.contains("<StopIfGoingOnBatteries>true</StopIfGoingOnBatteries>")
        || !xml_text.contains("<ExecutionTimeLimit>PT0S</ExecutionTimeLimit>")
        || !xml_text.contains("<StartWhenAvailable>true</StartWhenAvailable>");
    if !needs_repair {
        return false;
    }
    set_start_with_windows(true, start_minimized).is_ok()
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GpuInventory {
    pub igpu_name: String,
    pub dgpu_name: Option<String>,
    pub is_nvidia_gpu: bool,
    pub is_amd_dgpu: bool,
}

/// Classifies installed display adapter driver descriptions into iGPU vs dGPU across
/// all ASUS TUF configurations (AMD+RTX, Intel+RTX/GTX, AMD+Radeon RX Advantage Edition).
pub fn classify_gpu_adapters(adapters: &[String], is_amd_cpu: bool) -> GpuInventory {
    let mut igpu_name: Option<String> = None;
    let mut dgpu_name: Option<String> = None;
    let mut is_nvidia_gpu = false;
    let mut is_amd_dgpu = false;

    for raw in adapters {
        let name = raw.trim();
        if name.is_empty() {
            continue;
        }
        let lower = name.to_ascii_lowercase();
        if lower.contains("microsoft basic")
            || lower.contains("virtual")
            || lower.contains("parsec")
            || lower.contains("citrix")
            || lower.contains("spacedesk")
            || lower.contains("luminon")
            || lower.contains("meta ")
            || lower.contains("iddsample")
        {
            continue;
        }

        if lower.contains("nvidia")
            || lower.contains("geforce")
            || lower.contains("rtx")
            || lower.contains("gtx")
        {
            if dgpu_name.is_none() || !is_nvidia_gpu {
                dgpu_name = Some(name.to_string());
                is_nvidia_gpu = true;
                is_amd_dgpu = false;
            }
            continue;
        }

        if lower.contains("amd") || lower.contains("radeon") {
            let looks_discrete_radeon = lower.contains(" rx ")
                || lower.contains("rx 6")
                || lower.contains("rx 7")
                || lower.contains("rx 8")
                || lower.contains("7600s")
                || lower.contains("7700s")
                || lower.contains("6800s")
                || lower.contains("6700s")
                || lower.contains("radeon pro");
            if looks_discrete_radeon {
                if dgpu_name.is_none() {
                    dgpu_name = Some(name.to_string());
                    is_amd_dgpu = true;
                }
            } else if igpu_name.is_none() {
                igpu_name = Some(name.to_string());
            }
            continue;
        }

        if lower.contains("intel") {
            let looks_discrete_arc = lower.contains("arc a") || lower.contains("arc b");
            if looks_discrete_arc && dgpu_name.is_none() {
                dgpu_name = Some(name.to_string());
            } else if igpu_name.is_none() {
                igpu_name = Some(name.to_string());
            }
        }
    }

    let fallback_igpu = if is_amd_cpu {
        "AMD Radeon iGPU".to_string()
    } else {
        "Intel Integrated Graphics".to_string()
    };

    GpuInventory {
        igpu_name: igpu_name.unwrap_or(fallback_igpu),
        dgpu_name,
        is_nvidia_gpu,
        is_amd_dgpu,
    }
}

/// Reads installed display adapters directly from Windows Display Class registry keys
/// (`{4d36e968-e325-11ce-bfc1-08002be10318}\0000..0007`), which stays accurate even when
/// the dGPU is physically powered off in ASUS Eco mode!
pub fn query_gpu_inventory(is_amd_cpu: bool) -> GpuInventory {
    let mut found = Vec::new();
    for idx in 0..8u32 {
        let sub = format!(
            r"SYSTEM\CurrentControlSet\Control\Class\{{4d36e968-e325-11ce-bfc1-08002be10318}}\{idx:04}"
        );
        let wide: Vec<u16> = OsStr::new(&sub)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        if let Some(desc) = read_reg_string(
            HKEY_LOCAL_MACHINE,
            PCWSTR(wide.as_ptr()),
            w!("DriverDesc"),
        ) {
            if !found.iter().any(|x: &String| x.eq_ignore_ascii_case(&desc)) {
                found.push(desc);
            }
        }
    }
    classify_gpu_adapters(&found, is_amd_cpu)
}

/// Returns true if a process name is a protected OS or Spellbook process that should never be killed.
pub fn is_protected_system_process(name: &str) -> bool {
    let lower = name.trim().to_ascii_lowercase();
    matches!(
        lower.as_str(),
        "" | "system"
            | "registry"
            | "idle"
            | "dwm.exe"
            | "csrss.exe"
            | "smss.exe"
            | "wininit.exe"
            | "winlogon.exe"
            | "services.exe"
            | "lsass.exe"
            | "svchost.exe"
            | "explorer.exe"
            | "spellbook.exe"
            | "fontdrvhost.exe"
            | "sihost.exe"
            | "ctfmon.exe"
            | "searchhost.exe"
            | "startmenuexperiencehost.exe"
            | "shellexperiencehost.exe"
            | "textinputhost.exe"
            | "nvcontainer.exe"
    )
}

/// Hardware PCIe PnP power state of a discrete GPU, queried purely from Windows' in-memory
/// Configuration Manager (`cfgmgr32.dll`) with ZERO PCIe traffic and ZERO GPU wake-ups.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DgpuPowerState {
    /// Device is present on PCIe and powered in D0 (genuinely awake)
    AwakeD0,
    /// Device is present on PCIe and asleep in D1/D2/D3hot/D3cold
    SleepingD3,
    /// Device is absent / phantom (`CM_PROB_PHANTOM` or powered off in Eco mode)
    Absent,
    /// CfgMgr32 unavailable or returned an unexpected power state
    Unknown,
}

#[repr(C)]
struct DevPropKey {
    fmtid: GUID,
    pid: u32,
}

// DEVPKEY_Device_PowerData = {540b947e-8b40-45bc-a8a2-6a0b894cbda2}, 30
const DEVPKEY_DEVICE_POWER_DATA: DevPropKey = DevPropKey {
    fmtid: GUID::from_values(
        0x540b_947e,
        0x8b40,
        0x45bc,
        [0xa8, 0xa2, 0x6a, 0x0b, 0x89, 0x4c, 0xbd, 0xa2],
    ),
    pid: 30,
};

const CR_SUCCESS: u32 = 0;
const CM_GETIDLIST_FILTER_PRESENT: u32 = 0x0000_0100;
const CM_GETIDLIST_FILTER_CLASS: u32 = 0x0000_0200;
const CM_LOCATE_DEVNODE_NORMAL: u32 = 0x0000_0000;
const CM_REENUMERATE_NORMAL: u32 = 0x0000_0000;

type FnCmGetIdListSizeW = unsafe extern "system" fn(*mut u32, *const u16, u32) -> u32;
type FnCmGetIdListW = unsafe extern "system" fn(*const u16, *mut u16, u32, u32) -> u32;
type FnCmLocateDevNodeW = unsafe extern "system" fn(*mut u32, *const u16, u32) -> u32;
type FnCmGetDevNodePropW =
    unsafe extern "system" fn(u32, *const DevPropKey, *mut u32, *mut u8, *mut u32, u32) -> u32;
type FnCmGetDevNodeStatus = unsafe extern "system" fn(*mut u32, *mut u32, u32, u32) -> u32;
type FnCmReenumerateDevNode = unsafe extern "system" fn(u32, u32) -> u32;

const DN_STARTED: u32 = 0x0000_0008;
const CM_LOCATE_DEVNODE_PHANTOM: u32 = 0x0000_0001;

struct CfgMgr32Fns {
    _module: HMODULE,
    get_id_list_size: FnCmGetIdListSizeW,
    get_id_list: FnCmGetIdListW,
    locate_devnode: FnCmLocateDevNodeW,
    get_devnode_prop: FnCmGetDevNodePropW,
    get_devnode_status: FnCmGetDevNodeStatus,
    reenumerate_devnode: FnCmReenumerateDevNode,
}

unsafe impl Send for CfgMgr32Fns {}
unsafe impl Sync for CfgMgr32Fns {}

static CFGMGR32: OnceLock<Option<CfgMgr32Fns>> = OnceLock::new();

fn cfgmgr32() -> Option<&'static CfgMgr32Fns> {
    CFGMGR32
        .get_or_init(|| unsafe {
            let module = LoadLibraryW(w!("cfgmgr32.dll")).ok()?;
            let get_id_list_size = GetProcAddress(module, s!("CM_Get_Device_ID_List_SizeW"))?;
            let get_id_list = GetProcAddress(module, s!("CM_Get_Device_ID_ListW"))?;
            let locate_devnode = GetProcAddress(module, s!("CM_Locate_DevNodeW"))?;
            let get_devnode_prop = GetProcAddress(module, s!("CM_Get_DevNode_PropertyW"))?;
            let get_devnode_status = GetProcAddress(module, s!("CM_Get_DevNode_Status"))?;
            let reenumerate_devnode = GetProcAddress(module, s!("CM_Reenumerate_DevNode"))?;
            Some(CfgMgr32Fns {
                _module: module,
                get_id_list_size: std::mem::transmute(get_id_list_size),
                get_id_list: std::mem::transmute(get_id_list),
                locate_devnode: std::mem::transmute(locate_devnode),
                get_devnode_prop: std::mem::transmute(get_devnode_prop),
                get_devnode_status: std::mem::transmute(get_devnode_status),
                reenumerate_devnode: std::mem::transmute(reenumerate_devnode),
            })
        })
        .as_ref()
}

/// Parses `CM_POWER_DATA.PD_MostRecentPowerState` (offset 4, u32) into `DgpuPowerState`.
pub fn parse_cm_power_data_state(buf: &[u8]) -> DgpuPowerState {
    if buf.len() < 8 {
        return DgpuPowerState::Unknown;
    }
    let state = u32::from_le_bytes([buf[4], buf[5], buf[6], buf[7]]);
    match state {
        1 => DgpuPowerState::AwakeD0,
        2..=4 => DgpuPowerState::SleepingD3,
        _ => DgpuPowerState::Unknown,
    }
}

/// Reads the zero-wake kernel PCIe power state of the NVIDIA discrete GPU (`PCI\VEN_10DE...`)
/// from Windows' PnP Configuration Manager without touching NVML or waking a sleeping D3 GPU.
pub fn query_nvidia_dgpu_power_state() -> DgpuPowerState {
    let Some(cm) = cfgmgr32() else {
        return DgpuPowerState::Unknown;
    };

    // Display adapter class GUID: {4d36e968-e325-11ce-bfc1-08002be10318}
    let display_class: Vec<u16> = "{4d36e968-e325-11ce-bfc1-08002be10318}\0"
        .encode_utf16()
        .collect();
    let flags = CM_GETIDLIST_FILTER_CLASS | CM_GETIDLIST_FILTER_PRESENT;

    unsafe {
        let mut needed: u32 = 0;
        if (cm.get_id_list_size)(&mut needed, display_class.as_ptr(), flags) != CR_SUCCESS
            || needed == 0
        {
            return DgpuPowerState::Unknown;
        }
        let mut buf = vec![0u16; needed as usize + 2];
        if (cm.get_id_list)(display_class.as_ptr(), buf.as_mut_ptr(), buf.len() as u32, flags)
            != CR_SUCCESS
        {
            return DgpuPowerState::Unknown;
        }

        // Multi-SZ list of currently PRESENT display adapter instance IDs
        let mut start = 0usize;
        let mut nv_wide: Option<Vec<u16>> = None;
        while start < buf.len() {
            let end = buf[start..].iter().position(|&c| c == 0).unwrap_or(0);
            if end == 0 {
                break;
            }
            let slice = &buf[start..start + end];
            let id = String::from_utf16_lossy(slice);
            if id.to_ascii_uppercase().starts_with("PCI\\VEN_10DE") {
                let mut z = slice.to_vec();
                z.push(0);
                nv_wide = Some(z);
                break;
            }
            start += end + 1;
        }

        let Some(nv_id) = nv_wide else {
            return DgpuPowerState::Absent;
        };

        let mut devinst: u32 = 0;
        if (cm.locate_devnode)(&mut devinst, nv_id.as_ptr(), CM_LOCATE_DEVNODE_NORMAL) != CR_SUCCESS
        {
            return DgpuPowerState::Absent;
        }

        let mut prop_type: u32 = 0;
        let mut pdata = [0u8; 64];
        let mut psize: u32 = pdata.len() as u32;
        if (cm.get_devnode_prop)(
            devinst,
            &DEVPKEY_DEVICE_POWER_DATA,
            &mut prop_type,
            pdata.as_mut_ptr(),
            &mut psize,
            0,
        ) != CR_SUCCESS
        {
            return DgpuPowerState::Unknown;
        }
        parse_cm_power_data_state(&pdata[..(psize as usize).min(pdata.len())])
    }
}

/// Triggers a Windows PnP hardware rescan (equivalent to Device Manager "Scan for hardware changes")
/// so a discrete GPU that stayed phantom (`CM_PROB_PHANTOM`) after waking from Eco re-attaches cleanly.
pub fn rescan_pnp_devices() -> bool {
    let Some(cm) = cfgmgr32() else {
        return false;
    };
    unsafe {
        let mut root: u32 = 0;
        if (cm.locate_devnode)(&mut root, std::ptr::null(), CM_LOCATE_DEVNODE_NORMAL) != CR_SUCCESS
        {
            return false;
        }
        (cm.reenumerate_devnode)(root, CM_REENUMERATE_NORMAL) == CR_SUCCESS
    }
}

/// Inspects the kernel PnP status of the NVIDIA discrete GPU (`PCI\VEN_10DE...`):
/// returns `(instance_id, is_started_and_healthy, problem_code)`.
/// Unlike a simple presence check, this also catches disabled (`CM_PROB_DISABLED=22`) or
/// failed-start (`CM_PROB_FAILED_START=43`) dGPUs after waking from Eco mode.
pub fn query_nvidia_dgpu_pnp_status() -> (Option<String>, bool, u32) {
    let Some(cm) = cfgmgr32() else {
        return (None, false, 0);
    };
    let display_class: Vec<u16> = "{4d36e968-e325-11ce-bfc1-08002be10318}\0"
        .encode_utf16()
        .collect();
    unsafe {
        // First look among PRESENT devices, then fall back to ALL display devices (catches phantom/disabled)
        for flags in [
            CM_GETIDLIST_FILTER_CLASS | CM_GETIDLIST_FILTER_PRESENT,
            CM_GETIDLIST_FILTER_CLASS,
        ] {
            let mut needed: u32 = 0;
            if (cm.get_id_list_size)(&mut needed, display_class.as_ptr(), flags) != CR_SUCCESS
                || needed == 0
            {
                continue;
            }
            let mut buf = vec![0u16; needed as usize + 2];
            if (cm.get_id_list)(display_class.as_ptr(), buf.as_mut_ptr(), buf.len() as u32, flags)
                != CR_SUCCESS
            {
                continue;
            }
            let mut start = 0usize;
            while start < buf.len() {
                let end = buf[start..].iter().position(|&c| c == 0).unwrap_or(0);
                if end == 0 {
                    break;
                }
                let slice = &buf[start..start + end];
                let id = String::from_utf16_lossy(slice);
                if id.to_ascii_uppercase().starts_with("PCI\\VEN_10DE") {
                    let mut z = slice.to_vec();
                    z.push(0);
                    let mut devinst: u32 = 0;
                    if (cm.locate_devnode)(&mut devinst, z.as_ptr(), CM_LOCATE_DEVNODE_NORMAL)
                        == CR_SUCCESS
                    {
                        let mut status: u32 = 0;
                        let mut problem: u32 = 0;
                        if (cm.get_devnode_status)(&mut status, &mut problem, devinst, 0)
                            == CR_SUCCESS
                        {
                            let healthy = (status & DN_STARTED) != 0 && problem == 0;
                            return (Some(id), healthy, problem);
                        }
                    } else if (cm.locate_devnode)(&mut devinst, z.as_ptr(), CM_LOCATE_DEVNODE_PHANTOM)
                        == CR_SUCCESS
                    {
                        return (Some(id), false, 45 /* CM_PROB_PHANTOM */);
                    }
                    return (Some(id), false, 45);
                }
                start += end + 1;
            }
        }
    }
    (None, false, 45)
}

/// Actively re-scans, enables, and restarts a stalled/disabled NVIDIA discrete GPU PnP device node
/// after waking from Eco mode (matching G-Helper's `RestartGPU` recovery).
pub fn recover_nvidia_dgpu_pnp() -> bool {
    let (_, healthy0, _) = query_nvidia_dgpu_pnp_status();
    if healthy0 {
        return true;
    }
    let _ = rescan_pnp_devices();
    let _ = Command::new("pnputil.exe")
        .args(["/scan-devices"])
        .creation_flags(CREATE_NO_WINDOW)
        .output();
    std::thread::sleep(std::time::Duration::from_millis(650));

    let (inst_opt, healthy1, problem1) = query_nvidia_dgpu_pnp_status();
    if healthy1 {
        return true;
    }
    if let Some(inst) = inst_opt {
        if problem1 == 22 {
            let _ = Command::new("pnputil.exe")
                .args(["/enable-device", &inst])
                .creation_flags(CREATE_NO_WINDOW)
                .output();
        } else {
            let _ = Command::new("pnputil.exe")
                .args(["/enable-device", &inst])
                .creation_flags(CREATE_NO_WINDOW)
                .output();
            let _ = Command::new("pnputil.exe")
                .args(["/restart-device", &inst])
                .creation_flags(CREATE_NO_WINDOW)
                .output();
        }
        std::thread::sleep(std::time::Duration::from_millis(850));
    }
    let (_, healthy2, _) = query_nvidia_dgpu_pnp_status();
    healthy2
}

/// Safely terminates a user-space process holding the dGPU awake (refuses critical Windows processes).
pub fn terminate_user_process(pid: u32) -> Result<String, String> {
    if pid == 0 || pid == std::process::id() {
        return Err("Refused to terminate protected process.".to_string());
    }
    let name = query_process_name_by_pid(pid).unwrap_or_else(|| format!("PID {pid}"));
    if is_protected_system_process(&name) {
        return Err(format!("Refused to terminate protected system process `{name}`."));
    }
    unsafe {
        let handle = OpenProcess(PROCESS_TERMINATE, false, pid)
            .map_err(|e| format!("Cannot open `{name}` (PID {pid}): {e}"))?;
        let res = TerminateProcess(handle, 1);
        let _ = CloseHandle(handle);
        res.map_err(|e| format!("Failed closing `{name}` (PID {pid}): {e}"))?;
    }
    Ok(format!("Closed {name} (PID {pid})"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_cm_power_data_d0_and_d3_states() {
        let mut d0 = [0u8; 56];
        d0[0..4].copy_from_slice(&56u32.to_le_bytes());
        d0[4..8].copy_from_slice(&1u32.to_le_bytes());
        assert_eq!(parse_cm_power_data_state(&d0), DgpuPowerState::AwakeD0);

        let mut d3 = [0u8; 56];
        d3[0..4].copy_from_slice(&56u32.to_le_bytes());
        d3[4..8].copy_from_slice(&4u32.to_le_bytes());
        assert_eq!(parse_cm_power_data_state(&d3), DgpuPowerState::SleepingD3);

        assert_eq!(parse_cm_power_data_state(&[0u8; 4]), DgpuPowerState::Unknown);
        // Live smoke check must never panic on any host
        let _ = query_nvidia_dgpu_power_state();
    }

    #[test]
    fn classifies_all_asus_tuf_gpu_combinations() {
        // 1. TUF A15 / A16 (AMD Ryzen + NVIDIA RTX)
        let a16 = classify_gpu_adapters(
            &[
                "AMD Radeon(TM) Graphics".into(),
                "NVIDIA GeForce RTX 4050 Laptop GPU".into(),
            ],
            true,
        );
        assert_eq!(a16.igpu_name, "AMD Radeon(TM) Graphics");
        assert_eq!(a16.dgpu_name.as_deref(), Some("NVIDIA GeForce RTX 4050 Laptop GPU"));
        assert!(a16.is_nvidia_gpu);
        assert!(!a16.is_amd_dgpu);

        // 2. TUF F15 / F16 / Dash F15 (Intel + NVIDIA RTX)
        let f15 = classify_gpu_adapters(
            &[
                "Intel(R) Iris(R) Xe Graphics".into(),
                "NVIDIA GeForce RTX 4060 Laptop GPU".into(),
            ],
            false,
        );
        assert_eq!(f15.igpu_name, "Intel(R) Iris(R) Xe Graphics");
        assert!(f15.is_nvidia_gpu);

        // 3. TUF A16 Advantage Edition (AMD Ryzen + AMD Radeon RX 7700S)
        let adv = classify_gpu_adapters(
            &[
                "AMD Radeon(TM) Graphics".into(),
                "AMD Radeon RX 7700S".into(),
            ],
            true,
        );
        assert_eq!(adv.igpu_name, "AMD Radeon(TM) Graphics");
        assert_eq!(adv.dgpu_name.as_deref(), Some("AMD Radeon RX 7700S"));
        assert!(!adv.is_nvidia_gpu);
        assert!(adv.is_amd_dgpu);
    }

    #[test]
    fn autostart_xml_allows_battery_and_infinite_runtime() {
        let xml = build_autostart_task_xml(
            r"C:\Users\harsh\AppData\Local\Programs\Spellbook\Spellbook.exe",
            true,
            r"ROUGH\harsh",
        );
        assert!(xml.contains("<DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>"));
        assert!(xml.contains("<StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>"));
        assert!(xml.contains("<ExecutionTimeLimit>PT0S</ExecutionTimeLimit>"));
        assert!(xml.contains("<StartWhenAvailable>true</StartWhenAvailable>"));
        assert!(xml.contains("<RunLevel>HighestAvailable</RunLevel>"));
        assert!(xml.contains("<Arguments>--minimized</Arguments>"));
        assert!(xml.contains("<Delay>PT3S</Delay>"));
        assert!(xml.contains("<UserId>ROUGH\\harsh</UserId>"));
    }
}
