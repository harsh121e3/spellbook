//! Native click-through Windows floating telemetry HUD (`WS_EX_LAYERED | WS_EX_TRANSPARENT`).

pub mod layout;
pub mod palette;

use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use std::thread::{self, JoinHandle};
use std::time::Duration;

use spellbook_core::config::{HudOverlayConfig, ThemeId};
use spellbook_core::telemetry::TelemetrySnapshot;
use windows::core::{w, PCWSTR};
use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, LRESULT, RECT, WPARAM};
use windows::Win32::Graphics::Gdi::{
    BeginPaint, CreateFontW, CreatePen, CreateSolidBrush, DeleteObject, DrawTextW, EndPaint,
    InvalidateRect, LineTo, MoveToEx, RoundRect, SelectObject, SetBkMode, SetTextColor,
    CLEARTYPE_QUALITY, DEFAULT_CHARSET, DEFAULT_PITCH, DT_LEFT, DT_SINGLELINE, DT_VCENTER,
    FF_SWISS, FW_BOLD, FW_SEMIBOLD, OUT_DEFAULT_PRECIS, PAINTSTRUCT, PS_SOLID, TRANSPARENT,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, PeekMessageW,
    RegisterClassW, SetLayeredWindowAttributes, SetWindowPos, ShowWindow, TranslateMessage,
    HWND_TOPMOST, LWA_ALPHA, MSG, PM_REMOVE, SWP_NOACTIVATE, SWP_SHOWWINDOW, SW_HIDE,
    SW_SHOWNOACTIVATE, WNDCLASSW, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
    WS_EX_TOPMOST, WS_EX_TRANSPARENT, WS_POPUP,
};

use crate::layout::compute_layout;
use crate::palette::palette_for_theme;

#[derive(Clone)]
struct HudState {
    theme: ThemeId,
    config: HudOverlayConfig,
    telemetry: Option<TelemetrySnapshot>,
}

static SHARED_STATE: std::sync::OnceLock<Arc<Mutex<HudState>>> = std::sync::OnceLock::new();

fn state_handle() -> &'static Arc<Mutex<HudState>> {
    SHARED_STATE.get_or_init(|| {
        Arc::new(Mutex::new(HudState {
            theme: "dark".to_string(),
            config: HudOverlayConfig::default(),
            telemetry: None,
        }))
    })
}

pub struct HudController {
    running: Arc<AtomicBool>,
    worker: Mutex<Option<JoinHandle<()>>>,
}

impl HudController {
    pub fn new() -> Self {
        Self {
            running: Arc::new(AtomicBool::new(false)),
            worker: Mutex::new(None),
        }
    }

    pub fn update(&self, theme: ThemeId, config: HudOverlayConfig, telemetry: TelemetrySnapshot) {
        let should_run = config.enabled;
        if let Ok(mut guard) = state_handle().lock() {
            guard.theme = theme;
            guard.config = config;
            guard.telemetry = Some(telemetry);
        }
        if should_run && !self.running.load(Ordering::SeqCst) {
            self.start();
        } else if !should_run && self.running.load(Ordering::SeqCst) {
            self.stop();
        }
    }

    pub fn start(&self) {
        if self.running.swap(true, Ordering::SeqCst) {
            return;
        }
        let running = self.running.clone();
        let handle = thread::spawn(move || {
            run_hud_loop(running);
        });
        if let Ok(mut w) = self.worker.lock() {
            *w = Some(handle);
        }
    }

    pub fn stop(&self) {
        self.running.store(false, Ordering::SeqCst);
        if let Ok(mut w) = self.worker.lock() {
            if let Some(handle) = w.take() {
                let _ = handle.join();
            }
        }
    }
}

impl Default for HudController {
    fn default() -> Self {
        Self::new()
    }
}

impl Drop for HudController {
    fn drop(&mut self) {
        self.stop();
    }
}

