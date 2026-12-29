//! Live Windows FPS monitor with dual engines:
//! 1. **Kernel ETW (`Microsoft-Windows-DxgKrnl` `Present_Info`, Event ID 184)** — exact per-process
//!    DX9/10/11/12, Vulkan, OpenGL & Direct Flip frame rate (ported from `Arsenal-1.2.5\EtwFpsMonitor.cs`,
//!    active whenever Spellbook has ETW trace privileges / Administrator).
//! 2. **DWM Live Compositor fallback (`DwmGetCompositionTimingInfo`)** — zero-privilege live presented
//!    frame rate fallback when ETW cannot start (never fakes panel refresh rate).

use std::ffi::c_void;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicUsize, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use windows::Win32::Foundation::HWND;
use windows::Win32::Graphics::Dwm::{DwmGetCompositionTimingInfo, DWM_TIMING_INFO};

use crate::append_log;

const ERROR_SUCCESS: u32 = 0;
const ERROR_ALREADY_EXISTS: u32 = 183;
const EVENT_CONTROL_CODE_ENABLE_PROVIDER: u32 = 1;
const EVENT_TRACE_CONTROL_FLUSH: u32 = 3;
const TRACE_LEVEL_INFORMATION: u8 = 4;
const EVENT_TRACE_REAL_TIME_MODE: u32 = 0x0000_0100;
const PROCESS_TRACE_MODE_REAL_TIME: u32 = 0x0000_0100;
const PROCESS_TRACE_MODE_EVENT_RECORD: u32 = 0x1000_0000;
const PROCESS_TRACE_MODE_RAW_TIMESTAMP: u32 = 0x0000_1000;
const WNODE_FLAG_TRACED_GUID: u32 = 0x0002_0000;
const EVENT_FILTER_TYPE_EVENT_ID: u32 = 0x8000_0200;
const ENABLE_TRACE_PARAMETERS_VERSION_2: u32 = 2;

const EVENT_DXGKRNL_PRESENT_INFO: u16 = 184;
const DXGKRNL_KEYWORD_PRESENT: u64 = 0x0000_0000_0800_0000;

#[repr(C)]
#[derive(Clone, Copy, PartialEq, Eq)]
struct Guid {
    data1: u32,
    data2: u16,
    data3: u16,
    data4: [u8; 8],
}

// Microsoft-Windows-DxgKrnl {802EC45A-1E99-4B83-9920-87C98277BA9D}
const DXGKRNL_PROVIDER_ID: Guid = Guid {
    data1: 0x802E_C45A,
    data2: 0x1E99,
    data3: 0x4B83,
    data4: [0x99, 0x20, 0x87, 0xC9, 0x82, 0x77, 0xBA, 0x9D],
};

#[repr(C)]
struct WnodeHeader {
    buffer_size: u32,
    provider_id: u32,
    historical_context: u64,
    time_stamp: i64,
    guid: Guid,
    client_context: u32,
    flags: u32,
}

#[repr(C)]
struct EventTraceProperties {
    wnode: WnodeHeader,
    buffer_size: u32,
    minimum_buffers: u32,
    maximum_buffers: u32,
    maximum_file_size: u32,
    log_file_mode: u32,
    flush_timer: u32,
    enable_flags: u32,
    age_limit: i32,
    number_of_buffers: u32,
    free_buffers: u32,
    events_lost: u32,
    buffers_written: u32,
    log_buffers_lost: u32,
    real_time_buffers_lost: u32,
    logger_thread_id: *mut c_void,
    log_file_name_offset: u32,
    logger_name_offset: u32,
    logger_name: [u16; 128],
    log_file_name: [u16; 128],
}

#[repr(C)]
struct EventHeader {
    size: u16,
    header_type: u16,
    flags: u16,
    event_property: u16,
    thread_id: u32,
    process_id: u32,
    time_stamp: i64,
    provider_id: Guid,
    id: u16,
    version: u8,
    channel: u8,
    level: u8,
    opcode: u8,
    task: u16,
    keyword: u64,
    kernel_time: u32,
    user_time: u32,
    activity_id: Guid,
}

