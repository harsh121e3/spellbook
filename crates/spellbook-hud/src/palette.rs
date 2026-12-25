//! Theme color palettes for the native floating HUD across built-in minimal and custom themes.

use spellbook_core::config::CustomTheme;

#[derive(Debug, Clone, Copy)]
pub struct HudPalette {
    pub bg_rgb: u32,      // 0x00BBGGRR (Win32 COLORREF)
    pub border_rgb: u32,  // 0x00BBGGRR
    pub text_rgb: u32,    // 0x00BBGGRR
    pub muted_rgb: u32,   // 0x00BBGGRR
    pub accent_rgb: u32,  // 0x00BBGGRR
    pub secondary_rgb: u32,
}

const fn rgb(r: u8, g: u8, b: u8) -> u32 {
    (r as u32) | ((g as u32) << 8) | ((b as u32) << 16)
}

fn parse_hex_rgb(hex: &str, fallback: u32) -> u32 {
    let s = hex.trim().trim_start_matches('#');
    if s.len() != 6 {
        return fallback;
    }
    let Ok(r) = u8::from_str_radix(&s[0..2], 16) else { return fallback };
    let Ok(g) = u8::from_str_radix(&s[2..4], 16) else { return fallback };
    let Ok(b) = u8::from_str_radix(&s[4..6], 16) else { return fallback };
    rgb(r, g, b)
}

pub fn palette_for_custom_theme(ct: &CustomTheme) -> HudPalette {
    let is_light = ct.mode.eq_ignore_ascii_case("light");
    let bg = parse_hex_rgb(&ct.bg_surface, if is_light { rgb(246, 248, 252) } else { rgb(20, 24, 34) });
    let accent = parse_hex_rgb(&ct.accent, rgb(110, 168, 255));
    let secondary = parse_hex_rgb(&ct.secondary, rgb(94, 234, 212));
    HudPalette {
        bg_rgb: bg,
        border_rgb: accent,
        text_rgb: if is_light { rgb(20, 24, 36) } else { rgb(244, 246, 252) },
        muted_rgb: if is_light { rgb(98, 108, 130) } else { rgb(154, 164, 186) },
        accent_rgb: accent,
        secondary_rgb: secondary,
    }
}

pub fn palette_for_theme(theme: &str) -> HudPalette {
    match theme {
        "alabaster-wyrm" => HudPalette {
            bg_rgb: rgb(14, 24, 36),
            border_rgb: rgb(122, 215, 240),
            text_rgb: rgb(232, 244, 255),
            muted_rgb: rgb(148, 179, 206),
            accent_rgb: rgb(232, 244, 255),
            secondary_rgb: rgb(122, 215, 240),
        },
        "abyssal-deep" => HudPalette {
            bg_rgb: rgb(6, 22, 36),
            border_rgb: rgb(56, 232, 255),
            text_rgb: rgb(228, 250, 255),
            muted_rgb: rgb(122, 184, 206),
            accent_rgb: rgb(56, 232, 255),
            secondary_rgb: rgb(45, 212, 191),
        },
        "crimson-nocturne" => HudPalette {
            bg_rgb: rgb(22, 6, 13),
            border_rgb: rgb(244, 63, 94),
            text_rgb: rgb(252, 236, 240),
            muted_rgb: rgb(194, 140, 156),
            accent_rgb: rgb(244, 63, 94),
            secondary_rgb: rgb(234, 179, 8),
        },
        "neon-ronin" => HudPalette {
            bg_rgb: rgb(10, 12, 26),
            border_rgb: rgb(0, 240, 255),
            text_rgb: rgb(238, 248, 255),
            muted_rgb: rgb(140, 164, 196),
            accent_rgb: rgb(0, 240, 255),
            secondary_rgb: rgb(255, 42, 133),
        },
        "arcane" => HudPalette {
            bg_rgb: rgb(20, 14, 34),
            border_rgb: rgb(163, 121, 200),
            text_rgb: rgb(246, 240, 255),
            muted_rgb: rgb(185, 168, 208),
            accent_rgb: rgb(218, 185, 255),
            secondary_rgb: rgb(135, 232, 237),
        },
        "liquid-glass" => HudPalette {
            bg_rgb: rgb(16, 24, 38),
            border_rgb: rgb(168, 220, 255),
            text_rgb: rgb(242, 249, 255),
            muted_rgb: rgb(160, 184, 210),
            accent_rgb: rgb(168, 220, 255),
            secondary_rgb: rgb(212, 194, 255),
        },
        "liquid-glass-light" => HudPalette {
            bg_rgb: rgb(236, 244, 255),
            border_rgb: rgb(43, 127, 255),
            text_rgb: rgb(18, 28, 46),
            muted_rgb: rgb(92, 112, 146),
            accent_rgb: rgb(43, 127, 255),
            secondary_rgb: rgb(124, 92, 255),
        },
        "light" => HudPalette {
            bg_rgb: rgb(246, 247, 251),
            border_rgb: rgb(100, 126, 204),
            text_rgb: rgb(20, 24, 38),
            muted_rgb: rgb(96, 106, 130),
            accent_rgb: rgb(56, 108, 226),
            secondary_rgb: rgb(18, 148, 138),
        },
        _ => HudPalette {
            bg_rgb: rgb(20, 22, 29),
            border_rgb: rgb(106, 126, 178),
            text_rgb: rgb(244, 246, 252),
            muted_rgb: rgb(156, 166, 186),
            accent_rgb: rgb(118, 168, 255),
            secondary_rgb: rgb(110, 226, 212),
        },
    }
}
