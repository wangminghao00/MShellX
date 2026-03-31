use std::path::{Path, PathBuf};

use crate::errors::Result;
use crate::host::resolve_app_data_dir;

const DEFAULT_DB_FILENAME: &str = "mshellx.db";
pub(crate) const DB_PATH_ENV: &str = "MSHELLX_DB_PATH";

pub(crate) fn resolve_data_dir() -> PathBuf {
    resolve_app_data_dir()
}

pub(super) fn resolve_db_path() -> Result<PathBuf> {
    if let Some(explicit) = std::env::var_os(DB_PATH_ENV).map(PathBuf::from) {
        return Ok(explicit);
    }

    if let Some(path) = resolve_dev_db_path() {
        return Ok(path);
    }

    Ok(resolve_data_dir().join(DEFAULT_DB_FILENAME))
}

fn resolve_dev_db_path() -> Option<PathBuf> {
    if !cfg!(debug_assertions) || std::env::var_os("MSHELLX_DATA_DIR").is_some() {
        return None;
    }

    Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .map(|project_root| project_root.join("db").join(DEFAULT_DB_FILENAME))
}

#[cfg(test)]
mod tests {
    use super::resolve_db_path;
    use std::path::Path;

    #[test]
    fn debug_build_defaults_to_project_root_db_directory() {
        if !cfg!(debug_assertions) || std::env::var_os("MSHELLX_DATA_DIR").is_some() {
            return;
        }

        let path = resolve_db_path().expect("resolve db path");
        let expected = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .expect("workspace root")
            .join("db")
            .join("mshellx.db");

        assert_eq!(path, expected);
    }
}