#[repr(C)]
struct EventRecord {
    event_header: EventHeader,
}

#[repr(C)]
struct EventFilterDescriptor {
    ptr: u64,
    size: u32,
    r#type: u32,
}

#[repr(C)]
struct EnableTraceParameters {
    version: u32,
    enable_property: u32,
    control_flags: u32,
    source_id: Guid,
    enable_filter_desc: *mut EventFilterDescriptor,
    filter_desc_count: u32,
}

#[repr(C)]
struct EventFilterEventId {
    filter_in: u8,
    reserved: u8,
    count: u16,
    events: [u16; 1],
}

// Explicit x64 layout for EVENT_TRACE_LOGFILEW (matches Arsenal EtwFpsMonitor.cs)
#[repr(C)]
struct EventTraceLogfileW {
    raw: [u8; 448],
}

impl EventTraceLogfileW {
    fn new(logger_name: *const u16, callback: unsafe extern "system" fn(*mut EventRecord)) -> Self {
        let mut s = Self { raw: [0u8; 448] };
        unsafe {
            let base = s.raw.as_mut_ptr();
            // Offset 8: LoggerName (LPWSTR)
            std::ptr::write_unaligned(base.add(8) as *mut usize, logger_name as usize);
            // Offset 28: ProcessTraceMode (u32)
            std::ptr::write_unaligned(
                base.add(28) as *mut u32,
                PROCESS_TRACE_MODE_REAL_TIME
                    | PROCESS_TRACE_MODE_EVENT_RECORD
                    | PROCESS_TRACE_MODE_RAW_TIMESTAMP,
            );
            // Offset 424: EventRecordCallback (fn ptr)
            std::ptr::write_unaligned(base.add(424) as *mut usize, callback as usize);
        }
        s
    }
}

#[link(name = "advapi32")]
unsafe extern "system" {
    fn StartTraceW(
        trace_handle: *mut u64,
        instance_name: *const u16,
        properties: *mut EventTraceProperties,
    ) -> u32;
    fn StopTraceW(
        trace_handle: u64,
        instance_name: *const u16,
        properties: *mut EventTraceProperties,
    ) -> u32;
    fn ControlTraceW(
        trace_handle: u64,
        instance_name: *const u16,
        properties: *mut EventTraceProperties,
        control_code: u32,
    ) -> u32;
    fn EnableTraceEx2(
        trace_handle: u64,
        provider_id: *const Guid,
        control_code: u32,
        level: u8,
        match_any_keyword: u64,
        match_all_keyword: u64,
        timeout: u32,
        enable_parameters: *const EnableTraceParameters,
    ) -> u32;
    fn OpenTraceW(logfile: *mut EventTraceLogfileW) -> u64;
    fn ProcessTrace(
        handle_array: *const u64,
        handle_count: u32,
        start_time: *const c_void,
        end_time: *const c_void,
    ) -> u32;
    fn CloseTrace(trace_handle: u64) -> u32;
}

#[link(name = "kernel32")]
unsafe extern "system" {
    fn QueryPerformanceCounter(lp_performance_count: *mut i64) -> i32;
    fn QueryPerformanceFrequency(lp_frequency: *mut i64) -> i32;
}

fn qpc_now() -> i64 {
    let mut v = 0i64;
    unsafe {
        let _ = QueryPerformanceCounter(&mut v);
    }
    v
}

fn qpc_freq() -> i64 {
    let mut v = 1i64;
    unsafe {
        let _ = QueryPerformanceFrequency(&mut v);
    }
    v.max(1)
}

const SESSION_NAME_UTF16: &[u16] = &[
    b'S' as u16, b'p' as u16, b'e' as u16, b'l' as u16, b'l' as u16, b'b' as u16, b'o' as u16,
    b'o' as u16, b'k' as u16, b'F' as u16, b'p' as u16, b's' as u16, b'S' as u16, b'e' as u16,
    b's' as u16, b's' as u16, b'i' as u16, b'o' as u16, b'n' as u16, 0,
];

const ROLLING_WINDOW: usize = 360;

struct RingState {
    timestamps: [i64; ROLLING_WINDOW],
    head: usize,
    filled: usize,
}

