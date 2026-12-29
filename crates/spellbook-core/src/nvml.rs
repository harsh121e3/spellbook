//! Dynamic runtime loader for NVIDIA `nvml.dll` to read live dGPU temperature, utilization,
//! real milliwatt power draw, core/memory clocks, and optional boost clock caps without
//! requiring the CUDA/NVAPI SDK at compile time.

use std::ffi::c_void;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use windows::core::{s, w};
use windows::Win32::Foundation::{FreeLibrary, HMODULE};
use windows::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryW};

#[repr(C)]
#[derive(Default, Clone, Copy)]
struct NvmlUtilization {
    gpu: u32,
    memory: u32,
}

#[repr(C)]
#[derive(Default, Clone, Copy)]
struct NvmlProcessInfoV2 {
    pid: u32,
    _pad: u32,
    used_gpu_memory: u64,
    gpu_instance_id: u32,
    compute_instance_id: u32,
}

#[repr(C)]
#[derive(Default, Clone, Copy)]
struct NvmlProcessInfoV1 {
    pid: u32,
    _pad: u32,
    used_gpu_memory: u64,
}

type FnInit = unsafe extern "C" fn() -> i32;
type FnShutdown = unsafe extern "C" fn() -> i32;
type FnDeviceGetHandle = unsafe extern "C" fn(u32, *mut *mut c_void) -> i32;
type FnDeviceGetTemp = unsafe extern "C" fn(*mut c_void, u32, *mut u32) -> i32;
type FnDeviceGetUtil = unsafe extern "C" fn(*mut c_void, *mut NvmlUtilization) -> i32;
type FnDeviceGetPowerUsage = unsafe extern "C" fn(*mut c_void, *mut u32) -> i32;
type FnDeviceGetClockInfo = unsafe extern "C" fn(*mut c_void, u32, *mut u32) -> i32;
type FnSetGpuLockedClocks = unsafe extern "C" fn(*mut c_void, u32, u32) -> i32;
type FnResetGpuLockedClocks = unsafe extern "C" fn(*mut c_void) -> i32;
type FnGetProcsV2 = unsafe extern "C" fn(*mut c_void, *mut u32, *mut NvmlProcessInfoV2) -> i32;
type FnGetProcsV1 = unsafe extern "C" fn(*mut c_void, *mut u32, *mut NvmlProcessInfoV1) -> i32;

const NVML_CLOCK_GRAPHICS: u32 = 0;
const NVML_CLOCK_MEM: u32 = 2;
const NVML_ERROR_NO_PERMISSION: i32 = 4;

struct NvmlFns {
    _module: HMODULE,
    _shutdown: Option<FnShutdown>,
    get_handle: FnDeviceGetHandle,
    get_temp: FnDeviceGetTemp,
    get_util: FnDeviceGetUtil,
    get_power_mw: Option<FnDeviceGetPowerUsage>,
    get_clock: Option<FnDeviceGetClockInfo>,
    set_locked_clocks: Option<FnSetGpuLockedClocks>,
    reset_locked_clocks: Option<FnResetGpuLockedClocks>,
    get_graphics_procs_v2: Option<FnGetProcsV2>,
    get_graphics_procs_v1: Option<FnGetProcsV1>,
    get_compute_procs_v2: Option<FnGetProcsV2>,
    get_compute_procs_v1: Option<FnGetProcsV1>,
}

unsafe impl Send for NvmlFns {}

struct NvmlState {
    fns: Option<NvmlFns>,
    last_attempt: Option<Instant>,
    handle_missing_until: Option<Instant>,
    idle_backoff_until: Option<Instant>,
    eco_cooldown_until: Option<Instant>,
    last_sample: Option<(Instant, NvmlSample)>,
}

static NVML: Mutex<NvmlState> = Mutex::new(NvmlState {
    fns: None,
    last_attempt: None,
    handle_missing_until: None,
    idle_backoff_until: None,
    eco_cooldown_until: None,
    last_sample: None,
});

