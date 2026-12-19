//! AMD Ryzen SMU control via embedded PawnIO `RyzenSMU.bin` module:
//! Curve Optimizer all-core undervolt (`-30..=0`), thermal limit, and live APU package wattage.

use std::sync::Mutex;
use std::time::{Duration, Instant};

use crate::pawn::{PawnIo, RYZEN_SMU_MODULE};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum CpuFamily {
    Unknown,
    Zen1Desktop,
    Raven,
    Renoir,
    Matisse,
    Mobile,
    Raphael,
    StrixPoint,
    StrixHalo,
    ShimadaPeak,
}

fn map_family(code_name: u32) -> CpuFamily {
    match code_name {
        0 | 4 | 5 | 8 | 9 => CpuFamily::Zen1Desktop,
        2 | 6 | 7 | 15 => CpuFamily::Raven,
        1 | 13 | 22 => CpuFamily::Renoir,
        3 | 11 => CpuFamily::Matisse,
        10 | 12 | 19 | 23 | 24 | 25 | 30 => CpuFamily::Mobile,
        16 | 17 | 28 => CpuFamily::Raphael,
        31 | 33 | 34 => CpuFamily::StrixPoint,
        32 => CpuFamily::StrixHalo,
        38 => CpuFamily::ShimadaPeak,
        _ => CpuFamily::Unknown,
    }
}

fn mp1_addrs(fam: CpuFamily) -> Option<(u32, u32, u32)> {
    match fam {
        CpuFamily::Zen1Desktop => Some((0x03B1_0528, 0x03B1_0564, 0x03B1_0598)),
        CpuFamily::Raven | CpuFamily::Renoir => Some((0x03B1_0528, 0x03B1_0564, 0x03B1_0998)),
        CpuFamily::Mobile => Some((0x03B1_0528, 0x03B1_0578, 0x03B1_0998)),
        CpuFamily::StrixPoint | CpuFamily::StrixHalo => {
            Some((0x03B1_0928, 0x03B1_0978, 0x03B1_0998))
        }
        CpuFamily::Matisse | CpuFamily::Raphael => Some((0x03B1_0530, 0x03B1_057C, 0x03B1_09C4)),
        _ => None,
    }
}

fn psmu_addrs(fam: CpuFamily) -> Option<(u32, u32, u32)> {
    match fam {
        CpuFamily::Zen1Desktop => Some((0x03B1_051C, 0x03B1_0568, 0x03B1_0590)),
        CpuFamily::Matisse | CpuFamily::Raphael => Some((0x03B1_0524, 0x03B1_0570, 0x03B1_0A40)),
        CpuFamily::Raven
        | CpuFamily::Renoir
        | CpuFamily::Mobile
        | CpuFamily::StrixPoint
        | CpuFamily::StrixHalo => Some((0x03B1_0A20, 0x03B1_0A80, 0x03B1_0A88)),
        CpuFamily::ShimadaPeak => Some((0x03B1_0924, 0x03B1_0970, 0x03B1_0A40)),
        _ => None,
    }
}

/// Encodes signed Curve Optimizer steps (`-30..=0`) matching `RyzenSmu.cs` `EncodeCurve`.
pub fn encode_curve_steps(steps: i16) -> u32 {
    let clamped = steps.clamp(-30, 0);
    if clamped == 0 {
        0
    } else {
        0x0010_0000u32.wrapping_sub((-clamped) as u32)
    }
}

struct RyzenSession {
    io: PawnIo,
    code_name: u32,
    family: CpuFamily,
    pm_resolved: bool,
    pm_disabled: bool,
}

impl RyzenSession {
    fn open() -> Result<Self, String> {
        let mut io = PawnIo::open().map_err(|st| format!("PawnIO driver {st:?}"))?;
        io.load_module(RYZEN_SMU_MODULE)?;
        let code_name = io
            .execute("ioctl_get_code_name", &[], 1)
            .ok()
            .and_then(|v| v.first().copied())
            .unwrap_or(0xFFFF_FFFF) as u32;
        let family = map_family(code_name);
        crate::append_log(&format!(
            "RyzenSMU initialized: code_name={code_name}, family={family:?}"
        ));
        Ok(Self {
            io,
            code_name,
            family,
            pm_resolved: false,
            pm_disabled: false,
        })
    }

