//! Dynamic compact HUD geometry calculation (fixes the hardcoded divider width & gap issues).

use spellbook_core::config::HudOverlayConfig;

pub const BASE_HEIGHT: i32 = 72;
pub const BASE_PADDING: i32 = 14;
pub const FPS_WIDTH: i32 = 84;
pub const FPS_SEP_GAP: i32 = 12;
pub const LABEL_WIDTH: i32 = 30;
pub const TEMP_WIDTH: i32 = 42;
pub const USAGE_WIDTH: i32 = 38;
pub const FAN_WIDTH: i32 = 64;
pub const RING_WIDTH: i32 = 76;
pub const RING_GAP: i32 = 16;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct HudLayout {
    pub width: i32,
    pub height: i32,
    pub hw_x: i32,
    pub hw_width: i32,
    pub ring_x: i32,
}

pub fn compute_layout(cfg: &HudOverlayConfig) -> HudLayout {
    let scale = (cfg.scale_percent.clamp(35, 300) as f32) / 100.0;
    let hw_width = if cfg.show_temps || cfg.show_fans {
        LABEL_WIDTH
            + if cfg.show_temps { TEMP_WIDTH + USAGE_WIDTH } else { 0 }
            + if cfg.show_fans { FAN_WIDTH } else { 0 }
    } else {
        0
    };

    let mut x = BASE_PADDING;
    if cfg.show_fps {
        x += FPS_WIDTH;
        if hw_width > 0 || cfg.show_ram_ring {
            x += FPS_SEP_GAP;
        }
    }

    let hw_x = x;
    if hw_width > 0 {
        x += hw_width;
        if cfg.show_ram_ring {
            x += RING_GAP;
        }
    }

    let ring_x = x;
    if cfg.show_ram_ring {
        x += RING_WIDTH;
    }

    let total_w = (x + BASE_PADDING).max(120);

    HudLayout {
        width: (total_w as f32 * scale).ceil() as i32,
        height: (BASE_HEIGHT as f32 * scale).ceil() as i32,
        hw_x: (hw_x as f32 * scale).round() as i32,
        hw_width: (hw_width as f32 * scale).round() as i32,
        ring_x: (ring_x as f32 * scale).round() as i32,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn divider_width_never_overlaps_ram_ring_when_fans_or_temps_hidden() {
        let mut cfg = HudOverlayConfig::default();
        cfg.show_fans = false;
        let layout = compute_layout(&cfg);
        assert!(layout.hw_x + layout.hw_width < layout.ring_x);

        cfg.show_fans = true;
        cfg.show_temps = false;
        let layout2 = compute_layout(&cfg);
        assert!(layout2.hw_x + layout2.hw_width < layout2.ring_x);
    }
}
