use serde::{Deserialize, Serialize};

use crate::errors::{AppError, Result};

use super::DaemonPaths;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DaemonManifest {
    pub rpc_addr: String,
    pub auth_token: String,
    pub pid: u32,
    pub started_at: u64,
}

pub fn read_manifest(paths: &DaemonPaths) -> Result<Option<DaemonManifest>> {
    if !paths.manifest_path.exists() {
        return Ok(None);
    }
    let raw = std::fs::read_to_string(&paths.manifest_path)?;
    let manifest = serde_json::from_str::<DaemonManifest>(&raw)
        .map_err(|error| AppError::Other(format!("Parse daemon manifest failed: {error}")))?;
    Ok(Some(manifest))
}

pub fn write_manifest(paths: &DaemonPaths, manifest: &DaemonManifest) -> Result<()> {
    let temp_path = paths.manifest_path.with_extension("json.tmp");
    let raw = serde_json::to_string_pretty(manifest)
        .map_err(|error| AppError::Other(format!("Serialize daemon manifest failed: {error}")))?;
    std::fs::write(&temp_path, raw)?;
    std::fs::rename(&temp_path, &paths.manifest_path)?;
    Ok(())
}