#[derive(Debug, Clone, Copy, Default)]
pub struct NvmlSample {
    pub temp_c: Option<f32>,
    pub utilization_pct: Option<f32>,
    pub power_watts: Option<f32>,
    pub core_clock_mhz: Option<u32>,
    pub mem_clock_mhz: Option<u32>,
}

fn try_load() -> Option<NvmlFns> {
    unsafe {
        let module = LoadLibraryW(w!("nvml.dll"))
            .or_else(|_| LoadLibraryW(w!(r"C:\Windows\System32\nvml.dll")))
            .ok()?;

        let init_ptr = GetProcAddress(module, s!("nvmlInit_v2"))
            .or_else(|| GetProcAddress(module, s!("nvmlInit")))?;
        let shutdown_ptr = GetProcAddress(module, s!("nvmlShutdown"));
        let handle_ptr = GetProcAddress(module, s!("nvmlDeviceGetHandleByIndex_v2"))
            .or_else(|| GetProcAddress(module, s!("nvmlDeviceGetHandleByIndex")))?;
        let temp_ptr = GetProcAddress(module, s!("nvmlDeviceGetTemperature"))?;
        let util_ptr = GetProcAddress(module, s!("nvmlDeviceGetUtilizationRates"))?;
        let power_ptr = GetProcAddress(module, s!("nvmlDeviceGetPowerUsage"));
        let clock_ptr = GetProcAddress(module, s!("nvmlDeviceGetClockInfo"));
        let lock_clk_ptr = GetProcAddress(module, s!("nvmlDeviceSetGpuLockedClocks"));
        let reset_clk_ptr = GetProcAddress(module, s!("nvmlDeviceResetGpuLockedClocks"));
        let gfx_procs_v2 = GetProcAddress(module, s!("nvmlDeviceGetGraphicsRunningProcesses_v3"))
            .or_else(|| GetProcAddress(module, s!("nvmlDeviceGetGraphicsRunningProcesses_v2")));
        let gfx_procs_v1 = GetProcAddress(module, s!("nvmlDeviceGetGraphicsRunningProcesses"));
        let cmp_procs_v2 = GetProcAddress(module, s!("nvmlDeviceGetComputeRunningProcesses_v3"))
            .or_else(|| GetProcAddress(module, s!("nvmlDeviceGetComputeRunningProcesses_v2")));
        let cmp_procs_v1 = GetProcAddress(module, s!("nvmlDeviceGetComputeRunningProcesses"));

        let init: FnInit = std::mem::transmute(init_ptr);
        if init() != 0 {
            return None;
        }

        Some(NvmlFns {
            _module: module,
            _shutdown: shutdown_ptr.map(|p| std::mem::transmute(p)),
            get_handle: std::mem::transmute(handle_ptr),
            get_temp: std::mem::transmute(temp_ptr),
            get_util: std::mem::transmute(util_ptr),
            get_power_mw: power_ptr.map(|p| std::mem::transmute(p)),
            get_clock: clock_ptr.map(|p| std::mem::transmute(p)),
            set_locked_clocks: lock_clk_ptr.map(|p| std::mem::transmute(p)),
            reset_locked_clocks: reset_clk_ptr.map(|p| std::mem::transmute(p)),
            get_graphics_procs_v2: gfx_procs_v2.map(|p| std::mem::transmute(p)),
            get_graphics_procs_v1: gfx_procs_v1.map(|p| std::mem::transmute(p)),
            get_compute_procs_v2: cmp_procs_v2.map(|p| std::mem::transmute(p)),
            get_compute_procs_v1: cmp_procs_v1.map(|p| std::mem::transmute(p)),
        })
    }
}