static ETW_STARTED: AtomicBool = AtomicBool::new(false);
static ETW_ACTIVE: AtomicBool = AtomicBool::new(false);
static FPS_NEEDED: AtomicBool = AtomicBool::new(false);
static TARGET_PID: AtomicU32 = AtomicU32::new(0);
static LAST_ANY_PID: AtomicU32 = AtomicU32::new(0);
static SESSION_HANDLE_ATOMIC: AtomicUsize = AtomicUsize::new(0);

static ETW_RING: Mutex<RingState> = Mutex::new(RingState {
    timestamps: [0; ROLLING_WINDOW],
    head: 0,
    filled: 0,
});

struct DwmSampleState {
    last_dx_present: u32,
    last_frame: u64,
    last_time: Option<Instant>,
    smoothed_fps: f32,
}

static DWM_STATE: Mutex<DwmSampleState> = Mutex::new(DwmSampleState {
    last_dx_present: 0,
    last_frame: 0,
    last_time: None,
    smoothed_fps: 0.0,
});

fn build_properties() -> EventTraceProperties {
    let mut props: EventTraceProperties = unsafe { std::mem::zeroed() };
    props.wnode.buffer_size = std::mem::size_of::<EventTraceProperties>() as u32;
    props.wnode.flags = WNODE_FLAG_TRACED_GUID;
    props.wnode.client_context = 1; // QPC timestamps
    props.log_file_mode = EVENT_TRACE_REAL_TIME_MODE;
    props.logger_name_offset = std::mem::offset_of!(EventTraceProperties, logger_name) as u32;
    props.buffer_size = 8;
    props.minimum_buffers = 8;
    props.maximum_buffers = 16;
    props
}

unsafe extern "system" fn etw_record_callback(record: *mut EventRecord) {
    if record.is_null() || !FPS_NEEDED.load(Ordering::Relaxed) {
        return;
    }
    let hdr = unsafe { &(*record).event_header };
    if hdr.provider_id != DXGKRNL_PROVIDER_ID || hdr.id != EVENT_DXGKRNL_PRESENT_INFO {
        return;
    }

    let target = TARGET_PID.load(Ordering::Relaxed);
    let pid = hdr.process_id;
    if pid == 0 {
        return;
    }
    if target != 0 && pid != target {
        return;
    }
    if target == 0 {
        // When desktop/shell is focused, ignore self and track most recent active presenter
        let self_pid = std::process::id();
        if pid == self_pid {
            return;
        }
        let prev = LAST_ANY_PID.swap(pid, Ordering::Relaxed);
        if prev != pid {
            if let Ok(mut ring) = ETW_RING.try_lock() {
                ring.head = 0;
                ring.filled = 0;
            }
        }
    }

    if let Ok(mut ring) = ETW_RING.try_lock() {
        let idx = ring.head;
        ring.timestamps[idx] = hdr.time_stamp;
        ring.head = (idx + 1) % ROLLING_WINDOW;
        if ring.filled < ROLLING_WINDOW {
            ring.filled += 1;
        }
    }
}

/// Starts the kernel ETW `DxgKrnl` FPS session in the background (once).
/// Falls back cleanly to live DWM compositor FPS if running without ETW/Admin rights.
pub fn ensure_started() {
    if ETW_STARTED.swap(true, Ordering::SeqCst) {
        return;
    }

    let _ = std::thread::Builder::new()
        .name("spellbook-etw-fps".into())
        .spawn(|| {
            if let Err(err) = run_etw_session() {
                append_log(&format!(
                    "FPS monitor: ETW DxgKrnl unavailable ({err}); using live DWM compositor FPS fallback"
                ));
            }
        });
}

