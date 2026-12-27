#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use std::path::PathBuf;

use windows::core::w;
use windows::Win32::Foundation::{CloseHandle, GetLastError, ERROR_ALREADY_EXISTS};
use windows::Win32::System::Threading::{
    CreateMutexW, OpenEventW, SetEvent, EVENT_MODIFY_STATE,
};

fn local_data_dir() -> PathBuf {
    let base = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    base.join("Spellbook")
}

fn install_panic_logger(data_dir: &PathBuf) {
    let log_path = data_dir.join("crash.log");
    std::panic::set_hook(Box::new(move |info| {
        let _ = fs::create_dir_all(log_path.parent().unwrap_or_else(|| std::path::Path::new(".")));
        let msg = format!("{info}\n");
        let _ = fs::write(&log_path, &msg);
    }));
}

fn signal_existing_instance_to_show() {
    unsafe {
        if let Ok(evt) = OpenEventW(EVENT_MODIFY_STATE, false, w!("Local\\SpellbookShowEvent")) {
            let _ = SetEvent(evt);
            let _ = CloseHandle(evt);
        }
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();

    // Fast headless boot charge-limit mode (compatible with ArsenalCharge scheduled task)
    if args.iter().any(|a| a.eq_ignore_ascii_case("charge")) {
        let cfg = spellbook_core::config::SpellbookConfig::load();
        let acpi = spellbook_core::acpi::AsusAcpi::connect();
        if acpi.is_connected() {
            let _ = acpi.set_battery_limit(cfg.charge_limit_percent);
        }
        return;
    }

    let data_dir = local_data_dir();
    let _ = fs::create_dir_all(&data_dir);
    install_panic_logger(&data_dir);

    // Always store WebView2 data in writable %LOCALAPPDATA%\Spellbook\WebView2
    let wv2_dir = data_dir.join("WebView2");
    let _ = fs::create_dir_all(&wv2_dir);
    if std::env::var_os("WEBVIEW2_USER_DATA_FOLDER").is_none() {
        // SAFETY: Single-threaded startup before spawning any worker threads.
        unsafe {
            std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", &wv2_dir);
        }
    }
    // Keep WebView2 ultra-lightweight (cap V8 heap, disable unneeded Chromium background services
    // & GPU shader disk cache) while still allowing theme startup animations to play audio cleanly.
    if std::env::var_os("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS").is_none() {
        unsafe {
            std::env::set_var(
                "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
                "--autoplay-policy=no-user-gesture-required --disable-extensions --disable-background-networking --disable-default-apps --disable-sync --disable-component-update --disable-gpu-shader-disk-cache --js-flags=--max-old-space-size=128",
            );
        }
    }

    // Single-instance guard: if Spellbook is already running, signal it to show & focus its window.
    let _mutex_guard = unsafe {
        match CreateMutexW(None, false, w!("Local\\SpellbookSingleInstanceMutex")) {
            Ok(handle) => {
                if GetLastError() == ERROR_ALREADY_EXISTS {
                    signal_existing_instance_to_show();
                    return;
                }
                Some(handle)
            }
            Err(_) => None,
        }
    };

    let start_minimized = args.iter().any(|a| {
        a.eq_ignore_ascii_case("--minimized")
            || a.eq_ignore_ascii_case("--startup")
            || a.eq_ignore_ascii_case("-m")
    });

    spellbook_lib::run(start_minimized);
}
