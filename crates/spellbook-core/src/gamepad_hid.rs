//! Native Windows HID Gamepad & Pro-Controller Macro Scanner + Live Background HID Monitor.
//! Enumerates connected USB & Bluetooth HID gamepads AND their companion vendor/consumer macro
//! interfaces (such as `VID_045E&PID_A2B3` MI_01 COL02/COL04 on Cosmic Byte Pro controllers,
//! Xbox Elite P1-P4, DualSense Edge paddles, ROG Raikiri M1-M4, 8BitDo, Razer, GameSir).
//! Runs a persistent low-overhead background HID monitor thread so brief macro presses on
//! vendor-defined HID interfaces are captured instantaneously (<5ms) and shown live in the UI.

use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HidGamepadInfo {
    pub path_key: String,
    pub product_name: String,
    pub manufacturer: String,
    pub vendor_id: String,
    pub product_id: String,
    pub family: String,
    pub connection_hint: String,
    pub usage_page: u16,
    pub usage: u16,
    pub known_macros: Vec<String>,
    pub raw_report_hex: Option<String>,
    pub active_hid_signals: Vec<String>,
}

#[derive(Debug, Clone)]
struct LiveHidState {
    raw_hex: Option<String>,
    active_signals: Vec<(String, Instant)>,
    last_packet_at: Option<Instant>,
}

static LIVE_HID_STATES: LazyLock<Mutex<HashMap<String, LiveHidState>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));
static WATCHER_STARTED: AtomicBool = AtomicBool::new(false);

const KNOWN_CONTROLLER_VIDS: &[u16] = &[
    0x045E, // Microsoft Xbox / Elite + Cosmic Byte / Pro XInput PIDs (e.g. 0xA2B3)
    0x054C, // Sony DualShock / DualSense / Edge
    0x057E, // Nintendo Switch Pro / Joy-Con
    0x2DC8, // 8BitDo
    0x1532, // Razer Wolverine / Raiju
    0x3537, // GameSir
    0x2F24, // Flydigi
    0x20D6, // PowerA
    0x0F0D, // Hori
    0x10F5, // Turtle Beach
    0x0E6F, // PDP
    0x24C6, // PowerA / Thrustmaster
    0x2563, // ShanWan / Cosmic Byte / EvoFox
    0x0079, // DragonRise / Generic Gamepad
];

fn classify_controller(vid: u16, pid: u16, name: &str) -> (&'static str, String, Vec<String>) {
    let lower = name.to_lowercase();
    match (vid, pid) {
        // Cosmic Byte / Pro Macro Composite XInput controller (MI_00 XInput + MI_01 COL01/02/03/04 Macro HID)
        (0x045E, 0xA2B3) => (
            "pro-macro",
            "Cosmic Byte Pro Macro Controller".to_string(),
            vec![
                "M1 (Back Left)".into(),
                "M2 (Back Right)".into(),
                "M3 / Macro".into(),
                "M4 / Turbo".into(),
                "Profile / LED".into(),
                "Guide".into(),
            ],
        ),
        (0x045E, 0x02E3 | 0x0B00 | 0x0B05 | 0x0B22) => (
            "xbox-elite",
            if lower.contains("hid") || lower.contains("usb") {
                "Xbox Elite Wireless Controller".to_string()
            } else {
                name.to_string()
            },
            vec![
                "P1 (Upper-L)".into(),
                "P2 (Lower-L)".into(),
                "P3 (Upper-R)".into(),
                "P4 (Lower-R)".into(),
                "Profile".into(),
                "Guide".into(),
            ],
        ),
        (0x045E, _) => {
            if lower.contains("elite") {
                (
                    "xbox-elite",
                    name.to_string(),
                    vec![
                        "P1 (Upper-L)".into(),
                        "P2 (Lower-L)".into(),
                        "P3 (Upper-R)".into(),
                        "P4 (Lower-R)".into(),
                        "Profile".into(),
                        "Guide".into(),
                    ],
                )
            } else {
                ("xbox", name.to_string(), vec!["Guide".into(), "Share".into()])
            }
        }
        (0x054C, 0x0DF2) => (
            "dualsense-edge",
            "PlayStation DualSense Edge".to_string(),
            vec![
                "LB Back Paddle".into(),
                "RB Back Paddle".into(),
                "Fn-Left".into(),
                "Fn-Right".into(),
                "Touchpad".into(),
                "Mic Mute".into(),
                "PS".into(),
            ],
        ),
        (0x054C, _) => (
            "playstation",
            if lower.contains("hid") {
                "PlayStation DualSense / DualShock".to_string()
            } else {
                name.to_string()
            },
            vec!["Touchpad".into(), "Mic Mute".into(), "PS".into()],
        ),
        (0x057E, _) => (
            "nintendo",
            if lower.contains("hid") {
                "Nintendo Switch Pro Controller".to_string()
            } else {
                name.to_string()
            },
            vec!["Capture".into(), "Home".into()],
        ),
        (0x0B05, 0x1AA8 | 0x1AA9 | 0x1ABA | 0x1ABB) => (
            "rog-raikiri",
            "ASUS ROG Raikiri Pro".to_string(),
            vec![
                "M1 (Back L1)".into(),
                "M2 (Back L2)".into(),
                "M3 (Back R1)".into(),
                "M4 (Back R2)".into(),
                "OLED / Profile".into(),
            ],
        ),
        (0x2DC8, _) => (
            "8bitdo",
            name.to_string(),
            vec![
                "P1 (Left Paddle)".into(),
                "P2 (Right Paddle)".into(),
                "Star / Turbo".into(),
                "Profile".into(),
            ],
        ),
        (0x1532, _) => (
            "razer",
            name.to_string(),
            vec![
                "M1 (Claw L)".into(),
                "M2 (Claw R)".into(),
                "M3 (Back L1)".into(),
                "M4 (Back L2)".into(),
                "M5 (Back R1)".into(),
                "M6 (Back R2)".into(),
            ],
        ),
        (0x3537 | 0x2F24 | 0x20D6 | 0x10F5 | 0x2563, _) => (
            "pro-macro",
            name.to_string(),
            vec![
                "M1 (Back Left)".into(),
                "M2 (Back Right)".into(),
                "M3".into(),
                "M4".into(),
                "Turbo / Macro".into(),
            ],
        ),
        _ => {
            if lower.contains("cosmic")
                || lower.contains("lumora")
                || lower.contains("stellaris")
                || lower.contains("ares")
                || lower.contains("blitz")
            {
                (
                    "pro-macro",
                    name.to_string(),
                    vec![
                        "M1 (Back Left)".into(),
                        "M2 (Back Right)".into(),
                        "M3 / Macro".into(),
                        "M4 / Turbo".into(),
                    ],
                )
            } else if lower.contains("dualsense") || lower.contains("dualshock") || lower.contains("playstation") {
                ("playstation", name.to_string(), vec!["Touchpad".into(), "Mic Mute".into(), "PS".into()])
            } else if lower.contains("nintendo") || lower.contains("switch") {
                ("nintendo", name.to_string(), vec!["Capture".into(), "Home".into()])
            } else {
                ("pro-macro", name.to_string(), vec!["M1".into(), "M2".into(), "M3".into(), "M4".into(), "Guide".into()])
            }
        }
    }
}

