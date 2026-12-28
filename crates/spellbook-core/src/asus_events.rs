//! ASUS hardware Fn-key / M-key event listener.
//!
//! Subscribes to native Windows WMI `root\wmi` `SELECT * FROM AsusAtkWmiEvent`
//! (used by ASUS TUF Gaming A16 & ROG laptops) AND optionally listens on ASUS USB HID
//! input report `0x5A` for ROG USB keyboards.

use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use hidapi::HidApi;
use windows::core::{w, BSTR};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoSetProxyBlanket, CoUninitialize, CLSCTX_INPROC_SERVER,
    COINIT_MULTITHREADED, EOAC_NONE, RPC_C_AUTHN_LEVEL_CALL, RPC_C_IMP_LEVEL_IMPERSONATE,
};
use windows::Win32::System::Variant::{VariantClear, VARIANT};

const RPC_C_AUTHN_WINNT: u32 = 10;
const RPC_C_AUTHZ_NONE: u32 = 0;
use windows::Win32::System::Wmi::{
    IEnumWbemClassObject, IWbemClassObject, IWbemLocator, WbemLocator, WBEM_FLAG_FORWARD_ONLY,
    WBEM_FLAG_RETURN_IMMEDIATELY,
};

use crate::append_log;
use crate::aura::{ASUS_VID, AURA_PIDS, INPUT_REPORT_ID};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AsusHwEvent {
    BacklightDown,
    BacklightUp,
    BacklightCycle,
    LightModePrev,
    LightModeNext,
    CycleVisual,
    CyclePerformance,
    ToggleApp,
    TouchpadToggled,
    FnLockToggled,
    WinLockToggled,
    ScreenBrightnessDown,
    ScreenBrightnessUp,
    ChargerEvent,
    PowerStateNotice,
    MicMuteKey,
    CalculatorKey,
    Unknown(i32),
}

impl AsusHwEvent {
    pub fn from_event_id(id: i32) -> Self {
        match id {
            197 => Self::BacklightDown,        // 0xC5: Fn+Down / Fn+F2
            196 => Self::BacklightUp,          // 0xC4: Fn+Up / Fn+F3
            198 | 199 => Self::BacklightCycle, // 0xC6 / 0xC7: Cycle backlight (TUF A14/Dash/F15)
            178 => Self::LightModePrev,        // 0xB2: Fn+Left
            179 | 94 => Self::LightModeNext,   // 0xB3 / 0x5E: Fn+Right / Fn+F4 (Aura mode)
            138 => Self::CycleVisual,          // 0x8A: Fn+V GameVisual cycle
            174 | 153 | 93 | 157 => Self::CyclePerformance, // 0xAE / 0x99 / 0x5D / 0x9D: Fn+F5
            56 | 134 | 139 => Self::ToggleApp, // 0x38: M4 / Armoury Crate key
            107 => Self::TouchpadToggled,      // 0x6B: Fn+F10
            78 => Self::FnLockToggled,         // 0x4E: Fn+Esc
            79 => Self::WinLockToggled,        // 0x4F: Fn+Win
            16 => Self::ScreenBrightnessDown,  // 0x10: Fn+F7
            32 => Self::ScreenBrightnessUp,    // 0x20: Fn+F8
            123 => Self::ChargerEvent,         // 0x7B: AC plug/unplug
            87 | 88 | 207 => Self::PowerStateNotice, // 0x57 / 0x58 / 0xCF: ASUS TUF power/AC EC notifications
            122 | 124 => Self::MicMuteKey,     // 0x7A / 0x7C: M3 Mic mute key (TUF/ROG)
            181 => Self::CalculatorKey,        // 0xB5: Fn+Numpad Enter (Calculator)
            other => Self::Unknown(other),
        }
    }
}

/// Starts background threads listening for ASUS WMI (`AsusAtkWmiEvent`) and HID (`0x5A`) events.
pub fn start_listener<F>(on_event: F)
where
    F: Fn(AsusHwEvent, i32) + Send + Sync + 'static,
{
    let callback = Arc::new(on_event);
    let dedup: Arc<Mutex<Option<(i32, Instant)>>> = Arc::new(Mutex::new(None));

    // 1) Native WMI `root\wmi` -> `SELECT * FROM AsusAtkWmiEvent`
    {
        let cb = callback.clone();
        let dd = dedup.clone();
        let _ = std::thread::Builder::new()
            .name("spellbook-wmi-events".into())
            .spawn(move || {
                wmi_event_loop(move |event_id| {
                    dispatch_dedup(&dd, &*cb, event_id, "WMI");
                });
            });
    }

    // 2) Optional ASUS USB HID `INPUT_ID = 0x5A` listener (for ROG USB keyboards)
    {
        let cb = callback;
        let dd = dedup;
        let _ = std::thread::Builder::new()
            .name("spellbook-hid-events".into())
            .spawn(move || {
                hid_event_loop(move |event_id| {
                    dispatch_dedup(&dd, &*cb, event_id, "HID");
                });
            });
    }
}

