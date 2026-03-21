use crate::api::response::ApiResponse;
use crate::api::tauri::support::{normalize_required_string, ok_proxy, resolve_api_locale};
use crate::application::{OpenSessionRequest, RuntimeDesktopPreferences};
use crate::bootstrap::AppContext;
use crate::core::runtime_session::RuntimeSessionDescriptor;
use crate::errors::Result;
use crate::types::{StartupVncViewerCliLaunchResultDto, StartupVncViewerCliRequestDto};

#[tauri::command]
pub async fn runtime_sessions_open_connection(
    connection_id: String,
    desktop_preferences: Option<RuntimeDesktopPreferences>,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<RuntimeSessionDescriptor>> {
    let api_locale = resolve_api_locale(locale.clone());
    match normalize_required_string(connection_id, "connection_id") {
        Ok(connection_id) => ok_proxy(
            locale,
            context
                .runtime_sessions()
                .open_connection(api_locale, &connection_id, desktop_preferences)
                .await,
        ),
        Err(error) => Ok(ApiResponse::error(
            error.code(),
            error.localized_message(api_locale),
        )),
    }
}

#[tauri::command]
pub async fn runtime_sessions_open(
    request: OpenSessionRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<RuntimeSessionDescriptor>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .runtime_sessions()
            .open_session(api_locale, request)
            .await,
    )
}

#[tauri::command]
pub async fn runtime_sessions_close(
    session_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    match normalize_required_string(session_id, "session_id") {
        Ok(session_id) => ok_proxy(
            locale,
            context
                .runtime_sessions()
                .close(api_locale, &session_id)
                .await,
        ),
        Err(error) => Ok(ApiResponse::error(
            error.code(),
            error.localized_message(api_locale),
        )),
    }
}

#[tauri::command]
pub async fn runtime_sessions_reconnect(
    session_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<RuntimeSessionDescriptor>> {
    let api_locale = resolve_api_locale(locale.clone());
    match normalize_required_string(session_id, "session_id") {
        Ok(session_id) => ok_proxy(
            locale,
            context
                .runtime_sessions()
                .reconnect(api_locale, &session_id)
                .await,
        ),
        Err(error) => Ok(ApiResponse::error(
            error.code(),
            error.localized_message(api_locale),
        )),
    }
}

#[tauri::command]
pub async fn runtime_sessions_get(
    session_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<RuntimeSessionDescriptor>> {
    let api_locale = resolve_api_locale(locale.clone());
    match normalize_required_string(session_id, "session_id") {
        Ok(session_id) => ok_proxy(
            locale,
            context.runtime_sessions().get(api_locale, &session_id),
        ),
        Err(error) => Ok(ApiResponse::error(
            error.code(),
            error.localized_message(api_locale),
        )),
    }
}

#[tauri::command]
pub async fn runtime_sessions_list(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<RuntimeSessionDescriptor>>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.runtime_sessions().list(api_locale))
}

#[tauri::command]
pub async fn runtime_sessions_peek_startup_vnc_cli_request(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Option<StartupVncViewerCliRequestDto>>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .runtime_sessions()
            .peek_startup_vnc_cli_request(api_locale),
    )
}

#[tauri::command]
pub async fn runtime_sessions_launch_startup_vnc_cli_request(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Option<StartupVncViewerCliLaunchResultDto>>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .runtime_sessions()
            .launch_startup_vnc_cli_request(api_locale)
            .await,
    )
}
