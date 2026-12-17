//! ASUS / Armoury Crate background Windows services inspector & 1-click Stop/Start manager,
//! modeled on `seerge/g-helper` `AsusService.cs`.

use std::os::windows::process::CommandExt;
use std::process::Command;

use serde::{Deserialize, Serialize};
use windows::core::{w, BSTR};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoSetProxyBlanket, CoUninitialize, CLSCTX_INPROC_SERVER,
    COINIT_MULTITHREADED, EOAC_NONE, RPC_C_AUTHN_LEVEL_CALL, RPC_C_IMP_LEVEL_IMPERSONATE,
};
use windows::Win32::System::Variant::{VariantClear, VARIANT, VT_BSTR};
use windows::Win32::System::Wmi::{
    IWbemClassObject, IWbemLocator, WbemLocator, WBEM_FLAG_FORWARD_ONLY,
    WBEM_FLAG_RETURN_IMMEDIATELY,
};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const RPC_C_AUTHN_WINNT: u32 = 10;
const RPC_C_AUTHZ_NONE: u32 = 0;

const ASUS_SERVICES: &[(&str, &str, bool)] = &[
    ("ArmouryCrateControlInterface", "Armoury Crate Control Interface", false),
    ("ArmouryCrateProArtService", "Armoury Crate ProArt Service", false),
    ("ArmouryCrateSEService", "Armoury Crate SE Service", true),
    ("ArmouryCrateService", "Armoury Crate Service", true),
    ("LightingService", "ASUS Lighting Service", true),
    ("AsHidService", "ASUS HID Service", false),
    ("ASUSOptimization", "ASUS Optimization", false),
    ("AsusAppService", "ASUS App Service", false),
    ("ASUSLinkNear", "ASUS Link Near", false),
    ("ASUSLinkRemote", "ASUS Link Remote", false),
    ("ASUSSoftwareManager", "ASUS Software Manager", false),
    ("ASUSLiveUpdateAgent", "ASUS Live Update Agent", false),
    ("ASUSSwitch", "ASUS Switch", false),
    ("ASUSSystemAnalysis", "ASUS System Analysis", false),
    ("ASUSSystemDiagnosis", "ASUS System Diagnosis", false),
    ("ASUSXGMobileService", "ASUS XG Mobile Service", false),
    ("AsusCertService", "ASUS Cert Service", false),
];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AsusServiceInfo {
    pub name: String,
    pub display_name: String,
    pub state: String,
    pub start_mode: String,
    pub running: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct AsusServicesStatus {
    pub running_count: usize,
    pub installed_count: usize,
    pub services: Vec<AsusServiceInfo>,
}

unsafe fn bstr_prop(obj: &IWbemClassObject, prop: windows::core::PCWSTR) -> String {
    unsafe {
        let mut v = VARIANT::default();
        if obj.Get(prop, 0, &mut v, None, None).is_err() {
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

/// Queries all installed ASUS / Armoury Crate Windows services via native COM WMI `root\cimv2`.
pub fn query_asus_services() -> AsusServicesStatus {
    let mut found = Vec::new();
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

            let filter = ASUS_SERVICES
                .iter()
                .map(|(n, _, _)| format!("Name='{n}'"))
                .collect::<Vec<_>>()
                .join(" OR ");
            let query = format!("SELECT Name, State, StartMode FROM Win32_Service WHERE {filter}");
            let enumerator = services
                .ExecQuery(
                    &BSTR::from("WQL"),
                    &BSTR::from(query),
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
                    let name = bstr_prop(&obj, w!("Name"));
                    let state = bstr_prop(&obj, w!("State"));
                    let start_mode = bstr_prop(&obj, w!("StartMode"));
                    let display_name = ASUS_SERVICES
                        .iter()
                        .find(|(n, _, _)| n.eq_ignore_ascii_case(&name))
                        .map(|(_, d, _)| (*d).to_string())
                        .unwrap_or_else(|| name.clone());
                    let running = !state.eq_ignore_ascii_case("Stopped") && !state.is_empty();
                    found.push(AsusServiceInfo {
                        name,
                        display_name,
                        state,
                        start_mode,
                        running,
                    });
                }
            }
            Ok(())
        })();
        if com_inited {
            CoUninitialize();
        }
    }

    found.sort_by(|a, b| b.running.cmp(&a.running).then(a.name.cmp(&b.name)));
    let running_count = found.iter().filter(|s| s.running).count();
    let installed_count = found.len();
    AsusServicesStatus {
        running_count,
        installed_count,
        services: found,
    }
}

