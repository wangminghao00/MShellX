use crate::api::response::ApiResponse;
use crate::api::tauri::support::ok_local;
use crate::errors::Result;

#[tauri::command]
pub fn system_get_install_dir(locale: Option<String>) -> Result<ApiResponse<String>> {
    ok_local(
        locale,
        (|| {
            let exe = std::env::current_exe().map_err(|error| {
                crate::errors::AppError::Other(format!(
                    "Resolve current executable path failed: {error}"
                ))
            })?;
            let install_dir = exe.parent().ok_or_else(|| {
                crate::errors::AppError::Other("Resolve install directory failed".into())
            })?;
            Ok(install_dir.to_string_lossy().to_string())
        })(),
    )
}