    fn read_reg(&self, addr: u32) -> Option<u32> {
        self.io
            .execute("ioctl_read_smu_register", &[addr as u64], 1)
            .ok()
            .and_then(|v| v.first().map(|&x| x as u32))
    }

    fn write_reg(&self, addr: u32, value: u32) -> bool {
        self.io
            .execute("ioctl_write_smu_register", &[addr as u64, value as u64], 0)
            .is_ok()
    }

    fn wait_idle(&self, rsp_addr: u32) -> bool {
        let start = Instant::now();
        let mut spins = 0u32;
        while start.elapsed() < Duration::from_millis(200) {
            match self.read_reg(rsp_addr) {
                Some(v) if v != 0 => return true,
                None => return false,
                _ => {
                    spins += 1;
                    if spins > 256 {
                        std::thread::sleep(Duration::from_millis(1));
                    } else if spins > 32 {
                        std::thread::yield_now();
                    }
                }
            }
        }
        false
    }

    fn send_mailbox(&self, cmd_addr: u32, rsp_addr: u32, arg_addr: u32, cmd: u32, arg0: u32) -> Result<(), String> {
        if !self.wait_idle(rsp_addr) {
            return Err("SMU mailbox busy".to_string());
        }
        if !self.write_reg(rsp_addr, 0) {
            return Err("SMU response clear failed".to_string());
        }
        for i in 0..6u32 {
            let val = if i == 0 { arg0 } else { 0 };
            if !self.write_reg(arg_addr + i * 4, val) {
                return Err("SMU arg write failed".to_string());
            }
        }
        if !self.write_reg(cmd_addr, cmd) {
            return Err("SMU command write failed".to_string());
        }
        let start = Instant::now();
        let mut spins = 0u32;
        let mut status = 0u32;
        while start.elapsed() < Duration::from_millis(200) {
            match self.read_reg(rsp_addr) {
                Some(s) if s != 0 => {
                    status = s;
                    break;
                }
                None => return Err("SMU status read failed".to_string()),
                _ => {
                    spins += 1;
                    if spins > 256 {
                        std::thread::sleep(Duration::from_millis(1));
                    } else if spins > 32 {
                        std::thread::yield_now();
                    }
                }
            }
        }
        if status == 0x01 {
            Ok(())
        } else {
            Err(format!("SMU rejected command 0x{cmd:02X} (status=0x{status:02X})"))
        }
    }

    fn send_mp1(&self, cmd: u32, arg: u32) -> Result<(), String> {
        let (c, r, a) = mp1_addrs(self.family).ok_or("Unsupported AMD CPU family for MP1")?;
        self.send_mailbox(c, r, a, cmd, arg)
    }

    fn send_psmu(&self, cmd: u32, arg: u32) -> Result<(), String> {
        let (c, r, a) = psmu_addrs(self.family).ok_or("Unsupported AMD CPU family for PSMU")?;
        self.send_mailbox(c, r, a, cmd, arg)
    }

    fn set_co_all(&self, steps: i16) -> Result<(), String> {
        if self.code_name == 0xFFFF_FFFF {
            return Err("Unknown AMD CPU codename".to_string());
        }
        let encoded = encode_curve_steps(steps);
        match self.family {
            CpuFamily::Renoir => self.send_mp1(0x55, encoded),
            CpuFamily::Mobile | CpuFamily::StrixPoint => self.send_mp1(0x4C, encoded),
            CpuFamily::StrixHalo => self
                .send_mp1(0x4C, encoded)
                .or_else(|_| self.send_psmu(0x5D, encoded)),
            CpuFamily::Raphael => self.send_psmu(0x07, encoded),
            _ => Err(format!(
                "Curve Optimizer undervolt is not supported on CPU family {:?}",
                self.family
            )),
        }
    }

