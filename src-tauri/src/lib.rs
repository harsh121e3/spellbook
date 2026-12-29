mod hotkeys;

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use spellbook_core::acpi::{FanChannel, GpuMode, PerformanceMode};
use spellbook_core::asus_events::{self, AsusHwEvent};
use spellbook_core::aura::AuraMode;
use spellbook_core::config::{
    AuraConfig, AutomationConfig, CustomTheme, HotkeyBindings, HudOverlayConfig,
    NotificationConfig, PowerProfileConfig, ScreenCorner, SpellbookConfig, ThemeId,
};
use spellbook_core::display::DisplayInfo;
use spellbook_core::fan::FanCurve;
use spellbook_core::light_engine::{self, LockKeyKind};
use spellbook_core::services::AsusServicesStatus;
use spellbook_core::system_info::BatteryHealthInfo;
use spellbook_core::telemetry::TelemetrySnapshot;
use spellbook_core::updates::AsusUpdatesReport;
use spellbook_core::visual::{color_temp_label, VisualMode};
use spellbook_core::{append_log, HardwareCapabilities, SpellbookBackend};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, State, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent,
};
use windows::core::w;
use windows::Win32::Foundation::{HWND, RECT};
use windows::Win32::System::Threading::{CreateEventW, WaitForSingleObject, INFINITE};
use windows::Win32::UI::WindowsAndMessaging::{
    SetForegroundWindow, ShowWindow, SystemParametersInfoW, SPI_GETWORKAREA,
    SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS, SW_HIDE, SW_RESTORE, SW_SHOW, SW_SHOWNOACTIVATE,
};

use crate::hotkeys::{HotkeyAction, HotkeyManager};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CoalescedToast {
    pub key: String,
    pub category: String,
    pub title: String,
    pub detail: String,
    pub progress_pct: Option<u8>,
    pub target_page: String,
}

struct AppState {
    backend: Arc<SpellbookBackend>,
    hotkeys: Arc<HotkeyManager>,
    latest_toast: Mutex<Option<CoalescedToast>>,
}

static LAST_TRAY_LEFT_CLICK: OnceLock<Mutex<Instant>> = OnceLock::new();
static WINDOW_BUILD_LOCK: OnceLock<Mutex<()>> = OnceLock::new();
static QUITTING: AtomicBool = AtomicBool::new(false);
static MAIN_WIN_GEN: AtomicU64 = AtomicU64::new(0);
static TOAST_WIN_GEN: AtomicU64 = AtomicU64::new(0);

fn win_lock() -> &'static Mutex<()> {
    WINDOW_BUILD_LOCK.get_or_init(|| Mutex::new(()))
}

/// Schedules WebView2 hibernation for `"main"` after `delay_secs` hidden in the system tray.
/// Destroying the hidden WebView releases Chromium's ~250 MB renderer + GPU processes completely,
/// dropping idle Spellbook RAM to ~15–25 MB while keeping the Rust hardware daemon 100% active!
fn schedule_main_hibernation(app: AppHandle, delay_secs: u64) {
    let epoch = MAIN_WIN_GEN.fetch_add(1, Ordering::SeqCst) + 1;
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(delay_secs)).await;
        if MAIN_WIN_GEN.load(Ordering::SeqCst) != epoch {
            return;
        }
        let _ = tauri::async_runtime::spawn_blocking(move || {
            let _guard = win_lock().lock();
            if MAIN_WIN_GEN.load(Ordering::SeqCst) != epoch {
                return;
            }
            if let Some(win) = app.get_webview_window("main") {
                if !win.is_visible().unwrap_or(false) {
                    let _ = win.destroy();
                    spellbook_core::system_info::trim_process_working_set();
                    append_log("Hibernated main WebView2 to system tray (low-RAM mode)");
                }
            }
        })
        .await;
    });
}

fn schedule_toast_hibernation(app: AppHandle, epoch: u64) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(4)).await;
        if TOAST_WIN_GEN.load(Ordering::SeqCst) != epoch {
            return;
        }
        let _ = tauri::async_runtime::spawn_blocking(move || {
            let _guard = win_lock().lock();
            if TOAST_WIN_GEN.load(Ordering::SeqCst) != epoch {
                return;
            }
            if let Some(win) = app.get_webview_window("toast") {
                if !win.is_visible().unwrap_or(false) {
                    let _ = win.destroy();
                    spellbook_core::system_info::trim_process_working_set();
                }
            }
        })
        .await;
    });
}

fn claim_tray_left_click() -> bool {
    let stamp =
        LAST_TRAY_LEFT_CLICK.get_or_init(|| Mutex::new(Instant::now() - Duration::from_secs(1)));
    if let Ok(mut value) = stamp.lock() {
        if value.elapsed() < Duration::from_millis(320) {
            return false;
        }
        *value = Instant::now();
        return true;
    }
    false
}

fn show_window_no_activate(win: &WebviewWindow) {
    let _ = win.show();
    if let Ok(raw_hwnd) = win.hwnd() {
        unsafe {
            let _ = ShowWindow(HWND(raw_hwnd.0), SW_SHOWNOACTIVATE);
        }
    }
}

fn hide_window_force(win: &WebviewWindow) {
    if win.label() == "main" {
        let _ = win.emit("stop-startup-animation", true);
        let _ = win.emit("window-visibility", false);
    }
    let _ = win.hide();
    if let Ok(raw_hwnd) = win.hwnd() {
        unsafe {
            let _ = ShowWindow(HWND(raw_hwnd.0), SW_HIDE);
        }
    }
    if win.label() == "main" {
        tauri::async_runtime::spawn(async move {
            let _ = tauri::async_runtime::spawn_blocking(|| {
                spellbook_core::system_info::trim_spellbook_process_tree_working_set();
            })
            .await;
        });
    }
}

fn show_and_focus_window(win: &WebviewWindow) {
    if win.label() == "main" {
        let _ = win.emit("window-visibility", true);
    }
    let _ = win.show();
    let _ = win.unminimize();
    // Brief topmost pulse bypasses Windows foreground-focus lock when summoned from tray or M4 hotkey
    let _ = win.set_always_on_top(true);
    if let Ok(raw_hwnd) = win.hwnd() {
        unsafe {
            let h = HWND(raw_hwnd.0);
            let _ = ShowWindow(h, SW_SHOW);
            let _ = ShowWindow(h, SW_RESTORE);
            let _ = SetForegroundWindow(h);
        }
    }
    let _ = win.set_focus();
    let _ = win.set_always_on_top(false);
}

fn light_mode_label(mode: AuraMode) -> &'static str {
    match mode {
        AuraMode::Static => "Static",
        AuraMode::Breathe => "Breathe",
        AuraMode::ColorCycle => "Color Cycle",
        AuraMode::Rainbow => "Rainbow",
        AuraMode::Star => "Star",
        AuraMode::Rain => "Rain",
        AuraMode::Highlight => "Highlight",
        AuraMode::Laser => "Laser",
        AuraMode::Ripple => "Ripple",
        AuraMode::Strobe => "Strobe",
        AuraMode::Comet => "Comet",
        AuraMode::Flash => "Flash",
        AuraMode::Heatmap => "CPU Heatmap",
        AuraMode::GpuMode => "GPU Mode",
        AuraMode::Battery => "Battery Level",
        AuraMode::KeypressRipple => "Keypress Ripple",
        AuraMode::DualWave => "Dual Wave",
        AuraMode::TempGradient => "Temp Gradient",
        AuraMode::AmbientSync => "Ambient Sync",
        AuraMode::AudioPulse => "Audio Pulse",
        AuraMode::Aurora => "Aurora Drift",
        AuraMode::Heartbeat => "Heartbeat",
        AuraMode::Ember => "Ember Glow",
        AuraMode::CyberFlicker => "Neon Glitch",
        AuraMode::TypingHeat => "Typing Heat",
    }
}

fn brightness_label(level: u8) -> &'static str {
    match level {
        0 => "Off",
        1 => "Low",
        2 => "Mid",
        _ => "Max",
    }
}

fn primary_work_area() -> (f64, f64, f64, f64) {
    let mut rect = RECT::default();
    let ok = unsafe {
        SystemParametersInfoW(
            SPI_GETWORKAREA,
            0,
            Some((&mut rect as *mut RECT).cast()),
            SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0),
        )
        .is_ok()
    };
    if ok && rect.right > rect.left && rect.bottom > rect.top {
        (
            rect.left as f64,
            rect.top as f64,
            rect.right as f64,
            rect.bottom as f64,
        )
    } else {
        (0.0, 0.0, 1920.0, 1040.0)
    }
}

fn primary_scale_factor(app: &AppHandle) -> f64 {
    app.primary_monitor()
        .ok()
        .flatten()
        .map(|m| m.scale_factor())
        .filter(|&s| s > 0.5)
        .unwrap_or(1.0)
}

fn schedule_post_open_memory_trim() {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(4)).await;
        let _ = tauri::async_runtime::spawn_blocking(|| {
            spellbook_core::system_info::trim_spellbook_process_tree_working_set();
        })
        .await;
    });
}

/// MUST be called from a non-main thread (e.g. `async fn` command or `spawn_blocking`)
/// so `WebviewWindowBuilder::build()` never deadlocks Windows WebView2 COM creation.
fn show_or_recreate_main_window_off_thread(app: &AppHandle) {
    MAIN_WIN_GEN.fetch_add(1, Ordering::SeqCst);
    let _guard = win_lock().lock();
    if let Some(win) = app.get_webview_window("main") {
        show_and_focus_window(&win);
        append_log("Restored and focused main window");
        schedule_post_open_memory_trim();
        return;
    }
    if let Some(cfg) = app.config().app.windows.first() {
        if let Ok(builder) = WebviewWindowBuilder::from_config(app, cfg) {
            if let Ok(win) = builder
                .initialization_script("window.__SPELLBOOK_REOPENED__ = true;")
                .build()
            {
                if let Ok(ico) = tauri::image::Image::from_bytes(include_bytes!("../icons/icon.png")) {
                    let _ = win.set_icon(ico);
                }
                show_and_focus_window(&win);
                append_log("Recreated and focused main window from tray hibernation");
                schedule_post_open_memory_trim();
            }
        }
    }
}

/// Toggles Spellbook main window; when summoned from tray/minimized/background (`replay_on_show`),
/// emits `"replay-startup-animation"` so the theme's chibi mage portal plays cleanly.
fn toggle_main_window_off_thread(app: &AppHandle, replay_on_show: bool, allow_anim: bool) {
    let was_present = app.get_webview_window("main").is_some();
    if let Some(win) = app.get_webview_window("main") {
        let visible = win.is_visible().unwrap_or(false);
        let minimized = win.is_minimized().unwrap_or(false);
        let focused = win.is_focused().unwrap_or(false);
        if visible && !minimized && focused {
            hide_window_force(&win);
            schedule_main_hibernation(app.clone(), 45);
            return;
        }
    }
    show_or_recreate_main_window_off_thread(app);
    if was_present && replay_on_show && allow_anim {
        std::thread::sleep(Duration::from_millis(60));
        let _ = app.emit("replay-startup-animation", true);
    }
}

fn should_show_hud_for(cfg: &SpellbookConfig, snap: &TelemetrySnapshot) -> bool {
    if !cfg.hud.enabled {
        return false;
    }
    if !cfg.hud.game_only {
        return true;
    }
    snap.is_fullscreen_active && !cfg.hud.is_excluded_process(snap.foreground_process.as_deref())
}

/// MUST be called from a non-main thread so creating `"hud"` never deadlocks WebView2.
/// Reads the authoritative live `HudOverlayConfig` INSIDE `win_lock()` so out-of-order tasks
/// can NEVER show the HUD when `enabled == false`.
fn sync_hud_window_off_thread(app: &AppHandle, backend: &SpellbookBackend) {
    let _guard = win_lock().lock();
    let cfg = backend.get_config();
    let snap = backend.cached_telemetry();
    let should_show = should_show_hud_for(&cfg, &snap);

    if !should_show {
        if let Some(win) = app.get_webview_window("hud") {
            let _ = win.set_ignore_cursor_events(true);
            hide_window_force(&win);
            if !cfg.hud.enabled {
                let _ = win.destroy();
                spellbook_core::system_info::trim_process_working_set();
            }
        }
        return;
    }

    let hud_scale = (cfg.hud.scale_percent.clamp(50, 150) as f64) / 100.0;
    let w = (540.0 * hud_scale + 16.0).round();
    let h = (116.0 * hud_scale + 16.0).round();
    let monitor_scale = primary_scale_factor(app);
    let (left_px, top_px, right_px, bottom_px) = primary_work_area();
    let (left, top, right, bottom) = (
        left_px / monitor_scale,
        top_px / monitor_scale,
        right_px / monitor_scale,
        bottom_px / monitor_scale,
    );
    let pad_x = cfg.hud.offset_x.max(4) as f64;
    let pad_y = cfg.hud.offset_y.max(4) as f64;

    let (x, y) = match cfg.hud.corner {
        ScreenCorner::TopLeft => (left + pad_x, top + pad_y),
        ScreenCorner::TopRight => (right - w - pad_x, top + pad_y),
        ScreenCorner::BottomLeft => (left + pad_x, bottom - h - pad_y),
        ScreenCorner::BottomRight => (right - w - pad_x, bottom - h - pad_y),
    };

    if let Some(win) = app.get_webview_window("hud") {
        let _ = win.set_size(LogicalSize::new(w, h));
        let _ = win.set_position(LogicalPosition::new(x, y));
        let _ = win.set_ignore_cursor_events(!cfg.hud.move_mode);
        show_window_no_activate(&win);
        return;
    }

    match WebviewWindowBuilder::new(app, "hud", WebviewUrl::App("index.html".into()))
        .title("Spellbook HUD")
        .inner_size(w, h)
        .position(x, y)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .focused(false)
        .build()
    {
        Ok(win) => {
            // Re-verify config in case the user toggled HUD off while WebView2 was initializing
            let latest = backend.get_config();
            if latest.hud.enabled {
                let _ = win.set_ignore_cursor_events(!latest.hud.move_mode);
                show_window_no_activate(&win);
                append_log("Floating HUD window created and shown");
            } else {
                let _ = win.set_ignore_cursor_events(true);
                hide_window_force(&win);
            }
        }
        Err(error) => append_log(&format!("Floating HUD failed to create: {error}")),
    }
}

fn toast_window_position(app: &AppHandle, loc: ScreenCorner, w: f64, h: f64) -> (f64, f64) {
    let scale = primary_scale_factor(app);
    let (left_px, top_px, right_px, bottom_px) = primary_work_area();
    let (left, top, right, bottom) = (
        left_px / scale,
        top_px / scale,
        right_px / scale,
        bottom_px / scale,
    );
    let pad = 20.0;
    match loc {
        ScreenCorner::TopLeft => (left + pad, top + pad),
        ScreenCorner::TopRight => (right - w - pad, top + pad),
        ScreenCorner::BottomLeft => (left + pad, bottom - h - pad),
        ScreenCorner::BottomRight => (right - w - pad, bottom - h - pad),
    }
}

