use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use crate::errors::{AppError, Result};

use super::storage;
use super::types::{ExecutionPolicyDto, ExecutionPolicyInputDto};

#[derive(Debug, Clone)]
pub struct LocalExecutionRequest {
    pub command: String,
    pub workdir: String,
    pub env: BTreeMap<String, String>,
    pub timeout_ms: Option<u64>,
}

#[derive(Clone, Default)]
pub struct ExecutionPolicyService;

impl ExecutionPolicyService {
    #[must_use]
    pub fn new() -> Self {
        Self
    }

    pub fn get_policy(&self) -> Result<ExecutionPolicyDto> {
        storage::get_execution_policy()
    }

    pub fn set_policy(&self, input: ExecutionPolicyInputDto) -> Result<ExecutionPolicyDto> {
        storage::set_execution_policy(input)
    }

    pub fn validate_local_request(
        &self,
        request: LocalExecutionRequest,
    ) -> Result<ValidatedLocalExecutionRequest> {
        let policy = self.get_policy()?;
        if !policy.local_enabled {
            return Err(AppError::Other(
                "Local agent execution is disabled by execution policy".to_string(),
            ));
        }
        if request.command.trim().is_empty() {
            return Err(AppError::InvalidArgumentRequired("command"));
        }

        let workdir = canonicalize_requested_root(&request.workdir)?;
        ensure_path_allowed(&workdir, &policy.allowed_local_roots)?;

        let mut env = BTreeMap::new();
        for name in &policy.env_allowlist {
            if let Some(value) = request
                .env
                .get(name)
                .cloned()
                .or_else(|| std::env::var(name).ok())
            {
                env.insert(name.clone(), value);
            }
        }

        Ok(ValidatedLocalExecutionRequest {
            command: request.command,
            workdir: workdir.to_string_lossy().to_string(),
            env,
            timeout_ms: request.timeout_ms.unwrap_or(policy.default_timeout_ms).clamp(
                1_000,
                policy.default_timeout_ms.max(1_000),
            ),
            max_output_bytes: policy.max_output_bytes,
            max_parallelism: policy.max_parallelism,
        })
    }

    pub fn validate_remote_target(
        &self,
        session_id: Option<&str>,
        connection_id: Option<&str>,
    ) -> Result<()> {
        let policy = self.get_policy()?;
        if !policy.remote_enabled {
            return Err(AppError::Other(
                "Remote agent execution is disabled by execution policy".to_string(),
            ));
        }
        if session_id.is_none() && connection_id.is_none() {
            return Err(AppError::InvalidArgumentRequired("session_id"));
        }
        Ok(())
    }
}

#[derive(Debug, Clone)]
pub struct ValidatedLocalExecutionRequest {
    pub command: String,
    pub workdir: String,
    pub env: BTreeMap<String, String>,
    pub timeout_ms: u64,
    pub max_output_bytes: u64,
    pub max_parallelism: u32,
}

fn canonicalize_requested_root(value: &str) -> Result<PathBuf> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Err(AppError::InvalidArgumentRequired("workdir"));
    }
    let path = PathBuf::from(trimmed);
    if !path.is_absolute() {
        return Err(AppError::InvalidArgumentAbsolutePath("workdir"));
    }
    std::fs::canonicalize(&path).or_else(|_| {
        std::fs::create_dir_all(&path)?;
        std::fs::canonicalize(&path)
    })
    .map_err(|error| AppError::Other(format!("Resolve local execution root failed: {error}")))
}

fn ensure_path_allowed(path: &Path, allowed_roots: &[String]) -> Result<()> {
    if allowed_roots.is_empty() {
        return Err(AppError::Other(
            "No allowed local roots are configured for agent execution".to_string(),
        ));
    }
    let path_text = path.to_string_lossy().to_string();
    let allowed = allowed_roots.iter().any(|root| {
        let root_path = PathBuf::from(root);
        path.starts_with(&root_path) || path_text.eq_ignore_ascii_case(root)
    });
    if allowed {
        Ok(())
    } else {
        Err(AppError::Other(format!(
            "Requested workdir is outside allowed local roots: {}",
            path.display()
        )))
    }
}
