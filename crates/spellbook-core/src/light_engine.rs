//! Low-level keypress listener (`WH_KEYBOARD_LL`) + real-time software Light engine for:
//! - Keypress Ripple (dual-colour typing flash with smooth decay)
//! - Dual Wave (smooth dual-colour sine blend)
//! - Temp Gradient / CPU Heatmap (live thermal colour interpolation)
//! - GPU Mode (live Emerald / Cyan / Violet / Crimson GPU routing colour)
//! - Battery (live charge-level gradient from Crimson → Amber → Emerald)
//! - Ambient Sync (fast GDI 16×9 screen dominant colour sampler)
//! - Audio Pulse (native WASAPI `IAudioMeterInformation` real-time peak pulse)

use std::ffi::c_void;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicU8, Ordering};
use std::sync::mpsc;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

use windows::core::{GUID, HRESULT};
use windows::Win32::Foundation::{LPARAM, LRESULT, WPARAM};
use windows::Win32::Graphics::Gdi::{
    CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC, GetDIBits,
    ReleaseDC, SelectObject, SetStretchBltMode, StretchBlt, BITMAPINFO, BITMAPINFOHEADER,
    BI_RGB, DIB_RGB_COLORS, HALFTONE, SRCCOPY,
};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, GetKeyState, keybd_event, KEYEVENTF_KEYUP, VK_CONTROL, VK_LMENU, VK_LWIN,
    VK_MENU, VK_RMENU, VK_RWIN, VK_SHIFT, VK_VOLUME_MUTE,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, DispatchMessageW, GetMessageW, GetSystemMetrics, SetWindowsHookExW,
    TranslateMessage, UnhookWindowsHookEx, KBDLLHOOKSTRUCT, MSG, SM_CXSCREEN, SM_CYSCREEN,
    WH_KEYBOARD_LL, WM_KEYDOWN, WM_KEYUP, WM_SYSKEYDOWN, WM_SYSKEYUP,
};

