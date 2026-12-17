//! Live-reloadable global hotkey manager using Win32 `RegisterHotKey` + `PostThreadMessageW`.

use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex};

use spellbook_core::config::{parse_hotkey_combo, HotkeyBindings};
use windows::Win32::Foundation::{LPARAM, WPARAM};
use windows::Win32::System::Threading::GetCurrentThreadId;
use windows::Win32::UI::Input::KeyboardAndMouse::{
    RegisterHotKey, UnregisterHotKey, HOT_KEY_MODIFIERS,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GetMessageW, PeekMessageW, PostThreadMessageW, MSG, PM_NOREMOVE, WM_APP, WM_HOTKEY,
};

const WM_RELOAD_HOTKEYS: u32 = WM_APP + 11;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HotkeyAction {
    ToggleWindow = 1,
    CyclePerformance = 3,
    CycleGpu = 4,
    ToggleRefreshRate = 5,
    CycleLightBrightness = 6,
    ToggleHud = 7,
    ToggleBatteryCap = 8,
}

impl HotkeyAction {
    fn from_id(id: usize) -> Option<Self> {
        match id {
            1 => Some(Self::ToggleWindow),
            3 => Some(Self::CyclePerformance),
            4 => Some(Self::CycleGpu),
            5 => Some(Self::ToggleRefreshRate),
            6 => Some(Self::CycleLightBrightness),
            7 => Some(Self::ToggleHud),
            8 => Some(Self::ToggleBatteryCap),
            _ => None,
        }
    }
}

pub struct HotkeyManager {
    thread_id: Arc<AtomicU32>,
    bindings: Arc<Mutex<HotkeyBindings>>,
}

impl HotkeyManager {
    pub fn start<F>(initial: HotkeyBindings, on_action: F) -> Self
    where
        F: Fn(HotkeyAction) + Send + 'static,
    {
        let thread_id = Arc::new(AtomicU32::new(0));
        let bindings = Arc::new(Mutex::new(initial));

        let tid_ref = thread_id.clone();
        let bind_ref = bindings.clone();

        std::thread::spawn(move || unsafe {
            let mut msg = MSG::default();
            // Force message queue creation before publishing thread ID
            let _ = PeekMessageW(&mut msg, None, 0, 0, PM_NOREMOVE);
            tid_ref.store(GetCurrentThreadId(), Ordering::SeqCst);

            let apply_all = |b: &HotkeyBindings| {
                for id in 1..=8 {
                    let _ = UnregisterHotKey(None, id);
                }
                let entries = [
                    (1, &b.toggle_window),
                    (3, &b.cycle_performance),
                    (4, &b.cycle_gpu),
                    (5, &b.toggle_refresh_rate),
                    (6, &b.cycle_light_brightness),
                    (7, &b.toggle_hud),
                    (8, &b.toggle_battery_cap),
                ];
                for (id, combo) in entries {
                    if let Ok(parsed) = parse_hotkey_combo(combo) {
                        let _ = RegisterHotKey(
                            None,
                            id,
                            HOT_KEY_MODIFIERS(parsed.modifiers),
                            parsed.vk,
                        );
                    }
                }
            };

            if let Ok(guard) = bind_ref.lock() {
                apply_all(&guard);
            }

            while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                if msg.message == WM_RELOAD_HOTKEYS {
                    if let Ok(guard) = bind_ref.lock() {
                        apply_all(&guard);
                    }
                } else if msg.message == WM_HOTKEY {
                    if let Some(action) = HotkeyAction::from_id(msg.wParam.0) {
                        on_action(action);
                    }
                }
            }
        });

        Self {
            thread_id,
            bindings,
        }
    }

    pub fn reload(&self, next: HotkeyBindings) {
        if let Ok(mut guard) = self.bindings.lock() {
            *guard = next;
        }
        let tid = self.thread_id.load(Ordering::SeqCst);
        if tid != 0 {
            unsafe {
                let _ = PostThreadMessageW(tid, WM_RELOAD_HOTKEYS, WPARAM(0), LPARAM(0));
            }
        }
    }
}