fn ensure_loaded<'a>(state: &'a mut NvmlState, force: bool) -> Option<&'a NvmlFns> {
    let now = Instant::now();
    // Never touch nvml.dll during an Eco/wake transition, even when `force = true`
    if let Some(until) = state.eco_cooldown_until {
        if now < until {
            return None;
        }
        state.eco_cooldown_until = None;
    }
    if !crate::system_info::query_nvidia_dgpu_pnp_status().1 {
        state.handle_missing_until = Some(now + Duration::from_secs(10));
        return None;
    }
    if !force {
        if let Some(until) = state.handle_missing_until {
            if now < until {
                return None;
            }
        }
    }
    if state.fns.is_none() {
        if !force {
            if let Some(prev) = state.last_attempt {
                if now.duration_since(prev) < Duration::from_secs(20) {
                    return None;
                }
            }
        }
        state.last_attempt = Some(now);
        state.fns = try_load();
    }
    state.fns.as_ref()
}

/// Safely pauses NVML polling before/during a GPU Eco transition.
///
/// If the dGPU is still cleanly `AwakeD0` and `DN_STARTED` (before the ACPI Eco power cut),
/// tears down `nvmlShutdown()` + `FreeLibrary()` so a subsequent Eco -> Wake transition always
/// starts a fresh NVML session instead of dereferencing stale handles (`0xC0000005`).
/// If the GPU is already asleep/disconnected (e.g. sudden AC unplug), skips `nvmlShutdown()`
/// and only enforces a hard cooldown.
pub fn shutdown_for_eco() {
    if let Ok(mut state) = NVML.lock() {
        let now = Instant::now();
        let until = now + Duration::from_secs(30);
        state.eco_cooldown_until = Some(until);
        state.handle_missing_until = Some(until);
        state.idle_backoff_until = Some(until);
        state.last_sample = None;
        let safe_to_unload = state.fns.is_some()
            && crate::system_info::query_nvidia_dgpu_power_state()
                == crate::system_info::DgpuPowerState::AwakeD0
            && crate::system_info::query_nvidia_dgpu_pnp_status().1;
        if safe_to_unload {
            if let Some(fns) = state.fns.take() {
                unsafe {
                    if let Some(shutdown) = fns._shutdown {
                        let _ = shutdown();
                    }
                    let _ = FreeLibrary(fns._module);
                }
            }
        }
    }
}

/// Allows NVML polling to resume smoothly after the dGPU wakes from Eco on AC power.
/// Gives PCIe re-enumeration and `NVDisplay.ContainerLocalSystem` 8 seconds to finish binding
/// before touching `nvml.dll`.
pub fn resume_from_eco() {
    if let Ok(mut state) = NVML.lock() {
        let ready = Instant::now() + Duration::from_secs(8);
        state.eco_cooldown_until = Some(ready);
        state.handle_missing_until = Some(ready);
        state.idle_backoff_until = None;
        state.last_sample = None;
    }
}

/// Clears idle desktop backoff (e.g. when a fullscreen game starts or dGPU wakes into D0).
pub fn clear_idle_backoff() {
    if let Ok(mut state) = NVML.lock() {
        state.idle_backoff_until = None;
    }
}

/// Applies or resets an NVIDIA GPU boost core clock cap (`max_mhz == 0` resets to stock unlimited).
pub fn apply_gpu_clock_cap(max_mhz: u32) -> Result<String, String> {
    let Ok(mut state) = NVML.lock() else {
        return Err("NVML mutex unavailable".to_string());
    };
    let Some(fns) = ensure_loaded(&mut state, true) else {
        return Err("NVIDIA NVML unavailable (dGPU may be in Eco mode)".to_string());
    };
    unsafe {
        let mut dev: *mut c_void = std::ptr::null_mut();
        if (fns.get_handle)(0, &mut dev) != 0 || dev.is_null() {
            return Err("NVIDIA dGPU is currently asleep or unavailable".to_string());
        }
        if max_mhz == 0 {
            let Some(reset) = fns.reset_locked_clocks else {
                return Err("NVML driver does not expose clock reset".to_string());
            };
            let rc = reset(dev);
            if rc == 0 {
                Ok("GPU core clock restored to stock boost".to_string())
            } else if rc == NVML_ERROR_NO_PERMISSION {
                Err("Administrator permission required to change GPU clock caps".to_string())
            } else {
                Err(format!("NVML reset clocks returned error {rc}"))
            }
        } else {
            let clamped = max_mhz.clamp(600, 2800);
            let Some(set_clks) = fns.set_locked_clocks else {
                return Err("NVML driver does not expose locked clock caps".to_string());
            };
            let rc = set_clks(dev, 210, clamped);
            if rc == 0 {
                Ok(format!("GPU core clock capped at {clamped} MHz"))
            } else if rc == NVML_ERROR_NO_PERMISSION {
                Err("Administrator permission required to cap GPU clocks".to_string())
            } else {
                Err(format!("NVML set clock cap returned error {rc}"))
            }
        }
    }
}

