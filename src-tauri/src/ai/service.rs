use std::sync::Arc;

use crate::application::{
    ConnectionsApplicationService, RemoteExecApplicationService,
    RemoteFileSystemApplicationService, RuntimeSessionsApplicationService,
    SchedulerApplicationService,
};
use crate::errors::Result;
use crate::infrastructure::realtime::WebSocketService;

use super::agent::ToolExecutor;
use super::gateway::AiGateway;
use super::models::{
    AiRunSnapshotDto, AiStreamStartRequestDto, AiStreamStartResultDto, CodexConfigDto,
    CodexConfigInputDto, CodexConfigTomlPatchInputDto, IngestionJobDto, KnowledgeSourceDto,
    KnowledgeSourceInputDto, PageActionResultDto, ProviderKind, ProviderProfileDto,
    ProviderProfileInputDto, ThreadDetailDto, VectorStoreProfileDto, VectorStoreProfileInputDto,
};
use super::provider::{
    claude_code::ClaudeCodeProvider,
    codex::{self, CodexProvider},
    codex_cli,
    local::LocalProvider,
};
use super::rag::{EmbedderService, QdrantVectorStore, RetrieverService, SourceIndexer};
use super::repo::{knowledge_repo, provider_repo, schema, thread_session_repo};
use super::runtime::{RunRegistry, StreamService, ThreadService};

#[derive(Clone)]
pub struct AiService {
    threads: ThreadService,
    stream: StreamService,
    indexer: SourceIndexer,
}

impl AiService {
    #[allow(clippy::too_many_arguments)]
    pub fn new(
        connections: ConnectionsApplicationService,
        runtime_sessions: RuntimeSessionsApplicationService,
        _remote_exec: RemoteExecApplicationService,
        remote_fs: RemoteFileSystemApplicationService,
        scheduler: SchedulerApplicationService,
        realtime: WebSocketService,
    ) -> Result<Self> {
        schema::ensure_ai_schema_v6()?;

        let tools = ToolExecutor::new();
        let runs = RunRegistry::default();
        let codex_provider = Arc::new(CodexProvider::new(runs.clone()));
        let claude_provider = Arc::new(ClaudeCodeProvider::new());
        let local_provider = Arc::new(LocalProvider::new());
        let embedder = EmbedderService::new(local_provider.clone());
        let vector_store = QdrantVectorStore::new();
        let retriever = RetrieverService::new(embedder.clone(), vector_store.clone());
        let gateway = AiGateway::new(
            codex_provider,
            claude_provider,
            local_provider,
            retriever,
            tools.clone(),
            runs.clone(),
        );
        let threads = ThreadService;
        let stream = StreamService::new(gateway, threads.clone(), runs, realtime);
        let indexer = SourceIndexer::new(
            connections,
            runtime_sessions,
            remote_fs,
            scheduler,
            embedder,
            vector_store,
        );

        Ok(Self {
            threads,
            stream,
            indexer,
        })
    }

    pub async fn start(&self) {
        if let Err(error) = clear_legacy_codex_thread_sessions() {
            log::warn!("Clear legacy Codex thread sessions failed: {}", error);
        }
        if let Err(error) = self.indexer.recover_incomplete_jobs() {
            log::warn!("Recover AI ingestion jobs failed: {}", error);
        }
        if let Err(error) = self.stream.recover_incomplete_runs() {
            log::warn!("Recover AI runs failed: {}", error);
        }
    }

    pub fn list_provider_profiles(&self) -> Result<Vec<ProviderProfileDto>> {
        provider_repo::list_provider_profiles()?
            .into_iter()
            .map(hydrate_provider_profile)
            .collect()
    }

    pub fn upsert_provider_profile(
        &self,
        input: ProviderProfileInputDto,
    ) -> Result<ProviderProfileDto> {
        hydrate_provider_profile(provider_repo::upsert_provider_profile(input)?)
    }

    pub fn delete_provider_profile(&self, profile_id: &str) -> Result<()> {
        provider_repo::delete_provider_profile(profile_id)
    }

    pub fn get_codex_config(&self) -> Result<CodexConfigDto> {
        codex_cli::read_codex_config()
    }

    pub fn save_codex_config(&self, input: CodexConfigInputDto) -> Result<CodexConfigDto> {
        codex_cli::save_codex_config(input)
    }

    pub fn render_codex_config_toml_patch(
        &self,
        input: CodexConfigTomlPatchInputDto,
    ) -> Result<String> {
        codex_cli::render_config_toml_from_form_patch(input)
    }

    pub fn list_vector_store_profiles(&self) -> Result<Vec<VectorStoreProfileDto>> {
        provider_repo::list_vector_store_profiles()
    }

    pub fn upsert_vector_store_profile(
        &self,
        input: VectorStoreProfileInputDto,
    ) -> Result<VectorStoreProfileDto> {
        provider_repo::upsert_vector_store_profile(input)
    }

    pub fn delete_vector_store_profile(&self, profile_id: &str) -> Result<()> {
        provider_repo::delete_vector_store_profile(profile_id)
    }

    pub fn list_sources(&self) -> Result<Vec<KnowledgeSourceDto>> {
        knowledge_repo::list_sources()
    }

    pub fn upsert_source(&self, input: KnowledgeSourceInputDto) -> Result<KnowledgeSourceDto> {
        knowledge_repo::upsert_source(input)
    }

    pub fn delete_source(&self, source_id: &str) -> Result<()> {
        knowledge_repo::delete_source(source_id)
    }

    pub async fn sync_source(&self, source_id: &str) -> Result<IngestionJobDto> {
        self.indexer.sync_source(source_id).await
    }

    pub fn list_threads(&self) -> Result<Vec<super::models::ChatThreadDto>> {
        self.threads.list_threads()
    }

    pub fn get_thread_detail(&self, thread_id: &str) -> Result<Option<ThreadDetailDto>> {
        self.threads.thread_detail(thread_id)
    }

    pub async fn start_stream(
        &self,
        request: AiStreamStartRequestDto,
    ) -> Result<AiStreamStartResultDto> {
        self.stream.start_stream(request).await
    }

    pub fn cancel_stream(&self, run_id: &str) -> Result<()> {
        self.stream.cancel_stream(run_id)
    }

    pub fn shutdown(&self) {
        self.stream.cancel_all();
    }

    pub fn get_stream_detail(&self, run_id: &str) -> Result<Option<AiRunSnapshotDto>> {
        self.stream.get_stream_detail(run_id)
    }

    pub fn submit_action_result(&self, result: PageActionResultDto) -> Result<()> {
        self.stream.submit_action_result(result)
    }
}

fn hydrate_provider_profile(profile: ProviderProfileDto) -> Result<ProviderProfileDto> {
    if profile.kind == ProviderKind::Codex {
        codex_cli::hydrate_profile(profile)
    } else {
        Ok(profile)
    }
}

fn clear_legacy_codex_thread_sessions() -> Result<()> {
    let sessions = thread_session_repo::list_thread_sessions_by_kind(ProviderKind::Codex)?;
    for session in sessions {
        let binding_version = session
            .metadata
            .get("threadSessionBindingVersion")
            .and_then(serde_json::Value::as_str)
            .map(str::trim)
            .unwrap_or_default();
        let config_hash = session.config_hash.trim();
        if binding_version == codex::current_thread_session_binding_version()
            && !config_hash.is_empty()
        {
            continue;
        }
        thread_session_repo::delete_thread_session(&session.thread_id, &session.provider_id)?;
    }
    Ok(())
}
