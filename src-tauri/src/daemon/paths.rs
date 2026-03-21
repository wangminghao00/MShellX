use std::path::PathBuf;

use crate::errors::Result;

const RUNTIME_DIR_NAME: &str = "runtime";
const DAEMON_MANIFEST_FILE: &str = "daemon-manifest.json";
const DAEMON_LOCK_FILE: &str = "daemon-start.lock";

#[derive(Debug, Clone)]
pub struct DaemonPaths {
    pub runtime_dir: PathBuf,
    pub manifest_path: PathBuf,
    pub lock_path: PathBuf,
}

impl DaemonPaths {
    pub fn resolve() -> Result<Self> {
        let base_dir = std::env::var_os("MSHELLX_DATA_DIR")
            .map(PathBuf::from)
            .or_else(|| {
                std::env::var_os("LOCALAPPDATA").map(|value| PathBuf::from(value).join("mshellx"))
            })
            .or_else(|| {
                std::env::var_os("APPDATA").map(|value| PathBuf::from(value).join("mshellx"))
            })
            .or_else(|| std::env::var_os("HOME").map(|value| PathBuf::from(value).join(".mshellx")))
            .unwrap_or(std::env::temp_dir().join("mshellx"));
        let runtime_dir = base_dir.join(RUNTIME_DIR_NAME);
        std::fs::create_dir_all(&runtime_dir)?;
        Ok(Self {
            manifest_path: runtime_dir.join(DAEMON_MANIFEST_FILE),
            lock_path: runtime_dir.join(DAEMON_LOCK_FILE),
            runtime_dir,
        })
    }
}
