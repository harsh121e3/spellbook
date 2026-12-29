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
    BI_RGB, COLORONCOLOR, DIB_RGB_COLORS, SRCCOPY,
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
static KEYPRESS_SEQ: AtomicU64 = AtomicU64::new(0);
static HOOK_STARTED: AtomicBool = AtomicBool::new(false);
static TYPING_HEAT_STATE: OnceLock<Mutex<(u64, f32)>> = OnceLock::new();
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
            KEYPRESS_SEQ.fetch_add(1, Ordering::Relaxed);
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

/// Computes a vivid, Philips-Hue-style dominant RGB colour from BGRA/RGB screen samples using
/// a 12-hue chroma-weighted histogram so opposite hues & dark UI chrome never average to grey.
pub fn compute_vibrant_dominant_rgb(rgb_pixels: &[(u8, u8, u8)]) -> (u8, u8, u8) {
    let mut bucket_w = [0.0f32; 12];
    let mut bucket_r = [0.0f32; 12];
    let mut bucket_g = [0.0f32; 12];
    let mut bucket_b = [0.0f32; 12];
    let mut neutral_r = 0.0f32;
    let mut neutral_g = 0.0f32;
    let mut neutral_b = 0.0f32;
    let mut neutral_w = 0.0f32;

    for &(ru, gu, bu) in rgb_pixels {
        let r = ru as f32;
        let g = gu as f32;
        let b = bu as f32;
        let max_c = r.max(g).max(b);
        let min_c = r.min(g).min(b);
        if max_c < 18.0 {
            continue;
        }
        let delta = max_c - min_c;
        let sat = delta / max_c.max(1.0);
        let val = max_c / 255.0;

        neutral_r += r * val;
        neutral_g += g * val;
        neutral_b += b * val;
        neutral_w += val;

        if sat < 0.14 {
            continue;
        }
        // Compute hue in 0..360
        let mut hue = if delta <= 0.0001 {
            0.0
        } else if (max_c - r).abs() < 0.001 {
            60.0 * (((g - b) / delta).rem_euclid(6.0))
        } else if (max_c - g).abs() < 0.001 {
            60.0 * (((b - r) / delta) + 2.0)
        } else {
            60.0 * (((r - g) / delta) + 4.0)
        };
        if hue < 0.0 {
            hue += 360.0;
        }
        let idx = ((hue / 30.0).floor() as usize) % 12;
        // Cube saturation so genuinely vivid scene colours dominate over muted grey/brown UI
        let w = sat * sat * sat * val.powf(0.75);
        bucket_w[idx] += w;
        bucket_r[idx] += r * w;
        bucket_g[idx] += g * w;
        bucket_b[idx] += b * w;
    }

    // Find strongest 30° hue bucket (scored with light neighbor support so split hues win cleanly)
    let mut best_idx = 0usize;
    let mut best_score = 0.0f32;
    for i in 0..12 {
        let prev = (i + 11) % 12;
        let next = (i + 1) % 12;
        let score = bucket_w[i] + 0.35 * (bucket_w[prev] + bucket_w[next]);
        if score > best_score {
            best_score = score;
            best_idx = i;
        }
    }

    if best_score <= 0.02 {
        // Pure monochrome / greyscale screen fallback
        if neutral_w <= 0.001 {
            return (36, 42, 64);
        }
        let r = (neutral_r / neutral_w).clamp(0.0, 255.0);
        let g = (neutral_g / neutral_w).clamp(0.0, 255.0);
        let b = (neutral_b / neutral_w).clamp(0.0, 255.0);
        let peak = r.max(g).max(b).max(1.0);
        let gain = (230.0 / peak).min(3.5);
        return (
            (r * gain).clamp(0.0, 255.0).round() as u8,
            (g * gain).clamp(0.0, 255.0).round() as u8,
            (b * gain).clamp(0.0, 255.0).round() as u8,
        );
    }

    // Blend winning hue bucket with immediate neighbors (never opposite hues)
    let prev = (best_idx + 11) % 12;
    let next = (best_idx + 1) % 12;
    let w_tot = bucket_w[best_idx] + 0.30 * (bucket_w[prev] + bucket_w[next]);
    let mut r = (bucket_r[best_idx] + 0.30 * (bucket_r[prev] + bucket_r[next])) / w_tot.max(0.0001);
    let mut g = (bucket_g[best_idx] + 0.30 * (bucket_g[prev] + bucket_g[next])) / w_tot.max(0.0001);
    let mut b = (bucket_b[best_idx] + 0.30 * (bucket_b[prev] + bucket_b[next])) / w_tot.max(0.0001);

    // Push winning RGB into pure, punchy keyboard LED vibrancy via HSV saturation & value boost
    let max_c = r.max(g).max(b);
    let min_c = r.min(g).min(b);
    let delta = max_c - min_c;
    if max_c > 1.0 && delta > 0.5 {
        let sat = (delta / max_c).clamp(0.0, 1.0);
        let target_sat = (sat.powf(0.42) * 1.18).clamp(0.76, 1.0);
        // Stretch away from max_c to reach target_sat, then lift peak luminance to full LED punch (252)
        let scale_min = max_c * (1.0 - target_sat);
        let span = (max_c - min_c).max(0.001);
        r = scale_min + ((r - min_c) / span) * (max_c - scale_min);
        g = scale_min + ((g - min_c) / span) * (max_c - scale_min);
        b = scale_min + ((b - min_c) / span) * (max_c - scale_min);
    }
    let peak = r.max(g).max(b).max(1.0);
    let gain = 252.0 / peak;
    (
        (r * gain).clamp(0.0, 255.0).round() as u8,
        (g * gain).clamp(0.0, 255.0).round() as u8,
        (b * gain).clamp(0.0, 255.0).round() as u8,
    )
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
        let _ = SetStretchBltMode(mem_dc, COLORONCOLOR);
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

        let mut rgb_list = Vec::with_capacity((W * H) as usize);
        for px in pixels.chunks_exact(4) {
            rgb_list.push((px[2], px[1], px[0]));
        }
        Some(compute_vibrant_dominant_rgb(&rgb_list))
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
        AuraMode::Aurora => {
            let speed_scale = match light.speed {
                crate::aura::AuraSpeed::Slow => 0.45,
                crate::aura::AuraSpeed::Normal => 0.85,
                crate::aura::AuraSpeed::Fast => 1.55,
            };
            let t_sec = (now as f32 / 1000.0) * speed_scale;
            let wave_a = 0.5 + 0.5 * (t_sec * 0.9).sin();
            let wave_b = 0.5 + 0.5 * (t_sec * 1.47 + 1.3).sin();
            let shimmer = (0.5 + 0.5 * (t_sec * 2.3 + 2.4).cos()) * 0.28;
            let mid = lerp_rgb(primary, secondary, (wave_a * 0.65 + wave_b * 0.35).clamp(0.0, 1.0));
            // Subtle ethereal teal/pearl aurora crest
            lerp_rgb(mid, (122, 235, 224), shimmer)
        }
        AuraMode::Heartbeat => {
            let period_ms = match light.speed {
                crate::aura::AuraSpeed::Slow => 1850.0,
                crate::aura::AuraSpeed::Normal => 1250.0,
                crate::aura::AuraSpeed::Fast => 820.0,
            };
            let p = ((now % period_ms as u64) as f32) / period_ms;
            // Realistic double-thump lub-dub envelope
            let lub = (-((p - 0.14) / 0.055).powi(2)).exp();
            let dub = (-((p - 0.30) / 0.065).powi(2)).exp() * 0.82;
            let pulse = (lub + dub).clamp(0.0, 1.0);
            lerp_rgb(primary, secondary, pulse)
        }
        AuraMode::Ember => {
            let speed_scale = match light.speed {
                crate::aura::AuraSpeed::Slow => 0.55,
                crate::aura::AuraSpeed::Normal => 1.0,
                crate::aura::AuraSpeed::Fast => 1.75,
            };
            let s = (now as f32 / 1000.0) * speed_scale;
            let f1 = (s * 2.7).sin();
            let f2 = (s * 6.3 + 0.9).sin() * 0.55;
            let f3 = (s * 11.1 + 2.1).cos() * 0.30;
            let flicker = (0.48 + 0.32 * (f1 + f2 + f3) / 1.85).clamp(0.0, 1.0);
            lerp_rgb(primary, secondary, flicker)
        }
        AuraMode::CyberFlicker => {
            let period = match light.speed {
                crate::aura::AuraSpeed::Slow => 190u64,
                crate::aura::AuraSpeed::Normal => 115u64,
                crate::aura::AuraSpeed::Fast => 68u64,
            };
            let step = now / period;
            // Deterministic pseudo-random hash for crisp voltage arc bursts
            let h = step.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407) >> 48;
            let level = if h % 19 == 0 {
                1.0
            } else if h % 11 == 0 {
                0.68
            } else if h % 7 == 0 {
                0.24
            } else {
                0.0
            };
            lerp_rgb(primary, secondary, level)
        }
        AuraMode::TypingHeat => {
            ensure_keypress_hook_started();
            let seq = KEYPRESS_SEQ.load(Ordering::Relaxed);
            let cool = match light.speed {
                crate::aura::AuraSpeed::Slow => 0.94,
                crate::aura::AuraSpeed::Normal => 0.88,
                crate::aura::AuraSpeed::Fast => 0.78,
            };
            let st = TYPING_HEAT_STATE.get_or_init(|| Mutex::new((seq, 0.0)));
            let heat = if let Ok(mut guard) = st.lock() {
                let delta = seq.saturating_sub(guard.0).min(12) as f32;
                guard.0 = seq;
                guard.1 = (guard.1 * cool + delta * 0.14).clamp(0.0, 1.0);
                guard.1
            } else {
                0.0
            };
            lerp_rgb(primary, secondary, heat)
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

    #[test]
    fn vibrant_screen_sync_extracts_saturated_accent_over_dark_chrome() {
        let mut frame = vec![(22, 26, 36); 120];
        // Add 24 moderate-green accent pixels (e.g. Zoro/emerald UI glow)
        for _ in 0..24 {
            frame.push((35, 165, 95));
        }
        let (r, g, b) = compute_vibrant_dominant_rgb(&frame);
        assert!(g >= 240, "expected vivid green peak >= 240, got ({r}, {g}, {b})");
        assert!(g > r + 150, "expected pure vibrant green, not muted grey: ({r}, {g}, {b})");
    }
}
