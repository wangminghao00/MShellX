use crate::errors::{AppError, Result};

#[tauri::command]
pub fn system_get_install_dir() -> Result<String> {
    let exe = std::env::current_exe()
        .map_err(|error| AppError::Other(format!("Resolve current executable path failed: {error}")))?;
    let install_dir = exe
        .parent()
        .ok_or_else(|| AppError::Other("Resolve install directory failed".into()))?;
    Ok(install_dir.to_string_lossy().to_string())
}

