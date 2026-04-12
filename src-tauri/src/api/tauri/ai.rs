use crate::ai::models::{
    AiRunSnapshotDto, AiStreamStartRequestDto, AiStreamStartResultDto, ChatThreadDto,
    CodexConfigDto, CodexConfigInputDto, CodexConfigTomlPatchInputDto, IngestionJobDto,
    KnowledgeSourceDto, KnowledgeSourceInputDto, PageActionResultDto, ProviderProfileDto,
    ProviderProfileInputDto, ThreadDetailDto, VectorStoreProfileDto, VectorStoreProfileInputDto,
};
use crate::api::response::ApiResponse;
use crate::api::tauri::support::ok_local;
use crate::bootstrap::AppContext;
use crate::errors::Result;

#[tauri::command]
pub fn ai_provider_list(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<ProviderProfileDto>>> {
    ok_local(locale, context.ai().list_provider_profiles())
}

#[tauri::command]
pub fn ai_provider_upsert(
    profile: ProviderProfileInputDto,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<ProviderProfileDto>> {
    ok_local(locale, context.ai().upsert_provider_profile(profile))
}

#[tauri::command]
pub fn ai_provider_delete(
    profile_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    ok_local(locale, context.ai().delete_provider_profile(&profile_id))
}

#[tauri::command]
pub fn ai_codex_config_get(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<CodexConfigDto>> {
    ok_local(locale, context.ai().get_codex_config())
}

#[tauri::command]
pub fn ai_codex_config_save(
    input: CodexConfigInputDto,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<CodexConfigDto>> {
    ok_local(locale, context.ai().save_codex_config(input))
}

#[tauri::command]
pub fn ai_codex_config_patch_toml(
    input: CodexConfigTomlPatchInputDto,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<String>> {
    ok_local(locale, context.ai().render_codex_config_toml_patch(input))
}

#[tauri::command]
pub fn ai_vector_store_list(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<VectorStoreProfileDto>>> {
    ok_local(locale, context.ai().list_vector_store_profiles())
}

#[tauri::command]
pub fn ai_vector_store_upsert(
    profile: VectorStoreProfileInputDto,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<VectorStoreProfileDto>> {
    ok_local(locale, context.ai().upsert_vector_store_profile(profile))
}

#[tauri::command]
pub fn ai_vector_store_delete(
    profile_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    ok_local(
        locale,
        context.ai().delete_vector_store_profile(&profile_id),
    )
}

#[tauri::command]
pub fn ai_source_list(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<KnowledgeSourceDto>>> {
    ok_local(locale, context.ai().list_sources())
}

#[tauri::command]
pub fn ai_source_upsert(
    source: KnowledgeSourceInputDto,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<KnowledgeSourceDto>> {
    ok_local(locale, context.ai().upsert_source(source))
}

#[tauri::command]
pub fn ai_source_delete(
    source_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    ok_local(locale, context.ai().delete_source(&source_id))
}

#[tauri::command]
pub async fn ai_source_sync(
    source_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<IngestionJobDto>> {
    ok_local(locale, context.ai().sync_source(&source_id).await)
}

#[tauri::command]
pub fn ai_thread_list(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<ChatThreadDto>>> {
    ok_local(locale, context.ai().list_threads())
}

#[tauri::command]
pub fn ai_thread_detail(
    thread_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Option<ThreadDetailDto>>> {
    ok_local(locale, context.ai().get_thread_detail(&thread_id))
}

#[tauri::command]
pub async fn ai_stream_start(
    request: AiStreamStartRequestDto,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<AiStreamStartResultDto>> {
    ok_local(locale, context.ai().start_stream(request).await)
}

#[tauri::command]
pub fn ai_stream_cancel(
    run_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    ok_local(locale, context.ai().cancel_stream(&run_id))
}

#[tauri::command]
pub fn ai_stream_detail(
    run_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Option<AiRunSnapshotDto>>> {
    ok_local(locale, context.ai().get_stream_detail(&run_id))
}

#[tauri::command]
pub fn ai_action_submit(
    result: PageActionResultDto,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    ok_local(locale, context.ai().submit_action_result(result))
}

#[cfg(test)]
mod tests {
    use super::AiStreamStartRequestDto;
    use crate::ai::models::{ChatProviderMode, ChatTaskHint, PageContextSnapshotDto};
    use serde_json::json;

    fn sample_page_context() -> PageContextSnapshotDto {
        PageContextSnapshotDto {
            page_id: "workspace".to_string(),
            page_path: "/workspace".to_string(),
            page_title: "Workspace".to_string(),
            summary: "Current workspace page".to_string(),
            active_session_id: Some("session-1".to_string()),
            selected_entity: json!({}),
            active_target: json!({}),
            available_actions: Vec::new(),
            context_version: "ctx-1".to_string(),
            data: json!({}),
        }
    }

    #[test]
    fn contract_ai_stream_start_request_deserializes_provider_mode_and_codex_runtime() {
        let payload = json!({
            "threadId": "thread-1",
            "message": "继续分析 codex 路由",
            "pageContext": {
                "pageId": "workspace",
                "pagePath": "/workspace",
                "pageTitle": "Workspace",
                "summary": "Current workspace page",
                "activeSessionId": "session-1",
                "selectedEntity": {},
                "activeTarget": {},
                "availableActions": [],
                "contextVersion": "ctx-1",
                "data": {},
            },
            "providerId": "provider-codex",
            "providerMode": "explicit",
            "model": "gpt-5-codex",
            "reasoningEffort": "high",
            "createNewThread": true,
            "taskHint": "code",
        });

        let request: AiStreamStartRequestDto =
            serde_json::from_value(payload).expect("request should deserialize");
        assert_eq!(request.provider_id.as_deref(), Some("provider-codex"));
        assert_eq!(request.provider_mode, ChatProviderMode::Explicit);
        assert_eq!(request.model.as_deref(), Some("gpt-5-codex"));
        assert_eq!(request.reasoning_effort.as_deref(), Some("high"));
        assert!(request.create_new_thread);
        assert_eq!(request.task_hint, ChatTaskHint::Code);
    }

    #[test]
    fn contract_ai_stream_start_request_serializes_provider_mode_and_codex_runtime() {
        let request = AiStreamStartRequestDto {
            thread_id: Some("thread-2".to_string()),
            message: "继续".to_string(),
            page_context: sample_page_context(),
            provider_id: Some("provider-codex".to_string()),
            provider_mode: ChatProviderMode::Auto,
            model: Some("codex-mini".to_string()),
            reasoning_effort: Some("medium".to_string()),
            create_new_thread: false,
            task_hint: ChatTaskHint::General,
        };

        let value = serde_json::to_value(request).expect("request should serialize");
        assert_eq!(value["providerMode"], "auto");
        assert_eq!(value["model"], "codex-mini");
        assert_eq!(value["reasoningEffort"], "medium");
        assert_eq!(value["taskHint"], "general");
        assert_eq!(value["pageContext"]["pageId"], "workspace");
    }
}
