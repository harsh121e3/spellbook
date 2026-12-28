//! ASUS GameVisual (`AsusSplendid.exe`) colour profile and white-balance temperature control,
//! modeled on `Arsenal-1.2.5\Arsenal.Core\Display\VisualControl.cs`.

use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::OnceLock;

use serde::{Deserialize, Serialize};
use windows::core::w;
use windows::Win32::System::Registry::{
    RegCloseKey, RegCreateKeyExW, RegOpenKeyExW, RegQueryValueExW, RegSetValueExW, HKEY,
    HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, KEY_WRITE, REG_DWORD, REG_OPTION_NON_VOLATILE,
    REG_SZ, REG_VALUE_TYPE,
};

use crate::append_log;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum VisualMode {
    Default,
    Racing,
    Scenery,
    Rts,
    Fps,
    Cinema,
    Vivid,
    Eyecare,
    Disabled,
}

impl VisualMode {
    pub fn command_id(self) -> i32 {
        match self {
            VisualMode::Default => 11,
            VisualMode::Racing => 21,
            VisualMode::Scenery => 22,
            VisualMode::Rts => 23,
            VisualMode::Fps => 24,
            VisualMode::Cinema => 25,
            VisualMode::Vivid => 13,
            VisualMode::Eyecare => 17,
            VisualMode::Disabled => 18,
        }
    }

    pub fn display_name(self) -> &'static str {
        match self {
            VisualMode::Default => "Default",
            VisualMode::Racing => "Racing",
            VisualMode::Scenery => "Scenery",
            VisualMode::Rts => "RTS/RPG",
            VisualMode::Fps => "FPS",
            VisualMode::Cinema => "Cinema",
            VisualMode::Vivid => "Vivid",
            VisualMode::Eyecare => "Eyecare",
            VisualMode::Disabled => "Disabled",
        }
    }

    pub const CYCLE_ORDER: &'static [VisualMode] = &[
        VisualMode::Default,
        VisualMode::Racing,
        VisualMode::Scenery,
        VisualMode::Rts,
        VisualMode::Fps,
        VisualMode::Cinema,
        VisualMode::Vivid,
        VisualMode::Eyecare,
    ];
}

pub fn color_temp_label(temp: u8) -> &'static str {
    match temp {
        0..=7 => "Warmest",
        8..=22 => "Warmer",
        23..=40 => "Warm",
        41..=59 => "Neutral",
        60..=77 => "Cold",
        78..=92 => "Colder",
        _ => "Coldest",
    }
}

static SPLENDID_EXE: OnceLock<Option<PathBuf>> = OnceLock::new();
static SPLENDID_INIT_DONE: AtomicBool = AtomicBool::new(false);

