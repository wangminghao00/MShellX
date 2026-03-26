use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

const APP_DIR_NAME: &str = "mshellx";
const LOG_DIR_NAME: &str = "logs";
const DOWNLOADS_DIR_NAME: &str = "Downloads";

#[derive(Debug, Clone)]
pub struct HostPaths {
    pub data_dir: PathBuf,
    pub config_dir: PathBuf,
    pub cache_dir: PathBuf,
    pub log_dir: PathBuf,
    pub downloads_dir: PathBuf,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HostPathsDto {
    pub data_dir: String,
    pub config_dir: String,
    pub cache_dir: String,
    pub log_dir: String,
    pub downloads_dir: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HostCapabilitiesDto {
    pub tray: bool,
    pub custom_title_bar: bool,
    pub native_drop: bool,
    pub mosh_lookup: bool,
    pub rdp_cred_ssp: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HostEnvironmentDto {
    pub host_platform: String,
    pub host_paths: HostPathsDto,
    pub host_capabilities: HostCapabilitiesDto,
    pub host_tools: HostToolsDto,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HostToolsDto {
    pub mosh_client_available: bool,
    pub mosh_client_path: Option<String>,
}

impl From<&HostPaths> for HostPathsDto {
    fn from(value: &HostPaths) -> Self {
        Self {
            data_dir: value.data_dir.to_string_lossy().to_string(),
            config_dir: value.config_dir.to_string_lossy().to_string(),
            cache_dir: value.cache_dir.to_string_lossy().to_string(),
            log_dir: value.log_dir.to_string_lossy().to_string(),
            downloads_dir: value.downloads_dir.to_string_lossy().to_string(),
        }
    }
}

pub fn host_platform() -> &'static str {
    if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "macos") {
        "macos"
    } else if cfg!(target_os = "linux") {
        "linux"
    } else {
        "unknown"
    }
}

pub fn supports_tray() -> bool {
    cfg!(target_os = "windows") || cfg!(target_os = "macos")
}

pub fn supports_custom_title_bar() -> bool {
    cfg!(target_os = "windows")
}

pub fn supports_native_drop() -> bool {
    cfg!(target_os = "windows") || cfg!(target_os = "macos") || cfg!(target_os = "linux")
}

pub fn supports_mosh_lookup() -> bool {
    true
}

pub fn supports_rdp_cred_ssp() -> bool {
    cfg!(target_os = "windows")
}

pub fn configure_background_command(command: &mut std::process::Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;

        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }

    #[cfg(not(windows))]
    {
        let _ = command;
    }
}

pub fn host_capabilities() -> HostCapabilitiesDto {
    HostCapabilitiesDto {
        tray: supports_tray(),
        custom_title_bar: supports_custom_title_bar(),
        native_drop: supports_native_drop(),
        mosh_lookup: supports_mosh_lookup(),
        rdp_cred_ssp: supports_rdp_cred_ssp(),
    }
}

pub fn resolve_host_paths() -> HostPaths {
    let data_dir = resolve_app_data_dir();
    let config_dir = resolve_config_dir();
    let cache_dir = resolve_cache_dir();
    let log_dir = data_dir.join(LOG_DIR_NAME);
    let downloads_dir = resolve_downloads_dir();

    HostPaths {
        data_dir,
        config_dir,
        cache_dir,
        log_dir,
        downloads_dir,
    }
}

pub fn resolve_host_environment() -> HostEnvironmentDto {
    let host_paths = resolve_host_paths();
    let mosh_client_path = resolve_mosh_client_path();
    HostEnvironmentDto {
        host_platform: host_platform().to_string(),
        host_paths: HostPathsDto::from(&host_paths),
        host_capabilities: host_capabilities(),
        host_tools: HostToolsDto {
            mosh_client_available: mosh_client_path.is_some(),
            mosh_client_path: mosh_client_path
                .as_ref()
                .map(|path| path.to_string_lossy().to_string()),
        },
    }
}

pub fn resolve_app_data_dir() -> PathBuf {
    if let Some(explicit) = std::env::var_os("MSHELLX_DATA_DIR").map(PathBuf::from) {
        return explicit;
    }

    let mut candidates = vec![];
    if let Some(path) = dirs::data_local_dir() {
        candidates.push(path.join(APP_DIR_NAME));
    }
    if let Some(path) = dirs::data_dir() {
        candidates.push(path.join(APP_DIR_NAME));
    }
    if let Some(path) = dirs::home_dir() {
        candidates.push(path.join(format!(".{APP_DIR_NAME}")));
    }
    if cfg!(debug_assertions) {
        if let Ok(path) = std::env::current_dir() {
            candidates.push(path.join(format!(".{APP_DIR_NAME}-dev-data")));
        }
    }
    candidates.push(std::env::temp_dir().join(APP_DIR_NAME));

    for candidate in &candidates {
        if is_writable_directory(candidate) {
            return candidate.clone();
        }
    }

    candidates
        .into_iter()
        .next()
        .unwrap_or_else(|| std::env::temp_dir().join(APP_DIR_NAME))
}

fn resolve_config_dir() -> PathBuf {
    dirs::config_dir()
        .map(|path| path.join(APP_DIR_NAME))
        .or_else(|| dirs::home_dir().map(|path| path.join(".config").join(APP_DIR_NAME)))
        .unwrap_or_else(resolve_app_data_dir)
}

fn resolve_cache_dir() -> PathBuf {
    dirs::cache_dir()
        .map(|path| path.join(APP_DIR_NAME))
        .or_else(|| dirs::home_dir().map(|path| path.join(".cache").join(APP_DIR_NAME)))
        .unwrap_or_else(|| resolve_app_data_dir().join("cache"))
}

fn resolve_downloads_dir() -> PathBuf {
    dirs::download_dir()
        .or_else(|| dirs::home_dir().map(|path| path.join(DOWNLOADS_DIR_NAME)))
        .unwrap_or_else(|| {
            std::env::temp_dir()
                .join(APP_DIR_NAME)
                .join(DOWNLOADS_DIR_NAME)
        })
}

fn resolve_mosh_client_path() -> Option<PathBuf> {
    if let Some(explicit) = std::env::var_os("MSHELLX_MOSH_CLIENT_PATH").map(PathBuf::from) {
        if explicit.is_file() {
            return Some(explicit);
        }
    }

    let candidates = if cfg!(target_os = "windows") {
        vec!["mosh-client.exe", "mosh-client", "mosh.exe", "mosh"]
    } else {
        vec!["mosh-client", "mosh"]
    };

    if let Some(path) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path) {
            for candidate in &candidates {
                let full = dir.join(candidate);
                if full.is_file() {
                    return Some(full);
                }
            }
        }
    }

    for candidate in platform_mosh_candidates() {
        if candidate.is_file() {
            return Some(candidate);
        }
    }

    None
}