/// MUST be called from a non-main thread so creating `"toast"` never deadlocks WebView2.
fn ensure_toast_window_off_thread(app: &AppHandle, loc: ScreenCorner, show: bool) {
    let _guard = win_lock().lock();
    let w = 368.0;
    let h = 114.0;
    let (x, y) = toast_window_position(app, loc, w, h);

    if let Some(win) = app.get_webview_window("toast") {
        let _ = win.set_size(LogicalSize::new(w, h));
        let _ = win.set_position(LogicalPosition::new(x, y));
        if show {
            show_window_no_activate(&win);
        }
        return;
    }

    if let Ok(win) = WebviewWindowBuilder::new(app, "toast", WebviewUrl::App("index.html".into()))
        .title("Spellbook OSD")
        .inner_size(w, h)
        .position(x, y)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .focused(false)
        .visible(show)
        .build()
    {
        if show {
            show_window_no_activate(&win);
        } else {
            let _ = win.hide();
        }
    }
}

fn emit_toast(app: &AppHandle, cfg: &SpellbookConfig, is_fullscreen: bool, toast: CoalescedToast) {
    let n = &cfg.notifications;
    if !n.enabled {
        return;
    }
    if n.suppress_fullscreen && is_fullscreen {
        return;
    }
    let allowed = match toast.category.as_str() {
        "power" => n.category_power,
        "display" => n.category_display,
        "light" => n.category_light,
        "devices" => n.category_devices,
        _ => true,
    };
    if !allowed {
        return;
    }

    if let Some(state) = app.try_state::<AppState>() {
        if let Ok(mut guard) = state.latest_toast.lock() {
            *guard = Some(toast.clone());
        }
    }

    let loc = n.location;
    let ah = app.clone();
    let payload = toast.clone();
    TOAST_WIN_GEN.fetch_add(1, Ordering::SeqCst);
    tauri::async_runtime::spawn_blocking(move || {
        ensure_toast_window_off_thread(&ah, loc, true);
        let _ = ah.emit("toast-event", &payload);
    });
}

#[tauri::command]
async fn hide_to_tray(window: WebviewWindow) {
    hide_window_force(&window);
    schedule_main_hibernation(window.app_handle().clone(), 45);
}

#[tauri::command]
async fn open_main_window(app: AppHandle) {
    let _ = tauri::async_runtime::spawn_blocking(move || {
        show_or_recreate_main_window_off_thread(&app);
    })
    .await;
}

#[tauri::command]
async fn navigate_main_page(app: AppHandle, page: String) {
    let _ = tauri::async_runtime::spawn_blocking(move || {
        show_or_recreate_main_window_off_thread(&app);
        let _ = app.emit("navigate-page", &page);
    })
    .await;
}

#[tauri::command]
async fn quit_app(app: AppHandle) {
    QUITTING.store(true, Ordering::SeqCst);
    app.exit(0);
}

#[tauri::command]
async fn get_latest_toast(state: State<'_, AppState>) -> Result<Option<CoalescedToast>, String> {
    Ok(state.latest_toast.lock().ok().and_then(|g| g.clone()))
}

#[tauri::command]
async fn hide_toast_window(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    if let Ok(mut g) = state.latest_toast.lock() {
        *g = None;
    }
    if let Some(win) = app.get_webview_window("toast") {
        let _ = win.hide();
    }
    let epoch = TOAST_WIN_GEN.load(Ordering::SeqCst);
    schedule_toast_hibernation(app, epoch);
    Ok(())
}

#[tauri::command]
async fn preview_toast(
    app: AppHandle,
    state: State<'_, AppState>,
    toast: CoalescedToast,
) -> Result<(), String> {
    let mut cfg = state.backend.get_config();
    cfg.notifications.enabled = true;
    emit_toast(&app, &cfg, false, toast);
    Ok(())
}

#[tauri::command]
async fn get_config(state: State<'_, AppState>) -> Result<SpellbookConfig, String> {
    Ok(state.backend.get_config())
}

#[tauri::command]
async fn get_capabilities(state: State<'_, AppState>) -> Result<HardwareCapabilities, String> {
    let b = state.backend.clone();
    tauri::async_runtime::spawn_blocking(move || b.capabilities())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn get_telemetry(state: State<'_, AppState>) -> Result<TelemetrySnapshot, String> {
    let b = state.backend.clone();
    tauri::async_runtime::spawn_blocking(move || b.cached_telemetry())
        .await
        .map_err(|e| e.to_string())
}

fn sanitize_slug(raw: &str) -> String {
    let clean: String = raw
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    if clean.is_empty() {
        "custom-theme".to_string()
    } else {
        clean
    }
}

fn theme_assets_dir(theme_id: &str) -> std::path::PathBuf {
    let base = std::env::var_os("APPDATA")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| std::path::PathBuf::from("."));
    base.join("Spellbook")
        .join("themes")
        .join(sanitize_slug(theme_id))
}

fn b64_encode(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(((input.len() + 2) / 3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        out.push(if chunk.len() > 1 { TABLE[((n >> 6) & 63) as usize] as char } else { '=' });
        out.push(if chunk.len() > 2 { TABLE[(n & 63) as usize] as char } else { '=' });
    }
    out
}

fn b64_decode(input: &str) -> Option<Vec<u8>> {
    let val = |c: u8| -> Option<u32> {
        match c {
            b'A'..=b'Z' => Some((c - b'A') as u32),
            b'a'..=b'z' => Some((c - b'a' + 26) as u32),
            b'0'..=b'9' => Some((c - b'0' + 52) as u32),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    };
    let bytes: Vec<u8> = input
        .bytes()
        .filter(|b| !b.is_ascii_whitespace())
        .collect();
    if bytes.len() % 4 != 0 {
        return None;
    }
    let mut out = Vec::with_capacity((bytes.len() / 4) * 3);
    for chunk in bytes.chunks_exact(4) {
        let a = val(chunk[0])?;
        let b = val(chunk[1])?;
        let c = if chunk[2] == b'=' { 0 } else { val(chunk[2])? };
        let d = if chunk[3] == b'=' { 0 } else { val(chunk[3])? };
        let n = (a << 18) | (b << 12) | (c << 6) | d;
        out.push(((n >> 16) & 0xFF) as u8);
        if chunk[2] != b'=' {
            out.push(((n >> 8) & 0xFF) as u8);
        }
        if chunk[3] != b'=' {
            out.push((n & 0xFF) as u8);
        }
    }
    Some(out)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct ExportedThemeBundle {
    format: String,
    theme: CustomTheme,
    wallpaper_ext: Option<String>,
    wallpaper_b64: Option<String>,
    emblem_ext: Option<String>,
    emblem_b64: Option<String>,
}

const COMMUNITY_THEME_RAW_PREFIX: &str =
    "https://raw.githubusercontent.com/harsh121e3/spellbook-themes/main/";
const COMMUNITY_THEME_INDEX_URL: &str =
    "https://raw.githubusercontent.com/harsh121e3/spellbook-themes/main/index.json";
const MAX_COMMUNITY_THEME_BYTES: usize = 12 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize)]
struct CommunityThemeEntry {
    id: String,
    name: String,
    subtitle: String,
    author: String,
    #[serde(default)]
    tags: Vec<String>,
    #[serde(default)]
    mode: String,
    #[serde(default)]
    accent: String,
    #[serde(default)]
    secondary: String,
    #[serde(default)]
    bg_base: String,
    #[serde(default)]
    bg_surface: String,
    #[serde(default)]
    familiar: String,
    #[serde(default)]
    has_overdrive: bool,
    #[serde(default)]
    size_kb: u32,
    download_url: String,
}

#[derive(Debug, Clone, Deserialize)]
struct CommunityThemeIndex {
    #[serde(default)]
    themes: Vec<CommunityThemeEntry>,
}

fn is_trusted_community_theme_url(url: &str) -> bool {
    let u = url.trim();
    u.starts_with(COMMUNITY_THEME_RAW_PREFIX)
        && u.ends_with(".spelltheme.json")
        && !u.contains("..")
        && !u.contains('\\')
        && !u.chars().any(|c| c.is_whitespace())
}

fn safe_image_ext(ext: &str) -> Option<&'static str> {
    match ext.trim().trim_start_matches('.').to_ascii_lowercase().as_str() {
        "png" => Some("png"),
        "jpg" | "jpeg" => Some("jpg"),
        "webp" => Some("webp"),
        "svg" => Some("svg"),
        "gif" => Some("gif"),
        _ => None,
    }
}

/// Strips remote/unsafe CSS constructs (`@import`, remote `url(http...)` / `url(//...)` /
/// `url(file:...)` / `url(javascript:...)`, legacy `expression(`, and `</style`) so imported
/// community themes cannot phone home, exfiltrate pixels, or break out of the style tag.
fn sanitize_community_css(css: &str) -> String {
    let mut out = String::with_capacity(css.len());
    let bytes = css.as_bytes();
    let lower = css.to_ascii_lowercase();
    let lbytes = lower.as_bytes();
    let n = bytes.len();
    let mut i = 0usize;

    while i < n {
        if lower[i..].starts_with("</style") {
            if let Some(end) = lower[i..].find('>') {
                i += end + 1;
            } else {
                break;
            }
            continue;
        }
        if lower[i..].starts_with("@import") {
            let mut j = i + 7;
            while j < n && bytes[j] != b';' && bytes[j] != b'\n' {
                j += 1;
            }
            if j < n && bytes[j] == b';' {
                j += 1;
            }
            i = j;
            continue;
        }
        if lower[i..].starts_with("expression(") {
            let mut depth = 1i32;
            let mut j = i + 11;
            while j < n && depth > 0 {
                if bytes[j] == b'(' {
                    depth += 1;
                } else if bytes[j] == b')' {
                    depth -= 1;
                }
                j += 1;
            }
            i = j;
            continue;
        }
        if lower[i..].starts_with("url(") {
            if let Some(rel_close) = lower[i + 4..].find(')') {
                let inner_raw = &lower[i + 4..i + 4 + rel_close];
                let inner = inner_raw
                    .trim()
                    .trim_matches(|c| c == '"' || c == '\'')
                    .trim();
                let is_remote = inner.starts_with("http:")
                    || inner.starts_with("https:")
                    || inner.starts_with("//")
                    || inner.starts_with("file:")
                    || inner.starts_with("ftp:")
                    || inner.starts_with("javascript:");
                if is_remote {
                    out.push_str("none");
                    i = i + 4 + rel_close + 1;
                    continue;
                }
            }
        }
        // Advance one UTF-8 character safely
        if lbytes[i].is_ascii() {
            out.push(bytes[i] as char);
            i += 1;
        } else if let Some(ch) = css[i..].chars().next() {
            out.push(ch);
            i += ch.len_utf8();
        } else {
            break;
        }
    }
    out.trim().to_string()
}

#[tauri::command]
async fn set_home_layout(
    app: AppHandle,
    state: State<'_, AppState>,
    layout: String,
) -> Result<SpellbookConfig, String> {
    let b = state.backend.clone();
    let cfg = tauri::async_runtime::spawn_blocking(move || b.set_home_layout(layout))
        .await
        .map_err(|e| e.to_string())?;
    let _ = app.emit("config-changed", &cfg);
    Ok(cfg)
}

#[tauri::command]
async fn set_theme(
    app: AppHandle,
    state: State<'_, AppState>,
    theme: ThemeId,
    custom_accent_hex: Option<String>,
) -> Result<SpellbookConfig, String> {
    let b = state.backend.clone();
    let cfg = tauri::async_runtime::spawn_blocking(move || b.set_theme(theme, custom_accent_hex))
        .await
        .map_err(|e| e.to_string())?;
    let _ = app.emit("config-changed", &cfg);
    Ok(cfg)
}

#[tauri::command]
async fn save_custom_theme(
    app: AppHandle,
    state: State<'_, AppState>,
    theme: CustomTheme,
    activate: bool,
) -> Result<SpellbookConfig, String> {
    let b = state.backend.clone();
    let cfg = tauri::async_runtime::spawn_blocking(move || b.save_custom_theme(theme, activate))
        .await
        .map_err(|e| e.to_string())?;
    let _ = app.emit("config-changed", &cfg);
    Ok(cfg)
}