const VK_CAPSLOCK: i32 = 0x14;
const VK_NUMLOCK: i32 = 0x90;
const VK_F1: i32 = 0x70;
const VK_F2: i32 = 0x71;
const VK_F3: i32 = 0x72;
const VK_F4: i32 = 0x73;
const VK_F5: i32 = 0x74;
const VK_F7: i32 = 0x76;
const VK_F8: i32 = 0x77;
const VK_F10: i32 = 0x79;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LockKeyKind {
    NumLock,
    CapsLock,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FnLockAction {
    VolumeMute,
    KbLightDown,
    KbLightUp,
    CycleLightMode,
    CyclePerformance,
    BrightnessDown,
    BrightnessUp,
    ToggleTouchpad,
}

type LockKeyCallback = Arc<dyn Fn(LockKeyKind, bool) + Send + Sync + 'static>;
type FnLockCallback = Arc<dyn Fn(FnLockAction) + Send + Sync + 'static>;

use crate::acpi::{AsusAcpi, GpuMode};
use crate::aura::{lerp_rgb, parse_hex_rgb, push_live_tuf_rgb, AuraMode};
use crate::config::AuraConfig;

static LAST_KEYPRESS_MS: AtomicU64 = AtomicU64::new(0);
static HOOK_STARTED: AtomicBool = AtomicBool::new(false);
static FN_LOCK_ACTIVE: AtomicBool = AtomicBool::new(false);
static NUMLOCK_HELD: AtomicBool = AtomicBool::new(false);
static CAPSLOCK_HELD: AtomicBool = AtomicBool::new(false);
static LOCK_KEY_TX: OnceLock<Mutex<mpsc::Sender<(LockKeyKind, bool)>>> = OnceLock::new();
static LOCK_KEY_CB: OnceLock<Mutex<Option<LockKeyCallback>>> = OnceLock::new();
static FN_ACTION_TX: OnceLock<Mutex<mpsc::Sender<FnLockAction>>> = OnceLock::new();
static FN_ACTION_CB: OnceLock<Mutex<Option<FnLockCallback>>> = OnceLock::new();
static LAST_PUSHED_RGB: OnceLock<Mutex<Option<(u8, u8, u8)>>> = OnceLock::new();
static SMOOTH_AMBIENT: OnceLock<Mutex<(f32, f32, f32)>> = OnceLock::new();
static SMOOTH_AUDIO: OnceLock<Mutex<f32>> = OnceLock::new();
static LATEST_AUDIO_PCT: AtomicU8 = AtomicU8::new(0);

// WASAPI COM GUIDs (zero extra Cargo feature dependencies):
// CLSID_MMDeviceEnumerator = {BCDE0395-E52F-467C-8E3D-C4579291692E}
const CLSID_MM_DEVICE_ENUMERATOR: GUID = GUID::from_u128(0xBCDE0395_E52F_467C_8E3D_C4579291692E);
// IID_IMMDeviceEnumerator = {A95664D2-9614-4F35-A746-DE8DB63617E6}
const IID_IMM_DEVICE_ENUMERATOR: GUID = GUID::from_u128(0xA95664D2_9614_4F35_A746_DE8DB63617E6);
// IID_IAudioMeterInformation = {C02216F6-8C67-4B5B-9D00-D008E73E0064}
const IID_IAUDIO_METER_INFORMATION: GUID = GUID::from_u128(0xC02216F6_8C67_4B5B_9D00_D008E73E0064);

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

unsafe extern "system" fn ll_keyboard_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code >= 0 {
        let msg = wparam.0 as u32;
        let is_down = msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN;
        let is_up = msg == WM_KEYUP || msg == WM_SYSKEYUP;
        if is_down {
            LAST_KEYPRESS_MS.store(now_ms(), Ordering::Relaxed);
        }
        if is_down || is_up {
            let kb = unsafe { &*(lparam.0 as *const KBDLLHOOKSTRUCT) };
            let vk = kb.vkCode as i32;
            // Software Fn-Lock for ASUS TUF laptops where EC does not natively latch F1-F12:
            // Intercept bare F1..F10 (when no Ctrl/Alt/Shift/Win modifier is held) and dispatch ASUS actions.
            if FN_LOCK_ACTIVE.load(Ordering::Relaxed) && (kb.flags.0 & 0x10) == 0 {
                let mods_held = unsafe {
                    (GetAsyncKeyState(VK_CONTROL.0 as i32) as u16 & 0x8000) != 0
                        || (GetAsyncKeyState(VK_MENU.0 as i32) as u16 & 0x8000) != 0
                        || (GetAsyncKeyState(VK_LMENU.0 as i32) as u16 & 0x8000) != 0
                        || (GetAsyncKeyState(VK_RMENU.0 as i32) as u16 & 0x8000) != 0
                        || (GetAsyncKeyState(VK_SHIFT.0 as i32) as u16 & 0x8000) != 0
                        || (GetAsyncKeyState(VK_LWIN.0 as i32) as u16 & 0x8000) != 0
                        || (GetAsyncKeyState(VK_RWIN.0 as i32) as u16 & 0x8000) != 0
                };
                if !mods_held {
                    let mapped = match vk {
                        VK_F1 => Some(FnLockAction::VolumeMute),
                        VK_F2 => Some(FnLockAction::KbLightDown),
                        VK_F3 => Some(FnLockAction::KbLightUp),
                        VK_F4 => Some(FnLockAction::CycleLightMode),
                        VK_F5 => Some(FnLockAction::CyclePerformance),
                        VK_F7 => Some(FnLockAction::BrightnessDown),
                        VK_F8 => Some(FnLockAction::BrightnessUp),
                        VK_F10 => Some(FnLockAction::ToggleTouchpad),
                        _ => None,
                    };
                    if let Some(act) = mapped {
                        if is_down {
                            if act == FnLockAction::VolumeMute {
                                unsafe {
                                    keybd_event(VK_VOLUME_MUTE.0 as u8, 0, Default::default(), 0);
                                    keybd_event(VK_VOLUME_MUTE.0 as u8, 0, KEYEVENTF_KEYUP, 0);
                                }
                            }
                            if let Some(tx_lock) = FN_ACTION_TX.get() {
                                if let Ok(tx) = tx_lock.try_lock() {
                                    let _ = tx.send(act);
                                }
                            }
                        }
                        return LRESULT(1);
                    }
                }
            }
            if vk == VK_NUMLOCK || vk == VK_CAPSLOCK {
                let (kind, held) = if vk == VK_NUMLOCK {
                    (LockKeyKind::NumLock, &NUMLOCK_HELD)
                } else {
                    (LockKeyKind::CapsLock, &CAPSLOCK_HELD)
                };
                if is_down {
                    // Only fire once per physical press (ignore auto-repeat while held).
                    // In WH_KEYBOARD_LL on WM_KEYDOWN, GetKeyState reflects the state BEFORE
                    // Windows flips the toggle bit, so the new state is `!prev`.
                    if !held.swap(true, Ordering::Relaxed) {
                        let prev_on = unsafe { (GetKeyState(vk) & 1) != 0 };
                        let next_on = !prev_on;
                        if let Some(tx_lock) = LOCK_KEY_TX.get() {
                            if let Ok(tx) = tx_lock.try_lock() {
                                let _ = tx.send((kind, next_on));
                            }
                        }
                    }
                } else {
                    held.store(false, Ordering::Relaxed);
                }
            }
        }
    }
    unsafe { CallNextHookEx(None, code, wparam, lparam) }
}