fn dispatch_dedup<F>(
    dedup: &Mutex<Option<(i32, Instant)>>,
    cb: &F,
    event_id: i32,
    source: &str,
) where
    F: Fn(AsusHwEvent, i32),
{
    let now = Instant::now();
    let mapped = AsusHwEvent::from_event_id(event_id);
    let dedup_ms = if mapped == AsusHwEvent::ToggleApp { 450 } else { 140 };
    if let Ok(mut guard) = dedup.lock() {
        if let Some((prev_id, prev_t)) = *guard {
            if prev_id == event_id && now.duration_since(prev_t) < Duration::from_millis(dedup_ms) {
                return;
            }
        }
        *guard = Some((event_id, now));
    }
    if mapped != AsusHwEvent::PowerStateNotice {
        append_log(&format!(
            "ASUS HW Event [{source}]: id={event_id} (0x{event_id:02X}) -> {mapped:?}"
        ));
    }
    cb(mapped, event_id);
}

fn wmi_event_loop<F>(mut on_id: F)
where
    F: FnMut(i32),
{
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }

    let mut attempt = 0u32;
    loop {
        match run_wmi_watcher_once(&mut on_id) {
            Ok(()) => {
                std::thread::sleep(Duration::from_secs(2));
            }
            Err(err) => {
                attempt = attempt.saturating_add(1);
                if attempt <= 3 {
                    append_log(&format!("WMI AsusAtkWmiEvent watcher retry #{attempt}: {err}"));
                }
                if attempt > 6 {
                    append_log("WMI AsusAtkWmiEvent watcher unavailable on this system; stopping WMI listener.");
                    break;
                }
                std::thread::sleep(Duration::from_secs(5));
            }
        }
    }

    unsafe {
        CoUninitialize();
    }
}

fn run_wmi_watcher_once<F>(on_id: &mut F) -> Result<(), String>
where
    F: FnMut(i32),
{
    unsafe {
        let locator: IWbemLocator =
            CoCreateInstance(&WbemLocator, None, CLSCTX_INPROC_SERVER)
                .map_err(|e| format!("CoCreateInstance(WbemLocator): {e}"))?;

        let namespace = BSTR::from(r"root\wmi");
        let services = locator
            .ConnectServer(
                &namespace,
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

        let wql = BSTR::from("WQL");
        let query = BSTR::from("SELECT * FROM AsusAtkWmiEvent");
        let enumerator: IEnumWbemClassObject = services
            .ExecNotificationQuery(
                &wql,
                &query,
                WBEM_FLAG_FORWARD_ONLY | WBEM_FLAG_RETURN_IMMEDIATELY,
                None,
            )
            .map_err(|e| format!("ExecNotificationQuery(AsusAtkWmiEvent): {e}"))?;

        append_log("WMI AsusAtkWmiEvent listener active on root\\wmi");

        loop {
            let mut objs: [Option<IWbemClassObject>; 1] = [None];
            let mut returned: u32 = 0;
            let hr = enumerator.Next(5000, &mut objs, &mut returned);
            if hr.is_err() {
                return Err(format!("IEnumWbemClassObject::Next failed: {hr:?}"));
            }
            if returned == 0 {
                continue;
            }
            if let Some(obj) = objs[0].take() {
                let mut val = VARIANT::default();
                if obj.Get(w!("EventID"), 0, &mut val, None, None).is_ok() {
                    if let Some(event_id) = variant_to_i32(&val) {
                        on_id(event_id);
                    }
                    let _ = VariantClear(&mut val);
                }
            }
        }
    }
}

unsafe fn variant_to_i32(v: &VARIANT) -> Option<i32> {
    i32::try_from(v)
        .ok()
        .or_else(|| u32::try_from(v).ok().map(|x| x as i32))
        .or_else(|| i16::try_from(v).ok().map(|x| x as i32))
        .or_else(|| u16::try_from(v).ok().map(|x| x as i32))
}

fn hid_event_loop<F>(mut on_id: F)
where
    F: FnMut(i32),
{
    let api = match HidApi::new() {
        Ok(a) => a,
        Err(_) => return,
    };

    let target = api.device_list().find(|d| {
        d.vendor_id() == ASUS_VID
            && AURA_PIDS.contains(&d.product_id())
            && (d.usage_page() == 0xFF31 || d.usage() == 0x0076)
    });

    let Some(info) = target else {
        return;
    };

    let Ok(dev) = info.open_device(&api) else {
        return;
    };

    append_log(&format!(
        "ASUS HID 0x5A input listener active on PID 0x{:04X}",
        info.product_id()
    ));

    let mut buf = [0u8; 32];
    loop {
        match dev.read_timeout(&mut buf, 1500) {
            Ok(n) if n > 1 => {
                if buf[0] == INPUT_REPORT_ID && buf[1] > 0 && buf[1] != 236 {
                    on_id(buf[1] as i32);
                }
            }
            Ok(_) => {}
            Err(_) => {
                std::thread::sleep(Duration::from_secs(2));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_tuf_and_rog_fn_event_ids() {
        assert_eq!(AsusHwEvent::from_event_id(197), AsusHwEvent::BacklightDown);
        assert_eq!(AsusHwEvent::from_event_id(196), AsusHwEvent::BacklightUp);
        assert_eq!(AsusHwEvent::from_event_id(178), AsusHwEvent::LightModePrev);
        assert_eq!(AsusHwEvent::from_event_id(179), AsusHwEvent::LightModeNext);
        assert_eq!(AsusHwEvent::from_event_id(174), AsusHwEvent::CyclePerformance);
        assert_eq!(AsusHwEvent::from_event_id(56), AsusHwEvent::ToggleApp);
        assert_eq!(AsusHwEvent::from_event_id(107), AsusHwEvent::TouchpadToggled);
    }
}