fn run_etw_session() -> Result<(), String> {
    unsafe {
        let mut stop_props = build_properties();
        let _ = StopTraceW(0, SESSION_NAME_UTF16.as_ptr(), &mut stop_props);

        let mut props = build_properties();
        let mut session_handle: u64 = 0;
        let mut hr = StartTraceW(
            &mut session_handle,
            SESSION_NAME_UTF16.as_ptr(),
            &mut props,
        );
        if hr == ERROR_ALREADY_EXISTS {
            let _ = StopTraceW(0, SESSION_NAME_UTF16.as_ptr(), &mut stop_props);
            hr = StartTraceW(
                &mut session_handle,
                SESSION_NAME_UTF16.as_ptr(),
                &mut props,
            );
        }
        if hr != ERROR_SUCCESS {
            return Err(format!("StartTraceW error {hr} (0x{hr:X})"));
        }

        let mut event_filter = EventFilterEventId {
            filter_in: 1,
            reserved: 0,
            count: 1,
            events: [EVENT_DXGKRNL_PRESENT_INFO],
        };
        let mut desc = EventFilterDescriptor {
            ptr: (&mut event_filter as *mut EventFilterEventId) as u64,
            size: std::mem::size_of::<EventFilterEventId>() as u32,
            r#type: EVENT_FILTER_TYPE_EVENT_ID,
        };
        let params = EnableTraceParameters {
            version: ENABLE_TRACE_PARAMETERS_VERSION_2,
            enable_property: 0,
            control_flags: 0,
            source_id: Guid {
                data1: 0,
                data2: 0,
                data3: 0,
                data4: [0; 8],
            },
            enable_filter_desc: &mut desc,
            filter_desc_count: 1,
        };

        let enable_hr = EnableTraceEx2(
            session_handle,
            &DXGKRNL_PROVIDER_ID,
            EVENT_CONTROL_CODE_ENABLE_PROVIDER,
            TRACE_LEVEL_INFORMATION,
            DXGKRNL_KEYWORD_PRESENT,
            0,
            0,
            &params,
        );
        if enable_hr != ERROR_SUCCESS {
            let _ = EnableTraceEx2(
                session_handle,
                &DXGKRNL_PROVIDER_ID,
                EVENT_CONTROL_CODE_ENABLE_PROVIDER,
                TRACE_LEVEL_INFORMATION,
                DXGKRNL_KEYWORD_PRESENT,
                0,
                0,
                std::ptr::null(),
            );
        }

        let mut logfile = EventTraceLogfileW::new(SESSION_NAME_UTF16.as_ptr(), etw_record_callback);
        let trace_handle = OpenTraceW(&mut logfile);
        if trace_handle == u64::MAX {
            let mut p = build_properties();
            let _ = StopTraceW(session_handle, SESSION_NAME_UTF16.as_ptr(), &mut p);
            return Err("OpenTraceW returned INVALID_PROCESSTRACE_HANDLE".to_string());
        }

        SESSION_HANDLE_ATOMIC.store(session_handle as usize, Ordering::SeqCst);
        ETW_ACTIVE.store(true, Ordering::SeqCst);
        append_log("FPS monitor: Kernel ETW DxgKrnl Present_Info session active");

        // Flush ETW buffers every 250 ms ONLY while the main window or HUD needs live FPS.
        // When hidden in tray with HUD off, skip ControlTraceW flushes completely for zero game stutter.
        std::thread::spawn(move || loop {
            let needed = FPS_NEEDED.load(Ordering::Relaxed);
            std::thread::sleep(Duration::from_millis(if needed { 250 } else { 1500 }));
            let h = SESSION_HANDLE_ATOMIC.load(Ordering::Relaxed) as u64;
            if h == 0 {
                break;
            }
            if !FPS_NEEDED.load(Ordering::Relaxed) {
                continue;
            }
            let mut flush_props = build_properties();
            let _ = ControlTraceW(h, std::ptr::null(), &mut flush_props, EVENT_TRACE_CONTROL_FLUSH);
        });

        let handles = [trace_handle];
        let _ = ProcessTrace(handles.as_ptr(), 1, std::ptr::null(), std::ptr::null());

        ETW_ACTIVE.store(false, Ordering::SeqCst);
        SESSION_HANDLE_ATOMIC.store(0, Ordering::SeqCst);
        let _ = CloseTrace(trace_handle);
        let mut p = build_properties();
        let _ = StopTraceW(session_handle, SESSION_NAME_UTF16.as_ptr(), &mut p);
        Ok(())
    }
}

