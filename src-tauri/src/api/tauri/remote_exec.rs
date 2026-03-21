use crate::api::response::ApiResponse;
use crate::api::tauri::support::{ok_proxy, resolve_api_locale};
use crate::bootstrap::AppContext;
use crate::core::runtime_session::RemoteExecResult;
use crate::errors::Result;

#[tauri::command]
pub async fn remote_exec_run(
    session_id: String,
    command: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<RemoteExecResult>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .remote_exec()
            .run(api_locale, &session_id, &command)
            .await,
    )
}
