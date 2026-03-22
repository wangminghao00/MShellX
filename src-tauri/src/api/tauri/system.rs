use std::fs;
use std::path::PathBuf;
use std::str::FromStr;

use serde::{Deserialize, Serialize};

use crate::api::response::ApiResponse;
use crate::api::tauri::support::ok_local;
use crate::errors::{AppError, Result};

const STARTUP_PERFORMANCE_PROFILE_FILENAME: &str = "startup-performance-profile.txt";

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum StartupPerformanceProfile {
    Default,
    Low,
}

impl StartupPerformanceProfile {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Default => "default",
            Self::Low => "low",
        }
    }
}

impl FromStr for StartupPerformanceProfile {
    type Err = AppError;

    fn from_str(value: &str) -> std::result::Result<Self, Self::Err> {
        match value.trim() {
            "default" => Ok(Self::Default),
            "low" => Ok(Self::Low),
            other => Err(AppError::Other(format!(
                "Unsupported startup performance profile: {other}"
            ))),
        }
    }
}

fn resolve_app_data_dir() -> PathBuf {
    std::env::var_os("MSHELLX_DATA_DIR")
        .map(PathBuf::from)
        .or_else(|| {
            std::env::var_os("LOCALAPPDATA").map(|value| PathBuf::from(value).join("mshellx"))
        })
        .or_else(|| std::env::var_os("APPDATA").map(|value| PathBuf::from(value).join("mshellx")))
        .or_else(|| std::env::var_os("HOME").map(|value| PathBuf::from(value).join(".mshellx")))
        .unwrap_or(std::env::temp_dir().join("mshellx"))
}

fn resolve_startup_performance_profile_path() -> PathBuf {
    resolve_app_data_dir().join(STARTUP_PERFORMANCE_PROFILE_FILENAME)
}

pub(crate) fn read_startup_performance_profile() -> StartupPerformanceProfile {
    let path = resolve_startup_performance_profile_path();
    fs::read_to_string(path)
        .ok()
        .and_then(|value| StartupPerformanceProfile::from_str(value.trim()).ok())
        .unwrap_or(StartupPerformanceProfile::Default)
}

pub(crate) fn write_startup_performance_profile(profile: StartupPerformanceProfile) -> Result<()> {
    let path = resolve_startup_performance_profile_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| {
            AppError::Other(format!(
                "Create startup performance profile directory failed: {error}"
            ))
        })?;
    }

    fs::write(path, profile.as_str()).map_err(|error| {
        AppError::Other(format!("Write startup performance profile failed: {error}"))
    })?;

    Ok(())
}

#[tauri::command]
pub fn system_get_install_dir(locale: Option<String>) -> Result<ApiResponse<String>> {
    ok_local(
        locale,
        (|| {
            let exe = std::env::current_exe().map_err(|error| {
                AppError::Other(format!("Resolve current executable path failed: {error}"))
            })?;
            let install_dir = exe
                .parent()
                .ok_or_else(|| AppError::Other("Resolve install directory failed".into()))?;
            Ok(install_dir.to_string_lossy().to_string())
        })(),
    )
}

#[tauri::command]
pub fn system_get_startup_performance_profile(
    locale: Option<String>,
) -> Result<ApiResponse<String>> {
    ok_local(
        locale,
        Ok(read_startup_performance_profile().as_str().to_string()),
    )
}

#[tauri::command]
pub fn system_set_startup_performance_profile(
    profile: String,
    locale: Option<String>,
) -> Result<ApiResponse<bool>> {
    ok_local(
        locale,
        (|| {
            let parsed = StartupPerformanceProfile::from_str(profile.trim())?;
            write_startup_performance_profile(parsed)?;
            Ok(true)
        })(),
    )
}