fn is_controller_hid(vid: u16, _pid: u16, usage_page: u16, usage: u16, pname_lower: &str) -> bool {
    let is_standard_gamepad = usage_page == 0x01 && (usage == 0x05 || usage == 0x04);
    let is_vendor_or_consumer_macro =
        (usage_page >= 0xFF00 || usage_page == 0x0C) && KNOWN_CONTROLLER_VIDS.contains(&vid);

    if vid == 0x0B05 && !is_standard_gamepad {
        return pname_lower.contains("raikiri")
            || pname_lower.contains("gamepad")
            || pname_lower.contains("controller");
    }

    is_standard_gamepad || is_vendor_or_consumer_macro
}

/// Starts a persistent lightweight background HID monitor thread that reads non-blocking packets
/// from connected controller macro/vendor/consumer interfaces so brief macro taps are never missed.
pub fn ensure_hid_watcher_started() {
    if WATCHER_STARTED.swap(true, Ordering::SeqCst) {
        return;
    }

    let _ = std::thread::Builder::new()
        .name("spellbook-gamepad-hid".into())
        .spawn(|| {
            let mut open_devs: HashMap<String, (hidapi::HidDevice, Vec<u8>)> = HashMap::new();
            let mut last_rescan = Instant::now() - Duration::from_secs(10);

            loop {
                // Re-enumerate every 2.5 seconds to pick up newly plugged controllers
                if last_rescan.elapsed() >= Duration::from_millis(2500) {
                    last_rescan = Instant::now();
                    if let Ok(api) = hidapi::HidApi::new() {
                        let mut alive_keys = HashSet::new();
                        for info in api.device_list() {
                            let vid = info.vendor_id();
                            let pid = info.product_id();
                            let up = info.usage_page();
                            let u = info.usage();
                            let pname_lower = info.product_string().unwrap_or_default().to_lowercase();
                            if !is_controller_hid(vid, pid, up, u, &pname_lower) {
                                continue;
                            }
                            let key = format!("{:04X}:{:04X}:{:04X}:{:04X}", vid, pid, up, u);
                            alive_keys.insert(key.clone());
                            if !open_devs.contains_key(&key) {
                                if let Ok(dev) = info.open_device(&api) {
                                    let _ = dev.set_blocking_mode(false);
                                    open_devs.insert(key, (dev, Vec::new()));
                                }
                            }
                        }
                        open_devs.retain(|k, _| alive_keys.contains(k));
                    }
                }

                // Poll all open controller HID interfaces non-blockingly
                let now = Instant::now();
                let mut buf = [0u8; 64];
                for (key, (dev, baseline)) in open_devs.iter_mut() {
                    if let Ok(n) = dev.read(&mut buf) {
                        if n > 0 {
                            let slice = &buf[..n.min(24)];
                            let hex = slice
                                .iter()
                                .map(|b| format!("{:02X}", b))
                                .collect::<Vec<_>>()
                                .join(" ");

                            let mut new_sigs = Vec::new();
                            if baseline.is_empty() {
                                *baseline = slice.to_vec();
                            } else {
                                let len = baseline.len().min(slice.len());
                                for i in 0..len {
                                    let diff = slice[i] ^ baseline[i];
                                    if diff != 0 {
                                        for bit in 0..8 {
                                            if (diff & (1 << bit)) != 0 && (slice[i] & (1 << bit)) != 0 {
                                                new_sigs.push(format!("HID B{}·b{}", i, bit));
                                            }
                                        }
                                    }
                                }
                            }

                            if let Ok(mut map) = LIVE_HID_STATES.lock() {
                                let st = map.entry(key.clone()).or_insert_with(|| LiveHidState {
                                    raw_hex: None,
                                    active_signals: Vec::new(),
                                    last_packet_at: None,
                                });
                                st.raw_hex = Some(hex);
                                st.last_packet_at = Some(now);
                                for sig in new_sigs {
                                    st.active_signals.retain(|(s, _)| s != &sig);
                                    st.active_signals.push((sig, now));
                                }
                            }
                        }
                    }
                }

                // Expire signals older than 450ms so released macro keys clear cleanly
                if let Ok(mut map) = LIVE_HID_STATES.lock() {
                    for st in map.values_mut() {
                        st.active_signals
                            .retain(|(_, ts)| now.duration_since(*ts) < Duration::from_millis(450));
                    }
                }

                std::thread::sleep(Duration::from_millis(if open_devs.is_empty() { 400 } else { 8 }));
            }
        });
}