fn run_hud_loop(running: Arc<AtomicBool>) {
    unsafe {
        let class_name = w!("SpellbookNativeHudClass");
        let wc = WNDCLASSW {
            lpfnWndProc: Some(hud_wnd_proc),
            lpszClassName: class_name,
            ..Default::default()
        };
        let _ = RegisterClassW(&wc);

        let initial = state_handle().lock().map(|g| g.clone()).ok();
        let cfg = initial.as_ref().map(|s| s.config.clone()).unwrap_or_default();
        let layout = compute_layout(&cfg);

        let ex_style =
            WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE;

        let Ok(hwnd) = CreateWindowExW(
            ex_style,
            class_name,
            w!("Spellbook HUD"),
            WS_POPUP,
            cfg.offset_x,
            cfg.offset_y,
            layout.width,
            layout.height,
            None,
            None,
            None,
            None,
        ) else {
            running.store(false, Ordering::SeqCst);
            return;
        };

        let alpha = ((cfg.opacity_percent.clamp(20, 100) as f32) * 2.55) as u8;
        let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), alpha, LWA_ALPHA);
        let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);

        let mut msg = MSG::default();
        while running.load(Ordering::SeqCst) {
            while PeekMessageW(&mut msg, None, 0, 0, PM_REMOVE).as_bool() {
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }

            if let Ok(state) = state_handle().lock() {
                let next_layout = compute_layout(&state.config);
                let next_alpha = ((state.config.opacity_percent.clamp(20, 100) as f32) * 2.55) as u8;
                let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), next_alpha, LWA_ALPHA);
                let _ = SetWindowPos(
                    hwnd,
                    Some(HWND_TOPMOST),
                    state.config.offset_x,
                    state.config.offset_y,
                    next_layout.width,
                    next_layout.height,
                    SWP_NOACTIVATE | SWP_SHOWWINDOW,
                );
            }
            let _ = InvalidateRect(Some(hwnd), None, false);
            thread::sleep(Duration::from_millis(500));
        }

        let _ = ShowWindow(hwnd, SW_HIDE);
        let _ = DestroyWindow(hwnd);
    }
}

unsafe extern "system" fn hud_wnd_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    if msg == windows::Win32::UI::WindowsAndMessaging::WM_PAINT {
        let mut ps = PAINTSTRUCT::default();
        let hdc = unsafe { BeginPaint(hwnd, &mut ps) };
        if !hdc.is_invalid() {
            if let Ok(state) = state_handle().lock() {
                unsafe { paint_hud(hdc, &state) };
            }
            let _ = unsafe { EndPaint(hwnd, &ps) };
        }
        return LRESULT(0);
    }
    unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) }
}