pub fn set_software_fn_lock(enabled: bool) {
    FN_LOCK_ACTIVE.store(enabled, Ordering::Relaxed);
}

pub fn register_fn_lock_handler<F>(on_fn_action: F)
where
    F: Fn(FnLockAction) + Send + Sync + 'static,
{
    let slot = FN_ACTION_CB.get_or_init(|| Mutex::new(None));
    if let Ok(mut guard) = slot.lock() {
        *guard = Some(Arc::new(on_fn_action));
    }
    ensure_keypress_hook_started();
}

/// Registers a callback invoked whenever Num Lock or Caps Lock changes state and ensures
/// the lightweight background `WH_KEYBOARD_LL` hook is running.
pub fn start_keyboard_hook<F>(on_lock_key: F)
where
    F: Fn(LockKeyKind, bool) + Send + Sync + 'static,
{
    let slot = LOCK_KEY_CB.get_or_init(|| Mutex::new(None));
    if let Ok(mut guard) = slot.lock() {
        *guard = Some(Arc::new(on_lock_key));
    }
    ensure_keypress_hook_started();
}

/// Starts a lightweight background `WH_KEYBOARD_LL` hook once so Keypress Ripple, Software Fn-Lock,
/// and Num Lock / Caps Lock OSD popups react immediately with zero hook latency.
pub fn ensure_keypress_hook_started() {
    if HOOK_STARTED.swap(true, Ordering::SeqCst) {
        return;
    }

    let (tx, rx) = mpsc::channel::<(LockKeyKind, bool)>();
    let _ = LOCK_KEY_TX.set(Mutex::new(tx));

    let (fn_tx, fn_rx) = mpsc::channel::<FnLockAction>();
    let _ = FN_ACTION_TX.set(Mutex::new(fn_tx));

    let _ = std::thread::Builder::new()
        .name("spellbook-fn-lock".into())
        .spawn(move || {
            while let Ok(act) = fn_rx.recv() {
                let cb = FN_ACTION_CB
                    .get()
                    .and_then(|m| m.lock().ok())
                    .and_then(|g| g.clone());
                if let Some(f) = cb {
                    f(act);
                }
            }
        });

    // Worker thread dispatches lock-key OSD callbacks off the hook thread immediately
    let _ = std::thread::Builder::new()
        .name("spellbook-lock-keys".into())
        .spawn(move || {
            while let Ok((kind, is_on)) = rx.recv() {
                let cb = LOCK_KEY_CB
                    .get()
                    .and_then(|m| m.lock().ok())
                    .and_then(|g| g.clone());
                if let Some(f) = cb {
                    f(kind, is_on);
                }
            }
        });

    let _ = std::thread::Builder::new()
        .name("spellbook-ll-keyboard".into())
        .spawn(|| unsafe {
            if let Ok(hook) = SetWindowsHookExW(WH_KEYBOARD_LL, Some(ll_keyboard_proc), None, 0) {
                let mut msg = MSG::default();
                while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                    let _ = TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }
                let _ = UnhookWindowsHookEx(hook);
            }
        });
}

