use crate::ai::types::{
    AiRunSnapshotDto, AiStreamRetryRequestDto, AiStreamStartRequestDto, AiStreamStartResultDto,
    ChatThreadDto, CodexConfigDto, CodexConfigInputDto, CodexRuntimePatchDto, IngestionJobDto,
    KnowledgeSearchHitDto, KnowledgeSourceDto, KnowledgeSourceInputDto, ProviderProfileDto,
    ProviderProfileInputDto, ThreadDetailDto, VectorStoreProfileDto, VectorStoreProfileInputDto,
};
use crate::api::response::ApiResponse;
use crate::api::tauri::support::{ok_proxy, resolve_api_locale};
use crate::bootstrap::AppContext;
use crate::errors::Result;

#[tauri::command]
pub fn ai_provider_list(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<ProviderProfileDto>>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.ai().list_provider_profiles(api_locale))
}

#[tauri::command]
pub fn ai_provider_upsert(
    profile: ProviderProfileInputDto,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<ProviderProfileDto>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.ai().upsert_provider_profile(api_locale, profile))
}

#[tauri::command]
pub fn ai_provider_delete(
    profile_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.ai().delete_provider_profile(api_locale, &profile_id))
}

#[tauri::command]
pub fn ai_codex_config_get(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<CodexConfigDto>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.ai().get_codex_config(api_locale))
}

#[tauri::command]
pub fn ai_codex_config_save(
    input: CodexConfigInputDto,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<CodexConfigDto>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.ai().save_codex_config(api_locale, input))
}

#[tauri::command]
pub fn ai_codex_runtime_patch(
    input: CodexRuntimePatchDto,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<CodexConfigDto>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.ai().patch_codex_runtime(api_locale, input))
}

#[tauri::command]
pub fn ai_vector_store_list(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<VectorStoreProfileDto>>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.ai().list_vector_store_profiles(api_locale))
}

#[tauri::command]
pub fn ai_vector_store_upsert(
    profile: VectorStoreProfileInputDto,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<VectorStoreProfileDto>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.ai().upsert_vector_store_profile(api_locale, profile))
}

#[tauri::command]
pub fn ai_vector_store_delete(
    profile_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.ai().delete_vector_store_profile(api_locale, &profile_id))
}

#[tauri::command]
pub fn ai_source_list(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<KnowledgeSourceDto>>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.ai().list_sources(api_locale))
}

#[tauri::command]
pub fn ai_source_upsert(
    source: KnowledgeSourceInputDto,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<KnowledgeSourceDto>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.ai().upsert_source(api_locale, source))
}

#[tauri::command]
pub fn ai_source_delete(
    source_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.ai().delete_source(api_locale, &source_id))
}

#[tauri::command]
pub async fn ai_source_sync(
    source_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<IngestionJobDto>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.ai().sync_source(api_locale, &source_id).await)
}

#[tauri::command]
pub async fn ai_knowledge_search(
    query: String,
    limit: Option<usize>,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<KnowledgeSearchHitDto>>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .ai()
            .search_knowledge(api_locale, &query, limit.unwrap_or(8))
            .await,
    )
}

#[tauri::command]
pub fn ai_thread_list(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<ChatThreadDto>>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.ai().list_threads(api_locale))
}

#[tauri::command]
pub fn ai_thread_detail(
    thread_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Option<ThreadDetailDto>>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.ai().get_thread_detail(api_locale, &thread_id))
}

#[tauri::command]
pub async fn ai_stream_start(
    request: AiStreamStartRequestDto,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<AiStreamStartResultDto>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.ai().start_stream(api_locale, request).await)
}

#[tauri::command]
pub async fn ai_stream_retry(
    request: AiStreamRetryRequestDto,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<AiStreamStartResultDto>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.ai().retry_stream(api_locale, request).await)
}

#[tauri::command]
pub fn ai_stream_cancel(
    run_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.ai().cancel_stream(api_locale, &run_id))
}

#[tauri::command]
pub fn ai_stream_detail(
    run_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Option<AiRunSnapshotDto>>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.ai().get_stream_detail(api_locale, &run_id))
}
