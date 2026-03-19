use crate::api::tauri::support::normalize_required_string;
use crate::bootstrap::AppContext;
use crate::errors::Result;
use crate::types::SystemInfoSnapshot;

#[tauri::command]
pub async fn monitoring_kill_process(
    session_id: String,
    pid: u32,
    context: tauri::State<'_, AppContext>,
) -> Result<bool> {
    context
        .monitoring()
        .kill_process(&normalize_required_string(session_id, "session_id")?, pid)
        .await
}

#[tauri::command]
pub async fn monitoring_get_local_system_info(
    context: tauri::State<'_, AppContext>,
) -> Result<SystemInfoSnapshot> {
    context.monitoring().get_local_system_info()
}
