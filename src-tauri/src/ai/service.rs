use crate::application::{
    ConnectionsApplicationService, RemoteExecApplicationService,
    RemoteFileSystemApplicationService, RuntimeSessionsApplicationService,
    SchedulerApplicationService,
};
use crate::errors::Result;
use crate::infrastructure::realtime::WebSocketService;

use super::execution_policy_service::ExecutionPolicyService;
use super::knowledge_service::KnowledgeService;
use super::provider_router::ProviderRouter;
use super::run_stream_engine::RunStreamEngine;
use super::types::{
    AiRunSnapshotDto, AiStreamRetryRequestDto, AiStreamStartRequestDto, AiStreamStartResultDto,
    CodexConfigDto, CodexConfigInputDto, CodexRuntimePatchDto, IngestionJobDto,
    KnowledgeSearchHitDto, KnowledgeSourceDto, KnowledgeSourceInputDto, ProviderProfileDto,
    ProviderProfileInputDto, ThreadDetailDto, VectorStoreProfileDto, VectorStoreProfileInputDto,
};

#[derive(Clone)]
pub struct AiService {
    provider_router: ProviderRouter,
    knowledge_service: KnowledgeService,
    run_stream_engine: RunStreamEngine,
}

impl AiService {
    #[allow(clippy::too_many_arguments)]
    pub fn new(
        connections: ConnectionsApplicationService,
        runtime_sessions: RuntimeSessionsApplicationService,
        remote_exec: RemoteExecApplicationService,
        remote_fs: RemoteFileSystemApplicationService,
        scheduler: SchedulerApplicationService,
        realtime: WebSocketService,
    ) -> Result<Self> {
        let execution_policy = ExecutionPolicyService::new();
        let provider_router = ProviderRouter::new()?;
        let knowledge_service = KnowledgeService::new(
            provider_router.clone(),
            connections.clone(),
            runtime_sessions.clone(),
            remote_fs.clone(),
            scheduler.clone(),
        )?;
        let run_stream_engine = RunStreamEngine::new(
            provider_router.clone(),
            knowledge_service.clone(),
            execution_policy.clone(),
            connections,
            runtime_sessions,
            remote_exec,
            remote_fs,
            scheduler,
            realtime,
        );

        Ok(Self {
            provider_router,
            knowledge_service,
            run_stream_engine,
        })
    }

    pub async fn start(&self) {
        self.knowledge_service.resume_incomplete_jobs().await;
        self.run_stream_engine.resume_incomplete_runs().await;
    }

    pub fn list_provider_profiles(&self) -> Result<Vec<ProviderProfileDto>> {
        self.provider_router.list_profiles()
    }

    pub fn upsert_provider_profile(
        &self,
        input: ProviderProfileInputDto,
    ) -> Result<ProviderProfileDto> {
        self.provider_router.upsert_profile(input)
    }

    pub fn delete_provider_profile(&self, profile_id: &str) -> Result<()> {
        self.provider_router.delete_profile(profile_id)
    }

    pub fn get_codex_config(&self) -> Result<CodexConfigDto> {
        super::codex_config::read_codex_config()
    }

    pub fn save_codex_config(&self, input: CodexConfigInputDto) -> Result<CodexConfigDto> {
        super::codex_config::save_codex_config(input)
    }

    pub fn patch_codex_runtime(&self, input: CodexRuntimePatchDto) -> Result<CodexConfigDto> {
        super::codex_config::patch_runtime_settings(input)
    }

    pub fn list_vector_store_profiles(&self) -> Result<Vec<VectorStoreProfileDto>> {
        self.knowledge_service.list_vector_store_profiles()
    }

    pub fn upsert_vector_store_profile(
        &self,
        input: VectorStoreProfileInputDto,
    ) -> Result<VectorStoreProfileDto> {
        self.knowledge_service.upsert_vector_store_profile(input)
    }

    pub fn delete_vector_store_profile(&self, profile_id: &str) -> Result<()> {
        self.knowledge_service.delete_vector_store_profile(profile_id)
    }

    pub fn list_sources(&self) -> Result<Vec<KnowledgeSourceDto>> {
        self.knowledge_service.list_sources()
    }

    pub fn upsert_source(&self, input: KnowledgeSourceInputDto) -> Result<KnowledgeSourceDto> {
        self.knowledge_service.upsert_source(input)
    }

    pub fn delete_source(&self, source_id: &str) -> Result<()> {
        self.knowledge_service.delete_source(source_id)
    }

    pub async fn sync_source(&self, source_id: &str) -> Result<IngestionJobDto> {
        self.knowledge_service.sync_source(source_id).await
    }

    pub async fn search_knowledge(
        &self,
        query: &str,
        limit: usize,
    ) -> Result<Vec<KnowledgeSearchHitDto>> {
        self.knowledge_service.search(query, limit).await
    }

    pub fn list_threads(&self) -> Result<Vec<super::types::ChatThreadDto>> {
        self.run_stream_engine.list_threads()
    }

    pub fn get_thread_detail(&self, thread_id: &str) -> Result<Option<ThreadDetailDto>> {
        self.run_stream_engine.get_thread_detail(thread_id)
    }

    pub async fn start_stream(
        &self,
        request: AiStreamStartRequestDto,
    ) -> Result<AiStreamStartResultDto> {
        self.run_stream_engine.start_stream(request).await
    }

    pub async fn retry_stream(
        &self,
        request: AiStreamRetryRequestDto,
    ) -> Result<AiStreamStartResultDto> {
        self.run_stream_engine.retry_stream(request).await
    }

    pub fn cancel_stream(&self, run_id: &str) -> Result<()> {
        self.run_stream_engine.cancel_stream(run_id)
    }

    pub fn get_stream_detail(&self, run_id: &str) -> Result<Option<AiRunSnapshotDto>> {
        self.run_stream_engine.get_stream_detail(run_id)
    }

    pub async fn invoke_codex_tool(
        &self,
        run_id: &str,
        tool_name: &str,
        args: serde_json::Value,
    ) -> Result<serde_json::Value> {
        self.run_stream_engine
            .invoke_codex_tool(run_id, tool_name, args)
            .await
    }
}
