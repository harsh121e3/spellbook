//! Intel CPU RAPL live package wattage telemetry via embedded PawnIO `IntelMSR.bin`.
//!
//! Strictly read-only (`MSR_RAPL_POWER_UNIT = 0x606`, `MSR_PKG_ENERGY_STATUS = 0x611`),
//! providing real hardware CPU package wattage on Intel ASUS TUF F15/F16/F17/Dash F15 laptops.

use std::sync::Mutex;
use std::time::{Duration, Instant};

use crate::pawn::{PawnIo, INTEL_MSR_MODULE};

const MSR_RAPL_POWER_UNIT: u64 = 0x606;
const MSR_PKG_ENERGY_STATUS: u64 = 0x611;

struct IntelSession {
    io: PawnIo,
    energy_unit_j: f64,
    prev_energy: Option<(u32, Instant)>,
    disabled: bool,
}

impl IntelSession {
    fn open() -> Result<Self, String> {
        let mut io = PawnIo::open().map_err(|st| format!("PawnIO driver {st:?}"))?;
        io.load_module(INTEL_MSR_MODULE)?;

        let unit_raw = Self::read_msr(&io, MSR_RAPL_POWER_UNIT)
            .ok_or_else(|| "Failed to read Intel MSR_RAPL_POWER_UNIT".to_string())?;
        let energy_unit_j = decode_rapl_energy_unit(unit_raw);

        let initial_energy = Self::read_msr(&io, MSR_PKG_ENERGY_STATUS)
            .map(|v| ((v & 0xFFFF_FFFF) as u32, Instant::now()));

        crate::append_log(&format!(
            "IntelMSR initialized: rapl_energy_unit={energy_unit_j:.8} J"
        ));

        Ok(Self {
            io,
            energy_unit_j,
            prev_energy: initial_energy,
            disabled: false,
        })
    }

    fn read_msr(io: &PawnIo, msr: u64) -> Option<u64> {
        // PawnIO IntelMSR `ioctl_read_msr` takes [msr] and returns [eax, edx] or single u64
        let out = io.execute("ioctl_read_msr", &[msr], 2).ok()?;
        let lo = out.first().copied().unwrap_or(0);
        let hi = out.get(1).copied().unwrap_or(0);
        // Handle both 64-bit packed output in out[0] and split (lo32, hi32) output
        if lo > 0xFFFF_FFFF {
            Some(lo)
        } else {
            Some((hi << 32) | (lo & 0xFFFF_FFFF))
        }
    }

    fn sample_package_watts(&mut self) -> Option<f32> {
        if self.disabled {
            return None;
        }
        let raw = match Self::read_msr(&self.io, MSR_PKG_ENERGY_STATUS) {
            Some(v) => (v & 0xFFFF_FFFF) as u32,
            None => {
                self.disabled = true;
                return None;
            }
        };
        let now = Instant::now();
        let prev = self.prev_energy.replace((raw, now));
        let (prev_raw, prev_t) = prev?;
        let dt = now.duration_since(prev_t).as_secs_f64();
        compute_rapl_watts(prev_raw, raw, dt, self.energy_unit_j)
    }
}

/// Decodes Intel `MSR_RAPL_POWER_UNIT` (`0x606`) bits `[12:8]` into Joules per energy tick.
pub fn decode_rapl_energy_unit(unit_msr: u64) -> f64 {
    let esu = ((unit_msr >> 8) & 0x1F) as u32;
    let shift = if esu == 0 || esu > 28 { 14 } else { esu };
    1.0 / ((1u64 << shift) as f64)
}

/// Computes average Intel package power in Watts from two wrapping 32-bit `MSR_PKG_ENERGY_STATUS` reads.
pub fn compute_rapl_watts(prev: u32, curr: u32, elapsed_secs: f64, energy_unit_j: f64) -> Option<f32> {
    if !elapsed_secs.is_finite() || elapsed_secs < 0.08 || elapsed_secs > 30.0 {
        return None;
    }
    let delta_ticks = curr.wrapping_sub(prev) as f64;
    let watts = (delta_ticks * energy_unit_j) / elapsed_secs;
    if watts.is_finite() && (0.5..=250.0).contains(&watts) {
        Some(((watts * 10.0).round() / 10.0) as f32)
    } else {
        None
    }
}

struct GlobalIntel {
    session: Option<IntelSession>,
    last_attempt: Option<Instant>,
    last_watts: Option<(f32, Instant)>,
}

static INTEL: Mutex<GlobalIntel> = Mutex::new(GlobalIntel {
    session: None,
    last_attempt: None,
    last_watts: None,
});

/// Clears the PawnIO retry backoff after a fresh in-app PawnIO driver installation.
pub fn reset_backoff() {
    if let Ok(mut guard) = INTEL.lock() {
        guard.last_attempt = None;
        guard.last_watts = None;
    }
}

/// Samples live Intel CPU package wattage from RAPL MSRs via PawnIO (throttled to <= 1 Hz).
pub fn sample_intel_package_watts() -> Option<f32> {
    let mut guard = INTEL.lock().ok()?;
    if let Some((w, ts)) = guard.last_watts {
        if ts.elapsed() < Duration::from_millis(950) {
            return Some(w);
        }
    }
    if guard.session.is_none() {
        if let Some(prev) = guard.last_attempt {
            if prev.elapsed() < Duration::from_secs(20) {
                return None;
            }
        }
        guard.last_attempt = Some(Instant::now());
        match IntelSession::open() {
            Ok(sess) => guard.session = Some(sess),
            Err(_) => return None,
        }
    }
    let w = guard.session.as_mut().and_then(|s| s.sample_package_watts());
    if let Some(val) = w {
        guard.last_watts = Some((val, Instant::now()));
    }
    w
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_rapl_energy_units_and_handles_u32_wraparound() {
        // Standard Intel ESU = 14 -> 1 / 16384 J per tick (~61.035 uJ)
        let unit = decode_rapl_energy_unit(14u64 << 8);
        assert!((unit - (1.0 / 16384.0)).abs() < 1e-12);

        // 25.0 W over 1.0 s = 25 * 16384 = 409600 ticks across u32 wraparound
        let prev = u32::MAX - 100_000;
        let curr = prev.wrapping_add(409_600);
        let w = compute_rapl_watts(prev, curr, 1.0, unit).unwrap();
        assert!((w - 25.0).abs() < 0.2);
    }
}
