use crate::bootstrap::AppContext;
use crate::errors::Result;
use crate::infrastructure::logging::LogEntry;

#[tauri::command]
pub async fn logs_get(context: tauri::State<'_, AppContext>) -> Result<Vec<LogEntry>> {
    Ok(context.logging().list())
}

#[tauri::command]
pub async fn logs_clear(context: tauri::State<'_, AppContext>) -> Result<()> {
    context.logging().clear();
    Ok(())
}

#[tauri::command]
pub async fn logs_set_enabled(enabled: bool, context: tauri::State<'_, AppContext>) -> Result<()> {
    context.logging().set_enabled(enabled);
    Ok(())
}