/// Enables or pauses live ETW FPS tracking so hidden tray mode incurs zero kernel flush overhead.
pub fn set_fps_needed(needed: bool) {
    FPS_NEEDED.store(needed, Ordering::Relaxed);
}

/// Updates the foreground target process ID tracked by the kernel ETW FPS counter.
pub fn set_target_pid(pid: u32) {
    let prev = TARGET_PID.swap(pid, Ordering::Relaxed);
    if prev != pid {
        if let Ok(mut ring) = ETW_RING.lock() {
            ring.head = 0;
            ring.filled = 0;
        }
    }
}

pub fn is_etw_active() -> bool {
    ETW_ACTIVE.load(Ordering::Relaxed)
}

fn sample_etw_fps() -> Option<u32> {
    if !ETW_ACTIVE.load(Ordering::Relaxed) {
        return None;
    }
    let ring = ETW_RING.lock().ok()?;
    if ring.filled < 2 {
        return Some(0);
    }

    let freq = qpc_freq();
    let newest = ring.timestamps[(ring.head + ROLLING_WINDOW - 1) % ROLLING_WINDOW];
    let now = qpc_now();
    // No present in > 2.5 seconds => app is static/idle (0 FPS)
    if now.saturating_sub(newest) > (freq * 5) / 2 {
        return Some(0);
    }

    let cutoff = newest.saturating_sub(freq);
    let mut count = 1usize;
    let mut oldest = newest;
    for i in 2..=ring.filled {
        let t = ring.timestamps[(ring.head + ROLLING_WINDOW - i) % ROLLING_WINDOW];
        if t < cutoff {
            break;
        }
        oldest = t;
        count += 1;
    }

    let elapsed = (newest - oldest) as f64 / (freq as f64);
    if elapsed <= 0.0001 {
        return Some(0);
    }
    let fps = ((count - 1) as f64 / elapsed).round().clamp(0.0, 999.0) as u32;
    Some(fps)
}

fn sample_dwm_fps() -> Option<u32> {
    let mut info = DWM_TIMING_INFO {
        cbSize: std::mem::size_of::<DWM_TIMING_INFO>() as u32,
        ..Default::default()
    };
    let ok = unsafe { DwmGetCompositionTimingInfo(HWND::default(), &mut info).is_ok() };
    if !ok {
        return None;
    }

    let now = Instant::now();
    let Ok(mut state) = DWM_STATE.lock() else {
        return None;
    };

    if let Some(prev_time) = state.last_time {
        let dt = now.duration_since(prev_time).as_secs_f32();
        if dt >= 0.25 {
            let d_present = info.cDXPresent.wrapping_sub(state.last_dx_present) as f32;
            let d_frame = info.cFrame.wrapping_sub(state.last_frame) as f32;
            let raw_frames = d_present.max(d_frame);
            let instant_fps = (raw_frames / dt).clamp(0.0, 999.0);
            state.smoothed_fps = if state.smoothed_fps == 0.0 {
                instant_fps
            } else {
                state.smoothed_fps * 0.35 + instant_fps * 0.65
            };
            state.last_dx_present = info.cDXPresent;
            state.last_frame = info.cFrame;
            state.last_time = Some(now);
        }
        Some(state.smoothed_fps.round() as u32)
    } else {
        state.last_dx_present = info.cDXPresent;
        state.last_frame = info.cFrame;
        state.last_time = Some(now);
        Some(0)
    }
}

/// Samples real live FPS for the current foreground app/game (ETW when active, DWM live fallback otherwise).
pub fn sample_live_fps(foreground_pid: Option<u32>) -> Option<u32> {
    ensure_started();
    set_target_pid(foreground_pid.unwrap_or(0));

    if let Some(etw_fps) = sample_etw_fps() {
        // When ETW is active and foreground is static (0) while desktop compositing is active,
        // still report real ETW 0 (or non-zero when rendering).
        if etw_fps > 0 || foreground_pid.is_some() {
            return Some(etw_fps);
        }
    }

    sample_dwm_fps()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dwm_timing_sampler_reads_without_panic() {
        let _ = sample_dwm_fps();
        let fps = sample_dwm_fps();
        assert!(fps.is_some());
    }
}
