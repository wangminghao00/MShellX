use std::path::PathBuf;

use crate::errors::Result;

const DEFAULT_DB_FILENAME: &str = "mshellx.db";

pub(crate) fn resolve_data_dir() -> PathBuf {
    std::env::var_os("MSHELLX_DATA_DIR")
        .map(PathBuf::from)
        .or_else(|| {
            std::env::var_os("LOCALAPPDATA").map(|value| PathBuf::from(value).join("mshellx"))
        })
        .or_else(|| std::env::var_os("APPDATA").map(|value| PathBuf::from(value).join("mshellx")))
        .or_else(|| std::env::var_os("HOME").map(|value| PathBuf::from(value).join(".mshellx")))
        .unwrap_or(std::env::temp_dir().join("mshellx"))
}

pub(super) fn resolve_db_path() -> Result<PathBuf> {
    Ok(resolve_data_dir().join(DEFAULT_DB_FILENAME))
}