fn query_driver_image_dir() -> Option<PathBuf> {
    unsafe {
        let mut hkey = HKEY::default();
        if RegOpenKeyExW(
            HKEY_LOCAL_MACHINE,
            w!(r"SYSTEM\CurrentControlSet\Services\ATKWMIACPIIO"),
            Some(0),
            KEY_READ,
            &mut hkey,
        )
        .is_err()
        {
            return None;
        }
        let mut ty = REG_VALUE_TYPE::default();
        let mut len: u32 = 0;
        let ok = RegQueryValueExW(hkey, w!("ImagePath"), None, Some(&mut ty), None, Some(&mut len))
            .is_ok();
        if !ok || len < 4 {
            let _ = RegCloseKey(hkey);
            return None;
        }
        let mut buf = vec![0u16; (len as usize) / 2];
        let ok2 = RegQueryValueExW(
            hkey,
            w!("ImagePath"),
            None,
            Some(&mut ty),
            Some(buf.as_mut_ptr().cast()),
            Some(&mut len),
        )
        .is_ok();
        let _ = RegCloseKey(hkey);
        if !ok2 || (ty != REG_SZ && ty.0 != 2 /* REG_EXPAND_SZ */) {
            return None;
        }
        let nul = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        let raw = String::from_utf16_lossy(&buf[..nul]);
        let clean = raw
            .trim()
            .trim_start_matches(r"\??\")
            .trim_start_matches(r"\SystemRoot\")
            .to_string();
        let full = if raw.trim().starts_with(r"\SystemRoot\") {
            PathBuf::from(r"C:\Windows").join(clean)
        } else {
            PathBuf::from(clean)
        };
        full.parent().map(|p| p.to_path_buf())
    }
}

pub fn find_splendid_exe() -> Option<PathBuf> {
    SPLENDID_EXE
        .get_or_init(|| {
            if let Some(dir) = query_driver_image_dir() {
                let candidate = dir.join("AsusSplendid.exe");
                if candidate.is_file() {
                    return Some(candidate);
                }
                if let Some(parent) = dir.parent() {
                    let opt = parent.join("ASUSOptimization").join("AsusSplendid.exe");
                    if opt.is_file() {
                        return Some(opt);
                    }
                }
            }

            // Fallback scan of Windows DriverStore `asussci2.inf_*`
            let repo = Path::new(r"C:\Windows\System32\DriverStore\FileRepository");
            if let Ok(entries) = std::fs::read_dir(repo) {
                for entry in entries.flatten() {
                    let name = entry.file_name().to_string_lossy().to_ascii_lowercase();
                    if name.starts_with("asussci") {
                        let direct = entry.path().join("AsusSplendid.exe");
                        if direct.is_file() {
                            return Some(direct);
                        }
                        let sub = entry
                            .path()
                            .join("ASUSOptimization")
                            .join("AsusSplendid.exe");
                        if sub.is_file() {
                            return Some(sub);
                        }
                    }
                }
            }
            None
        })
        .clone()
}

pub fn is_splendid_available() -> bool {
    find_splendid_exe().is_some()
}

fn set_active_gv_status(val: u32) {
    unsafe {
        let mut hkey = HKEY::default();
        if RegCreateKeyExW(
            HKEY_CURRENT_USER,
            w!(r"Software\ASUS\ARMOURY CRATE Service\GameVisual"),
            Some(0),
            None,
            REG_OPTION_NON_VOLATILE,
            KEY_WRITE,
            None,
            &mut hkey,
            None,
        )
        .is_ok()
        {
            let bytes = val.to_le_bytes();
            let _ = RegSetValueExW(hkey, w!("ActiveGVStatus"), Some(0), REG_DWORD, Some(&bytes));
            let _ = RegCloseKey(hkey);
        }
    }
}

fn run_splendid(exe: &Path, args: &[String]) -> Result<String, String> {
    let mut cmd = Command::new(exe);
    if let Some(parent) = exe.parent() {
        cmd.current_dir(parent);
    }
    cmd.args(args).creation_flags(CREATE_NO_WINDOW);
    let out = cmd
        .output()
        .map_err(|e| format!("Failed to launch AsusSplendid.exe: {e}"))?;
    let stdout = String::from_utf8_lossy(&out.stdout);
    let stderr = String::from_utf8_lossy(&out.stderr);
    Ok(format!("{stdout}{stderr}").trim().to_string())
}

/// Applies ASUS GameVisual preset + white-balance temperature (`0` Warmest .. `50` Neutral .. `100` Coldest).
pub fn apply_visual(mode: VisualMode, color_temp: u8) -> Result<(), String> {
    let Some(exe) = find_splendid_exe() else {
        return Err("AsusSplendid.exe (GameVisual) not found on this laptop".to_string());
    };

    let wb = color_temp.clamp(0, 100);
    let args: Vec<String> = match mode {
        VisualMode::Disabled => vec![mode.command_id().to_string(), "2".to_string()],
        VisualMode::Eyecare => vec![
            mode.command_id().to_string(),
            "0".to_string(),
            "4".to_string(),
        ],
        _ => vec![
            mode.command_id().to_string(),
            "0".to_string(),
            wb.to_string(),
        ],
    };

    let mut output = run_splendid(&exe, &args)?;
    let lower = output.to_ascii_lowercase();

    if lower.contains("visual is disabled") && mode != VisualMode::Disabled {
        set_active_gv_status(1);
        output = run_splendid(&exe, &args)?;
    }

    if (output.is_empty() || output.to_ascii_lowercase().contains("file not exist"))
        && !SPLENDID_INIT_DONE.swap(true, Ordering::SeqCst)
    {
        let _ = run_splendid(&exe, &["10".to_string()]);
        output = run_splendid(&exe, &args)?;
    }

    let summary = if output.is_empty() {
        "OK".to_string()
    } else {
        let first_line = output
            .lines()
            .map(str::trim)
            .find(|l| !l.is_empty())
            .unwrap_or("OK");
        if first_line.len() > 96 {
            format!("{}...", &first_line[..96])
        } else {
            first_line.to_string()
        }
    };
    append_log(&format!(
        "GameVisual applied: mode={} ({}), temp={} ({}) -> {}",
        mode.display_name(),
        mode.command_id(),
        wb,
        color_temp_label(wb),
        summary
    ));

    if output.to_ascii_lowercase().contains("file not exist") {
        return Err(
            "ASUS GameVisual ICM color profile is missing in C:\\ProgramData\\ASUS\\GameVisual\\ — install your laptop's ASUS ICM profile to enable GameVisual."
                .to_string(),
        );
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_visual_mode_ids_and_temp_labels() {
        assert_eq!(VisualMode::Default.command_id(), 11);
        assert_eq!(VisualMode::Racing.command_id(), 21);
        assert_eq!(VisualMode::Rts.command_id(), 23);
        assert_eq!(VisualMode::Fps.command_id(), 24);
        assert_eq!(VisualMode::Cinema.command_id(), 25);
        assert_eq!(VisualMode::Vivid.command_id(), 13);
        assert_eq!(VisualMode::Eyecare.command_id(), 17);
        assert_eq!(VisualMode::Disabled.command_id(), 18);

        assert_eq!(color_temp_label(0), "Warmest");
        assert_eq!(color_temp_label(15), "Warmer");
        assert_eq!(color_temp_label(50), "Neutral");
        assert_eq!(color_temp_label(85), "Colder");
        assert_eq!(color_temp_label(100), "Coldest");
    }
}