pub fn last_keypress_timestamp_ms() -> u64 {
    LAST_KEYPRESS_MS.load(Ordering::Relaxed)
}

pub fn latest_live_rgb_hex() -> Option<String> {
    let cache = LAST_PUSHED_RGB.get()?;
    let guard = cache.lock().ok()?;
    guard.map(|(r, g, b)| format!("#{r:02X}{g:02X}{b:02X}"))
}

pub fn latest_audio_peak_pct() -> u8 {
    LATEST_AUDIO_PCT.load(Ordering::Relaxed)
}

/// Maps GPU routing mode to its signature RGB colour.
pub fn gpu_mode_rgb(mode: GpuMode) -> (u8, u8, u8) {
    match mode {
        GpuMode::Eco => (46, 229, 157),       // Emerald green
        GpuMode::Standard => (0, 229, 255),   // Electric cyan
        GpuMode::Optimized => (178, 132, 255),// Arcane violet
        GpuMode::Ultimate => (255, 46, 76),   // Crimson red
    }
}

/// Maps battery charge percentage (`0..=100`) to a live Crimson → Amber → Emerald gradient.
pub fn battery_percent_rgb(pct: u8) -> (u8, u8, u8) {
    let p = pct.min(100) as f32 / 100.0;
    if p <= 0.5 {
        lerp_rgb((255, 42, 68), (255, 184, 48), p * 2.0)
    } else {
        lerp_rgb((255, 184, 48), (46, 229, 157), (p - 0.5) * 2.0)
    }
}

/// Samples the primary desktop into a tiny 16×9 grid via GDI `StretchBlt` and computes a vivid
/// dominant colour (ignoring near-black letterbox pixels) in < 1 ms.
fn sample_screen_dominant_rgb() -> Option<(u8, u8, u8)> {
    const W: i32 = 16;
    const H: i32 = 9;
    unsafe {
        let sw = GetSystemMetrics(SM_CXSCREEN);
        let sh = GetSystemMetrics(SM_CYSCREEN);
        if sw <= 0 || sh <= 0 {
            return None;
        }
        let screen_dc = GetDC(None);
        if screen_dc.is_invalid() {
            return None;
        }
        let mem_dc = CreateCompatibleDC(Some(screen_dc));
        if mem_dc.is_invalid() {
            let _ = ReleaseDC(None, screen_dc);
            return None;
        }
        let bmp = CreateCompatibleBitmap(screen_dc, W, H);
        if bmp.is_invalid() {
            let _ = DeleteDC(mem_dc);
            let _ = ReleaseDC(None, screen_dc);
            return None;
        }
        let prev = SelectObject(mem_dc, bmp.into());
        let _ = SetStretchBltMode(mem_dc, HALFTONE);
        let blt_ok = StretchBlt(mem_dc, 0, 0, W, H, Some(screen_dc), 0, 0, sw, sh, SRCCOPY).as_bool();

        let mut pixels = vec![0u8; (W * H * 4) as usize];
        let mut bi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: W,
                biHeight: -H,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };
        let rows = if blt_ok {
            GetDIBits(
                mem_dc,
                bmp,
                0,
                H as u32,
                Some(pixels.as_mut_ptr().cast()),
                &mut bi,
                DIB_RGB_COLORS,
            )
        } else {
            0
        };

        SelectObject(mem_dc, prev);
        let _ = DeleteObject(bmp.into());
        let _ = DeleteDC(mem_dc);
        let _ = ReleaseDC(None, screen_dc);

        if rows == 0 {
            return None;
        }

        // Weight saturated/vibrant pixels higher so keyboard LEDs pop instead of washing out gray
        let mut r_sum = 0.0f32;
        let mut g_sum = 0.0f32;
        let mut b_sum = 0.0f32;
        let mut w_sum = 0.0f32;
        for px in pixels.chunks_exact(4) {
            let b = px[0] as f32;
            let g = px[1] as f32;
            let r = px[2] as f32;
            let max_c = r.max(g).max(b);
            let min_c = r.min(g).min(b);
            if max_c < 18.0 {
                continue;
            }
            let sat = (max_c - min_c) / max_c.max(1.0);
            let weight = 0.25 + sat * sat * 2.5;
            r_sum += r * weight;
            g_sum += g * weight;
            b_sum += b * weight;
            w_sum += weight;
        }
        if w_sum <= 0.001 {
            return Some((40, 44, 60));
        }
        let mut r = r_sum / w_sum;
        let mut g = g_sum / w_sum;
        let mut b = b_sum / w_sum;
        // Boost saturation and lift dark-screen luminance so keyboard LEDs pop vividly even on dark themes/games
        let avg = (r + g + b) / 3.0;
        r = (avg + (r - avg) * 1.45).clamp(0.0, 255.0);
        g = (avg + (g - avg) * 1.45).clamp(0.0, 255.0);
        b = (avg + (b - avg) * 1.45).clamp(0.0, 255.0);
        let peak = r.max(g).max(b);
        if peak > 6.0 && peak < 215.0 {
            let gain = (215.0 / peak).min(5.5);
            r = (r * gain).clamp(0.0, 255.0);
            g = (g * gain).clamp(0.0, 255.0);
            b = (b * gain).clamp(0.0, 255.0);
        }
        Some((r.round() as u8, g.round() as u8, b.round() as u8))
    }
}