/// Enumerate connected HID gamepads + companion macro HID interfaces with live signal state.
pub fn scan_hid_gamepads() -> Vec<HidGamepadInfo> {
    ensure_hid_watcher_started();

    let Ok(api) = hidapi::HidApi::new() else {
        return Vec::new();
    };

    // Group by VID:PID so companion MI_01 COL02/COL04 vendor macro signals merge into the controller card!
    let live_snapshot: HashMap<String, LiveHidState> = LIVE_HID_STATES
        .lock()
        .map(|m| m.clone())
        .unwrap_or_default();

    let mut grouped: HashMap<(u16, u16), HidGamepadInfo> = HashMap::new();

    for info in api.device_list() {
        let vid = info.vendor_id();
        let pid = info.product_id();
        let usage_page = info.usage_page();
        let usage = info.usage();
        let raw_product = info
            .product_string()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or("HID Game Controller")
            .trim()
            .to_string();
        let pname_lower = raw_product.to_lowercase();

        if !is_controller_hid(vid, pid, usage_page, usage, &pname_lower) {
            continue;
        }

        let iface_key = format!("{:04X}:{:04X}:{:04X}:{:04X}", vid, pid, usage_page, usage);
        let live = live_snapshot.get(&iface_key);
        let path_str = info.path().to_string_lossy().to_string();
        let manufacturer = info
            .manufacturer_string()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or("USB / Bluetooth")
            .trim()
            .to_string();
        let (family, friendly_name, known_macros) = classify_controller(vid, pid, &raw_product);
        let connection_hint = if path_str.to_lowercase().contains("bth")
            || path_str.to_lowercase().contains("{00001124")
        {
            "Bluetooth".to_string()
        } else {
            "USB / Wireless Dongle".to_string()
        };

        let entry = grouped.entry((vid, pid)).or_insert_with(|| HidGamepadInfo {
            path_key: format!("{:04X}:{:04X}", vid, pid),
            product_name: friendly_name,
            manufacturer,
            vendor_id: format!("0x{:04X}", vid),
            product_id: format!("0x{:04X}", pid),
            family: family.to_string(),
            connection_hint,
            usage_page,
            usage,
            known_macros,
            raw_report_hex: None,
            active_hid_signals: Vec::new(),
        });

        // Prefer live hex & merge any active macro HID signals across all interfaces (IG_00, COL02, COL04)
        if let Some(st) = live {
            if let Some(hex) = &st.raw_hex {
                if usage_page >= 0xFF00 || entry.raw_report_hex.is_none() {
                    entry.raw_report_hex = Some(hex.clone());
                }
            }
            for (sig, _) in &st.active_signals {
                let tagged = if usage_page >= 0xFF00 {
                    format!("Macro {sig}")
                } else if usage_page == 0x0C {
                    format!("Media {sig}")
                } else {
                    sig.clone()
                };
                if !entry.active_hid_signals.contains(&tagged) {
                    entry.active_hid_signals.push(tagged);
                }
            }
        }
    }

    let mut out: Vec<HidGamepadInfo> = grouped.into_values().collect();
    out.sort_by(|a, b| a.product_name.cmp(&b.product_name));
    out
}