fn run_sc(args: &[&str]) -> bool {
    Command::new("sc.exe")
        .args(args)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

/// Checks quickly (zero child processes) whether `AsusOptimization.exe` is currently running.
pub fn is_asus_optimization_running() -> bool {
    use sysinfo::{ProcessRefreshKind, RefreshKind, System};
    let sys = System::new_with_specifics(
        RefreshKind::nothing().with_processes(ProcessRefreshKind::nothing()),
    );
    sys.processes().values().any(|p| {
        let name = p.name().to_string_lossy();
        name.eq_ignore_ascii_case("AsusOptimization.exe")
            || name.eq_ignore_ascii_case("AsusOptimization")
    })
}

/// Stops and disables all currently running ASUS / Armoury Crate background services.
/// Requires Administrator privileges.
pub fn stop_asus_services() -> Result<(AsusServicesStatus, String), String> {
    if !crate::system_info::is_process_elevated() {
        return Err("Run Spellbook as Administrator to stop Windows services.".to_string());
    }
    let before = query_asus_services();
    let mut stopped = 0usize;
    for svc in &before.services {
        let is_ac = ASUS_SERVICES
            .iter()
            .find(|(n, _, _)| n.eq_ignore_ascii_case(&svc.name))
            .map(|(_, _, ac)| *ac)
            .unwrap_or(false);
        let start_arg = if is_ac { "demand" } else { "disabled" };
        let _ = run_sc(&["config", &svc.name, "start=", start_arg]);
        if svc.running && run_sc(&["stop", &svc.name]) {
            stopped += 1;
        }
    }
    std::thread::sleep(std::time::Duration::from_millis(450));
    let after = query_asus_services();
    crate::append_log(&format!(
        "ASUS services stop requested: stopped={stopped}, remaining_running={}",
        after.running_count
    ));
    let msg = if before.running_count == 0 {
        "No running ASUS services found.".to_string()
    } else {
        format!(
            "Stopped {stopped} ASUS service(s) ({} still active).",
            after.running_count
        )
    };
    Ok((after, msg))
}

/// Re-enables and starts installed ASUS background services.
/// Requires Administrator privileges.
pub fn start_asus_services() -> Result<(AsusServicesStatus, String), String> {
    if !crate::system_info::is_process_elevated() {
        return Err("Run Spellbook as Administrator to start Windows services.".to_string());
    }
    let before = query_asus_services();
    let mut started = 0usize;
    for svc in &before.services {
        // Skip ArmouryCrateControlInterface so Spellbook keeps owning the M4 hotkey cleanly
        if svc.name.eq_ignore_ascii_case("ArmouryCrateControlInterface") {
            continue;
        }
        let _ = run_sc(&["config", &svc.name, "start=", "auto"]);
        if !svc.running && run_sc(&["start", &svc.name]) {
            started += 1;
        }
    }
    std::thread::sleep(std::time::Duration::from_millis(450));
    let after = query_asus_services();
    crate::append_log(&format!(
        "ASUS services start requested: started={started}, running={}",
        after.running_count
    ));
    let msg = if before.installed_count == 0 {
        "No ASUS services installed on this system.".to_string()
    } else {
        format!("Started {started} ASUS service(s) ({} running).", after.running_count)
    };
    Ok((after, msg))
}