/// Samples current default audio render endpoint peak level (`0.0..=1.0`) via raw WASAPI COM.
fn sample_system_audio_peak() -> Option<f32> {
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
    type FnGetPeakValue = unsafe extern "system" fn(*mut c_void, *mut f32) -> HRESULT;

    unsafe {
        let com_inited = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();
        let res = (|| -> Option<f32> {
            let mut enum_raw: *mut c_void = std::ptr::null_mut();
            // CoCreateInstance via raw interface pointer using windows-core IUnknown wrapper
            let unk: windows::core::IUnknown =
                CoCreateInstance(&CLSID_MM_DEVICE_ENUMERATOR, None, CLSCTX_ALL).ok()?;
            let qi_hr = windows::core::Interface::query(
                &unk,
                &IID_IMM_DEVICE_ENUMERATOR,
                &mut enum_raw,
            );
            if qi_hr.is_err() || enum_raw.is_null() {
                return None;
            }
            let enum_vt = (*(enum_raw as *const ComObj)).vtable;
            // IMMDeviceEnumerator vtable: 0=QI, 1=AddRef, 2=Release, 3=EnumAudioEndpoints, 4=GetDefaultAudioEndpoint
            let get_default: FnGetDefaultAudioEndpoint = std::mem::transmute(*enum_vt.add(4));
            let release_enum: FnRelease = std::mem::transmute(*enum_vt.add(2));

            let mut dev_raw: *mut c_void = std::ptr::null_mut();
            let hr = get_default(enum_raw, 0 /* eRender */, 0 /* eConsole */, &mut dev_raw);
            let _ = release_enum(enum_raw);
            if hr.is_err() || dev_raw.is_null() {
                return None;
            }

            let dev_vt = (*(dev_raw as *const ComObj)).vtable;
            // IMMDevice vtable: 0=QI, 1=AddRef, 2=Release, 3=Activate
            let activate: FnActivate = std::mem::transmute(*dev_vt.add(3));
            let release_dev: FnRelease = std::mem::transmute(*dev_vt.add(2));

            let mut meter_raw: *mut c_void = std::ptr::null_mut();
            let hr2 = activate(
                dev_raw,
                &IID_IAUDIO_METER_INFORMATION,
                CLSCTX_ALL.0,
                std::ptr::null_mut(),
                &mut meter_raw,
            );
            let _ = release_dev(dev_raw);
            if hr2.is_err() || meter_raw.is_null() {
                return None;
            }

            let meter_vt = (*(meter_raw as *const ComObj)).vtable;
            // IAudioMeterInformation vtable: 0=QI, 1=AddRef, 2=Release, 3=GetPeakValue
            let get_peak: FnGetPeakValue = std::mem::transmute(*meter_vt.add(3));
            let release_meter: FnRelease = std::mem::transmute(*meter_vt.add(2));

            let mut peak = 0.0f32;
            let hr3 = get_peak(meter_raw, &mut peak);
            let _ = release_meter(meter_raw);
            if hr3.is_ok() && peak.is_finite() {
                Some(peak.clamp(0.0, 1.0))
            } else {
                None
            }
        })();
        if com_inited {
            CoUninitialize();
        }
        res
    }
}

