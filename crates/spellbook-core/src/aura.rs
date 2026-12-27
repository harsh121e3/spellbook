//! ASUS USB HID & TUF ACPI Keyboard Light controller with Dual-Colour Ripple,
//! Dual Wave, Temp Gradient, and Accent Sync support.

use std::sync::OnceLock;

use hidapi::HidApi;
use serde::{Deserialize, Serialize};

use crate::acpi::{dev, AsusAcpi};

static HAS_AURA_HID_CACHE: OnceLock<bool> = OnceLock::new();

pub const ASUS_VID: u16 = 0x0B05;
pub const AURA_REPORT_ID: u8 = 0x5D;
pub const INPUT_REPORT_ID: u8 = 0x5A;

pub const AURA_PIDS: &[u16] = &[
    0x1A30, 0x1854, 0x1869, 0x1866, 0x19B6, 0x1822, 0x1837, 0x184A, 0x183D, 0x8502, 0x1807,
    0x17E0, 0x1ABE, 0x1B4C, 0x1B6E, 0x1B2C, 0x8854, 0x1CE7, 0x1CE6, 0x1BF2, 0x1CD7, 0x1CD8,
    0x18C6,
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AuraMode {
    Static = 0,
    Breathe = 1,
    ColorCycle = 2,
    Rainbow = 3,
    Star = 4,
    Rain = 5,
    Highlight = 6,
    Laser = 7,
    Ripple = 8,
    Strobe = 10,
    Comet = 11,
    Flash = 12,
    Heatmap = 20,
    GpuMode = 21,
    Battery = 23,
    /// Dual-colour Keypress Ripple: holds Primary base, ripples Secondary on keypress & decays back
    KeypressRipple = 30,
    /// Dual-colour smooth Wave/Blend oscillation between Primary & Secondary
    DualWave = 31,
    /// Cool-to-warm live CPU/GPU temperature gradient between Primary & Secondary
    TempGradient = 32,
    /// Samples dominant live screen colour and pushes it smoothly to the keyboard
    AmbientSync = 33,
    /// Real-time system audio peak pulse between Primary (base) & Secondary (peak)
    AudioPulse = 34,
    /// Northern-lights tri-harmonic silk drift weaving Primary & Secondary
    Aurora = 35,
    /// Rhythmic lub-dub double cardiac pulse from Primary to Secondary
    Heartbeat = 36,
    /// Organic dragonfire / hearth ember flicker between Primary & Secondary
    Ember = 37,
    /// Cyberpunk neon base with erratic electric Secondary voltage arcs
    CyberFlicker = 38,
    /// Live WPM typing velocity heat: ramps Primary → Secondary as typing speed climbs
    TypingHeat = 39,
}

impl AuraMode {
    pub fn firmware_byte(self) -> u8 {
        match self {
            AuraMode::Static => 0,
            AuraMode::Breathe => 1,
            AuraMode::ColorCycle => 2,
            AuraMode::Rainbow => 3,
            AuraMode::Star => 4,
            AuraMode::Rain => 5,
            AuraMode::Highlight => 6,
            AuraMode::Laser => 7,
            AuraMode::Ripple => 8,
            AuraMode::Strobe => 10,
            AuraMode::Comet => 11,
            AuraMode::Flash => 12,
            // Software-driven dynamic modes push live static RGB frames to firmware
            AuraMode::Heatmap
            | AuraMode::GpuMode
            | AuraMode::Battery
            | AuraMode::KeypressRipple
            | AuraMode::DualWave
            | AuraMode::TempGradient
            | AuraMode::AmbientSync
            | AuraMode::AudioPulse
            | AuraMode::Aurora
            | AuraMode::Heartbeat
            | AuraMode::Ember
            | AuraMode::CyberFlicker
            | AuraMode::TypingHeat => 0,
        }
    }

    pub fn is_software_driven(self) -> bool {
        matches!(
            self,
            AuraMode::KeypressRipple
                | AuraMode::DualWave
                | AuraMode::TempGradient
                | AuraMode::AmbientSync
                | AuraMode::AudioPulse
                | AuraMode::Aurora
                | AuraMode::Heartbeat
                | AuraMode::Ember
                | AuraMode::CyberFlicker
                | AuraMode::TypingHeat
                | AuraMode::Heatmap
                | AuraMode::GpuMode
                | AuraMode::Battery
        )
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AuraSpeed {
    Slow = 0,
    Normal = 1,
    Fast = 2,
}

impl AuraSpeed {
    pub fn firmware_byte(self) -> u8 {
        match self {
            AuraSpeed::Slow => 0xE1,
            AuraSpeed::Normal => 0xEB,
            AuraSpeed::Fast => 0xF5,
        }
    }

    pub fn decay_duration_ms(self) -> f32 {
        match self {
            AuraSpeed::Slow => 900.0,
            AuraSpeed::Normal => 520.0,
            AuraSpeed::Fast => 260.0,
        }
    }
}

pub fn parse_hex_rgb(hex: &str) -> (u8, u8, u8) {
    let trimmed = hex.trim().trim_start_matches('#');
    if trimmed.len() == 6 {
        if let (Ok(r), Ok(g), Ok(b)) = (
            u8::from_str_radix(&trimmed[0..2], 16),
            u8::from_str_radix(&trimmed[2..4], 16),
            u8::from_str_radix(&trimmed[4..6], 16),
        ) {
            return (r, g, b);
        }
    }
    (218, 185, 255)
}

pub fn lerp_rgb(a: (u8, u8, u8), b: (u8, u8, u8), t: f32) -> (u8, u8, u8) {
    let k = t.clamp(0.0, 1.0);
    let mix = |x: u8, y: u8| -> u8 { (x as f32 + (y as f32 - x as f32) * k).round() as u8 };
    (mix(a.0, b.0), mix(a.1, b.1), mix(a.2, b.2))
}

/// Builds the 17-byte ASUS HID Light `0x5D 0xB3` color/mode packet.
pub fn build_aura_packet(
    mode: AuraMode,
    speed: AuraSpeed,
    rgb1: (u8, u8, u8),
    rgb2: (u8, u8, u8),
) -> [u8; 17] {
    [
        AURA_REPORT_ID,
        0xB3,
        0x00,
        mode.firmware_byte(),
        rgb1.0,
        rgb1.1,
        rgb1.2,
        speed.firmware_byte(),
        0x00,
        0x00,
        rgb2.0,
        rgb2.1,
        rgb2.2,
        0x00,
        0x00,
        0x00,
        0x00,
    ]
}

/// Builds the ASUS HID keyboard brightness packet (`0..=3`).
pub fn build_brightness_packet(level: u8) -> [u8; 17] {
    let mut pkt = [0u8; 17];
    pkt[0] = INPUT_REPORT_ID;
    pkt[1] = 0xBA;
    pkt[2] = 0xC5;
    pkt[3] = 0xC4;
    pkt[4] = level.clamp(0, 3);
    pkt
}

/// Fast-path single static RGB frame push used by Keypress Ripple, Dual Wave, Screen Sync,
/// Audio Pulse, and Temp Gradient on ASUS TUF / ROG keyboard hardware (ACPI + HID).
pub fn push_live_tuf_rgb(acpi: &AsusAcpi, rgb: (u8, u8, u8)) {
    if acpi.is_connected() {
        let mut tuf_params = [0xB4u8, 0x00, rgb.0, rgb.1, rgb.2, 0xEB];
        let res = acpi.device_set_bytes(dev::TUF_KB, &tuf_params).unwrap_or(0);
        if res != 1 {
            tuf_params[0] = 0xB3;
            let _ = acpi.device_set_bytes(dev::TUF_KB2, &tuf_params);
            tuf_params[0] = 0xB4;
            let _ = acpi.device_set_bytes(dev::TUF_KB2, &tuf_params);
        }
    }

    if has_aura_hid_device() {
        let mode_pkt = build_aura_packet(AuraMode::Static, AuraSpeed::Normal, rgb, (0, 0, 0));
        let mut set_pkt = [0u8; 17];
        set_pkt[0] = AURA_REPORT_ID;
        set_pkt[1] = 0xB5;
        if let Ok(api) = HidApi::new() {
            for info in api.device_list() {
                if info.vendor_id() == ASUS_VID && AURA_PIDS.contains(&info.product_id()) {
                    if let Ok(dev) = info.open_device(&api) {
                        if dev.send_feature_report(&mode_pkt).is_ok() {
                            let _ = dev.send_feature_report(&set_pkt);
                        }
                    }
                }
            }
        }
    }
}

/// Applies Light mode, color, speed, brightness, and power states (`awake`/`boot`/`sleep`)
/// via ASUS HID and TUF ACPI keyboard control.
#[allow(clippy::too_many_arguments)]
pub fn apply_aura(
    acpi: &AsusAcpi,
    mode: AuraMode,
    speed: AuraSpeed,
    brightness: u8,
    color1_hex: &str,
    color2_hex: &str,
    awake: bool,
    boot: bool,
    sleep: bool,
) -> Result<(), String> {
    let rgb1 = parse_hex_rgb(color1_hex);
    let rgb2 = parse_hex_rgb(color2_hex);
    let mode_pkt = build_aura_packet(mode, speed, rgb1, rgb2);
    let bright_pkt = build_brightness_packet(brightness);
    let apply_pkt: [u8; 17] = {
        let mut b = [0u8; 17];
        b[0] = AURA_REPORT_ID;
        b[1] = 0xB4;
        b
    };
    let set_pkt: [u8; 17] = {
        let mut b = [0u8; 17];
        b[0] = AURA_REPORT_ID;
        b[1] = 0xB5;
        b
    };

    if has_aura_hid_device() {
        if let Ok(api) = HidApi::new() {
            for info in api.device_list() {
                if info.vendor_id() == ASUS_VID && AURA_PIDS.contains(&info.product_id()) {
                    if let Ok(dev) = info.open_device(&api) {
                        let _ = dev.send_feature_report(&bright_pkt);
                        if dev.send_feature_report(&mode_pkt).is_ok() {
                            let _ = dev.send_feature_report(&set_pkt);
                            let _ = dev.send_feature_report(&apply_pkt);
                        }
                    }
                }
            }
        }
    }

    // ALWAYS run TUF / ASUS ACPI keyboard control when ATKACPI is connected (matching g-helper `isACPI`),
    // because TUF laptops expose unrelated 0x0B05 HID interfaces while their RGB is driven over ACPI.
    if acpi.is_connected() {
        let st_res = acpi.set_tuf_keyboard_power(awake, boot, sleep);

        let level = (brightness.clamp(0, 3) as i32) & 0x7F;
        let br_res = acpi.device_set(dev::TUF_KB_BRIGHTNESS, 0x80 | level);

        let tuf_mode = match mode {
            AuraMode::Static => 0,
            AuraMode::Breathe => 1,
            AuraMode::ColorCycle | AuraMode::Rainbow => 2,
            AuraMode::Strobe => 10,
            _ => 0,
        };
        let mut tuf_params = [
            0xB4u8,
            tuf_mode,
            rgb1.0,
            rgb1.1,
            rgb1.2,
            speed.firmware_byte(),
        ];
        let mut res = acpi.device_set_bytes(dev::TUF_KB, &tuf_params).unwrap_or(0);
        if res != 1 {
            tuf_params[0] = 0xB3;
            let _ = acpi.device_set_bytes(dev::TUF_KB2, &tuf_params);
            tuf_params[0] = 0xB4;
            res = acpi.device_set_bytes(dev::TUF_KB2, &tuf_params).unwrap_or(0);
        }
        crate::append_log(&format!(
            "Light TUF ACPI: mode={mode:?}(0x{tuf_mode:02X}) rgb=({},{},{}) bright={level} -> state={st_res:?} br={br_res:?} rgb_res={res}",
            rgb1.0, rgb1.1, rgb1.2
        ));
    }

    Ok(())
}

/// Fast hardware-only keyboard brightness toggle (used by Keyboard Backlight Auto-Timeout)
/// that turns backlight off/on without touching saved config or rewriting RGB mode packets.
pub fn set_keyboard_brightness_only(acpi: &AsusAcpi, brightness: u8) {
    let clamped = brightness.clamp(0, 3);
    let bright_pkt = build_brightness_packet(clamped);
    if has_aura_hid_device() {
        if let Ok(api) = HidApi::new() {
            for info in api.device_list() {
                if info.vendor_id() == ASUS_VID && AURA_PIDS.contains(&info.product_id()) {
                    if let Ok(dev) = info.open_device(&api) {
                        let _ = dev.send_feature_report(&bright_pkt);
                    }
                }
            }
        }
    }
    if acpi.is_connected() {
        let level = (clamped as i32) & 0x7F;
        let _ = acpi.device_set(dev::TUF_KB_BRIGHTNESS, 0x80 | level);
    }
}

pub fn has_aura_hid_device() -> bool {
    *HAS_AURA_HID_CACHE.get_or_init(|| {
        HidApi::new()
            .map(|api| {
                api.device_list()
                    .any(|d| d.vendor_id() == ASUS_VID && AURA_PIDS.contains(&d.product_id()))
            })
            .unwrap_or(false)
    })
}

/// Sends ASUS HID `0x5A` Fn-Lock packet (`[0x5A, 0xD0, 0x4E, value]`) padded to 64 bytes
/// (matching `seerge/g-helper` `AsusHid.WriteInput`) targeting `UsagePage 0xFF31` first.
pub fn set_fn_lock_hid(enabled: bool) -> bool {
    let val = if enabled { 1 } else { 0 };
    let mut pkt64 = [0u8; 64];
    pkt64[0] = INPUT_REPORT_ID; // 0x5A
    pkt64[1] = 0xD0;
    pkt64[2] = 0x4E;
    pkt64[3] = val;

    let mut pkt16 = [0u8; 16];
    pkt16[0] = INPUT_REPORT_ID;
    pkt16[1] = 0xD0;
    pkt16[2] = 0x4E;
    pkt16[3] = val;

    let mut sent = false;
    if let Ok(api) = HidApi::new() {
        for info in api.device_list() {
            if info.vendor_id() == ASUS_VID
                && (AURA_PIDS.contains(&info.product_id()) || info.usage_page() == 0xFF31)
            {
                if let Ok(dev) = info.open_device(&api) {
                    if dev.send_feature_report(&pkt64).is_ok()
                        || dev.send_feature_report(&pkt16).is_ok()
                        || dev.write(&pkt64).is_ok()
                        || dev.write(&pkt16).is_ok()
                    {
                        sent = true;
                    }
                }
            }
        }
    }
    sent
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn aura_packet_encodes_rgb_and_speed() {
        let pkt = build_aura_packet(
            AuraMode::Breathe,
            AuraSpeed::Fast,
            (0xDA, 0xB9, 0xFF),
            (0x77, 0xF3, 0xFB),
        );
        assert_eq!(pkt[0], AURA_REPORT_ID);
        assert_eq!(pkt[1], 0xB3);
        assert_eq!(pkt[3], 1);
        assert_eq!((pkt[4], pkt[5], pkt[6]), (0xDA, 0xB9, 0xFF));
        assert_eq!(pkt[7], 0xF5);
        assert_eq!((pkt[10], pkt[11], pkt[12]), (0x77, 0xF3, 0xFB));
    }

    #[test]
    fn lerp_rgb_interpolates_primary_and_secondary() {
        assert_eq!(lerp_rgb((255, 255, 255), (255, 0, 0), 0.0), (255, 255, 255));
        assert_eq!(lerp_rgb((255, 255, 255), (255, 0, 0), 1.0), (255, 0, 0));
        assert_eq!(lerp_rgb((0, 100, 200), (100, 200, 0), 0.5), (50, 150, 100));
    }

    #[test]
    fn parse_hex_handles_invalid_gracefully() {
        assert_eq!(parse_hex_rgb("#E6B84C"), (0xE6, 0xB8, 0x4C));
        assert_eq!(parse_hex_rgb("invalid"), (218, 185, 255));
    }
}
