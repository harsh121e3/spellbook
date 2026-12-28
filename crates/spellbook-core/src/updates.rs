//! Official ASUS BIOS & Driver Update checker & downloader, modeled directly on
//! `seerge/g-helper` and `Arsenal-1.2.5`.
//!
//! Fetches official ASUS support JSON (`GetPDBIOS` + `GetPDDrivers`), resolves installed
//! local driver versions via native WMI `Win32_PnPSignedDriver` & registry, and safely
//! downloads verified `*.asus.com` packages into `%USERPROFILE%\Downloads\Spellbook Drivers`.

use std::cmp::Ordering;
use std::collections::{HashMap, HashSet};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use windows::core::{w, BSTR};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoSetProxyBlanket, CoUninitialize, CLSCTX_INPROC_SERVER,
    COINIT_MULTITHREADED, EOAC_NONE, RPC_C_AUTHN_LEVEL_CALL, RPC_C_IMP_LEVEL_IMPERSONATE,
};
use windows::Win32::System::Registry::{
    RegCloseKey, RegEnumKeyExW, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_LOCAL_MACHINE,
    KEY_READ, REG_SZ, REG_VALUE_TYPE,
};
use windows::Win32::System::Variant::{VariantClear, VARIANT, VT_BSTR};
use windows::Win32::System::Wmi::{
    IWbemClassObject, IWbemLocator, WbemLocator, WBEM_FLAG_FORWARD_ONLY,
    WBEM_FLAG_RETURN_IMMEDIATELY,
};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const DETACHED_UPDATER_FLAGS: u32 = 0x0800_0000 | 0x0000_0008 | 0x0000_0200; // CREATE_NO_WINDOW | DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP
const RPC_C_AUTHN_WINNT: u32 = 10;
const RPC_C_AUTHZ_NONE: u32 = 0;