unsafe fn paint_hud(hdc: windows::Win32::Graphics::Gdi::HDC, state: &HudState) {
    let layout = compute_layout(&state.config);
    let pal = palette_for_theme(&state.theme);

    unsafe {
        let bg_brush = CreateSolidBrush(COLORREF(pal.bg_rgb));
        let border_pen = CreatePen(PS_SOLID, 2, COLORREF(pal.border_rgb));
        let old_brush = SelectObject(hdc, bg_brush.into());
        let old_pen = SelectObject(hdc, border_pen.into());

        let _ = RoundRect(hdc, 1, 1, layout.width - 1, layout.height - 1, 18, 18);

        let font_main = CreateFontW(
            18,
            0,
            0,
            0,
            FW_BOLD.0 as i32,
            0,
            0,
            0,
            DEFAULT_CHARSET,
            OUT_DEFAULT_PRECIS,
            windows::Win32::Graphics::Gdi::CLIP_DEFAULT_PRECIS,
            CLEARTYPE_QUALITY,
            (DEFAULT_PITCH.0 | FF_SWISS.0) as u32,
            PCWSTR(w!("Segoe UI").as_ptr()),
        );
        let font_sub = CreateFontW(
            13,
            0,
            0,
            0,
            FW_SEMIBOLD.0 as i32,
            0,
            0,
            0,
            DEFAULT_CHARSET,
            OUT_DEFAULT_PRECIS,
            windows::Win32::Graphics::Gdi::CLIP_DEFAULT_PRECIS,
            CLEARTYPE_QUALITY,
            (DEFAULT_PITCH.0 | FF_SWISS.0) as u32,
            PCWSTR(w!("Segoe UI").as_ptr()),
        );

        SetBkMode(hdc, TRANSPARENT);
        let old_font = SelectObject(hdc, font_main.into());

        if let Some(tel) = &state.telemetry {
            if state.config.show_fps {
                SetTextColor(hdc, COLORREF(pal.accent_rgb));
                let fps_str = tel
                    .fps
                    .map(|f| format!("{f} FPS"))
                    .unwrap_or_else(|| "— FPS".to_string());
                draw_label(hdc, 14, 14, 92, 42, &fps_str);
            }

            if layout.hw_width > 0 {
                let _ = SelectObject(hdc, font_sub.into());
                SetTextColor(hdc, COLORREF(pal.secondary_rgb));
                let gpu_t = tel
                    .gpu_temp_c
                    .map(|t| format!("GPU {t:.0}°"))
                    .unwrap_or_else(|| "GPU —".to_string());
                let gpu_f = tel
                    .gpu_fan_rpm
                    .map(|r| format!("  {r} RPM"))
                    .unwrap_or_default();
                let gpu_line = format!(
                    "{}{}",
                    if state.config.show_temps { gpu_t } else { "GPU".to_string() },
                    if state.config.show_fans { gpu_f } else { String::new() }
                );
                draw_label(
                    hdc,
                    layout.hw_x,
                    12,
                    layout.hw_x + layout.hw_width,
                    34,
                    &gpu_line,
                );

                // Properly bounded divider between GPU and CPU rows
                let _ = MoveToEx(hdc, layout.hw_x, layout.height / 2, None);
                let _ = LineTo(hdc, layout.hw_x + layout.hw_width - 4, layout.height / 2);

                SetTextColor(hdc, COLORREF(pal.text_rgb));
                let cpu_t = tel
                    .cpu_temp_c
                    .map(|t| format!("CPU {t:.0}°"))
                    .unwrap_or_else(|| format!("CPU {:.0}%", tel.cpu_usage_pct));
                let cpu_f = tel
                    .cpu_fan_rpm
                    .map(|r| format!("  {r} RPM"))
                    .unwrap_or_default();
                let cpu_line = format!(
                    "{}{}",
                    if state.config.show_temps { cpu_t } else { "CPU".to_string() },
                    if state.config.show_fans { cpu_f } else { String::new() }
                );
                draw_label(
                    hdc,
                    layout.hw_x,
                    layout.height / 2 + 4,
                    layout.hw_x + layout.hw_width,
                    layout.height - 10,
                    &cpu_line,
                );
            }

            if state.config.show_ram_ring {
                let _ = SelectObject(hdc, font_sub.into());
                SetTextColor(hdc, COLORREF(pal.muted_rgb));
                let used_gb = tel.ram_used_mb as f32 / 1024.0;
                let total_gb = tel.ram_total_mb as f32 / 1024.0;
                let ram_str = format!("RAM {used_gb:.1}/{total_gb:.0}G");
                draw_label(hdc, layout.ring_x, 22, layout.width - 10, 50, &ram_str);
            }
        }

        SelectObject(hdc, old_font);
        SelectObject(hdc, old_pen);
        SelectObject(hdc, old_brush);
        let _ = DeleteObject(font_main.into());
        let _ = DeleteObject(font_sub.into());
        let _ = DeleteObject(border_pen.into());
        let _ = DeleteObject(bg_brush.into());
    }
}

unsafe fn draw_label(
    hdc: windows::Win32::Graphics::Gdi::HDC,
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
    text: &str,
) {
    let mut wide: Vec<u16> = text.encode_utf16().collect();
    let mut rect = RECT {
        left,
        top,
        right,
        bottom,
    };
    unsafe {
        DrawTextW(hdc, &mut wide, &mut rect, DT_LEFT | DT_VCENTER | DT_SINGLELINE);
    }
}