/// Polls NVIDIA GPU 0 temperature, utilization, real milliwatt power draw, and core/mem clocks.
/// Returns `(sample, skipped_by_guard)`. When `skipped_by_guard` is `true` (idle desktop backoff,
/// Eco cooldown, or 2-second active-gaming cache), callers must NOT fall back to ACPI `TEMP_GPU`
/// so Spellbook never resets NVIDIA Optimus's D3cold sleep timer or causes 1-second gaming hitches.
pub fn sample_nvidia_gpu_guarded_ex(allow_frequent: bool) -> (NvmlSample, bool) {
    let Ok(mut state) = NVML.lock() else {
        return (NvmlSample::default(), true);
    };
    let now = Instant::now();
    if let Some(until) = state.eco_cooldown_until {
        if now < until {
            return (NvmlSample::default(), true);
        }
    }
    if allow_frequent {
        // Even in Ultimate mode or fullscreen gaming with HUD open, cap NVML IOCTLs to 0.5 Hz (2s)
        // because 1 Hz `nvmlDeviceGetPowerUsage` calls cause periodic frametime hitches on RTX 40xx.
        if let Some((ts, cached)) = state.last_sample {
            if now.duration_since(ts) < Duration::from_secs(2) {
                return (cached, true);
            }
        }
    } else if let Some(until) = state.idle_backoff_until {
        if now < until {
            return (NvmlSample::default(), true);
        }
    }
    let Some(fns) = ensure_loaded(&mut state, false) else {
        return (NvmlSample::default(), false);
    };

    unsafe {
        let mut dev: *mut c_void = std::ptr::null_mut();
        if (fns.get_handle)(0, &mut dev) != 0 || dev.is_null() {
            state.handle_missing_until = Some(now + Duration::from_secs(15));
            return (NvmlSample::default(), true);
        }

        let mut temp: u32 = 0;
        let temp_c = if (fns.get_temp)(dev, 0, &mut temp) == 0 && (1..=125).contains(&temp) {
            Some(temp as f32)
        } else {
            None
        };

        let mut util = NvmlUtilization::default();
        let utilization_pct = if (fns.get_util)(dev, &mut util) == 0 && util.gpu <= 100 {
            Some(util.gpu as f32)
        } else {
            None
        };

        let power_watts = fns.get_power_mw.and_then(|f| {
            let mut mw: u32 = 0;
            if f(dev, &mut mw) == 0 && mw <= 400_000 {
                Some((mw as f32 / 100.0).round() / 10.0)
            } else {
                None
            }
        });

        let core_clock_mhz = fns.get_clock.and_then(|f| {
            let mut mhz: u32 = 0;
            if f(dev, NVML_CLOCK_GRAPHICS, &mut mhz) == 0 && mhz > 0 && mhz <= 4500 {
                Some(mhz)
            } else {
                None
            }
        });

        let mem_clock_mhz = fns.get_clock.and_then(|f| {
            let mut mhz: u32 = 0;
            if f(dev, NVML_CLOCK_MEM, &mut mhz) == 0 && mhz > 0 && mhz <= 15000 {
                Some(mhz)
            } else {
                None
            }
        });

        if !allow_frequent {
            let looks_idle = utilization_pct.unwrap_or(0.0) <= 2.0
                && power_watts.unwrap_or(0.0) <= 15.0;
            // Give NVIDIA Optimus >=20s of zero NVML polling when idle so it cleanly enters D3cold
            state.idle_backoff_until = Some(
                now + if looks_idle {
                    Duration::from_secs(20)
                } else {
                    Duration::from_secs(3)
                },
            );
        }

        let sample = NvmlSample {
            temp_c,
            utilization_pct,
            power_watts,
            core_clock_mhz,
            mem_clock_mhz,
        };
        state.last_sample = Some((now, sample));
        (sample, false)
    }
}

