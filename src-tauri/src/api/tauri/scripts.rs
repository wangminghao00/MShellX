use crate::api::response::ApiResponse;
use crate::api::tauri::support::{normalize_required_string, ok_empty, ok_local};
use crate::bootstrap::AppContext;
use crate::errors::Result;
use crate::types::{ReplaceScriptsRequest, ScriptRecordDto, UpdateScriptRequest};

#[tauri::command]
pub async fn scripts_list(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<ScriptRecordDto>>> {
    ok_local(locale, context.scripts().list())
}

#[tauri::command]
pub async fn scripts_create(
    request: ScriptRecordDto,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<ScriptRecordDto>> {
    ok_local(locale, context.scripts().create(request))
}

#[tauri::command]
pub async fn scripts_update(
    id: String,
    request: UpdateScriptRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<ScriptRecordDto>> {
    ok_local(
        locale,
        (|| {
            let id = normalize_required_string(id, "id")?;
            context.scripts().update(&id, request)
        })(),
    )
}

#[tauri::command]
pub async fn scripts_delete(
    id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    ok_empty(
        locale,
        (|| {
            let id = normalize_required_string(id, "id")?;
            context.scripts().delete(&id)
        })(),
    )
}

#[tauri::command]
pub async fn scripts_replace_all(
    request: ReplaceScriptsRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<ScriptRecordDto>>> {
    ok_local(locale, context.scripts().replace_all(request.records))
}