const SKIP_TITLES: &[&str] = &[
    "armoury crate & aura creator installer",
    "myasus",
    "asus smart display control",
    "aura wallpaper",
    "virtual pet",
    "virtual pet- ultimate edition",
    "armoury crate control interface",
    "virtual assistant",
    "glidex",
    "myasus in winre for usb",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum UpdateStatus {
    Outdated,
    UpToDate,
    NotInstalled,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AsusUpdateItem {
    pub id: String,
    pub category: String,
    pub title: String,
    pub latest_version: String,
    pub installed_version: Option<String>,
    pub status: UpdateStatus,
    pub is_bios: bool,
    pub release_date: String,
    pub file_size: String,
    pub download_url: String,
    pub sha256: String,
    pub downloaded_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AsusUpdatesReport {
    pub model_short: String,
    pub current_bios: String,
    pub latest_bios: Option<String>,
    pub bios_update_available: bool,
    pub outdated_count: usize,
    pub up_to_date_count: usize,
    pub download_folder: String,
    pub items: Vec<AsusUpdateItem>,
}

#[derive(Debug, Clone)]
struct LocalDriver {
    device_id_upper: String,
    hardware_id_upper: String,
    device_name_lower: String,
    version: String,
}

#[derive(Debug, Clone)]
struct RawUpdate {
    category: String,
    title: String,
    version: String,
    download_url: String,
    release_date: String,
    file_size: String,
    sha256: String,
    hardware_ids: Vec<String>,
    is_bios: bool,
}

/// Extracts short SKU model name (e.g. `"TUF Gaming A16 FA607NUQ"` -> `"FA607NUQ"`).
pub fn extract_model_short(full_model: &str) -> String {
    let cleaned = full_model.trim().replace('_', " ");
    let tokens: Vec<&str> = cleaned.split_whitespace().collect();
    for tok in tokens.iter().rev() {
        if tok.chars().any(|c| c.is_ascii_digit()) {
            return (*tok).to_string();
        }
    }
    tokens
        .last()
        .map(|s| (*s).to_string())
        .unwrap_or_else(|| cleaned)
}

/// Extracts numeric BIOS version string (e.g. `"BIOS 300"` or `"FA607NUQ.314"` -> `"300"` / `"314"`).
pub fn extract_bios_number(bios_str: &str) -> String {
    let trimmed = bios_str.trim();
    if let Some((_, right)) = trimmed.rsplit_once('.') {
        let digits: String = right.chars().filter(|c| c.is_ascii_digit()).collect();
        if !digits.is_empty() {
            return digits;
        }
    }
    let digits: String = trimmed
        .split_whitespace()
        .last()
        .unwrap_or(trimmed)
        .chars()
        .filter(|c| c.is_ascii_digit())
        .collect();
    if digits.is_empty() {
        trimmed.to_string()
    } else {
        digits
    }
}

/// Parses dotted numeric version tokens (`"V32.0.15.6614"` -> `[32, 0, 15, 6614]`).
pub fn parse_version_parts(v: &str) -> Option<Vec<u64>> {
    let clean = v.trim().trim_start_matches(['V', 'v']);
    let mut parts = Vec::new();
    for seg in clean.split('.') {
        let digits: String = seg.chars().take_while(|c| c.is_ascii_digit()).collect();
        if digits.is_empty() {
            break;
        }
        parts.push(digits.parse::<u64>().ok()?);
    }
    if parts.is_empty() {
        None
    } else {
        Some(parts)
    }
}

/// Compares two version strings numerically (`Ordering::Less` means `installed < latest`, i.e. outdated).
pub fn compare_versions(a: &str, b: &str) -> Ordering {
    match (parse_version_parts(a), parse_version_parts(b)) {
        (Some(pa), Some(pb)) => {
            let max_len = pa.len().max(pb.len());
            for i in 0..max_len {
                let va = *pa.get(i).unwrap_or(&0);
                let vb = *pb.get(i).unwrap_or(&0);
                match va.cmp(&vb) {
                    Ordering::Equal => continue,
                    non_eq => return non_eq,
                }
            }
            Ordering::Equal
        }
        _ => a.trim().cmp(b.trim()),
    }
}

pub fn drivers_download_dir() -> PathBuf {
    let profile = std::env::var_os("USERPROFILE")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    profile.join("Downloads").join("Spellbook Drivers")
}

/// Validates that a remote driver/BIOS download URL belongs strictly to an official `*.asus.com` HTTPS host.
pub fn is_trusted_asus_url(url: &str) -> bool {
    let lower = url.trim().to_ascii_lowercase();
    let Some(rest) = lower.strip_prefix("https://") else {
        return false;
    };
    let host = rest.split(['/', '?', '#']).next().unwrap_or("");
    host == "asus.com" || host.ends_with(".asus.com")
}

fn package_filename_from_url(url: &str) -> String {
    let no_query = url.split(['?', '#']).next().unwrap_or(url);
    let raw = no_query.rsplit('/').next().unwrap_or("asus-driver.exe");
    let clean: String = raw
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            _ => c,
        })
        .collect();
    if clean.is_empty() {
        "asus-driver.exe".to_string()
    } else {
        clean
    }
}

fn fetch_url_text(url: &str) -> Result<String, String> {
    let out = Command::new("curl.exe")
        .args([
            "-fsSL",
            "--compressed",
            "--max-time",
            "20",
            "-A",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Spellbook/2.0",
            url,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Failed to invoke curl.exe: {e}"))?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr);
        return Err(format!("ASUS API request failed: {}", stderr.trim()));
    }
    String::from_utf8(out.stdout).map_err(|e| format!("Invalid UTF-8 from ASUS API: {e}"))
}

fn parse_asus_json_items(json: &str, is_bios: bool) -> Vec<RawUpdate> {
    let Ok(root) = serde_json::from_str::<Value>(json) else {
        return Vec::new();
    };
    let Some(groups) = root
        .get("Result")
        .and_then(|r| r.get("Obj"))
        .and_then(|o| o.as_array())
    else {
        return Vec::new();
    };

    let mut out = Vec::new();
    let mut seen = HashSet::new();

    for group in groups {
        let category = group
            .get("Name")
            .and_then(|v| v.as_str())
            .unwrap_or(if is_bios { "BIOS" } else { "ASUS" })
            .trim()
            .to_string();

        let Some(files) = group.get("Files").and_then(|f| f.as_array()) else {
            continue;
        };

        for file in files {
            let mut title = file
                .get("Title")
                .and_then(|v| v.as_str())
                .unwrap_or("ASUS Update")
                .trim()
                .to_string();
            let title_lower = title.to_ascii_lowercase();

            if !is_bios
                && (SKIP_TITLES.contains(&title_lower.as_str())
                    || title_lower.contains(" application")
                    || title_lower.contains("armoury crate"))
            {
                continue;
            }

            let version = file
                .get("Version")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .trim_start_matches(['V', 'v'])
                .to_string();

            if !is_bios && title_lower.contains("realtek lan") {
                if let Some(parts) = parse_version_parts(&version) {
                    if let Some(major) = parts.first() {
                        title = format!("{title} {major}");
                    }
                }
            }

            let dedup_key = format!("{}|{}", if is_bios { "bios" } else { "drv" }, title.to_ascii_lowercase());
            if !seen.insert(dedup_key) {
                continue;
            }

            let download_url = file
                .get("DownloadUrl")
                .and_then(|u| u.get("Global"))
                .and_then(|g| g.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            if download_url.is_empty() {
                continue;
            }

            let release_date = file
                .get("ReleaseDate")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            let file_size = file
                .get("FileSize")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            let sha256 = file
                .get("sha256")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();

            let mut hardware_ids = Vec::new();
            if let Some(hw_list) = file.get("HardwareInfoList").and_then(|h| h.as_array()) {
                for hw in hw_list {
                    if let Some(raw_id) = hw.get("hardwareid").and_then(|x| x.as_str()) {
                        let up = raw_id.trim().to_ascii_uppercase();
                        let trimmed = if let Some(idx) = up.find("&REV_") {
                            &up[..idx]
                        } else {
                            &up
                        };
                        if !trimmed.is_empty() && !hardware_ids.iter().any(|x| x == trimmed) {
                            hardware_ids.push(trimmed.to_string());
                        }
                    }
                }
            }

            out.push(RawUpdate {
                category: if is_bios { "BIOS".to_string() } else { category.clone() },
                title,
                version,
                download_url,
                release_date,
                file_size,
                sha256,
                hardware_ids,
                is_bios,
            });

            // Only keep the latest BIOS entry per BIOS group (Windows installer + EZ Flash)
            if is_bios {
                break;
            }
        }
    }

    out
}

unsafe fn wmi_bstr(obj: &IWbemClassObject, field: windows::core::PCWSTR) -> String {
    unsafe {
        let mut v = VARIANT::default();
        if obj.Get(field, 0, &mut v, None, None).is_err() {
            return String::new();
        }
        let s = if v.Anonymous.Anonymous.vt == VT_BSTR {
            v.Anonymous.Anonymous.Anonymous.bstrVal.to_string()
        } else {
            String::new()
        };
        let _ = VariantClear(&mut v);
        s
    }
}

fn query_local_drivers() -> (Vec<LocalDriver>, HashMap<String, String>) {
    let mut drivers = Vec::new();
    unsafe {
        let com_inited = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();
        let _ = (|| -> Result<(), String> {
            let locator: IWbemLocator = CoCreateInstance(&WbemLocator, None, CLSCTX_INPROC_SERVER)
                .map_err(|e| e.to_string())?;
            let services = locator
                .ConnectServer(
                    &BSTR::from(r"root\cimv2"),
                    &BSTR::new(),
                    &BSTR::new(),
                    &BSTR::new(),
                    0,
                    &BSTR::new(),
                    None,
                )
                .map_err(|e| e.to_string())?;
            let _ = CoSetProxyBlanket(
                &services,
                RPC_C_AUTHN_WINNT,
                RPC_C_AUTHZ_NONE,
                None,
                RPC_C_AUTHN_LEVEL_CALL,
                RPC_C_IMP_LEVEL_IMPERSONATE,
                None,
                EOAC_NONE,
            );

            let enumerator = services
                .ExecQuery(
                    &BSTR::from("WQL"),
                    &BSTR::from(
                        "SELECT DeviceID, HardWareID, DriverVersion, DeviceName FROM Win32_PnPSignedDriver WHERE DriverVersion IS NOT NULL",
                    ),
                    WBEM_FLAG_FORWARD_ONLY | WBEM_FLAG_RETURN_IMMEDIATELY,
                    None,
                )
                .map_err(|e| e.to_string())?;

            loop {
                let mut objs: [Option<IWbemClassObject>; 1] = [None];
                let mut returned = 0u32;
                let hr = enumerator.Next(2000, &mut objs, &mut returned);
                if hr.is_err() || returned == 0 {
                    break;
                }
                if let Some(obj) = objs[0].take() {
                    let version = wmi_bstr(&obj, w!("DriverVersion")).trim().to_string();
                    if version.is_empty() {
                        continue;
                    }
                    let device_id = wmi_bstr(&obj, w!("DeviceID")).to_ascii_uppercase();
                    let hardware_id = wmi_bstr(&obj, w!("HardWareID")).to_ascii_uppercase();
                    let device_name = wmi_bstr(&obj, w!("DeviceName")).to_ascii_lowercase();
                    drivers.push(LocalDriver {
                        device_id_upper: device_id,
                        hardware_id_upper: hardware_id,
                        device_name_lower: device_name,
                        version,
                    });
                }
            }
            Ok(())
        })();
        if com_inited {
            CoUninitialize();
        }
    }

    // Also scan HKLM\SOFTWARE\ASUS\<Subkey>\DisplayVersion for ASUS component packages
    let mut asus_reg = HashMap::new();
    unsafe {
        let mut root = HKEY::default();
        if RegOpenKeyExW(
            HKEY_LOCAL_MACHINE,
            w!(r"SOFTWARE\ASUS"),
            Some(0),
            KEY_READ,
            &mut root,
        )
        .is_ok()
        {
            let mut idx = 0u32;
            loop {
                let mut name_buf = [0u16; 256];
                let mut name_len = name_buf.len() as u32;
                if RegEnumKeyExW(
                    root,
                    idx,
                    Some(windows::core::PWSTR(name_buf.as_mut_ptr())),
                    &mut name_len,
                    None,
                    None,
                    None,
                    None,
                )
                .is_err()
                {
                    break;
                }
                idx += 1;
                let sub_name = String::from_utf16_lossy(&name_buf[..name_len as usize]);
                let wide_sub: Vec<u16> = sub_name.encode_utf16().chain(std::iter::once(0)).collect();
                let mut sub = HKEY::default();
                if RegOpenKeyExW(
                    root,
                    windows::core::PCWSTR(wide_sub.as_ptr()),
                    Some(0),
                    KEY_READ,
                    &mut sub,
                )
                .is_ok()
                {
                    let mut ty = REG_VALUE_TYPE::default();
                    let mut len = 0u32;
                    if RegQueryValueExW(sub, w!("DisplayVersion"), None, Some(&mut ty), None, Some(&mut len))
                        .is_ok()
                        && ty == REG_SZ
                        && len >= 2
                    {
                        let mut vbuf = vec![0u16; (len as usize) / 2];
                        if RegQueryValueExW(
                            sub,
                            w!("DisplayVersion"),
                            None,
                            Some(&mut ty),
                            Some(vbuf.as_mut_ptr().cast()),
                            Some(&mut len),
                        )
                        .is_ok()
                        {
                            let nul = vbuf.iter().position(|&c| c == 0).unwrap_or(vbuf.len());
                            let ver = String::from_utf16_lossy(&vbuf[..nul]).trim().to_string();
                            if parse_version_parts(&ver).is_some() {
                                asus_reg.insert(sub_name.to_ascii_lowercase(), ver);
                            }
                        }
                    }
                    let _ = RegCloseKey(sub);
                }
            }
            let _ = RegCloseKey(root);
        }
    }

    (drivers, asus_reg)
}

fn pick_highest_version<'a>(versions: impl Iterator<Item = &'a str>) -> Option<String> {
    let mut best: Option<&'a str> = None;
    for v in versions {
        match best {
            None => best = Some(v),
            Some(cur) => {
                if compare_versions(v, cur) == Ordering::Greater {
                    best = Some(v);
                }
            }
        }
    }
    best.map(|s| s.to_string())
}

fn resolve_installed_driver_version(
    raw: &RawUpdate,
    inventory: &[LocalDriver],
    asus_reg: &HashMap<String, String>,
) -> Option<String> {
    let target_major = parse_version_parts(&raw.version).and_then(|p| p.first().copied());

    if !raw.hardware_ids.is_empty() {
        let matched: Vec<&LocalDriver> = inventory
            .iter()
            .filter(|d| {
                raw.hardware_ids.iter().any(|id| {
                    d.hardware_id_upper.contains(id) || d.device_id_upper.contains(id)
                })
            })
            .collect();
        if !matched.is_empty() {
            if let Some(maj) = target_major {
                let same_maj: Vec<&str> = matched
                    .iter()
                    .filter(|d| {
                        parse_version_parts(&d.version)
                            .and_then(|p| p.first().copied())
                            == Some(maj)
                    })
                    .map(|d| d.version.as_str())
                    .collect();
                if let Some(v) = pick_highest_version(same_maj.into_iter()) {
                    return Some(v);
                }
            }
            return pick_highest_version(matched.iter().map(|d| d.version.as_str()));
        }
    }

    // Fallback for ASUS software/extension packages without HardwareInfoList
    let first_word = raw
        .title
        .split_whitespace()
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();
    if first_word.len() >= 4 {
        let reg_matches: Vec<&str> = asus_reg
            .iter()
            .filter(|(k, v)| {
                k.contains(&first_word)
                    && (target_major.is_none()
                        || parse_version_parts(v).and_then(|p| p.first().copied()) == target_major)
            })
            .map(|(_, v)| v.as_str())
            .collect();
        if let Some(v) = pick_highest_version(reg_matches.into_iter()) {
            return Some(v);
        }

        // Also match installed PnP device names that share the same major version (e.g., ASUS System Control Interface)
        if let Some(maj) = target_major {
            let name_matches: Vec<&str> = inventory
                .iter()
                .filter(|d| {
                    d.device_name_lower.contains(&first_word)
                        && parse_version_parts(&d.version)
                            .and_then(|p| p.first().copied())
                            == Some(maj)
                })
                .map(|d| d.version.as_str())
                .collect();
            if let Some(v) = pick_highest_version(name_matches.into_iter()) {
                return Some(v);
            }
        }
    }

    None
}

/// Checks official ASUS BIOS & Driver updates for this laptop model and compares against installed versions.
pub fn check_asus_updates(device_model: &str, bios_version: &str) -> Result<AsusUpdatesReport, String> {
    let model_short = extract_model_short(device_model);
    let current_bios = extract_bios_number(bios_version);
    let is_rog = device_model.to_ascii_uppercase().contains("ROG");
    let rog_param = if is_rog { "&systemCode=rog" } else { "" };
    let tag = (SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() % 89 + 10)
        .unwrap_or(42)) as u32;

    let bios_url = format!(
        "https://rog.asus.com/support/webapi/product/GetPDBIOS?website=global&model={model_short}&cpu={model_short}&tag={tag}"
    );
    let bios_fallback_url = format!(
        "https://www.asus.com/support/api/product.asmx/GetPDBIOS?website=global&model={model_short}&cpu={model_short}"
    );
    let drivers_url = format!(
        "https://rog.asus.com/support/webapi/product/GetPDDrivers?website=global&model={model_short}&cpu={model_short}&osid=52{rog_param}&tag={tag}"
    );
    let drivers_retry_url = format!(
        "https://rog.asus.com/support/webapi/product/GetPDDrivers?website=global&model={model_short}&cpu={model_short}&osid=52{rog_param}&tag={}",
        tag + 1
    );

    let (bios_raw, drivers_raw, local_inv) = std::thread::scope(|s| {
        let t_bios = s.spawn(|| {
            let primary = fetch_url_text(&bios_url).ok().map(|j| parse_asus_json_items(&j, true));
            match primary {
                Some(items) if !items.is_empty() => items,
                _ => fetch_url_text(&bios_fallback_url)
                    .ok()
                    .map(|j| parse_asus_json_items(&j, true))
                    .unwrap_or_default(),
            }
        });
        let t_drivers = s.spawn(|| {
            let first = fetch_url_text(&drivers_url);
            match first {
                Ok(j) => {
                    let parsed = parse_asus_json_items(&j, false);
                    if !parsed.is_empty() {
                        Ok(parsed)
                    } else {
                        fetch_url_text(&drivers_retry_url).map(|j2| parse_asus_json_items(&j2, false))
                    }
                }
                Err(e) => Err(e),
            }
        });
        let t_local = s.spawn(query_local_drivers);

        (
            t_bios.join().unwrap_or_default(),
            t_drivers.join().unwrap_or_else(|_| Err("Driver query thread panicked".into())),
            t_local.join().unwrap_or_default(),
        )
    });

    let drivers_list = drivers_raw?;
    let (inventory, asus_reg) = local_inv;
    let dl_dir = drivers_download_dir();

    let mut items = Vec::new();
    let mut latest_bios: Option<String> = None;
    let mut bios_update_available = false;

    for raw in bios_raw.into_iter().chain(drivers_list.into_iter()) {
        let filename = package_filename_from_url(&raw.download_url);
        let candidate = dl_dir.join(&filename);
        let downloaded_path = if candidate.is_file() {
            Some(candidate.to_string_lossy().to_string())
        } else {
            None
        };

        let (installed_version, status) = if raw.is_bios {
            if latest_bios.is_none() && !raw.version.is_empty() {
                latest_bios = Some(raw.version.clone());
            }
            let cmp = compare_versions(&current_bios, &raw.version);
            let st = if cmp == Ordering::Less {
                bios_update_available = true;
                UpdateStatus::Outdated
            } else {
                UpdateStatus::UpToDate
            };
            (Some(current_bios.clone()), st)
        } else if let Some(inst) = resolve_installed_driver_version(&raw, &inventory, &asus_reg) {
            let st = if compare_versions(&inst, &raw.version) == Ordering::Less {
                UpdateStatus::Outdated
            } else {
                UpdateStatus::UpToDate
            };
            (Some(inst), st)
        } else {
            (None, UpdateStatus::NotInstalled)
        };

        items.push(AsusUpdateItem {
            id: format!("{}::{}", raw.category, raw.title),
            category: raw.category,
            title: raw.title,
            latest_version: raw.version,
            installed_version,
            status,
            is_bios: raw.is_bios,
            release_date: raw.release_date,
            file_size: raw.file_size,
            download_url: raw.download_url,
            sha256: raw.sha256,
            downloaded_path,
        });
    }

    // Sort: BIOS first, then Outdated, then UpToDate, then NotInstalled
    items.sort_by(|a, b| {
        let rank = |u: &AsusUpdateItem| -> u8 {
            if u.is_bios && u.status == UpdateStatus::Outdated {
                0
            } else if u.status == UpdateStatus::Outdated {
                1
            } else if u.is_bios {
                2
            } else if u.status == UpdateStatus::UpToDate {
                3
            } else {
                4
            }
        };
        rank(a).cmp(&rank(b)).then(a.title.cmp(&b.title))
    });

    let outdated_count = items.iter().filter(|i| i.status == UpdateStatus::Outdated).count();
    let up_to_date_count = items.iter().filter(|i| i.status == UpdateStatus::UpToDate).count();

    crate::append_log(&format!(
        "ASUS Updates scan ({model_short}, BIOS {current_bios}): {} packages ({outdated_count} outdated, {up_to_date_count} up-to-date)",
        items.len()
    ));

    Ok(AsusUpdatesReport {
        model_short,
        current_bios,
        latest_bios,
        bios_update_available,
        outdated_count,
        up_to_date_count,
        download_folder: dl_dir.to_string_lossy().to_string(),
        items,
    })
}

/// Downloads an official `*.asus.com` driver or BIOS installer into `%USERPROFILE%\Downloads\Spellbook Drivers`.
pub fn download_asus_update(url: &str) -> Result<String, String> {
    if !is_trusted_asus_url(url) {
        return Err("Refused download: URL is not an official HTTPS *.asus.com host.".to_string());
    }
    let dir = drivers_download_dir();
    std::fs::create_dir_all(&dir).map_err(|e| format!("Cannot create download folder: {e}"))?;
    let filename = package_filename_from_url(url);
    let final_path = dir.join(&filename);
    let partial_path = dir.join(format!("{filename}.partial"));
    let _ = std::fs::remove_file(&partial_path);

    let out = Command::new("curl.exe")
        .args([
            "-fsSL",
            "--max-time",
            "600",
            "-A",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Spellbook/2.0",
            "-o",
            &partial_path.to_string_lossy(),
            url,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Failed to invoke curl.exe: {e}"))?;

    if !out.status.success() {
        let _ = std::fs::remove_file(&partial_path);
        let stderr = String::from_utf8_lossy(&out.stderr);
        return Err(format!("Download failed: {}", stderr.trim()));
    }

    let meta = std::fs::metadata(&partial_path)
        .map_err(|e| format!("Downloaded file missing: {e}"))?;
    if meta.len() < 1024 {
        let _ = std::fs::remove_file(&partial_path);
        return Err("Downloaded file was unexpectedly empty.".to_string());
    }

    let _ = std::fs::remove_file(&final_path);
    std::fs::rename(&partial_path, &final_path)
        .map_err(|e| format!("Failed to finalize downloaded installer: {e}"))?;

    let final_str = final_path.to_string_lossy().to_string();
    crate::append_log(&format!("Downloaded ASUS update package -> {final_str}"));
    Ok(final_str)
}

/// Launches a downloaded installer inside `%USERPROFILE%\Downloads\Spellbook Drivers` via Windows Explorer.
pub fn open_downloaded_update(path: &str) -> Result<(), String> {
    let dir = drivers_download_dir();
    let target = Path::new(path);
    if !target.is_file() {
        return Err("Installer file not found on disk.".to_string());
    }
    let canon_dir = std::fs::canonicalize(&dir).unwrap_or(dir);
    let canon_target = std::fs::canonicalize(target).map_err(|e| e.to_string())?;
    if !canon_target.starts_with(&canon_dir) {
        return Err("Refused to open file outside Spellbook Drivers download folder.".to_string());
    }
    Command::new("explorer.exe")
        .arg(&canon_target)
        .spawn()
        .map_err(|e| format!("Failed to launch installer: {e}"))?;
    Ok(())
}

/// Opens `%USERPROFILE%\Downloads\Spellbook Drivers` in Windows File Explorer.
pub fn open_drivers_folder() -> Result<(), String> {
    let dir = drivers_download_dir();
    let _ = std::fs::create_dir_all(&dir);
    Command::new("explorer.exe")
        .arg(&dir)
        .spawn()
        .map_err(|e| format!("Failed to open folder: {e}"))?;
    Ok(())
}

// ==================== SPELLBOOK APP SELF-UPDATER (GITHUB RELEASES) ====================

pub const SPELLBOOK_REPO_SLUG: &str = "harsh121e3/spellbook";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppUpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub update_available: bool,
    pub release_name: String,
    pub release_notes: String,
    pub release_url: String,
    pub asset_name: Option<String>,
    pub download_url: Option<String>,
    pub asset_size_bytes: Option<u64>,
    pub published_at: String,
}

/// Validates that an app update download URL belongs strictly to our official GitHub Releases host/repo.
pub fn is_trusted_spellbook_release_url(url: &str) -> bool {
    let trimmed = url.trim();
    if !trimmed.starts_with("https://") {
        return false;
    }
    let expected_prefix = format!("https://github.com/{SPELLBOOK_REPO_SLUG}/releases/download/");
    trimmed.to_ascii_lowercase().starts_with(&expected_prefix.to_ascii_lowercase())
        && trimmed.to_ascii_lowercase().ends_with(".exe")
}

fn parse_tag_from_redirect_headers(headers: &str) -> Option<String> {
    for line in headers.lines() {
        let lower = line.trim().to_ascii_lowercase();
        if let Some(rest) = lower.strip_prefix("location:") {
            let orig_val = line.split_once(':').map(|(_, v)| v.trim()).unwrap_or(rest.trim());
            if let Some((_, tag)) = orig_val.rsplit_once("/releases/tag/") {
                let clean = tag.split(['?', '#', '/']).next().unwrap_or("").trim();
                if !clean.is_empty() {
                    return Some(clean.to_string());
                }
            }
        }
    }
    None
}

fn parse_content_length_from_headers(headers: &str) -> Option<u64> {
    let mut last_ok_len: Option<u64> = None;
    let mut in_200 = false;
    for line in headers.lines() {
        let trimmed = line.trim();
        let lower = trimmed.to_ascii_lowercase();
        if lower.starts_with("http/") {
            in_200 = lower.contains(" 200");
        } else if in_200 && lower.starts_with("content-length:") {
            if let Some((_, val)) = trimmed.split_once(':') {
                if let Ok(n) = val.trim().parse::<u64>() {
                    if n > 0 {
                        last_ok_len = Some(n);
                    }
                }
            }
        }
    }
    last_ok_len
}

/// Rate-limit-free fallback via `github.com/<repo>/releases/latest` (never hits `api.github.com` 403!).
fn check_spellbook_app_update_web_fallback(current_version: &str) -> Result<AppUpdateInfo, String> {
    let web_latest = format!("https://github.com/{SPELLBOOK_REPO_SLUG}/releases/latest");
    let mut tag_raw: Option<String> = None;

    // 1. Try `Accept: application/json` on github.com/releases/latest (fast, zero API rate limit)
    if let Ok(out) = Command::new("curl.exe")
        .args([
            "-fsSL",
            "--max-time",
            "15",
            "-H",
            "Accept: application/json",
            "-A",
            &format!("Spellbook/{current_version}"),
            &web_latest,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    {
        if out.status.success() {
            if let Ok(json) = serde_json::from_slice::<Value>(&out.stdout) {
                if let Some(t) = json.get("tag_name").and_then(|v| v.as_str()) {
                    let t = t.trim();
                    if !t.is_empty() {
                        tag_raw = Some(t.to_string());
                    }
                }
            }
        }
    }

    // 2. Fallback: read HTTP 302 Location header from github.com/releases/latest
    if tag_raw.is_none() {
        let head_out = Command::new("curl.exe")
            .args([
                "-sSI",
                "--max-time",
                "15",
                "-A",
                &format!("Spellbook/{current_version}"),
                &web_latest,
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Failed to run curl.exe: {e}"))?;
        let hdrs = String::from_utf8_lossy(&head_out.stdout);
        tag_raw = parse_tag_from_redirect_headers(&hdrs);
    }

    let tag_raw = tag_raw
        .ok_or_else(|| "Could not resolve latest Spellbook release tag from GitHub.".to_string())?;
    let latest_version = tag_raw.trim_start_matches(['v', 'V']).to_string();
    let cur_clean = current_version.trim().trim_start_matches(['v', 'V']).to_string();
    let update_available = compare_versions(&cur_clean, &latest_version) == Ordering::Less;

    let expected_asset = format!("Spellbook-{tag_raw}-win64.exe");
    let expected_url =
        format!("https://github.com/{SPELLBOOK_REPO_SLUG}/releases/download/{tag_raw}/{expected_asset}");

    // Verify the official release .exe asset exists & fetch its byte size
    let mut asset_name: Option<String> = None;
    let mut download_url: Option<String> = None;
    let mut asset_size_bytes: Option<u64> = None;
    if is_trusted_spellbook_release_url(&expected_url) {
        if let Ok(head) = Command::new("curl.exe")
            .args([
                "-sSIL",
                "--max-time",
                "15",
                "-A",
                &format!("Spellbook/{current_version}"),
                &expected_url,
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        {
            let hdrs = String::from_utf8_lossy(&head.stdout);
            if let Some(bytes) = parse_content_length_from_headers(&hdrs) {
                if bytes >= 5_000_000 {
                    asset_name = Some(expected_asset);
                    download_url = Some(expected_url);
                    asset_size_bytes = Some(bytes);
                }
            }
        }
    }

    Ok(AppUpdateInfo {
        current_version: cur_clean,
        latest_version: latest_version.clone(),
        update_available,
        release_name: format!("Spellbook {tag_raw}"),
        release_notes: format!(
            "## Spellbook {tag_raw}\n- Official GitHub Release verified via rate-limit-free channel.\n- Click **GitHub** to read the full changelog or click **Install Update** to update automatically."
        ),
        release_url: format!("https://github.com/{SPELLBOOK_REPO_SLUG}/releases/tag/{tag_raw}"),
        asset_name,
        download_url,
        asset_size_bytes,
        published_at: String::new(),
    })
}

/// Queries GitHub Releases (`releases/latest`) for newer Spellbook builds.
/// Uses the rate-limit-free `github.com/releases/latest` endpoint FIRST (so background checks never
/// trip `api.github.com` 403 rate limits), and enriches release notes from `api.github.com` only
/// when a newer version is actually available.
pub fn check_spellbook_app_update(current_version: &str) -> Result<AppUpdateInfo, String> {
    if let Ok(mut info) = check_spellbook_app_update_web_fallback(current_version) {
        if !info.update_available {
            return Ok(info);
        }
        // Best-effort enrichment of markdown release notes from GitHub REST API
        let api_url = format!("https://api.github.com/repos/{SPELLBOOK_REPO_SLUG}/releases/latest");
        if let Ok(o) = Command::new("curl.exe")
            .args([
                "-fsSL",
                "--max-time",
                "10",
                "-H",
                "Accept: application/vnd.github+json",
                "-A",
                &format!("Spellbook/{current_version}"),
                &api_url,
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        {
            if o.status.success() {
                if let Ok(json) = serde_json::from_slice::<Value>(&o.stdout) {
                    if let Some(body) = json.get("body").and_then(|v| v.as_str()) {
                        if !body.trim().is_empty() {
                            info.release_notes = body.trim().to_string();
                        }
                    }
                    if let Some(pub_at) = json.get("published_at").and_then(|v| v.as_str()) {
                        info.published_at = pub_at.chars().take(10).collect();
                    }
                }
            }
        }
        return Ok(info);
    }

    let api_url = format!("https://api.github.com/repos/{SPELLBOOK_REPO_SLUG}/releases/latest");
    let out = Command::new("curl.exe")
        .args([
            "-fsSL",
            "--max-time",
            "15",
            "-H",
            "Accept: application/vnd.github+json",
            "-A",
            &format!("Spellbook/{current_version}"),
            &api_url,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    let api_err = match out {
        Ok(o) if o.status.success() => {
            let body = String::from_utf8_lossy(&o.stdout);
            match serde_json::from_str::<Value>(&body) {
                Ok(json) => {
                    let tag_raw = json
                        .get("tag_name")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .trim();
                    if !tag_raw.is_empty() {
                        let latest_version = tag_raw.trim_start_matches(['v', 'V']).to_string();
                        let cur_clean = current_version.trim().trim_start_matches(['v', 'V']).to_string();
                        let update_available =
                            compare_versions(&cur_clean, &latest_version) == Ordering::Less;

                        let release_name = json
                            .get("name")
                            .and_then(|v| v.as_str())
                            .filter(|s| !s.trim().is_empty())
                            .unwrap_or(tag_raw)
                            .to_string();
                        let release_notes = json
                            .get("body")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .trim()
                            .to_string();
                        let release_url = json
                            .get("html_url")
                            .and_then(|v| v.as_str())
                            .map(|s| s.to_string())
                            .unwrap_or_else(|| {
                                format!("https://github.com/{SPELLBOOK_REPO_SLUG}/releases/tag/{tag_raw}")
                            });
                        let published_at = json
                            .get("published_at")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .chars()
                            .take(10)
                            .collect();

                        let mut asset_name: Option<String> = None;
                        let mut download_url: Option<String> = None;
                        let mut asset_size_bytes: Option<u64> = None;

                        if let Some(assets) = json.get("assets").and_then(|v| v.as_array()) {
                            for a in assets {
                                let name = a.get("name").and_then(|v| v.as_str()).unwrap_or("");
                                let url = a
                                    .get("browser_download_url")
                                    .and_then(|v| v.as_str())
                                    .unwrap_or("");
                                if name.to_ascii_lowercase().ends_with(".exe")
                                    && is_trusted_spellbook_release_url(url)
                                {
                                    asset_name = Some(name.to_string());
                                    download_url = Some(url.to_string());
                                    asset_size_bytes = a.get("size").and_then(|v| v.as_u64());
                                    break;
                                }
                            }
                        }

                        return Ok(AppUpdateInfo {
                            current_version: cur_clean,
                            latest_version,
                            update_available,
                            release_name,
                            release_notes,
                            release_url,
                            asset_name,
                            download_url,
                            asset_size_bytes,
                            published_at,
                        });
                    }
                    "GitHub release did not contain a tag_name.".to_string()
                }
                Err(e) => format!("Invalid GitHub release JSON: {e}"),
            }
        }
        Ok(o) => format!(
            "GitHub API update check failed: {}",
            String::from_utf8_lossy(&o.stderr).trim()
        ),
        Err(e) => format!("Failed to run curl.exe: {e}"),
    };

    // Seamless zero-rate-limit fallback whenever GitHub REST API hits 403 / rate-limit!
    crate::append_log(&format!(
        "{api_err} — falling back to rate-limit-free github.com/releases/latest"
    ));
    check_spellbook_app_update_web_fallback(current_version)
}

/// Generates the detached PowerShell swap-and-relaunch script used by `download_and_stage_app_update`.
/// Uses rename-then-copy (far more reliable under AV/SmartScreen scanners on Windows), logs every step
/// to `%LOCALAPPDATA%\Spellbook\updater.log`, force-stops a stubborn PID only after waiting 8s, unblocks
/// the replaced binary, mirrors to `%LOCALAPPDATA%\Programs\Spellbook\Spellbook.exe` if installed there,
/// and relaunches Spellbook cleanly.
fn build_windows_update_helper_script(
    pid: u32,
    staged_exe: &Path,
    current_exe: &Path,
    installed_copy: Option<&Path>,
    log_path: &Path,
) -> String {
    let escape_ps = |p: &Path| p.to_string_lossy().replace('\'', "''");
    let mirror_str = installed_copy
        .filter(|p| !p.to_string_lossy().eq_ignore_ascii_case(&current_exe.to_string_lossy()))
        .map(escape_ps)
        .unwrap_or_default();
    format!(
        r#"$ErrorActionPreference = 'Stop'
$targetPid = {pid}
$src = '{src}'
$dst = '{dst}'
$mirror = '{mirror}'
$logFile = '{log}'
$old = "$dst.old"

function Write-UpdLog([string]$msg) {{
    try {{
        $dir = Split-Path -Parent $logFile
        if ($dir -and -not (Test-Path -LiteralPath $dir)) {{ New-Item -ItemType Directory -Path $dir -Force | Out-Null }}
        $ts = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
        Add-Content -LiteralPath $logFile -Value "[$ts] $msg" -Encoding UTF8 -ErrorAction SilentlyContinue
    }} catch {{}}
}}

Write-UpdLog "Updater started: PID=$targetPid src='$src' dst='$dst'"

# 1. Wait up to 8s for Spellbook PID to exit gracefully
for ($i = 0; $i -lt 32; $i++) {{
    if (!(Get-Process -Id $targetPid -ErrorAction SilentlyContinue)) {{ break }}
    Start-Sleep -Milliseconds 250
}}

# 2. Safety fallback: force-stop if PID somehow lingered (releases exe file lock)
if (Get-Process -Id $targetPid -ErrorAction SilentlyContinue) {{
    Write-UpdLog "PID $targetPid still alive after 8s; forcing stop to release exe lock"
    try {{ Stop-Process -Id $targetPid -Force -ErrorAction SilentlyContinue }} catch {{}}
    for ($i = 0; $i -lt 20; $i++) {{
        if (!(Get-Process -Id $targetPid -ErrorAction SilentlyContinue)) {{ break }}
        Start-Sleep -Milliseconds 200
    }}
}}
Start-Sleep -Milliseconds 350

# 3. Atomic Windows swap (rename old -> copy new -> unblock -> remove old; rollback on failure)
$replaced = $false
for ($try = 1; $try -le 12; $try++) {{
    try {{
        if (Test-Path -LiteralPath $old) {{
            Remove-Item -LiteralPath $old -Force -ErrorAction SilentlyContinue
        }}
        if (Test-Path -LiteralPath $dst) {{
            Move-Item -LiteralPath $dst -Destination $old -Force
        }}
        Copy-Item -LiteralPath $src -Destination $dst -Force
        Unblock-File -LiteralPath $dst -ErrorAction SilentlyContinue
        $replaced = $true
        Write-UpdLog "Replaced '$dst' cleanly on attempt $try"
        break
    }} catch {{
        Write-UpdLog "Swap attempt $try failed: $($_.Exception.Message)"
        if (-not (Test-Path -LiteralPath $dst) -and (Test-Path -LiteralPath $old)) {{
            try {{ Move-Item -LiteralPath $old -Destination $dst -Force -ErrorAction SilentlyContinue }} catch {{}}
        }}
        Start-Sleep -Milliseconds 450
    }}
}}

if (-not $replaced) {{
    Write-UpdLog "ERROR: Could not replace '$dst'; keeping staged binary at '$src'"
    if (-not (Test-Path -LiteralPath $dst) -and (Test-Path -LiteralPath $old)) {{
        Move-Item -LiteralPath $old -Destination $dst -Force -ErrorAction SilentlyContinue
    }}
    Start-Process -FilePath $dst -WorkingDirectory (Split-Path -Parent $dst) -ErrorAction SilentlyContinue
    exit 1
}}

# 4. Also keep installed Programs\Spellbook\Spellbook.exe synced if user launched from Downloads
if ($mirror -and (Test-Path -LiteralPath $mirror)) {{
    try {{
        $mOld = "$mirror.old"
        Remove-Item -LiteralPath $mOld -Force -ErrorAction SilentlyContinue
        Move-Item -LiteralPath $mirror -Destination $mOld -Force
        Copy-Item -LiteralPath $src -Destination $mirror -Force
        Unblock-File -LiteralPath $mirror -ErrorAction SilentlyContinue
        Remove-Item -LiteralPath $mOld -Force -ErrorAction SilentlyContinue
        Write-UpdLog "Synced installed copy at '$mirror'"
    }} catch {{
        Write-UpdLog "Skipped installed mirror sync: $($_.Exception.Message)"
        if (-not (Test-Path -LiteralPath $mirror) -and (Test-Path -LiteralPath "$mirror.old")) {{
            Move-Item -LiteralPath "$mirror.old" -Destination $mirror -Force -ErrorAction SilentlyContinue
        }}
    }}
}}

Remove-Item -LiteralPath $old -Force -ErrorAction SilentlyContinue
Remove-Item -LiteralPath $src -Force -ErrorAction SilentlyContinue
Write-UpdLog "Relaunching '$dst'"
Start-Process -FilePath $dst -WorkingDirectory (Split-Path -Parent $dst)
"#,
        pid = pid,
        src = escape_ps(staged_exe),
        dst = escape_ps(current_exe),
        mirror = mirror_str,
        log = escape_ps(log_path),
    )
}

/// Downloads a verified Spellbook release binary into `%TEMP%\Spellbook-Update`, validates its
/// Windows PE (`MZ`) header, and spawns a detached swap-and-relaunch helper targeting `current_exe()`.
pub fn download_and_stage_app_update(download_url: &str, asset_name: &str) -> Result<String, String> {
    if !is_trusted_spellbook_release_url(download_url) {
        return Err("Refused update: download URL is not an official Spellbook GitHub release.".to_string());
    }
    let current_exe =
        std::env::current_exe().map_err(|e| format!("Cannot resolve current Spellbook.exe: {e}"))?;

    let update_dir = std::env::temp_dir().join("Spellbook-Update");
    std::fs::create_dir_all(&update_dir)
        .map_err(|e| format!("Cannot create update staging directory: {e}"))?;

    let safe_name: String = asset_name
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
        .collect();
    let safe_name = if safe_name.to_ascii_lowercase().ends_with(".exe") {
        safe_name
    } else {
        "Spellbook-update.exe".to_string()
    };
    let staged_exe = update_dir.join(&safe_name);
    let partial = update_dir.join(format!("{safe_name}.partial"));
    let _ = std::fs::remove_file(&partial);

    let out = Command::new("curl.exe")
        .args([
            "-fsSL",
            "--max-time",
            "300",
            "-A",
            "Spellbook-Updater/1.0",
            "-o",
            &partial.to_string_lossy(),
            download_url,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Failed invoking curl.exe: {e}"))?;

    if !out.status.success() {
        let _ = std::fs::remove_file(&partial);
        let stderr = String::from_utf8_lossy(&out.stderr);
        return Err(format!("Update download failed: {}", stderr.trim()));
    }

    // Verify downloaded binary is a real Windows PE executable (>= 5 MB, MZ magic bytes)
    let meta = std::fs::metadata(&partial).map_err(|e| format!("Staged binary missing: {e}"))?;
    if meta.len() < 5_000_000 {
        let _ = std::fs::remove_file(&partial);
        return Err("Downloaded file was smaller than expected — aborted for safety.".to_string());
    }
    let mut magic = [0u8; 2];
    {
        use std::io::Read;
        let mut f = std::fs::File::open(&partial)
            .map_err(|e| format!("Cannot open staged binary: {e}"))?;
        if f.read_exact(&mut magic).is_err() || magic != [b'M', b'Z'] {
            let _ = std::fs::remove_file(&partial);
            return Err("Downloaded file is not a valid Windows executable (MZ check failed).".to_string());
        }
    }

    let _ = std::fs::remove_file(&staged_exe);
    std::fs::rename(&partial, &staged_exe)
        .map_err(|e| format!("Failed staging update binary: {e}"))?;

    let pid = std::process::id();
    let script_path = update_dir.join("apply-spellbook-update.ps1");
    let local_app = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| update_dir.clone());
    let installed_copy = local_app.join("Programs").join("Spellbook").join("Spellbook.exe");
    let log_path = local_app.join("Spellbook").join("updater.log");
    let script = build_windows_update_helper_script(
        pid,
        &staged_exe,
        &current_exe,
        installed_copy.is_file().then_some(installed_copy.as_path()),
        &log_path,
    );
    std::fs::write(&script_path, script)
        .map_err(|e| format!("Failed writing update helper script: {e}"))?;

    Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-WindowStyle",
            "Hidden",
            "-File",
            &script_path.to_string_lossy(),
        ])
        .creation_flags(DETACHED_UPDATER_FLAGS)
        .spawn()
        .map_err(|e| format!("Failed spawning update helper: {e}"))?;

    crate::append_log(&format!(
        "Staged Spellbook self-update {} -> {} (PID {pid} exiting to apply)",
        staged_exe.display(),
        current_exe.display()
    ));
    Ok(format!("Applying {safe_name} and restarting Spellbook…"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn model_bios_and_version_comparisons_work() {
        assert_eq!(extract_model_short("TUF Gaming A16 FA607NUQ"), "FA607NUQ");
        assert_eq!(
            extract_model_short("ROG Zephyrus G16 GU605MI_GU605MI"),
            "GU605MI"
        );
        assert_eq!(extract_bios_number("FA607NUQ.300"), "300");
        assert_eq!(extract_bios_number("BIOS 314"), "314");
        assert_eq!(compare_versions("300", "314"), Ordering::Less);
        assert_eq!(compare_versions("32.0.15.6614", "31.0.15.4628"), Ordering::Greater);
        assert_eq!(compare_versions("V1.2.3.0", "1.2.3"), Ordering::Equal);
        assert!(is_trusted_asus_url(
            "https://dlcdnets.asus.com/pub/ASUS/GamingNB/Image/BIOS/124526/ASUS_FA607NUQ_300_BIOS_Update.exe"
        ));
        assert!(!is_trusted_asus_url("https://evil.example.com/driver.exe"));
        assert!(!is_trusted_asus_url("http://dlcdnets.asus.com/driver.exe"));
    }

    #[test]
    fn validates_spellbook_self_update_urls_and_semver() {
        assert_eq!(compare_versions("1.0.1", "1.1.0"), Ordering::Less);
        assert_eq!(compare_versions("1.0.1", "1.0.1"), Ordering::Equal);
        assert_eq!(compare_versions("1.10.0", "1.2.0"), Ordering::Greater);
        assert!(is_trusted_spellbook_release_url(
            "https://github.com/harsh121e3/spellbook/releases/download/v1.1.0/Spellbook-v1.1.0-win64.exe"
        ));
        assert!(!is_trusted_spellbook_release_url(
            "https://github.com/otheruser/spellbook/releases/download/v1.1.0/Spellbook.exe"
        ));
        assert!(!is_trusted_spellbook_release_url(
            "http://github.com/harsh121e3/spellbook/releases/download/v1.1.0/Spellbook.exe"
        ));
        assert!(!is_trusted_spellbook_release_url(
            "https://github.com/harsh121e3/spellbook/releases/download/v1.1.0/notes.txt"
        ));
    }

    #[test]
    fn parses_github_web_fallback_headers_cleanly() {
        let redir = "HTTP/1.1 302 Found\r\nLocation: https://github.com/harsh121e3/spellbook/releases/tag/v1.7.0\r\n";
        assert_eq!(parse_tag_from_redirect_headers(redir).as_deref(), Some("v1.7.0"));

        let asset_hdrs = "HTTP/1.1 302 Found\r\nContent-Length: 0\r\n\r\nHTTP/1.1 200 OK\r\nContent-Length: 12809728\r\n";
        assert_eq!(parse_content_length_from_headers(asset_hdrs), Some(12_809_728));
    }

    #[test]
    fn builds_resilient_update_helper_script() {
        let script = build_windows_update_helper_script(
            4242,
            Path::new(r"C:\Temp\Spellbook-v1.9.0-win64.exe"),
            Path::new(r"C:\Users\harsh\Downloads\Spellbook-v1.8.0-win64.exe"),
            Some(Path::new(r"C:\Users\harsh\AppData\Local\Programs\Spellbook\Spellbook.exe")),
            Path::new(r"C:\Users\harsh\AppData\Local\Spellbook\updater.log"),
        );
        assert!(script.contains("$targetPid = 4242"));
        assert!(script.contains("Stop-Process -Id $targetPid -Force"));
        assert!(script.contains("Move-Item -LiteralPath $dst -Destination $old -Force"));
        assert!(script.contains("Unblock-File -LiteralPath $dst"));
        assert!(script.contains(r"Programs\Spellbook\Spellbook.exe"));
    }
}
