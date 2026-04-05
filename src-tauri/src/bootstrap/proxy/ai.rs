use std::sync::Arc;

use serde_json::json;

use crate::ai::models::{
    AiRunSnapshotDto, AiStreamRetryRequestDto, AiStreamStartRequestDto, AiStreamStartResultDto,
    ChatThreadDto, CodexConfigDto, CodexConfigInputDto, IngestionJobDto, KnowledgeSourceDto,
    KnowledgeSourceInputDto, ProviderProfileDto, ProviderProfileInputDto, ThreadDetailDto,
    VectorStoreProfileDto, VectorStoreProfileInputDto,
};
use crate::api::response::{ApiLocale, ApiResponse};
use crate::daemon::DaemonClient;
use crate::errors::Result;

use super::common::invoke;

#[derive(Debug, Clone)]
pub struct AiProxyService {
    client: Arc<DaemonClient>,
}

impl AiProxyService {
    pub fn new(client: Arc<DaemonClient>) -> Self {
        Self { client }
    }

    pub fn list_provider_profiles(
        &self,
        locale: ApiLocale,
    ) -> Result<ApiResponse<Vec<ProviderProfileDto>>> {
        invoke(&self.client, locale, "ai_provider_list", json!({}))
    }

    pub fn upsert_provider_profile(
        &self,
        locale: ApiLocale,
        profile: ProviderProfileInputDto,
    ) -> Result<ApiResponse<ProviderProfileDto>> {
        invoke(
            &self.client,
            locale,
            "ai_provider_upsert",
            json!({ "profile": profile }),
        )
    }

    pub fn delete_provider_profile(
        &self,
        locale: ApiLocale,
        profile_id: &str,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "ai_provider_delete",
            json!({ "profileId": profile_id }),
        )
    }

    pub fn get_codex_config(&self, locale: ApiLocale) -> Result<ApiResponse<CodexConfigDto>> {
        invoke(&self.client, locale, "ai_codex_config_get", json!({}))
    }

    pub fn save_codex_config(
        &self,
        locale: ApiLocale,
        input: CodexConfigInputDto,
    ) -> Result<ApiResponse<CodexConfigDto>> {
        invoke(
            &self.client,
            locale,
            "ai_codex_config_save",
            json!({ "input": input }),
        )
    }

    pub fn list_vector_store_profiles(
        &self,
        locale: ApiLocale,
    ) -> Result<ApiResponse<Vec<VectorStoreProfileDto>>> {
        invoke(&self.client, locale, "ai_vector_store_list", json!({}))
    }

    pub fn upsert_vector_store_profile(
        &self,
        locale: ApiLocale,
        profile: VectorStoreProfileInputDto,
    ) -> Result<ApiResponse<VectorStoreProfileDto>> {
        invoke(
            &self.client,
            locale,
            "ai_vector_store_upsert",
            json!({ "profile": profile }),
        )
    }

    pub fn delete_vector_store_profile(
        &self,
        locale: ApiLocale,
        profile_id: &str,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "ai_vector_store_delete",
            json!({ "profileId": profile_id }),
        )
    }

    pub fn list_sources(&self, locale: ApiLocale) -> Result<ApiResponse<Vec<KnowledgeSourceDto>>> {
        invoke(&self.client, locale, "ai_source_list", json!({}))
    }

    pub fn upsert_source(
        &self,
        locale: ApiLocale,
        source: KnowledgeSourceInputDto,
    ) -> Result<ApiResponse<KnowledgeSourceDto>> {
        invoke(
            &self.client,
            locale,
            "ai_source_upsert",
            json!({ "source": source }),
        )
    }

    pub fn delete_source(&self, locale: ApiLocale, source_id: &str) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "ai_source_delete",
            json!({ "sourceId": source_id }),
        )
    }

    pub async fn sync_source(
        &self,
        locale: ApiLocale,
        source_id: &str,
    ) -> Result<ApiResponse<IngestionJobDto>> {
        invoke(
            &self.client,
            locale,
            "ai_source_sync",
            json!({ "sourceId": source_id }),
        )
    }

    pub fn list_threads(&self, locale: ApiLocale) -> Result<ApiResponse<Vec<ChatThreadDto>>> {
        invoke(&self.client, locale, "ai_thread_list", json!({}))
    }

    pub fn get_thread_detail(
        &self,
        locale: ApiLocale,
        thread_id: &str,
    ) -> Result<ApiResponse<Option<ThreadDetailDto>>> {
        invoke(
            &self.client,
            locale,
            "ai_thread_detail",
            json!({ "threadId": thread_id }),
        )
    }

    pub async fn start_stream(
        &self,
        locale: ApiLocale,
        request: AiStreamStartRequestDto,
    ) -> Result<ApiResponse<AiStreamStartResultDto>> {
        invoke(
            &self.client,
            locale,
            "ai_stream_start",
            json!({ "request": request }),
        )
    }

    pub async fn retry_stream(
        &self,
        locale: ApiLocale,
        request: AiStreamRetryRequestDto,
    ) -> Result<ApiResponse<AiStreamStartResultDto>> {
        invoke(
            &self.client,
            locale,
            "ai_stream_retry",
            json!({ "request": request }),
        )
    }

    pub fn cancel_stream(&self, locale: ApiLocale, run_id: &str) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "ai_stream_cancel",
            json!({ "runId": run_id }),
        )
    }

    pub fn get_stream_detail(
        &self,
        locale: ApiLocale,
        run_id: &str,
    ) -> Result<ApiResponse<Option<AiRunSnapshotDto>>> {
        invoke(
            &self.client,
            locale,
            "ai_stream_detail",
            json!({ "runId": run_id }),
        )
    }
}