/// Scales live Ambient Screen Sync RGB output by hardware keyboard brightness level (1..=3),
/// matching `seerge/g-helper` (`258d54e`) so Low/Mid brightness stays comfortable at night.
pub fn scale_rgb_by_brightness(rgb: (u8, u8, u8), brightness: u8) -> (u8, u8, u8) {
    let factor = match brightness {
        0 => 0.0,
        1 => 0.38,
        2 => 0.68,
        _ => 1.0,
    };
    (
        ((rgb.0 as f32) * factor).round().clamp(0.0, 255.0) as u8,
        ((rgb.1 as f32) * factor).round().clamp(0.0, 255.0) as u8,
        ((rgb.2 as f32) * factor).round().clamp(0.0, 255.0) as u8,
    )
}

/// Computes and pushes the current live RGB frame for all software-driven Light modes,
/// skipping redundant ACPI writes when the frame hasn't meaningfully changed.
#[allow(clippy::too_many_arguments)]
pub fn tick_dynamic_light(
    acpi: &AsusAcpi,
    light: &AuraConfig,
    cpu_temp_c: Option<f32>,
    gpu_temp_c: Option<f32>,
    gpu_mode: GpuMode,
    battery_pct: Option<u8>,
) -> Option<(u8, u8, u8)> {
    if light.brightness == 0 || light.accent_sync || !light.mode.is_software_driven() {
        return None;
    }

    let primary = parse_hex_rgb(&light.color1_hex);
    let secondary = parse_hex_rgb(&light.color2_hex);
    let now = now_ms();

    let rgb = match light.mode {
        AuraMode::KeypressRipple => {
            ensure_keypress_hook_started();
            let last = LAST_KEYPRESS_MS.load(Ordering::Relaxed);
            let elapsed = now.saturating_sub(last) as f32;
            let decay = light.speed.decay_duration_ms();
            let intensity = if last == 0 || elapsed >= decay {
                0.0
            } else {
                let rem = 1.0 - (elapsed / decay);
                rem * rem
            };
            lerp_rgb(primary, secondary, intensity)
        }
        AuraMode::DualWave => {
            let period_ms = match light.speed {
                crate::aura::AuraSpeed::Slow => 5000.0,
                crate::aura::AuraSpeed::Normal => 2800.0,
                crate::aura::AuraSpeed::Fast => 1400.0,
            };
            let phase = ((now % period_ms as u64) as f32 / period_ms) * std::f32::consts::TAU;
            let t = 0.5 + 0.5 * phase.sin();
            lerp_rgb(primary, secondary, t)
        }
        AuraMode::TempGradient | AuraMode::Heatmap => {
            let peak = cpu_temp_c.unwrap_or(45.0).max(gpu_temp_c.unwrap_or(0.0));
            let t = ((peak - 40.0) / 48.0).clamp(0.0, 1.0);
            if light.mode == AuraMode::Heatmap {
                if t <= 0.5 {
                    lerp_rgb((0, 229, 255), (255, 184, 48), t * 2.0)
                } else {
                    lerp_rgb((255, 184, 48), (255, 42, 68), (t - 0.5) * 2.0)
                }
            } else {
                lerp_rgb(primary, secondary, t)
            }
        }
        AuraMode::GpuMode => gpu_mode_rgb(gpu_mode),
        AuraMode::Battery => battery_percent_rgb(battery_pct.unwrap_or(80)),
        AuraMode::AmbientSync => {
            let target = sample_screen_dominant_rgb().unwrap_or(primary);
            let alpha = match light.speed {
                crate::aura::AuraSpeed::Slow => 0.16,
                crate::aura::AuraSpeed::Normal => 0.30,
                crate::aura::AuraSpeed::Fast => 0.55,
            };
            let st = SMOOTH_AMBIENT.get_or_init(|| Mutex::new((target.0 as f32, target.1 as f32, target.2 as f32)));
            let raw = if let Ok(mut cur) = st.lock() {
                cur.0 += (target.0 as f32 - cur.0) * alpha;
                cur.1 += (target.1 as f32 - cur.1) * alpha;
                cur.2 += (target.2 as f32 - cur.2) * alpha;
                (
                    cur.0.round().clamp(0.0, 255.0) as u8,
                    cur.1.round().clamp(0.0, 255.0) as u8,
                    cur.2.round().clamp(0.0, 255.0) as u8,
                )
            } else {
                target
            };
            scale_rgb_by_brightness(raw, light.brightness)
        }
        AuraMode::AudioPulse => {
            let raw_peak = sample_system_audio_peak().unwrap_or(0.0);
            // Boost quiet listening levels gently with sqrt curve so beats pop visibly
            let boosted = raw_peak.powf(0.65).clamp(0.0, 1.0);
            let decay = match light.speed {
                crate::aura::AuraSpeed::Slow => 0.86,
                crate::aura::AuraSpeed::Normal => 0.72,
                crate::aura::AuraSpeed::Fast => 0.52,
            };
            let st = SMOOTH_AUDIO.get_or_init(|| Mutex::new(0.0));
            let level = if let Ok(mut env) = st.lock() {
                if boosted > *env {
                    *env = boosted;
                } else {
                    *env *= decay;
                }
                *env
            } else {
                boosted
            };
            LATEST_AUDIO_PCT.store((level * 100.0).round().clamp(0.0, 100.0) as u8, Ordering::Relaxed);
            lerp_rgb(primary, secondary, level)
        }
        _ => primary,
    };

    let cache = LAST_PUSHED_RGB.get_or_init(|| Mutex::new(None));
    let should_push = if let Ok(mut guard) = cache.lock() {
        let changed = match *guard {
            None => true,
            Some(prev) => {
                prev != rgb
                    && (rgb == primary
                        || rgb == secondary
                        || prev.0.abs_diff(rgb.0) >= 3
                        || prev.1.abs_diff(rgb.1) >= 3
                        || prev.2.abs_diff(rgb.2) >= 3)
            }
        };
        if changed {
            *guard = Some(rgb);
        }
        changed
    } else {
        false
    };
    if should_push {
        push_live_tuf_rgb(acpi, rgb);
    }

    Some(rgb)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gpu_and_battery_color_maps_are_distinct() {
        assert_ne!(gpu_mode_rgb(GpuMode::Eco), gpu_mode_rgb(GpuMode::Ultimate));
        assert_eq!(battery_percent_rgb(0), (255, 42, 68));
        assert_eq!(battery_percent_rgb(100), (46, 229, 157));
    }

    #[test]
    fn ambient_brightness_scaling_respects_levels() {
        assert_eq!(scale_rgb_by_brightness((200, 100, 50), 0), (0, 0, 0));
        assert_eq!(scale_rgb_by_brightness((200, 100, 50), 1), (76, 38, 19));
        assert_eq!(scale_rgb_by_brightness((200, 100, 50), 2), (136, 68, 34));
        assert_eq!(scale_rgb_by_brightness((200, 100, 50), 3), (200, 100, 50));
    }
}
