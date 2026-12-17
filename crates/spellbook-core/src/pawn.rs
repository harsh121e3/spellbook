//! PawnIO kernel driver interface (`\\?\GLOBALROOT\Device\PawnIO`) for AMD Ryzen SMU
//! and Intel MSR tuning, embedding `RyzenSMU.bin` and `IntelMSR.bin`.

use std::ffi::OsStr;
use std::os::windows::ffi::OsStrExt;

use windows::core::PCWSTR;
use windows::Win32::Foundation::{CloseHandle, HANDLE, INVALID_HANDLE_VALUE};
use windows::Win32::Storage::FileSystem::{
    CreateFileW, FILE_ATTRIBUTE_NORMAL, FILE_GENERIC_READ, FILE_GENERIC_WRITE, FILE_SHARE_READ,
    FILE_SHARE_WRITE, OPEN_EXISTING,
};
use windows::Win32::System::IO::DeviceIoControl;

pub const PAWNIO_PATH: &str = r"\\?\GLOBALROOT\Device\PawnIO";
const DEV_TYPE: u32 = 41394u32 << 16;
const IOCTL_LOAD: u32 = DEV_TYPE | (0x821 << 2);
const IOCTL_EXECUTE: u32 = DEV_TYPE | (0x841 << 2);
const FN_NAME_LEN: usize = 32;

pub static RYZEN_SMU_MODULE: &[u8] = include_bytes!("../assets/pawn/RyzenSMU.bin");
pub static INTEL_MSR_MODULE: &[u8] = include_bytes!("../assets/pawn/IntelMSR.bin");

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum PawnStatus {
    Available,
    NotInstalled,
    AccessDenied,
}

pub struct PawnIo {
    handle: HANDLE,
    loaded: bool,
}

unsafe impl Send for PawnIo {}

impl PawnIo {
    pub fn probe() -> PawnStatus {
        match Self::open() {
            Ok(_) => PawnStatus::Available,
            Err(status) => status,
        }
    }

    pub fn open() -> Result<Self, PawnStatus> {
        let wide: Vec<u16> = OsStr::new(PAWNIO_PATH)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();

        let result = unsafe {
            CreateFileW(
                PCWSTR(wide.as_ptr()),
                (FILE_GENERIC_READ | FILE_GENERIC_WRITE).0,
                FILE_SHARE_READ | FILE_SHARE_WRITE,
                None,
                OPEN_EXISTING,
                FILE_ATTRIBUTE_NORMAL,
                None,
            )
        };

        match result {
            Ok(h) if h != INVALID_HANDLE_VALUE && !h.is_invalid() => Ok(Self {
                handle: h,
                loaded: false,
            }),
            Err(err) if err.code().0 as u32 & 0xFFFF == 5 => Err(PawnStatus::AccessDenied),
            _ => Err(PawnStatus::NotInstalled),
        }
    }

    pub fn load_module(&mut self, bytes: &[u8]) -> Result<(), String> {
        let mut returned = 0u32;
        unsafe {
            DeviceIoControl(
                self.handle,
                IOCTL_LOAD,
                Some(bytes.as_ptr().cast()),
                bytes.len() as u32,
                None,
                0,
                Some(&mut returned),
                None,
            )
        }
        .map_err(|e| format!("PawnIO load failed: {e}"))?;
        self.loaded = true;
        Ok(())
    }

    pub fn execute(&self, fn_name: &str, input: &[u64], out_len: usize) -> Result<Vec<u64>, String> {
        if !self.loaded {
            return Err("PawnIO module not loaded".to_string());
        }
        let mut in_buf = vec![0u8; FN_NAME_LEN + input.len() * 8];
        let name_bytes = fn_name.as_bytes();
        let copy_len = name_bytes.len().min(FN_NAME_LEN - 1);
        in_buf[..copy_len].copy_from_slice(&name_bytes[..copy_len]);
        for (i, &val) in input.iter().enumerate() {
            let offset = FN_NAME_LEN + i * 8;
            in_buf[offset..offset + 8].copy_from_slice(&val.to_le_bytes());
        }

        let mut out_buf = vec![0u8; out_len * 8];
        let mut returned = 0u32;
        unsafe {
            DeviceIoControl(
                self.handle,
                IOCTL_EXECUTE,
                Some(in_buf.as_ptr().cast()),
                in_buf.len() as u32,
                if out_buf.is_empty() {
                    None
                } else {
                    Some(out_buf.as_mut_ptr().cast())
                },
                out_buf.len() as u32,
                Some(&mut returned),
                None,
            )
        }
        .map_err(|e| format!("PawnIO execute `{fn_name}` failed: {e}"))?;

        let mut results = Vec::with_capacity(out_len);
        for chunk in out_buf.chunks_exact(8) {
            results.push(u64::from_le_bytes(chunk.try_into().unwrap()));
        }
        Ok(results)
    }
}

impl Drop for PawnIo {
    fn drop(&mut self) {
        if !self.handle.is_invalid() {
            unsafe {
                let _ = CloseHandle(self.handle);
            }
        }
    }
}