pub fn sample_nvidia_gpu_guarded(allow_frequent: bool) -> NvmlSample {
    sample_nvidia_gpu_guarded_ex(allow_frequent).0
}

pub fn sample_nvidia_gpu() -> NvmlSample {
    sample_nvidia_gpu_guarded(true)
}

/// Lists active Windows PIDs and VRAM usage (MB) currently holding NVIDIA GPU 0 awake.
/// Zero-wake guarded: if Windows PnP reports the dGPU is already asleep (`D3`) or absent (`Eco`),
/// returns empty immediately without touching `nvml.dll` so inspecting the Display tab never wakes it.
pub fn list_nvidia_gpu_processes() -> Vec<(u32, u32)> {
    match crate::system_info::query_nvidia_dgpu_power_state() {
        crate::system_info::DgpuPowerState::Absent
        | crate::system_info::DgpuPowerState::SleepingD3 => return Vec::new(),
        _ => {}
    }
    let Ok(mut state) = NVML.lock() else {
        return Vec::new();
    };
    let Some(fns) = ensure_loaded(&mut state, true) else {
        return Vec::new();
    };

    let mut by_pid = std::collections::BTreeMap::<u32, u32>::new();
    fn record_proc(by_pid: &mut std::collections::BTreeMap<u32, u32>, pid: u32, bytes: u64) {
        if pid == 0 {
            return;
        }
        let mb = if bytes == u64::MAX || bytes > 128 * 1024 * 1024 * 1024 {
            0
        } else {
            (bytes / (1024 * 1024)) as u32
        };
        let entry = by_pid.entry(pid).or_insert(0);
        if mb > *entry {
            *entry = mb;
        }
    }

    unsafe {
        let mut dev: *mut c_void = std::ptr::null_mut();
        if (fns.get_handle)(0, &mut dev) != 0 || dev.is_null() {
            return Vec::new();
        }

        let query_v2 = |f: FnGetProcsV2, map: &mut std::collections::BTreeMap<u32, u32>| {
            let mut buf = vec![NvmlProcessInfoV2::default(); 64];
            let mut count: u32 = buf.len() as u32;
            let rc = f(dev, &mut count, buf.as_mut_ptr());
            if rc == 0 || rc == 7 {
                let n = (count as usize).min(buf.len());
                for item in &buf[..n] {
                    record_proc(map, item.pid, item.used_gpu_memory);
                }
            }
        };
        let query_v1 = |f: FnGetProcsV1, map: &mut std::collections::BTreeMap<u32, u32>| {
            let mut buf = vec![NvmlProcessInfoV1::default(); 64];
            let mut count: u32 = buf.len() as u32;
            let rc = f(dev, &mut count, buf.as_mut_ptr());
            if rc == 0 || rc == 7 {
                let n = (count as usize).min(buf.len());
                for item in &buf[..n] {
                    record_proc(map, item.pid, item.used_gpu_memory);
                }
            }
        };

        if let Some(f) = fns.get_graphics_procs_v2 {
            query_v2(f, &mut by_pid);
        } else if let Some(f) = fns.get_graphics_procs_v1 {
            query_v1(f, &mut by_pid);
        }

        if let Some(f) = fns.get_compute_procs_v2 {
            query_v2(f, &mut by_pid);
        } else if let Some(f) = fns.get_compute_procs_v1 {
            query_v1(f, &mut by_pid);
        }
    }

    by_pid.into_iter().collect()
}