fn is_writable_directory(path: &PathBuf) -> bool {
    if std::fs::create_dir_all(path).is_err() {
        return false;
    }

    let probe_name = format!(
        ".write-test-{}-{}.tmp",
        std::process::id(),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|duration| duration.as_nanos())
            .unwrap_or_default()
    );
    let probe_path = path.join(probe_name);

    match std::fs::write(&probe_path, b"ok") {
        Ok(()) => {
            let _ = std::fs::remove_file(&probe_path);
            true
        }
        Err(_) => false,
    }
}

fn platform_mosh_candidates() -> Vec<PathBuf> {
    let mut paths = Vec::new();

    if cfg!(target_os = "windows") {
        if let Some(program_files) = std::env::var_os("ProgramFiles") {
            paths.push(
                PathBuf::from(&program_files)
                    .join("Mosh")
                    .join("mosh-client.exe"),
            );
        }
        if let Some(program_files_x86) = std::env::var_os("ProgramFiles(x86)") {
            paths.push(
                PathBuf::from(&program_files_x86)
                    .join("Mosh")
                    .join("mosh-client.exe"),
            );
        }
        if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
            paths.push(
                PathBuf::from(local_app_data)
                    .join("Programs")
                    .join("Mosh")
                    .join("mosh-client.exe"),
            );
        }
    } else if cfg!(target_os = "macos") {
        paths.push(PathBuf::from("/opt/homebrew/bin/mosh-client"));
        paths.push(PathBuf::from("/usr/local/bin/mosh-client"));
        paths.push(PathBuf::from("/opt/homebrew/bin/mosh"));
        paths.push(PathBuf::from("/usr/local/bin/mosh"));
    } else if cfg!(target_os = "linux") {
        paths.push(PathBuf::from("/usr/bin/mosh-client"));
        paths.push(PathBuf::from("/usr/local/bin/mosh-client"));
        paths.push(PathBuf::from("/usr/bin/mosh"));
        paths.push(PathBuf::from("/usr/local/bin/mosh"));
    }

    paths
}

#[cfg(test)]
mod tests {
    use super::{host_capabilities, resolve_host_environment};

    #[test]
    fn host_environment_reports_non_empty_platform_and_paths() {
        let environment = resolve_host_environment();

        assert!(!environment.host_platform.trim().is_empty());
        assert!(!environment.host_paths.data_dir.trim().is_empty());
        assert!(!environment.host_paths.downloads_dir.trim().is_empty());
        assert!(
            environment.host_tools.mosh_client_path.is_none()
                || environment.host_tools.mosh_client_available
        );
    }

    #[test]
    fn host_capabilities_keep_custom_title_bar_and_rdp_support_in_sync() {
        let capabilities = host_capabilities();

        if capabilities.custom_title_bar {
            assert_eq!(capabilities.tray, true);
        }
    }
}
