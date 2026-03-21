use crate::api::response::ApiResponse;
use crate::api::tauri::support::{normalize_required_string, ok_proxy, resolve_api_locale};
use crate::application::TerminalConnectRequest;
use crate::bootstrap::AppContext;
use crate::core::runtime_session::RuntimeSessionDescriptor;
use crate::core::terminal::TerminalEventSnapshot;
use crate::errors::Result;

#[tauri::command]
pub async fn terminal_sessions_open(
    request: TerminalConnectRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<RuntimeSessionDescriptor>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context.terminal_sessions().open(api_locale, request).await,
    )
}

#[tauri::command]
pub async fn terminal_sessions_snapshot(
    session_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<TerminalEventSnapshot>> {
    let api_locale = resolve_api_locale(locale.clone());
    match normalize_required_string(session_id, "session_id") {
        Ok(session_id) => ok_proxy(
            locale,
            context
                .terminal_sessions()
                .snapshot(api_locale, &session_id)
                .await,
        ),
        Err(error) => Ok(ApiResponse::error(
            error.code(),
            error.localized_message(api_locale),
        )),
    }
}
