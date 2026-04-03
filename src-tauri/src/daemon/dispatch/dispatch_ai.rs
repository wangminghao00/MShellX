use serde_json::Value;

use crate::ai::types::{
    AiStreamRetryRequestDto, AiStreamStartRequestDto, CodexConfigInputDto, CodexRuntimePatchDto,
    KnowledgeSourceInputDto, ProviderProfileInputDto, VectorStoreProfileInputDto,
};
use crate::bootstrap::DaemonContext;
use crate::errors::Result;

use super::dispatch_common::{field, to_value};

pub(super) async fn handle_ai(
    context: &DaemonContext,
    command: &str,
    payload: &Value,
) -> Result<Option<Result<Value>>> {
    let result = match command {
        "ai_provider_list" => Some(to_value(context.ai().list_provider_profiles()?)),
        "ai_provider_upsert" => {
            let profile: ProviderProfileInputDto = field(payload, "profile")?;
            Some(to_value(context.ai().upsert_provider_profile(profile)?))
        }
        "ai_provider_delete" => {
            let profile_id: String = field(payload, "profileId")?;
            context.ai().delete_provider_profile(&profile_id)?;
            Some(Ok(Value::Null))
        }
        "ai_codex_config_get" => Some(to_value(context.ai().get_codex_config()?)),
        "ai_codex_config_save" => {
            let input: CodexConfigInputDto = field(payload, "input")?;
            Some(to_value(context.ai().save_codex_config(input)?))
        }
        "ai_codex_runtime_patch" => {
            let input: CodexRuntimePatchDto = field(payload, "input")?;
            Some(to_value(context.ai().patch_codex_runtime(input)?))
        }
        "ai_vector_store_list" => Some(to_value(context.ai().list_vector_store_profiles()?)),
        "ai_vector_store_upsert" => {
            let profile: VectorStoreProfileInputDto = field(payload, "profile")?;
            Some(to_value(context.ai().upsert_vector_store_profile(profile)?))
        }
        "ai_vector_store_delete" => {
            let profile_id: String = field(payload, "profileId")?;
            context.ai().delete_vector_store_profile(&profile_id)?;
            Some(Ok(Value::Null))
        }
        "ai_source_list" => Some(to_value(context.ai().list_sources()?)),
        "ai_source_upsert" => {
            let source: KnowledgeSourceInputDto = field(payload, "source")?;
            Some(to_value(context.ai().upsert_source(source)?))
        }
        "ai_source_delete" => {
            let source_id: String = field(payload, "sourceId")?;
            context.ai().delete_source(&source_id)?;
            Some(Ok(Value::Null))
        }
        "ai_source_sync" => {
            let source_id: String = field(payload, "sourceId")?;
            Some(to_value(context.ai().sync_source(&source_id).await?))
        }
        "ai_knowledge_search" => {
            let query: String = field(payload, "query")?;
            let limit: Option<usize> = field(payload, "limit")?;
            Some(to_value(
                context.ai().search_knowledge(&query, limit.unwrap_or(8)).await?,
            ))
        }
        "ai_thread_list" => Some(to_value(context.ai().list_threads()?)),
        "ai_thread_detail" => {
            let thread_id: String = field(payload, "threadId")?;
            Some(to_value(context.ai().get_thread_detail(&thread_id)?))
        }
        "ai_stream_start" => {
            let request: AiStreamStartRequestDto = field(payload, "request")?;
            Some(to_value(context.ai().start_stream(request).await?))
        }
        "ai_stream_retry" => {
            let request: AiStreamRetryRequestDto = field(payload, "request")?;
            Some(to_value(context.ai().retry_stream(request).await?))
        }
        "ai_stream_cancel" => {
            let run_id: String = field(payload, "runId")?;
            context.ai().cancel_stream(&run_id)?;
            Some(Ok(Value::Null))
        }
        "ai_stream_detail" => {
            let run_id: String = field(payload, "runId")?;
            Some(to_value(context.ai().get_stream_detail(&run_id)?))
        }
        "ai_codex_tool_invoke" => {
            let run_id: String = field(payload, "runId")?;
            let tool_name: String = field(payload, "toolName")?;
            let args: Value = field(payload, "args")?;
            Some(to_value(
                context.ai().invoke_codex_tool(&run_id, &tool_name, args).await?,
            ))
        }
        _ => None,
    };

    Ok(result)
}
