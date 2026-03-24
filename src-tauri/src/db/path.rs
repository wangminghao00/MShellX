use std::path::PathBuf;

use crate::errors::Result;
use crate::host::resolve_app_data_dir;

const DEFAULT_DB_FILENAME: &str = "mshellx.db";

pub(crate) fn resolve_data_dir() -> PathBuf {
    resolve_app_data_dir()
}

pub(super) fn resolve_db_path() -> Result<PathBuf> {
    Ok(resolve_data_dir().join(DEFAULT_DB_FILENAME))
}