    fn sample_package_watts(&mut self) -> Option<f32> {
        if self.pm_disabled || self.code_name == 0xFFFF_FFFF {
            return None;
        }
        if !self.pm_resolved {
            if self.io.execute("ioctl_resolve_pm_table", &[], 2).is_err() {
                self.pm_disabled = true;
                return None;
            }
            self.pm_resolved = true;
        }
        if self.io.execute("ioctl_update_pm_table", &[], 0).is_err() {
            return None;
        }
        let words = self.io.execute("ioctl_read_pm_table", &[], 16).ok()?;
        let mut floats = Vec::with_capacity(words.len() * 2);
        for w in words {
            floats.push(f32::from_bits((w & 0xFFFF_FFFF) as u32));
            floats.push(f32::from_bits((w >> 32) as u32));
        }
        // In Ryzen mobile/desktop PM tables:
        // [0]=stapm_limit, [1]=stapm_value (W), [2]=fast_limit, [3]=fast_value (instantaneous APU W)
        let fast_w = floats.get(3).copied().unwrap_or(0.0);
        let stapm_w = floats.get(1).copied().unwrap_or(0.0);
        let pick = if fast_w.is_finite() && (0.5..=220.0).contains(&fast_w) {
            fast_w
        } else if stapm_w.is_finite() && (0.5..=220.0).contains(&stapm_w) {
            stapm_w
        } else {
            return None;
        };
        Some((pick * 10.0).round() / 10.0)
    }
}

struct GlobalRyzen {
    session: Option<RyzenSession>,
    last_attempt: Option<Instant>,
    last_watts: Option<(f32, Instant)>,
}

static RYZEN: Mutex<GlobalRyzen> = Mutex::new(GlobalRyzen {
    session: None,
    last_attempt: None,
    last_watts: None,
});

fn with_session<T>(force: bool, f: impl FnOnce(&mut RyzenSession) -> Result<T, String>) -> Result<T, String> {
    let mut guard = RYZEN.lock().map_err(|_| "RyzenSMU mutex poisoned".to_string())?;
    if guard.session.is_none() {
        if !force {
            if let Some(prev) = guard.last_attempt {
                if prev.elapsed() < Duration::from_secs(30) {
                    return Err("RyzenSMU backoff active".to_string());
                }
            }
        }
        guard.last_attempt = Some(Instant::now());
        guard.session = Some(RyzenSession::open()?);
    }
    let sess = guard.session.as_mut().unwrap();
    f(sess)
}

/// Applies AMD Ryzen Curve Optimizer all-core undervolt (`-30..=0`).
pub fn apply_ryzen_undervolt(steps: i16) -> Result<String, String> {
    let clamped = steps.clamp(-30, 0);
    with_session(true, |sess| sess.set_co_all(clamped))?;
    crate::append_log(&format!("RyzenSMU Curve Optimizer all-core set to {clamped}"));
    if clamped == 0 {
        Ok("Ryzen Curve Optimizer reset to stock (0)".to_string())
    } else {
        Ok(format!("Ryzen Curve Optimizer undervolt set to {clamped}"))
    }
}

/// Clears the PawnIO retry backoff after a fresh in-app PawnIO driver installation.
pub fn reset_backoff() {
    if let Ok(mut guard) = RYZEN.lock() {
        guard.last_attempt = None;
        guard.last_watts = None;
    }
}

/// Samples live AMD APU package power in watts from the Ryzen SMU PM table (throttled to <= 1 Hz).
pub fn sample_ryzen_package_watts() -> Option<f32> {
    if let Ok(guard) = RYZEN.lock() {
        if let Some((w, ts)) = guard.last_watts {
            if ts.elapsed() < Duration::from_millis(900) {
                return Some(w);
            }
        }
    }
    let val = with_session(false, |sess| {
        sess.sample_package_watts()
            .ok_or_else(|| "PM table unreadable".to_string())
    })
    .ok()?;
    if let Ok(mut guard) = RYZEN.lock() {
        guard.last_watts = Some((val, Instant::now()));
    }
    Some(val)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn curve_optimizer_encoding_matches_ryzen_smu() {
        assert_eq!(encode_curve_steps(0), 0);
        assert_eq!(encode_curve_steps(-15), 0x0010_0000 - 15);
        assert_eq!(encode_curve_steps(-50), 0x0010_0000 - 30);
    }
}