#[tauri::command]
async fn delete_custom_theme(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<SpellbookConfig, String> {
    let b = state.backend.clone();
    let id_clean = sanitize_slug(&id);
    let cfg = tauri::async_runtime::spawn_blocking(move || {
        let dir = theme_assets_dir(&id_clean);
        if dir.exists() {
            let _ = std::fs::remove_dir_all(&dir);
        }
        let intro = intro_video_path(&id_clean);
        if intro.exists() {
            let _ = std::fs::remove_file(&intro);
        }
        b.delete_custom_theme(&id)
    })
    .await
    .map_err(|e| e.to_string())?;
    let _ = app.emit("config-changed", &cfg);
    Ok(cfg)
}

#[tauri::command]
async fn pick_theme_asset(theme_id: String, kind: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let title = if kind == "emblem" {
            "Select Custom Theme Emblem (PNG / SVG / WEBP)"
        } else {
            "Select Custom Theme Wallpaper Image"
        };
        let script = format!(
            r#"Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.OpenFileDialog; $d.Title = '{title}'; $d.Filter = 'Images (*.png;*.jpg;*.jpeg;*.webp;*.svg;*.gif)|*.png;*.jpg;*.jpeg;*.webp;*.svg;*.gif'; $d.Multiselect = $false; if ($d.ShowDialog() -eq 'OK') {{ $d.FileName }}"#
        );
        let out = std::process::Command::new("powershell.exe")
            .args(["-NoProfile", "-STA", "-Command", &script])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Image picker failed: {e}"))?;
        let picked = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if picked.is_empty() {
            return Ok(String::new());
        }
        let src = std::path::Path::new(&picked);
        let meta = std::fs::metadata(src).map_err(|e| format!("Cannot read image: {e}"))?;
        if meta.len() > 16_000_000 {
            return Err("Selected image is larger than 16 MB.".to_string());
        }
        let ext = src
            .extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_ascii_lowercase())
            .filter(|s| matches!(s.as_str(), "png" | "jpg" | "jpeg" | "webp" | "svg" | "gif"))
            .unwrap_or_else(|| "png".to_string());
        let dir = theme_assets_dir(&theme_id);
        std::fs::create_dir_all(&dir).map_err(|e| format!("Cannot create theme folder: {e}"))?;
        let ts = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let safe_kind = if kind == "emblem" { "emblem" } else { "wallpaper" };
        let fname = format!("{safe_kind}-{ts}.{ext}");
        let dst = dir.join(&fname);
        std::fs::copy(src, &dst).map_err(|e| format!("Failed saving image: {e}"))?;
        Ok(fname)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn get_theme_asset(
    theme_id: String,
    filename: String,
) -> Result<tauri::ipc::Response, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let safe_name = std::path::Path::new(&filename)
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("");
        if safe_name.is_empty() {
            return tauri::ipc::Response::new(Vec::<u8>::new());
        }
        let path = theme_assets_dir(&theme_id).join(safe_name);
        if let Ok(meta) = std::fs::metadata(&path) {
            if meta.len() > 0 && meta.len() <= 16_000_000 {
                if let Ok(bytes) = std::fs::read(&path) {
                    return tauri::ipc::Response::new(bytes);
                }
            }
        }
        tauri::ipc::Response::new(Vec::<u8>::new())
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
async fn clear_theme_asset(theme_id: String, filename: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let safe_name = std::path::Path::new(&filename)
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("");
        if safe_name.is_empty() {
            return Ok(false);
        }
        let path = theme_assets_dir(&theme_id).join(safe_name);
        if path.exists() {
            let _ = std::fs::remove_file(&path);
            Ok(true)
        } else {
            Ok(false)
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn export_custom_theme(
    state: State<'_, AppState>,
    theme_id: String,
) -> Result<String, String> {
    let b = state.backend.clone();
    tauri::async_runtime::spawn_blocking(move || {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let cfg = b.get_config();
        let theme = cfg
            .custom_themes
            .into_iter()
            .find(|t| t.id == theme_id)
            .ok_or_else(|| "Custom theme not found.".to_string())?;
        let default_name = format!("{}.spelltheme.json", sanitize_slug(&theme.name));
        let script = format!(
            r#"Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.SaveFileDialog; $d.Title = 'Export Spellbook Theme'; $d.Filter = 'Spellbook Theme (*.spelltheme.json)|*.spelltheme.json'; $d.FileName = '{default_name}'; if ($d.ShowDialog() -eq 'OK') {{ $d.FileName }}"#
        );
        let out = std::process::Command::new("powershell.exe")
            .args(["-NoProfile", "-STA", "-Command", &script])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Save dialog failed: {e}"))?;
        let dst = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if dst.is_empty() {
            return Ok(String::new());
        }
        let dir = theme_assets_dir(&theme.id);
        let read_asset = |fname: &Option<String>| -> (Option<String>, Option<String>) {
            let Some(name) = fname.as_deref() else { return (None, None) };
            let p = dir.join(name);
            if let Ok(bytes) = std::fs::read(&p) {
                let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("png").to_string();
                return (Some(ext), Some(b64_encode(&bytes)));
            }
            (None, None)
        };
        let (wallpaper_ext, wallpaper_b64) = read_asset(&theme.wallpaper_file);
        let (emblem_ext, emblem_b64) = read_asset(&theme.emblem_file);
        let bundle = ExportedThemeBundle {
            format: "spellbook-theme-v1".to_string(),
            theme,
            wallpaper_ext,
            wallpaper_b64,
            emblem_ext,
            emblem_b64,
        };
        let json = serde_json::to_string_pretty(&bundle).map_err(|e| e.to_string())?;
        std::fs::write(&dst, json).map_err(|e| format!("Failed writing theme file: {e}"))?;
        Ok(dst)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn import_custom_theme(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<SpellbookConfig>, String> {
    let b = state.backend.clone();
    let res = tauri::async_runtime::spawn_blocking(move || {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let script = r#"Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.OpenFileDialog; $d.Title = 'Import Spellbook Theme'; $d.Filter = 'Spellbook Theme (*.spelltheme.json;*.json)|*.spelltheme.json;*.json'; $d.Multiselect = $false; if ($d.ShowDialog() -eq 'OK') { $d.FileName }"#;
        let out = std::process::Command::new("powershell.exe")
            .args(["-NoProfile", "-STA", "-Command", script])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Open dialog failed: {e}"))?;
        let src = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if src.is_empty() {
            return Ok::<Option<SpellbookConfig>, String>(None);
        }
        let raw = std::fs::read_to_string(&src)
            .map_err(|e| format!("Cannot read theme file: {e}"))?;
        let raw = raw.trim_start_matches('\u{feff}');
        let bundle: ExportedThemeBundle = serde_json::from_str(raw)
            .map_err(|e| format!("Invalid .spelltheme.json file: {e}"))?;
        let mut theme = bundle.theme;
        theme.custom_css = sanitize_community_css(&theme.custom_css);
        let ts = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(1);
        theme.id = format!("custom-{}-{ts}", sanitize_slug(&theme.name).to_ascii_lowercase());
        let dir = theme_assets_dir(&theme.id);
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        if let (Some(ext), Some(b64)) = (bundle.wallpaper_ext, bundle.wallpaper_b64) {
            if let (Some(clean_ext), Some(bytes)) = (safe_image_ext(&ext), b64_decode(&b64)) {
                let fname = format!("wallpaper-{ts}.{clean_ext}");
                if std::fs::write(dir.join(&fname), bytes).is_ok() {
                    theme.wallpaper_file = Some(fname);
                }
            } else {
                theme.wallpaper_file = None;
            }
        } else {
            theme.wallpaper_file = None;
        }
        if let (Some(ext), Some(b64)) = (bundle.emblem_ext, bundle.emblem_b64) {
            if let (Some(clean_ext), Some(bytes)) = (safe_image_ext(&ext), b64_decode(&b64)) {
                let fname = format!("emblem-{ts}.{clean_ext}");
                if std::fs::write(dir.join(&fname), bytes).is_ok() {
                    theme.emblem_file = Some(fname);
                }
            } else {
                theme.emblem_file = None;
            }
        } else {
            theme.emblem_file = None;
        }
        let cfg = b.save_custom_theme(theme, true);
        Ok(Some(cfg))
    })
    .await
    .map_err(|e| e.to_string())??;
    if let Some(ref cfg) = res {
        let _ = app.emit("config-changed", cfg);
    }
    Ok(res)
}

#[tauri::command]
async fn fetch_community_themes() -> Result<Vec<CommunityThemeEntry>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let out = std::process::Command::new("curl.exe")
            .args([
                "-fsSL",
                "--max-time",
                "20",
                "-A",
                "Spellbook-Gallery/1.1",
                COMMUNITY_THEME_INDEX_URL,
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Failed running curl.exe: {e}"))?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(format!("Could not reach Community Theme Gallery: {err}"));
        }
        let raw = String::from_utf8_lossy(&out.stdout);
        let raw = raw.trim_start_matches('\u{feff}');
        let index: CommunityThemeIndex = serde_json::from_str(raw)
            .map_err(|e| format!("Invalid theme registry JSON: {e}"))?;
        Ok(index
            .themes
            .into_iter()
            .filter(|t| is_trusted_community_theme_url(&t.download_url))
            .collect())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn install_community_theme(
    app: AppHandle,
    state: State<'_, AppState>,
    download_url: String,
) -> Result<SpellbookConfig, String> {
    if !is_trusted_community_theme_url(&download_url) {
        return Err("Refused install: URL is not in the official Spellbook community theme registry.".to_string());
    }
    let b = state.backend.clone();
    let url = download_url.trim().to_string();
    let cfg = tauri::async_runtime::spawn_blocking(move || {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let out = std::process::Command::new("curl.exe")
            .args([
                "-fsSL",
                "--max-time",
                "45",
                "--max-filesize",
                "12582912",
                "-A",
                "Spellbook-Gallery/1.1",
                &url,
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Failed running curl.exe: {e}"))?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(format!("Failed downloading community theme: {err}"));
        }
        if out.stdout.len() > MAX_COMMUNITY_THEME_BYTES {
            return Err("Community theme exceeds the 12 MB safety limit.".to_string());
        }
        let raw = String::from_utf8(out.stdout)
            .map_err(|_| "Community theme file is not valid UTF-8.".to_string())?;
        let raw = raw.trim_start_matches('\u{feff}');
        let bundle: ExportedThemeBundle = serde_json::from_str(raw)
            .map_err(|e| format!("Invalid community .spelltheme.json bundle: {e}"))?;
        let mut theme = bundle.theme;
        theme.custom_css = sanitize_community_css(&theme.custom_css);

        let slug = sanitize_slug(if theme.id.trim().is_empty() {
            &theme.name
        } else {
            theme.id.trim_start_matches("community-")
        })
        .to_ascii_lowercase();
        theme.id = format!("community-{slug}");

        let ts = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(1);
        let dir = theme_assets_dir(&theme.id);
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;

        if let (Some(ext), Some(b64)) = (bundle.wallpaper_ext, bundle.wallpaper_b64) {
            if let (Some(clean_ext), Some(bytes)) = (safe_image_ext(&ext), b64_decode(&b64)) {
                let fname = format!("wallpaper-{ts}.{clean_ext}");
                if std::fs::write(dir.join(&fname), bytes).is_ok() {
                    theme.wallpaper_file = Some(fname);
                }
            } else {
                theme.wallpaper_file = None;
            }
        } else {
            theme.wallpaper_file = None;
        }
        if let (Some(ext), Some(b64)) = (bundle.emblem_ext, bundle.emblem_b64) {
            if let (Some(clean_ext), Some(bytes)) = (safe_image_ext(&ext), b64_decode(&b64)) {
                let fname = format!("emblem-{ts}.{clean_ext}");
                if std::fs::write(dir.join(&fname), bytes).is_ok() {
                    theme.emblem_file = Some(fname);
                }
            } else {
                theme.emblem_file = None;
            }
        } else {
            theme.emblem_file = None;
        }

        Ok::<SpellbookConfig, String>(b.save_custom_theme(theme, true))
    })
    .await
    .map_err(|e| e.to_string())??;
    let _ = app.emit("config-changed", &cfg);
    Ok(cfg)
}

#[tauri::command]
async fn set_performance_mode(
    app: AppHandle,
    state: State<'_, AppState>,
    mode: PerformanceMode,
) -> Result<SpellbookConfig, String> {
    let b = state.backend.clone();
    let cfg = tauri::async_runtime::spawn_blocking(move || b.set_performance_mode(mode))
        .await
        .map_err(|e| e.to_string())?;
    let _ = app.emit("config-changed", &cfg);
    Ok(cfg)
}

#[tauri::command]
async fn update_power_profile(
    app: AppHandle,
    state: State<'_, AppState>,
    mode: PerformanceMode,
    profile: PowerProfileConfig,
) -> Result<SpellbookConfig, String> {
    let b = state.backend.clone();
    let cfg = tauri::async_runtime::spawn_blocking(move || b.update_power_profile(mode, profile))
        .await
        .map_err(|e| e.to_string())?;
    let _ = app.emit("config-changed", &cfg);
    Ok(cfg)
}

#[tauri::command]
async fn set_fan_curve(
    app: AppHandle,
    state: State<'_, AppState>,
    channel: FanChannel,
    curve: FanCurve,
) -> Result<SpellbookConfig, String> {
    let b = state.backend.clone();
    let cfg = tauri::async_runtime::spawn_blocking(move || b.set_fan_curve(channel, curve))
        .await
        .map_err(|e| e.to_string())?;
    let _ = app.emit("config-changed", &cfg);
    Ok(cfg)
}

#[tauri::command]
async fn set_gpu_mode(
    app: AppHandle,
    state: State<'_, AppState>,
    mode: GpuMode,
) -> Result<spellbook_core::GpuSwitchResult, String> {
    let b = state.backend.clone();
    let res = tauri::async_runtime::spawn_blocking(move || b.set_gpu_mode_detailed(mode))
        .await
        .map_err(|e| e.to_string())?;
    let _ = app.emit("config-changed", &res.config);
    emit_toast(
        &app,
        &res.config,
        false,
        CoalescedToast {
            key: "gpu_mode".into(),
            category: "display".into(),
            title: format!("GPU Mode: {:?}", res.config.gpu_mode),
            detail: res.message.clone(),
            progress_pct: None,
            target_page: "display".into(),
        },
    );
    Ok(res)
}

#[tauri::command]
async fn restart_windows(state: State<'_, AppState>) -> Result<(), String> {
    let b = state.backend.clone();
    tauri::async_runtime::spawn_blocking(move || b.restart_windows())
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn get_gpu_locking_apps(
    state: State<'_, AppState>,
) -> Result<Vec<spellbook_core::GpuLockingApp>, String> {
    let b = state.backend.clone();
    tauri::async_runtime::spawn_blocking(move || b.list_gpu_locking_apps())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn close_gpu_locking_app(state: State<'_, AppState>, pid: u32) -> Result<String, String> {
    let b = state.backend.clone();
    tauri::async_runtime::spawn_blocking(move || b.close_gpu_locking_app(pid))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn close_gpu_apps_and_eco(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<spellbook_core::GpuSwitchResult, String> {
    let b = state.backend.clone();
    let res = tauri::async_runtime::spawn_blocking(move || b.close_gpu_apps_and_eco())
        .await
        .map_err(|e| e.to_string())?;
    let _ = app.emit("config-changed", &res.config);
    Ok(res)
}

#[tauri::command]
async fn recover_dgpu(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<spellbook_core::GpuSwitchResult, String> {
    let b = state.backend.clone();
    let res = tauri::async_runtime::spawn_blocking(move || b.recover_dgpu())
        .await
        .map_err(|e| e.to_string())?;
    let _ = app.emit("config-changed", &res.config);
    Ok(res)
}

#[tauri::command]
async fn set_ghelper_extras(
    app: AppHandle,
    state: State<'_, AppState>,
    optimized_usbc: Option<bool>,
    clamshell_mode: Option<bool>,
    kb_timeout_battery_secs: Option<u16>,
    kb_timeout_ac_secs: Option<u16>,
) -> Result<SpellbookConfig, String> {
    let b = state.backend.clone();
    let cfg = tauri::async_runtime::spawn_blocking(move || {
        b.set_ghelper_extras(
            optimized_usbc,
            clamshell_mode,
            kb_timeout_battery_secs,
            kb_timeout_ac_secs,
        )
    })
    .await
    .map_err(|e| e.to_string())??;
    let _ = app.emit("config-changed", &cfg);
    Ok(cfg)
}

#[tauri::command]
async fn set_battery_limit(
    app: AppHandle,
    state: State<'_, AppState>,
    percent: u8,
) -> Result<SpellbookConfig, String> {
    let b = state.backend.clone();
    let cfg = tauri::async_runtime::spawn_blocking(move || b.set_battery_limit(percent))
        .await
        .map_err(|e| e.to_string())?;
    let _ = app.emit("config-changed", &cfg);
    Ok(cfg)
}

#[tauri::command]
async fn set_screen_brightness(
    app: AppHandle,
    state: State<'_, AppState>,
    percent: u8,
) -> Result<SpellbookConfig, String> {
    let b = state.backend.clone();
    let cfg = tauri::async_runtime::spawn_blocking(move || b.set_screen_brightness(percent))
        .await
        .map_err(|e| e.to_string())?;
    let _ = app.emit("config-changed", &cfg);
    Ok(cfg)
}

#[tauri::command]
async fn set_aura(
    app: AppHandle,
    state: State<'_, AppState>,
    aura: AuraConfig,
) -> Result<SpellbookConfig, String> {
    let b = state.backend.clone();
    let cfg = tauri::async_runtime::spawn_blocking(move || b.set_aura(aura))
        .await
        .map_err(|e| e.to_string())??;
    let _ = app.emit("config-changed", &cfg);
    Ok(cfg)
}

#[tauri::command]
async fn set_refresh_rate(
    app: AppHandle,
    state: State<'_, AppState>,
    hz: u32,
) -> Result<DisplayInfo, String> {
    let b = state.backend.clone();
    let info = tauri::async_runtime::spawn_blocking(move || b.set_refresh_rate(hz))
        .await
        .map_err(|e| e.to_string())??;
    let _ = app.emit("display-changed", &info);
    Ok(info)
}

#[tauri::command]
async fn set_display_flags(
    app: AppHandle,
    state: State<'_, AppState>,
    overdrive: bool,
    miniled: bool,
    auto_refresh: bool,
) -> Result<SpellbookConfig, String> {
    let b = state.backend.clone();
    let cfg = tauri::async_runtime::spawn_blocking(move || {
        b.set_display_flags(overdrive, miniled, auto_refresh)
    })
    .await
    .map_err(|e| e.to_string())?;
    let _ = app.emit("config-changed", &cfg);
    Ok(cfg)
}

#[tauri::command]
async fn set_visual(
    app: AppHandle,
    state: State<'_, AppState>,
    mode: VisualMode,
    color_temp: u8,
) -> Result<SpellbookConfig, String> {
    let b = state.backend.clone();
    let cfg = tauri::async_runtime::spawn_blocking(move || b.set_visual(mode, color_temp))
        .await
        .map_err(|e| e.to_string())??;
    let _ = app.emit("config-changed", &cfg);
    Ok(cfg)
}

#[tauri::command]
async fn set_system_flags(
    app: AppHandle,
    state: State<'_, AppState>,
    fn_lock: bool,
    boot_sound: bool,
    touchpad_enabled: Option<bool>,
    startup_animation: Option<bool>,
    startup_sound: Option<bool>,
    minimize_to_tray: Option<bool>,
) -> Result<SpellbookConfig, String> {
    let b = state.backend.clone();
    let cfg = tauri::async_runtime::spawn_blocking(move || {
        b.set_system_flags(
            fn_lock,
            boot_sound,
            touchpad_enabled,
            startup_animation,
            startup_sound,
            minimize_to_tray,
        )
    })
    .await
    .map_err(|e| e.to_string())?;
    let _ = app.emit("config-changed", &cfg);
    Ok(cfg)
}

#[tauri::command]
async fn set_hud_config(
    app: AppHandle,
    state: State<'_, AppState>,
    mut hud: HudOverlayConfig,
) -> Result<SpellbookConfig, String> {
    if !hud.enabled {
        hud.move_mode = false;
    }
    let b = state.backend.clone();
    let app_h = app.clone();
    let cfg = tauri::async_runtime::spawn_blocking(move || {
        let cfg = b.set_hud_config(hud);
        sync_hud_window_off_thread(&app_h, &b);
        cfg
    })
    .await
    .map_err(|e| e.to_string())?;
    let _ = app.emit("config-changed", &cfg);
    Ok(cfg)
}

#[tauri::command]
async fn finish_hud_move(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let b = state.backend.clone();
    let app_h = app.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        let win = app_h
            .get_webview_window("hud")
            .ok_or("HUD window is not open")?;
        let position = win.outer_position().map_err(|e| e.to_string())?;
        let size = win.outer_size().map_err(|e| e.to_string())?;
        let (left, top, right, bottom) = primary_work_area();
        let x = f64::from(position.x);
        let y = f64::from(position.y);
        let width = f64::from(size.width);
        let height = f64::from(size.height);
        let right_offset = right - x - width;
        let bottom_offset = bottom - y - height;
        let anchor_right = right_offset < x - left;
        let anchor_bottom = bottom_offset < y - top;
        let scale = primary_scale_factor(&app_h);

        let mut hud = b.get_config().hud;
        hud.corner = match (anchor_right, anchor_bottom) {
            (false, false) => ScreenCorner::TopLeft,
            (true, false) => ScreenCorner::TopRight,
            (false, true) => ScreenCorner::BottomLeft,
            (true, true) => ScreenCorner::BottomRight,
        };
        hud.offset_x = ((if anchor_right { right_offset } else { x - left }) / scale)
            .round()
            .max(4.0) as i32;
        hud.offset_y = ((if anchor_bottom { bottom_offset } else { y - top }) / scale)
            .round()
            .max(4.0) as i32;
        hud.move_mode = false;
        let cfg = b.set_hud_config(hud);
        let _ = win.set_ignore_cursor_events(true);
        let _ = app_h.emit("config-changed", &cfg);
        append_log(&format!(
            "HUD moved to {:?} with offsets {}, {}",
            cfg.hud.corner, cfg.hud.offset_x, cfg.hud.offset_y
        ));
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn get_hid_gamepads() -> Result<Vec<spellbook_core::gamepad_hid::HidGamepadInfo>, String> {
    tauri::async_runtime::spawn_blocking(spellbook_core::gamepad_hid::scan_hid_gamepads)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn set_notifications(
    app: AppHandle,
    state: State<'_, AppState>,
    notifications: NotificationConfig,
) -> Result<SpellbookConfig, String> {
    let cfg = state.backend.set_notifications(notifications);
    let _ = app.emit("config-changed", &cfg);
    Ok(cfg)
}

#[tauri::command]
async fn set_hotkeys(
    app: AppHandle,
    state: State<'_, AppState>,
    hotkeys: HotkeyBindings,
) -> Result<SpellbookConfig, String> {
    let cfg = state.backend.set_hotkeys(hotkeys.clone())?;
    state.hotkeys.reload(hotkeys);
    let _ = app.emit("config-changed", &cfg);
    Ok(cfg)
}

#[tauri::command]
async fn reset_hotkeys(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<SpellbookConfig, String> {
    let defaults = HotkeyBindings::default();
    let cfg = state.backend.set_hotkeys(defaults.clone())?;
    state.hotkeys.reload(defaults);
    let _ = app.emit("config-changed", &cfg);
    Ok(cfg)
}

#[tauri::command]
async fn set_automation(
    app: AppHandle,
    state: State<'_, AppState>,
    automation: AutomationConfig,
) -> Result<SpellbookConfig, String> {
    let cfg = state.backend.set_automation(automation);
    let _ = app.emit("config-changed", &cfg);
    Ok(cfg)
}

#[tauri::command]
async fn resume_automation(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<SpellbookConfig, String> {
    state.backend.clear_manual_override();
    let mut auto = state.backend.get_config().automation;
    auto.paused = false;
    let cfg = state.backend.set_automation(auto);
    let _ = app.emit("config-changed", &cfg);
    Ok(cfg)
}

#[tauri::command]
async fn apply_fan_preset(
    app: AppHandle,
    state: State<'_, AppState>,
    preset: String,
) -> Result<SpellbookConfig, String> {
    let b = state.backend.clone();
    let cfg = tauri::async_runtime::spawn_blocking(move || b.apply_fan_preset(&preset))
        .await
        .map_err(|e| e.to_string())?;
    let _ = app.emit("config-changed", &cfg);
    Ok(cfg)
}

#[tauri::command]
async fn set_charge_once_to_100(
    app: AppHandle,
    state: State<'_, AppState>,
    enabled: bool,
) -> Result<SpellbookConfig, String> {
    let b = state.backend.clone();
    let cfg = tauri::async_runtime::spawn_blocking(move || b.set_charge_once_to_100(enabled))
        .await
        .map_err(|e| e.to_string())?;
    let _ = app.emit("config-changed", &cfg);
    Ok(cfg)
}

#[tauri::command]
async fn refresh_battery_health(
    state: State<'_, AppState>,
) -> Result<BatteryHealthInfo, String> {
    let b = state.backend.clone();
    tauri::async_runtime::spawn_blocking(move || b.refresh_battery_health())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn get_asus_services(state: State<'_, AppState>) -> Result<AsusServicesStatus, String> {
    let b = state.backend.clone();
    tauri::async_runtime::spawn_blocking(move || b.query_asus_services())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn stop_asus_services(
    state: State<'_, AppState>,
) -> Result<(AsusServicesStatus, String), String> {
    let b = state.backend.clone();
    tauri::async_runtime::spawn_blocking(move || b.stop_asus_services())
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn start_asus_services(
    state: State<'_, AppState>,
) -> Result<(AsusServicesStatus, String), String> {
    let b = state.backend.clone();
    tauri::async_runtime::spawn_blocking(move || b.start_asus_services())
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn list_running_apps(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    let b = state.backend.clone();
    tauri::async_runtime::spawn_blocking(move || b.list_running_apps())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn scan_installed_games(
    state: State<'_, AppState>,
) -> Result<Vec<spellbook_core::system_info::InstalledGame>, String> {
    let b = state.backend.clone();
    tauri::async_runtime::spawn_blocking(move || b.scan_installed_games())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn browse_game_exe(state: State<'_, AppState>) -> Result<Option<String>, String> {
    let b = state.backend.clone();
    tauri::async_runtime::spawn_blocking(move || b.browse_game_exe())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn set_start_with_windows(
    app: AppHandle,
    state: State<'_, AppState>,
    enabled: bool,
    start_minimized: bool,
) -> Result<(SpellbookConfig, String), String> {
    let b = state.backend.clone();
    let (cfg, msg) = tauri::async_runtime::spawn_blocking(move || {
        b.set_startup_registration(enabled, start_minimized)
    })
    .await
    .map_err(|e| e.to_string())??;
    let _ = app.emit("config-changed", &cfg);
    Ok((cfg, msg))
}

#[tauri::command]
async fn check_asus_updates(state: State<'_, AppState>) -> Result<AsusUpdatesReport, String> {
    let b = state.backend.clone();
    tauri::async_runtime::spawn_blocking(move || b.check_asus_updates())
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn download_asus_update(
    state: State<'_, AppState>,
    url: String,
) -> Result<String, String> {
    let b = state.backend.clone();
    tauri::async_runtime::spawn_blocking(move || b.download_asus_update(&url))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn open_downloaded_update(
    state: State<'_, AppState>,
    path: String,
) -> Result<(), String> {
    let b = state.backend.clone();
    tauri::async_runtime::spawn_blocking(move || b.open_downloaded_update(&path))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn open_drivers_folder(state: State<'_, AppState>) -> Result<(), String> {
    let b = state.backend.clone();
    tauri::async_runtime::spawn_blocking(move || b.open_drivers_folder())
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn check_app_update() -> Result<spellbook_core::updates::AppUpdateInfo, String> {
    let cur = env!("CARGO_PKG_VERSION").to_string();
    tauri::async_runtime::spawn_blocking(move || {
        spellbook_core::updates::check_spellbook_app_update(&cur)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn install_app_update(
    app: AppHandle,
    download_url: String,
    asset_name: String,
) -> Result<String, String> {
    let msg = tauri::async_runtime::spawn_blocking(move || {
        spellbook_core::updates::download_and_stage_app_update(&download_url, &asset_name)
    })
    .await
    .map_err(|e| e.to_string())??;

    // CRITICAL: Mark QUITTING=true so RunEvent::ExitRequested (tray hibernation guard) does NOT
    // cancel ah.exit(0), releasing the OS file lock on Spellbook.exe so the updater can swap it!
    let ah = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(320)).await;
        QUITTING.store(true, Ordering::SeqCst);
        for (_, win) in ah.webview_windows() {
            let _ = win.close();
        }
        ah.exit(0);
        // Hard safety net: if WebView2 teardown stalls beyond 1.6s, exit so the updater never times out
        tokio::time::sleep(Duration::from_millis(1600)).await;
        std::process::exit(0);
    });
    Ok(msg)
}

#[tauri::command]
async fn open_release_page(url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !trimmed.starts_with("https://github.com/harsh121e3/spellbook") {
        return Err("Refused to open untrusted release URL.".to_string());
    }
    let u = trimmed.to_string();
    tauri::async_runtime::spawn_blocking(move || {
        std::process::Command::new("explorer.exe")
            .arg(&u)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Failed opening release page: {e}"))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn open_drive(state: State<'_, AppState>, drive_letter: String) -> Result<(), String> {
    let b = state.backend.clone();
    tauri::async_runtime::spawn_blocking(move || b.open_drive(&drive_letter))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn toggle_mic_mute(state: State<'_, AppState>) -> Result<bool, String> {
    let b = state.backend.clone();
    tauri::async_runtime::spawn_blocking(move || b.toggle_mic_mute_direct())
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn launch_game(state: State<'_, AppState>, exe_path: String) -> Result<(), String> {
    let b = state.backend.clone();
    tauri::async_runtime::spawn_blocking(move || b.launch_game(&exe_path))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn fetch_game_cover(
    state: State<'_, AppState>,
    game_name: String,
    exe_name: String,
    shuffle: bool,
) -> Result<String, String> {
    let b = state.backend.clone();
    tauri::async_runtime::spawn_blocking(move || b.fetch_game_cover(&game_name, &exe_name, shuffle))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn fetch_game_art(
    state: State<'_, AppState>,
    game_name: String,
    exe_name: String,
    shuffle: bool,
) -> Result<spellbook_core::game_covers::GameArtBundle, String> {
    let b = state.backend.clone();
    tauri::async_runtime::spawn_blocking(move || b.fetch_game_art(&game_name, &exe_name, shuffle))
        .await
        .map_err(|e| e.to_string())?
}

fn intro_video_path(theme: &str) -> std::path::PathBuf {
    let clean: String = theme
        .trim()
        .to_ascii_lowercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    let base = std::env::var_os("APPDATA")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| std::path::PathBuf::from("."));
    base.join("Spellbook").join("intros").join(format!("{clean}.mp4"))
}

#[tauri::command]
async fn get_startup_video(theme: String) -> Result<tauri::ipc::Response, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let p = intro_video_path(&theme);
        if let Ok(meta) = std::fs::metadata(&p) {
            if meta.len() >= 16_000 && meta.len() <= 18_000_000 {
                if let Ok(bytes) = std::fs::read(&p) {
                    return tauri::ipc::Response::new(bytes);
                }
            }
        }
        tauri::ipc::Response::new(Vec::<u8>::new())
    })
    .await
    .map_err(|e| e.to_string())
}

#[derive(Debug, Clone, serde::Serialize)]
struct StartupVideoInfo {
    exists: bool,
    size_kb: u64,
    has_ytdlp: bool,
    has_ffmpeg: bool,
}

fn search_winget_packages_for_exe(dir: &std::path::Path, exe_lower: &str, depth: u8) -> Option<std::path::PathBuf> {
    if depth == 0 {
        return None;
    }
    let entries = std::fs::read_dir(dir).ok()?;
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_file() {
            if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                if name.eq_ignore_ascii_case(exe_lower) {
                    return Some(path);
                }
            }
        } else if path.is_dir() {
            if let Some(found) = search_winget_packages_for_exe(&path, exe_lower, depth - 1) {
                return Some(found);
            }
        }
    }
    None
}

fn find_media_tool(exe_name: &str) -> Option<std::path::PathBuf> {
    if let Ok(path_var) = std::env::var("PATH") {
        for dir in std::env::split_paths(&path_var) {
            let cand = dir.join(exe_name);
            if cand.is_file() {
                return Some(cand);
            }
        }
    }
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        let winget_base = std::path::PathBuf::from(&local).join("Microsoft").join("WinGet");
        let winget_link = winget_base.join("Links").join(exe_name);
        if winget_link.is_file() {
            return Some(winget_link);
        }
        // Also scan WinGet Packages directory so newly installed tools work immediately without restarting Spellbook
        let pkgs_dir = winget_base.join("Packages");
        if pkgs_dir.is_dir() {
            let needle = if exe_name.to_ascii_lowercase().contains("ffmpeg") {
                "ffmpeg"
            } else {
                "yt-dlp"
            };
            if let Ok(entries) = std::fs::read_dir(&pkgs_dir) {
                for entry in entries.flatten() {
                    let p = entry.path();
                    if p.is_dir() {
                        let name = p
                            .file_name()
                            .and_then(|n| n.to_str())
                            .unwrap_or_default()
                            .to_ascii_lowercase();
                        if name.contains(needle) {
                            if let Some(found) = search_winget_packages_for_exe(&p, exe_name, 4) {
                                return Some(found);
                            }
                        }
                    }
                }
            }
        }
    }
    None
}

fn find_winget_exe() -> Option<std::path::PathBuf> {
    if let Some(p) = find_media_tool("winget.exe") {
        return Some(p);
    }
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        let app_alias = std::path::PathBuf::from(local)
            .join("Microsoft")
            .join("WindowsApps")
            .join("winget.exe");
        if app_alias.is_file() {
            return Some(app_alias);
        }
    }
    None
}

#[derive(Debug, Clone, serde::Serialize)]
struct PrerequisitesStatus {
    acpi_connected: bool,
    is_admin: bool,
    pawn_status: String,
    has_ytdlp: bool,
    has_ffmpeg: bool,
    has_winget: bool,
    supports_visual: bool,
}

#[derive(Debug, Clone, serde::Serialize)]
struct PrerequisiteInstallResult {
    ok: bool,
    message: String,
    status: PrerequisitesStatus,
    capabilities: HardwareCapabilities,
}

fn build_prereq_status(caps: &HardwareCapabilities) -> PrerequisitesStatus {
    PrerequisitesStatus {
        acpi_connected: caps.acpi_connected,
        is_admin: caps.is_admin,
        pawn_status: caps.pawn_status.clone(),
        has_ytdlp: find_media_tool("yt-dlp.exe").is_some(),
        has_ffmpeg: find_media_tool("ffmpeg.exe").is_some(),
        has_winget: find_winget_exe().is_some(),
        supports_visual: caps.supports_visual,
    }
}

fn run_winget_install(winget: &std::path::Path, package_id: &str) -> Result<String, String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let out = std::process::Command::new(winget)
        .args([
            "install",
            "--id",
            package_id,
            "--exact",
            "--accept-source-agreements",
            "--accept-package-agreements",
            "--disable-interactivity",
            "--silent",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Failed starting winget for {package_id}: {e}"))?;

    let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
    let combined = format!("{stdout}\n{stderr}");
    // WinGet returns 0x8A15002B (-1978335189) when already installed & up-to-date
    let already_ok = combined.to_ascii_lowercase().contains("already installed")
        || combined.to_ascii_lowercase().contains("successfully installed");
    if out.status.success() || already_ok {
        Ok(format!("{package_id} ready"))
    } else {
        let snippet = combined
            .lines()
            .rev()
            .find(|l| !l.trim().is_empty())
            .unwrap_or("winget exited with an error")
            .trim()
            .to_string();
        Err(format!("{package_id}: {snippet}"))
    }
}

#[tauri::command]
async fn get_prerequisites_status(
    state: State<'_, AppState>,
) -> Result<(PrerequisitesStatus, HardwareCapabilities), String> {
    let b = state.backend.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let caps = b.refresh_capabilities();
        let status = build_prereq_status(&caps);
        (status, caps)
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
async fn install_prerequisite(
    state: State<'_, AppState>,
    component: String,
) -> Result<PrerequisiteInstallResult, String> {
    let b = state.backend.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let comp = component.trim().to_ascii_lowercase();
        let open_url = |url: &str| {
            let _ = std::process::Command::new("explorer.exe").arg(url).spawn();
        };

        let (ok, message) = match comp.as_str() {
            "asus-driver" => {
                open_url("https://www.asus.com/support/download-center/");
                (
                    true,
                    "Opened official ASUS Support Download Center — search your TUF model and install 'ASUS System Control Interface v3'.".to_string(),
                )
            }
            "pawnio" => {
                if let Some(winget) = find_winget_exe() {
                    match run_winget_install(&winget, "namazso.PawnIO") {
                        Ok(_) => {
                            std::thread::sleep(Duration::from_millis(900));
                            let probed = b.refresh_capabilities();
                            if probed.pawn_status == "available" {
                                (
                                    true,
                                    "PawnIO installed and active — real CPU package wattage & Ryzen undervolting are now unlocked!".to_string(),
                                )
                            } else {
                                (
                                    true,
                                    "PawnIO installer finished — restart Spellbook (or Windows if prompted by the kernel driver) to activate.".to_string(),
                                )
                            }
                        }
                        Err(err) => {
                            open_url("https://pawnio.eu/");
                            (
                                false,
                                format!("WinGet install couldn't complete ({err}). Opened pawnio.eu so you can run the official signed installer directly."),
                            )
                        }
                    }
                } else {
                    open_url("https://pawnio.eu/");
                    (
                        false,
                        "WinGet was not found on this PC — opened pawnio.eu so you can download the official signed PawnIO installer.".to_string(),
                    )
                }
            }
            "ytdlp" => {
                if let Some(winget) = find_winget_exe() {
                    match run_winget_install(&winget, "yt-dlp.yt-dlp") {
                        Ok(_) => (
                            find_media_tool("yt-dlp.exe").is_some(),
                            "yt-dlp installed and ready for YouTube startup clip trimming!".to_string(),
                        ),
                        Err(e) => (false, format!("Failed to install yt-dlp: {e}")),
                    }
                } else {
                    open_url("https://github.com/yt-dlp/yt-dlp/releases/latest");
                    (false, "WinGet not available — opened yt-dlp releases page.".to_string())
                }
            }
            "ffmpeg" => {
                if let Some(winget) = find_winget_exe() {
                    match run_winget_install(&winget, "Gyan.FFmpeg") {
                        Ok(_) => (
                            find_media_tool("ffmpeg.exe").is_some(),
                            "FFmpeg installed and ready for local & YouTube clip trimming!".to_string(),
                        ),
                        Err(e) => (false, format!("Failed to install FFmpeg: {e}")),
                    }
                } else {
                    open_url("https://www.gyan.dev/ffmpeg/builds/");
                    (false, "WinGet not available — opened official FFmpeg builds page.".to_string())
                }
            }
            "media-tools" => {
                if let Some(winget) = find_winget_exe() {
                    let mut notes = Vec::new();
                    let mut all_ok = true;
                    if find_media_tool("yt-dlp.exe").is_none() {
                        match run_winget_install(&winget, "yt-dlp.yt-dlp") {
                            Ok(_) => notes.push("yt-dlp installed".to_string()),
                            Err(e) => {
                                all_ok = false;
                                notes.push(format!("yt-dlp failed ({e})"));
                            }
                        }
                    } else {
                        notes.push("yt-dlp already ready".to_string());
                    }
                    if find_media_tool("ffmpeg.exe").is_none() {
                        match run_winget_install(&winget, "Gyan.FFmpeg") {
                            Ok(_) => notes.push("FFmpeg installed".to_string()),
                            Err(e) => {
                                all_ok = false;
                                notes.push(format!("FFmpeg failed ({e})"));
                            }
                        }
                    } else {
                        notes.push("FFmpeg already ready".to_string());
                    }
                    (all_ok, notes.join(" · "))
                } else {
                    open_url("https://github.com/yt-dlp/yt-dlp/releases/latest");
                    (
                        false,
                        "WinGet was not found on this PC — opened yt-dlp releases page for manual setup.".to_string(),
                    )
                }
            }
            _ => (false, format!("Unknown prerequisite component: {component}")),
        };

        let caps = b.refresh_capabilities();
        let status = build_prereq_status(&caps);
        PrerequisiteInstallResult {
            ok,
            message,
            status,
            capabilities: caps,
        }
    })
    .await
    .map_err(|e| e.to_string())
}

fn transcode_to_webview_intro(
    ffmpeg: &std::path::Path,
    src: &std::path::Path,
    dst: &std::path::Path,
    seek_secs: Option<f64>,
    duration_secs: f64,
) -> Result<u64, String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let dur = duration_secs.clamp(1.5, 20.0);
    let fade_out_start = (dur - 0.55).max(0.5);
    let tmp_out = dst.with_extension("new.mp4");
    let _ = std::fs::remove_file(&tmp_out);

    let mut cmd = std::process::Command::new(ffmpeg);
    cmd.arg("-y");
    if let Some(ss) = seek_secs {
        if ss > 0.05 {
            cmd.args(["-ss", &format!("{ss:.2}")]);
        }
    }
    cmd.arg("-i").arg(src);
    cmd.args([
        "-t",
        &format!("{dur:.2}"),
        "-vf",
        "scale=854:480:force_original_aspect_ratio=increase,crop=854:480,setsar=1",
        "-r",
        "30",
        "-c:v",
        "libx264",
        "-profile:v",
        "high",
        "-level",
        "4.1",
        "-pix_fmt",
        "yuv420p",
        "-crf",
        "23",
        "-preset",
        "fast",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-ac",
        "2",
        "-af",
        &format!("afade=t=in:st=0:d=0.18,afade=t=out:st={fade_out_start:.2}:d=0.55"),
        "-movflags",
        "+faststart",
    ]);
    cmd.arg(&tmp_out);
    cmd.args(["-loglevel", "error"]);
    cmd.creation_flags(CREATE_NO_WINDOW);

    let out = cmd
        .output()
        .map_err(|e| format!("Failed launching ffmpeg: {e}"))?;
    if !out.status.success() || !tmp_out.is_file() {
        // Retry without audio filter in case source video has no audio track
        let mut cmd2 = std::process::Command::new(ffmpeg);
        cmd2.arg("-y");
        if let Some(ss) = seek_secs {
            if ss > 0.05 {
                cmd2.args(["-ss", &format!("{ss:.2}")]);
            }
        }
        cmd2.arg("-i").arg(src);
        cmd2.args([
            "-t",
            &format!("{dur:.2}"),
            "-vf",
            "scale=854:480:force_original_aspect_ratio=increase,crop=854:480,setsar=1",
            "-r",
            "30",
            "-c:v",
            "libx264",
            "-profile:v",
            "high",
            "-level",
            "4.1",
            "-pix_fmt",
            "yuv420p",
            "-crf",
            "23",
            "-preset",
            "fast",
            "-an",
            "-movflags",
            "+faststart",
        ]);
        cmd2.arg(&tmp_out);
        cmd2.args(["-loglevel", "error"]);
        cmd2.creation_flags(CREATE_NO_WINDOW);
        let out2 = cmd2
            .output()
            .map_err(|e| format!("Failed launching ffmpeg (video-only): {e}"))?;
        if !out2.status.success() || !tmp_out.is_file() {
            let err_txt = String::from_utf8_lossy(&out2.stderr);
            let _ = std::fs::remove_file(&tmp_out);
            return Err(format!("ffmpeg encode failed: {}", err_txt.trim()));
        }
    }

    if let Some(parent) = dst.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    std::fs::rename(&tmp_out, dst).or_else(|_| {
        std::fs::copy(&tmp_out, dst)?;
        let _ = std::fs::remove_file(&tmp_out);
        Ok::<(), std::io::Error>(())
    }).map_err(|e| format!("Failed saving encoded intro clip: {e}"))?;

    let sz = std::fs::metadata(dst).map(|m| m.len()).unwrap_or(0);
    Ok(sz / 1024)
}

#[tauri::command]
async fn get_startup_video_info(theme: String) -> Result<StartupVideoInfo, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let p = intro_video_path(&theme);
        let size_kb = std::fs::metadata(&p).map(|m| m.len() / 1024).unwrap_or(0);
        StartupVideoInfo {
            exists: p.is_file() && size_kb >= 16,
            size_kb,
            has_ytdlp: find_media_tool("yt-dlp.exe").is_some(),
            has_ffmpeg: find_media_tool("ffmpeg.exe").is_some(),
        }
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
async fn import_startup_video(
    theme: String,
    start_secs: Option<f64>,
    duration_secs: Option<f64>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let script = r#"Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.OpenFileDialog; $d.Title = 'Select Custom Startup Intro Video'; $d.Filter = 'Video Files (*.mp4;*.mkv;*.webm;*.mov;*.avi)|*.mp4;*.mkv;*.webm;*.mov;*.avi'; $d.Multiselect = $false; if ($d.ShowDialog() -eq 'OK') { $d.FileName }"#;
        let out = std::process::Command::new("powershell.exe")
            .args(["-NoProfile", "-STA", "-Command", script])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("File dialog failed: {e}"))?;
        let picked = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if picked.is_empty() {
            return Ok(String::new());
        }
        let src = std::path::Path::new(&picked);
        let dst = intro_video_path(&theme);
        if let Some(parent) = dst.parent() {
            let _ = std::fs::create_dir_all(parent);
        }

        let start = start_secs.unwrap_or(0.0).max(0.0);
        let dur = duration_secs.unwrap_or(6.0).clamp(1.5, 20.0);
        if let Some(ffmpeg) = find_media_tool("ffmpeg.exe") {
            let kb = transcode_to_webview_intro(&ffmpeg, src, &dst, Some(start), dur)?;
            return Ok(format!(
                "Saved trimmed {dur:.1}s clip ({kb} KB, H.264+AAC) for \"{theme}\"!"
            ));
        }

        let meta = std::fs::metadata(src).map_err(|e| format!("Cannot read selected video: {e}"))?;
        if meta.len() > 18_000_000 {
            return Err("Clip is larger than 18 MB and ffmpeg was not found to trim it.".to_string());
        }
        std::fs::copy(src, &dst).map_err(|e| format!("Failed saving intro clip: {e}"))?;
        Ok(format!(
            "Saved custom clip ({} KB) for \"{theme}\"!",
            meta.len() / 1024
        ))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn import_startup_video_youtube(
    theme: String,
    url: String,
    start_secs: f64,
    duration_secs: f64,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;

        let trimmed_url = url.trim();
        if !(trimmed_url.starts_with("https://") || trimmed_url.starts_with("http://")) {
            return Err("Please paste a valid YouTube or video URL starting with https://".to_string());
        }
        let ytdlp = find_media_tool("yt-dlp.exe")
            .ok_or_else(|| "yt-dlp.exe was not found on PATH or WinGet Links.".to_string())?;
        let ffmpeg = find_media_tool("ffmpeg.exe")
            .ok_or_else(|| "ffmpeg.exe was not found on PATH or WinGet Links.".to_string())?;

        let start = start_secs.max(0.0);
        let dur = duration_secs.clamp(1.5, 20.0);
        let dl_end = start + dur + 0.5;

        let dst = intro_video_path(&theme);
        let tmp_dir = dst
            .parent()
            .unwrap_or_else(|| std::path::Path::new("."))
            .join("_custom_yt");
        let _ = std::fs::create_dir_all(&tmp_dir);
        let raw_file = tmp_dir.join(format!("{}_raw.mp4", theme.replace(['/', '\\'], "_")));
        let _ = std::fs::remove_file(&raw_file);

        let section = format!("*{start:.1}-{dl_end:.1}");
        let mut dl_cmd = std::process::Command::new(&ytdlp);
        if let Some(ff_dir) = ffmpeg.parent() {
            dl_cmd.arg("--ffmpeg-location").arg(ff_dir);
        }
        dl_cmd.args([
            trimmed_url,
            "-f",
            "bestvideo[height<=720][ext=mp4]+bestaudio[ext=m4a]/best[height<=720][ext=mp4]/best[height<=720]",
            "--download-sections",
            &section,
            "--force-keyframes-at-cuts",
            "--merge-output-format",
            "mp4",
            "--no-playlist",
            "--no-warnings",
            "-o",
        ]);
        dl_cmd.arg(&raw_file);
        dl_cmd.creation_flags(CREATE_NO_WINDOW);

        let dl_out = dl_cmd
            .output()
            .map_err(|e| format!("Failed starting yt-dlp: {e}"))?;
        if !dl_out.status.success() || !raw_file.is_file() {
            let err_txt = String::from_utf8_lossy(&dl_out.stderr);
            let _ = std::fs::remove_file(&raw_file);
            return Err(format!(
                "Could not download YouTube section: {}",
                err_txt.lines().last().unwrap_or("Check URL or connection")
            ));
        }

        let kb = transcode_to_webview_intro(&ffmpeg, &raw_file, &dst, None, dur);
        let _ = std::fs::remove_file(&raw_file);
        let kb = kb?;
        Ok(format!(
            "Saved {dur:.1}s YouTube clip ({kb} KB, H.264+AAC) for \"{theme}\"!"
        ))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn clear_startup_video(theme: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let p = intro_video_path(&theme);
        if p.exists() {
            let _ = std::fs::remove_file(&p);
            Ok(true)
        } else {
            Ok(false)
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn get_mic_muted(state: State<'_, AppState>) -> Result<bool, String> {
    let b = state.backend.clone();
    tauri::async_runtime::spawn_blocking(move || b.is_mic_muted())
        .await
        .map_err(|e| e.to_string())
}

pub fn run(start_minimized: bool) {
    env_logger::init();
    std::panic::set_hook(Box::new(|info| {
        spellbook_core::append_log(&format!("PANIC: {info}"));
    }));

    let backend = Arc::new(SpellbookBackend::new());
    let initial_hotkeys = backend.get_config().hotkeys;

    let close_backend = backend.clone();
    let bg_backend = backend.clone();
    let light_backend = backend.clone();
    let hk_backend = backend.clone();

    tauri::Builder::default()
        .on_window_event(move |window, event| {
            let label = window.label();
            match event {
                WindowEvent::CloseRequested { api, .. } if label == "main" => {
                    let cfg = close_backend.get_config();
                    if cfg.minimize_to_tray {
                        api.prevent_close();
                        let _ = window.emit("stop-startup-animation", true);
                        let _ = window.emit("window-visibility", false);
                        let _ = window.hide();
                        schedule_main_hibernation(window.app_handle().clone(), 45);
                    } else {
                        QUITTING.store(true, Ordering::SeqCst);
                    }
                }
                _ => {}
            }
        })
        .setup(move |app| {
            let hk_app = app.handle().clone();
            let hotkeys = Arc::new(HotkeyManager::start(initial_hotkeys, move |action| {
                let app_h = hk_app.clone();
                let b = hk_backend.clone();
                tauri::async_runtime::spawn_blocking(move || {
                    let snap = b.cached_telemetry();
                    let cfg = b.get_config();
                    match action {
                        HotkeyAction::ToggleWindow => {
                            toggle_main_window_off_thread(&app_h, true, cfg.startup_animation)
                        }
                        HotkeyAction::CyclePerformance => {
                            let next = match cfg.performance_mode {
                                PerformanceMode::Silent => PerformanceMode::Balanced,
                                PerformanceMode::Balanced | PerformanceMode::Custom => {
                                    PerformanceMode::Turbo
                                }
                                PerformanceMode::Turbo => PerformanceMode::Silent,
                            };
                            let updated = b.set_performance_mode(next);
                            let pct = match next {
                                PerformanceMode::Silent => 33,
                                PerformanceMode::Balanced | PerformanceMode::Custom => 66,
                                PerformanceMode::Turbo => 100,
                            };
                            let _ = app_h.emit("config-changed", &updated);
                            emit_toast(
                                &app_h,
                                &updated,
                                snap.is_fullscreen_active,
                                CoalescedToast {
                                    key: "performance_mode".into(),
                                    category: "power".into(),
                                    title: format!("Power Profile: {next:?}"),
                                    detail: "Applied firmware & Windows power overlay".into(),
                                    progress_pct: Some(pct),
                                    target_page: "performance".into(),
                                },
                            );
                        }
                        HotkeyAction::CycleGpu => {
                            let next = match cfg.gpu_mode {
                                GpuMode::Eco => GpuMode::Standard,
                                GpuMode::Standard => GpuMode::Optimized,
                                GpuMode::Optimized => GpuMode::Eco,
                                GpuMode::Ultimate => GpuMode::Standard,
                            };
                            let (updated, detail) = b.set_gpu_mode(next);
                            let _ = app_h.emit("config-changed", &updated);
                            emit_toast(
                                &app_h,
                                &updated,
                                snap.is_fullscreen_active,
                                CoalescedToast {
                                    key: "gpu_mode".into(),
                                    category: "display".into(),
                                    title: format!("GPU Mode: {:?}", updated.gpu_mode),
                                    detail,
                                    progress_pct: None,
                                    target_page: "display".into(),
                                },
                            );
                        }
                        HotkeyAction::ToggleRefreshRate => {
                            let disp = spellbook_core::display::query_primary_display();
                            let target = if disp.current_hz > 75 {
                                60
                            } else {
                                *disp.available_hz.last().unwrap_or(&144)
                            };
                            if let Ok(info) = b.set_refresh_rate(target) {
                                let _ = app_h.emit("display-changed", &info);
                                emit_toast(
                                    &app_h,
                                    &cfg,
                                    snap.is_fullscreen_active,
                                    CoalescedToast {
                                        key: "display_hz".into(),
                                        category: "display".into(),
                                        title: format!("Display Refresh: {} Hz", info.current_hz),
                                        detail: format!("{}×{}", info.width, info.height),
                                        progress_pct: Some(if info.current_hz > 75 {
                                            100
                                        } else {
                                            45
                                        }),
                                        target_page: "display".into(),
                                    },
                                );
                            }
                        }
                        HotkeyAction::CycleLightBrightness => {
                            if let Ok(updated) = b.step_keyboard_brightness(4) {
                                let lvl = updated.aura.brightness;
                                let _ = app_h.emit("config-changed", &updated);
                                emit_toast(
                                    &app_h,
                                    &updated,
                                    snap.is_fullscreen_active,
                                    CoalescedToast {
                                        key: "light_brightness".into(),
                                        category: "light".into(),
                                        title: format!(
                                            "Keyboard Light: {}",
                                            brightness_label(lvl)
                                        ),
                                        detail: format!(
                                            "Brightness {lvl}/3 · {}",
                                            light_mode_label(updated.aura.mode)
                                        ),
                                        progress_pct: Some(if lvl == 3 { 100 } else { lvl * 33 }),
                                        target_page: "lighting".into(),
                                    },
                                );
                            }
                        }
                        HotkeyAction::ToggleHud => {
                            let mut hud = cfg.hud.clone();
                            hud.enabled = !hud.enabled;
                            hud.move_mode = false;
                            let updated = b.set_hud_config(hud);
                            sync_hud_window_off_thread(&app_h, &b);
                            let _ = app_h.emit("config-changed", &updated);
                            emit_toast(
                                &app_h,
                                &updated,
                                snap.is_fullscreen_active,
                                CoalescedToast {
                                    key: "hud_toggle".into(),
                                    category: "display".into(),
                                    title: if updated.hud.enabled {
                                        "Floating HUD: On".into()
                                    } else {
                                        "Floating HUD: Hidden".into()
                                    },
                                    detail: "Theme-reactive telemetry strip".into(),
                                    progress_pct: None,
                                    target_page: "display".into(),
                                },
                            );
                        }
                        HotkeyAction::ToggleBatteryCap => {
                            let next = match cfg.charge_limit_percent {
                                0..=65 => 80,
                                66..=85 => 100,
                                _ => 60,
                            };
                            let updated = b.set_battery_limit(next);
                            let _ = app_h.emit("config-changed", &updated);
                            emit_toast(
                                &app_h,
                                &updated,
                                snap.is_fullscreen_active,
                                CoalescedToast {
                                    key: "battery_cap".into(),
                                    category: "devices".into(),
                                    title: format!("Battery Cap: {next}%"),
                                    detail: format!("Stops charging at {next}%"),
                                    progress_pct: Some(next),
                                    target_page: "battery".into(),
                                },
                            );
                        }
                    }
                });
            }));

            app.manage(AppState {
                backend: backend.clone(),
                hotkeys,
                latest_toast: Mutex::new(None),
            });

            let launch_hidden = start_minimized || backend.get_config().start_minimized;
            if launch_hidden {
                if let Some(win) = app.get_webview_window("main") {
                    hide_window_force(&win);
                }
                // Free WebView2 GPU process quickly after minimized boot (~18 MB RAM, 0% iGPU usage)
                schedule_main_hibernation(app.handle().clone(), 15);
            } else if let Some(win) = app.get_webview_window("main") {
                show_and_focus_window(&win);
                schedule_post_open_memory_trim();
            }

            // Only initialize Floating HUD if the user actually has it enabled (never pre-warm
            // unused toast/hud WebView2 processes that would waste ~50+ MB of idle RAM!).
            let warm_app = app.handle().clone();
            let warm_backend = backend.clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(Duration::from_millis(850)).await;
                let _ = tauri::async_runtime::spawn_blocking(move || {
                    if warm_backend.get_config().hud.enabled {
                        sync_hud_window_off_thread(&warm_app, &warm_backend);
                    }
                })
                .await;
            });

            // Start ASUS Hardware Fn-Key Listener (WMI `AsusAtkWmiEvent` + HID `0x5A`)
            let hw_app = app.handle().clone();
            let hw_backend = backend.clone();
            asus_events::start_listener(move |ev, raw_id| {
                let app_h = hw_app.clone();
                let b = hw_backend.clone();
                tauri::async_runtime::spawn_blocking(move || {
                    let snap = b.cached_telemetry();
                    match ev {
                        AsusHwEvent::BacklightDown
                        | AsusHwEvent::BacklightUp
                        | AsusHwEvent::BacklightCycle => {
                            let delta = match ev {
                                AsusHwEvent::BacklightDown => -1,
                                AsusHwEvent::BacklightUp => 1,
                                _ => 4,
                            };
                            if let Ok(updated) = b.step_keyboard_brightness(delta) {
                                let lvl = updated.aura.brightness;
                                let _ = app_h.emit("config-changed", &updated);
                                emit_toast(
                                    &app_h,
                                    &updated,
                                    snap.is_fullscreen_active,
                                    CoalescedToast {
                                        key: "light_brightness".into(),
                                        category: "light".into(),
                                        title: format!(
                                            "Keyboard Light: {}",
                                            brightness_label(lvl)
                                        ),
                                        detail: format!(
                                            "Brightness {lvl}/3 · {}",
                                            light_mode_label(updated.aura.mode)
                                        ),
                                        progress_pct: Some(if lvl == 3 { 100 } else { lvl * 33 }),
                                        target_page: "lighting".into(),
                                    },
                                );
                            }
                        }
                        AsusHwEvent::LightModePrev | AsusHwEvent::LightModeNext => {
                            let delta = if ev == AsusHwEvent::LightModePrev {
                                -1
                            } else {
                                1
                            };
                            if let Ok(updated) = b.cycle_light_mode(delta) {
                                let _ = app_h.emit("config-changed", &updated);
                                emit_toast(
                                    &app_h,
                                    &updated,
                                    snap.is_fullscreen_active,
                                    CoalescedToast {
                                        key: "light_mode".into(),
                                        category: "light".into(),
                                        title: format!(
                                            "Light Effect: {}",
                                            light_mode_label(updated.aura.mode)
                                        ),
                                        detail: format!(
                                            "Brightness {} · Speed {:?}",
                                            brightness_label(updated.aura.brightness),
                                            updated.aura.speed
                                        ),
                                        progress_pct: None,
                                        target_page: "lighting".into(),
                                    },
                                );
                            }
                        }
                        AsusHwEvent::CycleVisual => {
                            if let Ok(updated) = b.cycle_visual_mode() {
                                let _ = app_h.emit("config-changed", &updated);
                                emit_toast(
                                    &app_h,
                                    &updated,
                                    snap.is_fullscreen_active,
                                    CoalescedToast {
                                        key: "game_visual".into(),
                                        category: "display".into(),
                                        title: format!(
                                            "GameVisual: {}",
                                            updated.visual_mode.display_name()
                                        ),
                                        detail: format!(
                                            "Colour Temp: {} ({})",
                                            color_temp_label(updated.color_temp),
                                            updated.color_temp
                                        ),
                                        progress_pct: None,
                                        target_page: "display".into(),
                                    },
                                );
                            }
                        }
                        AsusHwEvent::CyclePerformance => {
                            let cfg = b.get_config();
                            let next = match cfg.performance_mode {
                                PerformanceMode::Silent => PerformanceMode::Balanced,
                                PerformanceMode::Balanced | PerformanceMode::Custom => {
                                    PerformanceMode::Turbo
                                }
                                PerformanceMode::Turbo => PerformanceMode::Silent,
                            };
                            let updated = b.set_performance_mode(next);
                            let pct = match next {
                                PerformanceMode::Silent => 33,
                                PerformanceMode::Balanced | PerformanceMode::Custom => 66,
                                PerformanceMode::Turbo => 100,
                            };
                            let _ = app_h.emit("config-changed", &updated);
                            emit_toast(
                                &app_h,
                                &updated,
                                snap.is_fullscreen_active,
                                CoalescedToast {
                                    key: "performance_mode".into(),
                                    category: "power".into(),
                                    title: format!("Power Profile: {next:?}"),
                                    detail: "Applied via Fn+F5 firmware shortcut".into(),
                                    progress_pct: Some(pct),
                                    target_page: "performance".into(),
                                },
                            );
                        }
                        AsusHwEvent::ToggleApp => {
                            let cfg = b.get_config();
                            toggle_main_window_off_thread(&app_h, true, cfg.startup_animation);
                        }
                        AsusHwEvent::TouchpadToggled => {
                            std::thread::sleep(Duration::from_millis(180));
                            let (enabled, updated) = b.sync_touchpad_from_os();
                            let _ = app_h.emit("config-changed", &updated);
                            emit_toast(
                                &app_h,
                                &updated,
                                snap.is_fullscreen_active,
                                CoalescedToast {
                                    key: "touchpad".into(),
                                    category: "devices".into(),
                                    title: if enabled {
                                        "Touchpad: On".into()
                                    } else {
                                        "Touchpad: Off".into()
                                    },
                                    detail: "Precision TouchPad state updated".into(),
                                    progress_pct: None,
                                    target_page: "devices".into(),
                                },
                            );
                        }
                        AsusHwEvent::FnLockToggled => {
                            let cfg = b.get_config();
                            let next = !cfg.fn_lock;
                            let updated =
                                b.set_system_flags(next, cfg.boot_sound, None, None, None, None);
                            let _ = app_h.emit("config-changed", &updated);
                            emit_toast(
                                &app_h,
                                &updated,
                                snap.is_fullscreen_active,
                                CoalescedToast {
                                    key: "fn_lock".into(),
                                    category: "devices".into(),
                                    title: if next {
                                        "Fn-Lock: On".into()
                                    } else {
                                        "Fn-Lock: Off".into()
                                    },
                                    detail: "Function row mode toggled".into(),
                                    progress_pct: None,
                                    target_page: "devices".into(),
                                },
                            );
                        }
                        AsusHwEvent::WinLockToggled => {
                            let cfg = b.get_config();
                            emit_toast(
                                &app_h,
                                &cfg,
                                snap.is_fullscreen_active,
                                CoalescedToast {
                                    key: "win_lock".into(),
                                    category: "devices".into(),
                                    title: "Win-Lock Toggled".into(),
                                    detail: "Windows key lock switched".into(),
                                    progress_pct: None,
                                    target_page: "devices".into(),
                                },
                            );
                        }
                        AsusHwEvent::ScreenBrightnessDown | AsusHwEvent::ScreenBrightnessUp => {
                            std::thread::sleep(Duration::from_millis(120));
                            let pct = spellbook_core::system_info::get_lcd_brightness()
                                .unwrap_or_else(|| b.get_config().screen_brightness);
                            let updated = b.set_screen_brightness(pct);
                            let _ = app_h.emit("config-changed", &updated);
                            emit_toast(
                                &app_h,
                                &updated,
                                snap.is_fullscreen_active,
                                CoalescedToast {
                                    key: "screen_brightness".into(),
                                    category: "display".into(),
                                    title: format!("Screen Brightness: {pct}%"),
                                    detail: "Internal panel backlight".into(),
                                    progress_pct: Some(pct),
                                    target_page: "display".into(),
                                },
                            );
                        }
                        AsusHwEvent::ChargerEvent => {
                            std::thread::sleep(Duration::from_millis(300));
                            let (ps, battery_pct, is_fs) = b.read_power_status_fast();
                            let cfg = b.get_config();
                            let on_ac = !matches!(
                                ps,
                                spellbook_core::telemetry::PowerSource::Battery
                            );
                            emit_toast(
                                &app_h,
                                &cfg,
                                is_fs,
                                CoalescedToast {
                                    key: "charger".into(),
                                    category: "power".into(),
                                    title: if on_ac {
                                        "AC Power Connected".into()
                                    } else {
                                        "Running on Battery".into()
                                    },
                                    detail: format!(
                                        "Battery Cap {}% active",
                                        cfg.charge_limit_percent
                                    ),
                                    progress_pct: battery_pct,
                                    target_page: "battery".into(),
                                },
                            );
                        }
                        AsusHwEvent::MicMuteKey => {
                            let cfg = b.get_config();
                            match b.toggle_mic_mute() {
                                Ok(muted) => {
                                    emit_toast(
                                        &app_h,
                                        &cfg,
                                        snap.is_fullscreen_active,
                                        CoalescedToast {
                                            key: "mic_mute".into(),
                                            category: "devices".into(),
                                            title: if muted {
                                                "Microphone: Muted".into()
                                            } else {
                                                "Microphone: Unmuted".into()
                                            },
                                            detail: if muted {
                                                "Capture device muted (M3)".into()
                                            } else {
                                                "Capture device live (M3)".into()
                                            },
                                            progress_pct: Some(if muted { 0 } else { 100 }),
                                            target_page: "devices".into(),
                                        },
                                    );
                                }
                                Err(err) => {
                                    emit_toast(
                                        &app_h,
                                        &cfg,
                                        snap.is_fullscreen_active,
                                        CoalescedToast {
                                            key: "mic_mute".into(),
                                            category: "devices".into(),
                                            title: "Microphone Toggle Failed".into(),
                                            detail: err,
                                            progress_pct: None,
                                            target_page: "devices".into(),
                                        },
                                    );
                                }
                            }
                        }
                        AsusHwEvent::CalculatorKey => {
                            let _ = std::process::Command::new("calc.exe").spawn();
                        }
                        AsusHwEvent::PowerStateNotice => {}
                        AsusHwEvent::Unknown(code) => {
                            let _ = raw_id;
                            let _ = code;
                        }
                    }
                });
            });

            // Start low-level keyboard hook unconditionally for Num Lock / Caps Lock OSD popups
            // (and Keypress Ripple timing)
            let lock_app = app.handle().clone();
            let lock_backend = backend.clone();
            light_engine::start_keyboard_hook(move |kind, is_on| {
                let ah = lock_app.clone();
                let b = lock_backend.clone();
                tauri::async_runtime::spawn_blocking(move || {
                    let cfg = b.get_config();
                    let snap = b.cached_telemetry();
                    let (key, title, detail) = match kind {
                        LockKeyKind::NumLock => (
                            "num_lock",
                            if is_on { "Num Lock: On" } else { "Num Lock: Off" },
                            if is_on {
                                "Numeric keypad active"
                            } else {
                                "Navigation keys active"
                            },
                        ),
                        LockKeyKind::CapsLock => (
                            "caps_lock",
                            if is_on { "Caps Lock: On" } else { "Caps Lock: Off" },
                            if is_on {
                                "Uppercase lock enabled"
                            } else {
                                "Normal case typing"
                            },
                        ),
                    };
                    emit_toast(
                        &ah,
                        &cfg,
                        snap.is_fullscreen_active,
                        CoalescedToast {
                            key: key.into(),
                            category: "devices".into(),
                            title: title.into(),
                            detail: detail.into(),
                            progress_pct: Some(if is_on { 100 } else { 0 }),
                            target_page: "devices".into(),
                        },
                    );
                });
            });

            // Listen for single-instance relaunch events (`Local\SpellbookShowEvent`)
            let show_handle = app.handle().clone();
            std::thread::spawn(move || unsafe {
                if let Ok(evt) = CreateEventW(None, false, false, w!("Local\\SpellbookShowEvent")) {
                    loop {
                        WaitForSingleObject(evt, INFINITE);
                        let h = show_handle.clone();
                        tauri::async_runtime::spawn_blocking(move || {
                            show_or_recreate_main_window_off_thread(&h);
                        });
                    }
                }
            });

            // Register Software Fn-Lock F1-F10 handler (ensures Fn-Lock works on TUF A16 even when EC doesn't latch)
            let fn_app = app.handle().clone();
            let fn_backend = backend.clone();
            light_engine::register_fn_lock_handler(move |act| {
                let ah = fn_app.clone();
                let b = fn_backend.clone();
                tauri::async_runtime::spawn_blocking(move || {
                    let snap = b.cached_telemetry();
                    let cfg = b.get_config();
                    match act {
                        light_engine::FnLockAction::VolumeMute => {
                            emit_toast(
                                &ah,
                                &cfg,
                                snap.is_fullscreen_active,
                                CoalescedToast {
                                    key: "volume_mute".into(),
                                    category: "devices".into(),
                                    title: "Audio Mute Toggled".into(),
                                    detail: "Fn-Lock F1 shortcut".into(),
                                    progress_pct: None,
                                    target_page: "devices".into(),
                                },
                            );
                        }
                        light_engine::FnLockAction::KbLightDown | light_engine::FnLockAction::KbLightUp => {
                            let delta = if act == light_engine::FnLockAction::KbLightUp { 1 } else { -1 };
                            if let Ok(updated) = b.step_keyboard_brightness(delta) {
                                let lvl = updated.aura.brightness;
                                let _ = ah.emit("config-changed", &updated);
                                emit_toast(
                                    &ah,
                                    &updated,
                                    snap.is_fullscreen_active,
                                    CoalescedToast {
                                        key: "light_brightness".into(),
                                        category: "light".into(),
                                        title: format!("Keyboard Light: {}", brightness_label(lvl)),
                                        detail: format!("Fn-Lock · Level {lvl}/3"),
                                        progress_pct: Some(if lvl == 3 { 100 } else { lvl * 33 }),
                                        target_page: "lighting".into(),
                                    },
                                );
                            }
                        }
                        light_engine::FnLockAction::CycleLightMode => {
                            if let Ok(updated) = b.cycle_light_mode(1) {
                                let _ = ah.emit("config-changed", &updated);
                                emit_toast(
                                    &ah,
                                    &updated,
                                    snap.is_fullscreen_active,
                                    CoalescedToast {
                                        key: "light_mode".into(),
                                        category: "light".into(),
                                        title: format!("Light Effect: {}", light_mode_label(updated.aura.mode)),
                                        detail: "Fn-Lock F4 shortcut".into(),
                                        progress_pct: None,
                                        target_page: "lighting".into(),
                                    },
                                );
                            }
                        }
                        light_engine::FnLockAction::CyclePerformance => {
                            let next = match cfg.performance_mode {
                                PerformanceMode::Silent => PerformanceMode::Balanced,
                                PerformanceMode::Balanced | PerformanceMode::Custom => PerformanceMode::Turbo,
                                PerformanceMode::Turbo => PerformanceMode::Silent,
                            };
                            let updated = b.set_performance_mode(next);
                            let _ = ah.emit("config-changed", &updated);
                            emit_toast(
                                &ah,
                                &updated,
                                snap.is_fullscreen_active,
                                CoalescedToast {
                                    key: "performance_mode".into(),
                                    category: "power".into(),
                                    title: format!("Power Profile: {next:?}"),
                                    detail: "Fn-Lock F5 shortcut".into(),
                                    progress_pct: Some(match next {
                                        PerformanceMode::Silent => 33,
                                        PerformanceMode::Balanced | PerformanceMode::Custom => 66,
                                        PerformanceMode::Turbo => 100,
                                    }),
                                    target_page: "performance".into(),
                                },
                            );
                        }
                        light_engine::FnLockAction::BrightnessDown | light_engine::FnLockAction::BrightnessUp => {
                            let cur = spellbook_core::system_info::get_lcd_brightness().unwrap_or(cfg.screen_brightness);
                            let next = if act == light_engine::FnLockAction::BrightnessUp {
                                cur.saturating_add(10).min(100)
                            } else {
                                cur.saturating_sub(10).max(5)
                            };
                            let updated = b.set_screen_brightness(next);
                            let _ = ah.emit("config-changed", &updated);
                            emit_toast(
                                &ah,
                                &updated,
                                snap.is_fullscreen_active,
                                CoalescedToast {
                                    key: "screen_brightness".into(),
                                    category: "display".into(),
                                    title: format!("Screen Brightness: {next}%"),
                                    detail: "Fn-Lock F7/F8 shortcut".into(),
                                    progress_pct: Some(next),
                                    target_page: "display".into(),
                                },
                            );
                        }
                        light_engine::FnLockAction::ToggleTouchpad => {
                            let next = !cfg.touchpad_enabled;
                            let updated = b.set_system_flags(cfg.fn_lock, cfg.boot_sound, Some(next), None, None, None);
                            let _ = ah.emit("config-changed", &updated);
                            emit_toast(
                                &ah,
                                &updated,
                                snap.is_fullscreen_active,
                                CoalescedToast {
                                    key: "touchpad".into(),
                                    category: "devices".into(),
                                    title: if next { "Touchpad: Enabled".into() } else { "Touchpad: Disabled".into() },
                                    detail: "Fn-Lock F10 shortcut".into(),
                                    progress_pct: Some(if next { 100 } else { 0 }),
                                    target_page: "devices".into(),
                                },
                            );
                        }
                    }
                });
            });

            // Explicitly embed Spellbook icon into both Main Window & System Tray
            let embedded_icon = tauri::image::Image::from_bytes(include_bytes!("../icons/icon.png")).ok();
            if let (Some(win), Some(ico)) = (app.get_webview_window("main"), embedded_icon.clone()) {
                let _ = win.set_icon(ico);
            }

            // System tray: left-click toggles main Spellbook panel; right-click offers G-Helper quick controls
            let show_i = MenuItem::with_id(app, "show", "Open Spellbook", true, None::<&str>)?;
            let sep1 = PredefinedMenuItem::separator(app)?;
            let silent_i = MenuItem::with_id(app, "mode_silent", "Power: Silent", true, None::<&str>)?;
            let balanced_i =
                MenuItem::with_id(app, "mode_balanced", "Power: Balanced", true, None::<&str>)?;
            let turbo_i = MenuItem::with_id(app, "mode_turbo", "Power: Turbo", true, None::<&str>)?;
            let sep2 = PredefinedMenuItem::separator(app)?;
            let gpu_eco_i = MenuItem::with_id(app, "gpu_eco", "GPU: Eco (iGPU Only)", true, None::<&str>)?;
            let gpu_std_i = MenuItem::with_id(app, "gpu_standard", "GPU: Standard (Hybrid)", true, None::<&str>)?;
            let gpu_opt_i = MenuItem::with_id(app, "gpu_optimized", "GPU: Optimized (Auto)", true, None::<&str>)?;
            let sep3 = PredefinedMenuItem::separator(app)?;
            let cap_60_i = MenuItem::with_id(app, "cap_60", "Battery Cap: 60%", true, None::<&str>)?;
            let cap_80_i = MenuItem::with_id(app, "cap_80", "Battery Cap: 80%", true, None::<&str>)?;
            let cap_100_i = MenuItem::with_id(app, "cap_100", "Battery Cap: 100%", true, None::<&str>)?;
            let sep4 = PredefinedMenuItem::separator(app)?;
            let hud_i = MenuItem::with_id(app, "toggle_hud", "Toggle Floating HUD", true, None::<&str>)?;
            let quit_i = MenuItem::with_id(app, "quit", "Quit Spellbook", true, None::<&str>)?;
            let menu = Menu::with_items(
                app,
                &[
                    &show_i, &sep1, &silent_i, &balanced_i, &turbo_i, &sep2, &gpu_eco_i,
                    &gpu_std_i, &gpu_opt_i, &sep3, &cap_60_i, &cap_80_i, &cap_100_i, &sep4,
                    &hud_i, &quit_i,
                ],
            )?;

            let tray_backend = bg_backend.clone();
            let mut tray_builder = TrayIconBuilder::new()
                .tooltip("Spellbook — Left-click Open/Hide · Right-click Menu")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        if !claim_tray_left_click() {
                            return;
                        }
                        let ah = tray.app_handle().clone();
                        tauri::async_runtime::spawn_blocking(move || {
                            toggle_main_window_off_thread(&ah, false, false);
                        });
                    }
                })
                .on_menu_event(move |app, event| {
                    let ah = app.clone();
                    let b = tray_backend.clone();
                    let id = event.id.as_ref().to_string();
                    if id == "quit" {
                        QUITTING.store(true, Ordering::SeqCst);
                        app.exit(0);
                        return;
                    }
                    tauri::async_runtime::spawn_blocking(move || match id.as_str() {
                        "show" => show_or_recreate_main_window_off_thread(&ah),
                        "mode_silent" => {
                            let updated = b.set_performance_mode(PerformanceMode::Silent);
                            let _ = ah.emit("config-changed", &updated);
                            emit_toast(
                                &ah,
                                &updated,
                                false,
                                CoalescedToast {
                                    key: "performance_mode".into(),
                                    category: "power".into(),
                                    title: "Power Profile: Silent".into(),
                                    detail: "Quiet acoustics & cool operation".into(),
                                    progress_pct: Some(33),
                                    target_page: "performance".into(),
                                },
                            );
                        }
                        "mode_balanced" => {
                            let updated = b.set_performance_mode(PerformanceMode::Balanced);
                            let _ = ah.emit("config-changed", &updated);
                            emit_toast(
                                &ah,
                                &updated,
                                false,
                                CoalescedToast {
                                    key: "performance_mode".into(),
                                    category: "power".into(),
                                    title: "Power Profile: Balanced".into(),
                                    detail: "Adaptive daily performance".into(),
                                    progress_pct: Some(66),
                                    target_page: "performance".into(),
                                },
                            );
                        }
                        "mode_turbo" => {
                            let updated = b.set_performance_mode(PerformanceMode::Turbo);
                            let _ = ah.emit("config-changed", &updated);
                            emit_toast(
                                &ah,
                                &updated,
                                false,
                                CoalescedToast {
                                    key: "performance_mode".into(),
                                    category: "power".into(),
                                    title: "Power Profile: Turbo".into(),
                                    detail: "Maximum cooling & power limits".into(),
                                    progress_pct: Some(100),
                                    target_page: "performance".into(),
                                },
                            );
                        }
                        "gpu_eco" | "gpu_standard" | "gpu_optimized" => {
                            let target = match id.as_str() {
                                "gpu_eco" => GpuMode::Eco,
                                "gpu_optimized" => GpuMode::Optimized,
                                _ => GpuMode::Standard,
                            };
                            let (updated, detail) = b.set_gpu_mode(target);
                            let _ = ah.emit("config-changed", &updated);
                            emit_toast(
                                &ah,
                                &updated,
                                false,
                                CoalescedToast {
                                    key: "gpu_mode".into(),
                                    category: "display".into(),
                                    title: format!("GPU Mode: {:?}", updated.gpu_mode),
                                    detail,
                                    progress_pct: None,
                                    target_page: "display".into(),
                                },
                            );
                        }
                        "cap_60" | "cap_80" | "cap_100" => {
                            let pct = match id.as_str() {
                                "cap_60" => 60,
                                "cap_100" => 100,
                                _ => 80,
                            };
                            let updated = b.set_battery_limit(pct);
                            let _ = ah.emit("config-changed", &updated);
                            emit_toast(
                                &ah,
                                &updated,
                                false,
                                CoalescedToast {
                                    key: "battery_cap".into(),
                                    category: "devices".into(),
                                    title: format!("Battery Cap: {pct}%"),
                                    detail: format!("Stops charging at {pct}%"),
                                    progress_pct: Some(pct),
                                    target_page: "battery".into(),
                                },
                            );
                        }
                        "toggle_hud" => {
                            let mut hud = b.get_config().hud;
                            hud.enabled = !hud.enabled;
                            hud.move_mode = false;
                            let updated = b.set_hud_config(hud);
                            sync_hud_window_off_thread(&ah, &b);
                            let _ = ah.emit("config-changed", &updated);
                            emit_toast(
                                &ah,
                                &updated,
                                false,
                                CoalescedToast {
                                    key: "hud_toggle".into(),
                                    category: "display".into(),
                                    title: if updated.hud.enabled {
                                        "Floating HUD: On".into()
                                    } else {
                                        "Floating HUD: Hidden".into()
                                    },
                                    detail: "Theme-reactive telemetry strip".into(),
                                    progress_pct: None,
                                    target_page: "display".into(),
                                },
                            );
                        }
                        _ => {}
                    });
                });
            if let Some(icon) = embedded_icon.or_else(|| app.default_window_icon().cloned()) {
                tray_builder = tray_builder.icon(icon);
            }
            let _tray = tray_builder.build(app)?;

            // Live 1 Hz telemetry + automation + HUD visibility + periodic working-set trim loop
            let app_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let mut interval = tokio::time::interval(Duration::from_secs(1));
                let mut tick_count: u64 = 0;
                loop {
                    interval.tick().await;
                    tick_count = tick_count.wrapping_add(1);
                    let do_mem_trim = tick_count % 20 == 0;
                    let b = bg_backend.clone();
                    let ah = app_handle.clone();
                    let _ = tauri::async_runtime::spawn_blocking(move || {
                        if do_mem_trim {
                            spellbook_core::system_info::trim_spellbook_process_tree_working_set();
                        }
                        let main_visible = ah
                            .get_webview_window("main")
                            .and_then(|w| w.is_visible().ok())
                            .unwrap_or(false);
                        let hud_visible = ah
                            .get_webview_window("hud")
                            .and_then(|w| w.is_visible().ok())
                            .unwrap_or(false);
                        let ui_visible = main_visible || hud_visible;
                        let mut snapshot = b.telemetry_with_visibility(ui_visible);
                        if let Some(accent_cfg) = b.sync_windows_accent_if_changed() {
                            let _ = ah.emit("config-changed", &accent_cfg);
                        }
                        for notice in b.tick_power_watchers(&snapshot) {
                            let _ = ah.emit("config-changed", &notice.updated_config);
                            if notice.key == "display_hz" {
                                let info = spellbook_core::display::query_primary_display();
                                let _ = ah.emit("display-changed", &info);
                            }
                            emit_toast(
                                &ah,
                                &notice.updated_config,
                                snapshot.is_fullscreen_active,
                                CoalescedToast {
                                    key: notice.key,
                                    category: notice.category,
                                    title: notice.title,
                                    detail: notice.detail,
                                    progress_pct: notice.progress_pct,
                                    target_page: notice.target_page,
                                },
                            );
                        }
                        if let Some((action, updated_cfg)) = b.tick_automation(&snapshot) {
                            let _ = ah.emit("config-changed", &updated_cfg);
                            if action.refresh_rate_hz.is_some() {
                                let info = spellbook_core::display::query_primary_display();
                                let _ = ah.emit("display-changed", &info);
                            }
                            emit_toast(
                                &ah,
                                &updated_cfg,
                                snapshot.is_fullscreen_active,
                                CoalescedToast {
                                    key: "auto_profile".into(),
                                    category: "power".into(),
                                    title: action.reason.clone(),
                                    detail: format!("Switched to {:?}", action.mode),
                                    progress_pct: None,
                                    target_page: if action.reason.to_ascii_lowercase().contains("app")
                                        || action.reason.to_ascii_lowercase().contains("rule")
                                    {
                                        "games".into()
                                    } else {
                                        "devices".into()
                                    },
                                },
                            );
                        }
                        let cfg = b.get_config();
                        let should_show = should_show_hud_for(&cfg, &snapshot);
                        if should_show != hud_visible {
                            sync_hud_window_off_thread(&ah, &b);
                            if should_show && !ui_visible {
                                snapshot = b.telemetry_with_visibility(true);
                            }
                        }
                        if main_visible || should_show {
                            let _ = ah.emit("telemetry-tick", &snapshot);
                        }
                    })
                    .await;
                }
            });

            // Dynamic software Light loop (Keypress Ripple, Dual Wave, Temp Gradient, GPU Mode, Battery, Ambient Sync, Audio Pulse)
            tauri::async_runtime::spawn(async move {
                loop {
                    let light = light_backend.get_config().aura;
                    if light.brightness > 0 && !light.accent_sync && light.mode.is_software_driven() {
                        let b = light_backend.clone();
                        let delay_ms = match light.mode {
                            AuraMode::AudioPulse | AuraMode::CyberFlicker => 85,
                            AuraMode::AmbientSync => 250,
                            AuraMode::Heartbeat | AuraMode::Ember => 110,
                            AuraMode::KeypressRipple
                            | AuraMode::DualWave
                            | AuraMode::Aurora
                            | AuraMode::TypingHeat => 110,
                            _ => 1000,
                        };
                        let _ = tauri::async_runtime::spawn_blocking(move || {
                            let snap = b.cached_telemetry();
                            // Never run GDI StretchBlt screen capture during fullscreen dGPU rendering:
                            // reading back RTX VRAM -> RAM stalls DirectFlip/MPO and causes Hybrid/dGPU stutter.
                            if light.mode == AuraMode::AmbientSync
                                && snap.is_fullscreen_active
                                && snap.hw_gpu_eco != Some(true)
                                && snap.gpu_mode != GpuMode::Eco
                            {
                                return;
                            }
                            b.tick_dynamic_light(
                                snap.cpu_temp_c,
                                snap.gpu_temp_c,
                                snap.gpu_mode,
                                snap.battery_percent,
                            );
                        })
                        .await;
                        tokio::time::sleep(Duration::from_millis(delay_ms)).await;
                    } else {
                        tokio::time::sleep(Duration::from_millis(500)).await;
                    }
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            hide_to_tray,
            open_main_window,
            navigate_main_page,
            quit_app,
            get_latest_toast,
            hide_toast_window,
            preview_toast,
            get_config,
            get_capabilities,
            get_telemetry,
            set_theme,
            set_home_layout,
            save_custom_theme,
            delete_custom_theme,
            pick_theme_asset,
            get_theme_asset,
            clear_theme_asset,
            export_custom_theme,
            import_custom_theme,
            fetch_community_themes,
            install_community_theme,
            set_performance_mode,
            update_power_profile,
            set_fan_curve,
            set_gpu_mode,
            restart_windows,
            get_gpu_locking_apps,
            close_gpu_locking_app,
            close_gpu_apps_and_eco,
            recover_dgpu,
            set_ghelper_extras,
            set_battery_limit,
            set_screen_brightness,
            set_aura,
            set_refresh_rate,
            set_display_flags,
            set_visual,
            set_system_flags,
            set_hud_config,
            finish_hud_move,
            set_notifications,
            set_hotkeys,
            reset_hotkeys,
            set_automation,
            resume_automation,
            apply_fan_preset,
            set_charge_once_to_100,
            refresh_battery_health,
            get_asus_services,
            stop_asus_services,
            start_asus_services,
            list_running_apps,
            scan_installed_games,
            browse_game_exe,
            set_start_with_windows,
            check_asus_updates,
            download_asus_update,
            open_downloaded_update,
            open_drivers_folder,
            open_drive,
            toggle_mic_mute,
            get_mic_muted,
            get_hid_gamepads,
            launch_game,
            fetch_game_cover,
            fetch_game_art,
            get_startup_video,
            get_startup_video_info,
            import_startup_video,
            import_startup_video_youtube,
            clear_startup_video,
            get_prerequisites_status,
            install_prerequisite,
            check_app_update,
            install_app_update,
            open_release_page,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Spellbook")
        .run(|_app, event| {
            if let tauri::RunEvent::ExitRequested { api, .. } = event {
                if !QUITTING.load(Ordering::SeqCst) {
                    api.prevent_exit();
                }
            }
        });
}

#[cfg(test)]
mod community_theme_tests {
    use super::*;

    #[test]
    fn validates_only_official_raw_theme_urls() {
        assert!(is_trusted_community_theme_url(
            "https://raw.githubusercontent.com/harsh121e3/spellbook-themes/main/themes/crimson-devil-union.spelltheme.json"
        ));
        assert!(!is_trusted_community_theme_url(
            "https://evil.example/themes/fake.spelltheme.json"
        ));
        assert!(!is_trusted_community_theme_url(
            "https://raw.githubusercontent.com/harsh121e3/spellbook-themes/main/themes/../../evil.spelltheme.json"
        ));
        assert!(!is_trusted_community_theme_url(
            "https://raw.githubusercontent.com/harsh121e3/spellbook-themes/main/themes/script.exe"
        ));
    }

    #[test]
    fn sanitizes_remote_css_and_keeps_safe_rules() {
        let raw = r#"
            @import url("https://tracker.example/x.css");
            .topbar { border-bottom: 1px solid #EF233C; background-image: url("https://evil.example/pixel.png"); }
            .card { background: url(//cdn.evil/img.png); width: expression(alert(1)); }
            </style><script>alert(1)</script>
        "#;
        let clean = sanitize_community_css(raw);
        assert!(!clean.to_ascii_lowercase().contains("@import"));
        assert!(!clean.to_ascii_lowercase().contains("https://"));
        assert!(!clean.to_ascii_lowercase().contains("//cdn.evil"));
        assert!(!clean.to_ascii_lowercase().contains("expression("));
        assert!(!clean.to_ascii_lowercase().contains("</style"));
        assert!(clean.contains("border-bottom: 1px solid #EF233C;"));
    }

    #[test]
    fn validates_safe_image_extensions() {
        assert_eq!(safe_image_ext("PNG"), Some("png"));
        assert_eq!(safe_image_ext(".svg"), Some("svg"));
        assert_eq!(safe_image_ext("../../evil.exe"), None);
        assert_eq!(safe_image_ext("html"), None);
    }
}
