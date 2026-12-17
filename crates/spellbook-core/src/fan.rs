//! 8-point ASUS fan curve encoding, validation, and presets.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct FanPoint {
    pub temp_c: u8,
    pub speed_pct: u8,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FanCurve {
    pub points: [FanPoint; 8],
}

impl FanCurve {
    pub fn silent_cpu() -> Self {
        Self::from_pairs([
            (30, 0),
            (40, 0),
            (50, 8),
            (60, 18),
            (70, 32),
            (80, 48),
            (90, 66),
            (98, 82),
        ])
    }

    pub fn balanced_cpu() -> Self {
        Self::from_pairs([
            (30, 0),
            (40, 10),
            (50, 20),
            (60, 32),
            (70, 48),
            (80, 65),
            (90, 82),
            (98, 95),
        ])
    }

    pub fn turbo_cpu() -> Self {
        Self::from_pairs([
            (30, 15),
            (40, 25),
            (50, 38),
            (60, 52),
            (70, 68),
            (80, 84),
            (90, 96),
            (98, 100),
        ])
    }

    pub fn balanced_gpu() -> Self {
        Self::from_pairs([
            (30, 0),
            (40, 8),
            (50, 18),
            (60, 34),
            (70, 52),
            (80, 72),
            (87, 90),
            (95, 100),
        ])
    }

    pub fn whisper_gpu() -> Self {
        Self::from_pairs([
            (30, 0),
            (40, 0),
            (50, 10),
            (60, 22),
            (70, 38),
            (80, 56),
            (87, 74),
            (95, 90),
        ])
    }

    pub fn max_cool_cpu() -> Self {
        Self::from_pairs([
            (30, 30),
            (40, 42),
            (50, 56),
            (60, 70),
            (70, 84),
            (80, 94),
            (90, 100),
            (98, 100),
        ])
    }

    pub fn max_cool_gpu() -> Self {
        Self::from_pairs([
            (30, 28),
            (40, 40),
            (50, 54),
            (60, 68),
            (70, 82),
            (80, 94),
            (87, 100),
            (95, 100),
        ])
    }

    /// Early-ramp gaming cooling curve: starts spinning earlier (45°C+) to keep gaming temps 8–12°C lower.
    pub fn gaming_chill_cpu() -> Self {
        Self::from_pairs([
            (30, 22),
            (45, 42),
            (55, 58),
            (65, 72),
            (75, 86),
            (82, 95),
            (90, 100),
            (98, 100),
        ])
    }

    pub fn gaming_chill_gpu() -> Self {
        Self::from_pairs([
            (30, 20),
            (45, 40),
            (55, 56),
            (65, 70),
            (75, 84),
            (82, 94),
            (87, 100),
            (95, 100),
        ])
    }

    /// Instant 100% rapid cooldown mode across all temperatures.
    pub fn full_blast_cpu() -> Self {
        Self::from_pairs([
            (30, 100),
            (40, 100),
            (50, 100),
            (60, 100),
            (70, 100),
            (80, 100),
            (90, 100),
            (98, 100),
        ])
    }

    pub fn full_blast_gpu() -> Self {
        Self::from_pairs([
            (30, 100),
            (40, 100),
            (50, 100),
            (60, 100),
            (70, 100),
            (80, 100),
            (87, 100),
            (95, 100),
        ])
    }

    pub fn from_pairs(pairs: [(u8, u8); 8]) -> Self {
        let mut points = [FanPoint {
            temp_c: 30,
            speed_pct: 0,
        }; 8];
        for (i, (t, s)) in pairs.into_iter().enumerate() {
            points[i] = FanPoint {
                temp_c: t.clamp(20, 100),
                speed_pct: s.clamp(0, 100),
            };
        }
        let mut curve = Self { points };
        curve.sanitize();
        curve
    }

    /// Ensures temperatures and fan speeds are non-decreasing and within ASUS firmware bounds.
    pub fn sanitize(&mut self) {
        let mut prev_t = 20u8;
        let mut prev_s = 0u8;
        for pt in &mut self.points {
            pt.temp_c = pt.temp_c.clamp(prev_t, 100);
            pt.speed_pct = pt.speed_pct.clamp(prev_s, 100);
            prev_t = pt.temp_c;
            prev_s = pt.speed_pct;
        }
    }

    /// Encodes into the 16-byte ASUS ACPI `DEVS` payload: `[T0..T7, S0..S7]`.
    pub fn to_acpi_bytes(&self) -> [u8; 16] {
        let mut copy = self.clone();
        copy.sanitize();
        let mut out = [0u8; 16];
        for i in 0..8 {
            out[i] = copy.points[i].temp_c;
            out[8 + i] = copy.points[i].speed_pct;
        }
        out
    }

    pub fn from_acpi_bytes(bytes: &[u8; 16]) -> Self {
        let mut pairs = [(30u8, 0u8); 8];
        for i in 0..8 {
            pairs[i] = (bytes[i], bytes[8 + i]);
        }
        Self::from_pairs(pairs)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_enforces_monotonic_bounds() {
        let curve = FanCurve::from_pairs([
            (10, 20),
            (50, 10),
            (40, 120),
            (60, 50),
            (70, 60),
            (80, 70),
            (90, 80),
            (120, 90),
        ]);
        let bytes = curve.to_acpi_bytes();
        assert_eq!(bytes[0], 20);
        assert!(bytes[0..8].windows(2).all(|w| w[0] <= w[1]));
        assert!(bytes[8..16].windows(2).all(|w| w[0] <= w[1]));
        assert_eq!(bytes[7], 100);
        assert_eq!(bytes[15], 100);
    }

    #[test]
    fn acpi_roundtrip_preserves_valid_curve() {
        let original = FanCurve::balanced_cpu();
        let encoded = original.to_acpi_bytes();
        let decoded = FanCurve::from_acpi_bytes(&encoded);
        assert_eq!(original, decoded);
    }
}
