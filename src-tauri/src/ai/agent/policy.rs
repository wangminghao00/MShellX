use std::path::{Component, Path, PathBuf};

use crate::errors::{AppError, Result};

#[derive(Debug, Clone)]
pub struct AgentPolicy {
    workspace_root: PathBuf,
    max_parallelism: usize,
    max_output_bytes: u64,
    default_timeout_ms: u64,
}

impl AgentPolicy {
    pub fn new() -> Result<Self> {
        let workspace_root = std::env::current_dir()
            .map_err(|error| AppError::Other(format!("Resolve workspace root failed: {error}")))?;
        Ok(Self {
            workspace_root: normalize_path(&workspace_root)?,
            max_parallelism: 2,
            max_output_bytes: 512 * 1024,
            default_timeout_ms: 60_000,
        })
    }

    pub fn workspace_root(&self) -> &Path {
        &self.workspace_root
    }

    pub fn max_parallelism(&self) -> usize {
        self.max_parallelism
    }

    pub fn max_output_bytes(&self) -> u64 {
        self.max_output_bytes
    }

    pub fn default_timeout_ms(&self) -> u64 {
        self.default_timeout_ms
    }

    pub fn resolve_workspace_path(&self, raw: &str) -> Result<PathBuf> {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            return Err(AppError::InvalidArgumentRequired("path"));
        }
        let base = PathBuf::from(trimmed);
        let joined = if base.is_absolute() {
            base
        } else {
            self.workspace_root.join(base)
        };
        let normalized = normalize_path(&joined)?;
        if normalized.starts_with(&self.workspace_root) {
            Ok(normalized)
        } else {
            Err(AppError::Other(format!(
                "Requested path is outside the workspace root: {}",
                normalized.display()
            )))
        }
    }
}

fn normalize_path(path: &Path) -> Result<PathBuf> {
    let mut normalized = PathBuf::new();
    for component in path.components() {
        match component {
            Component::Prefix(prefix) => normalized.push(prefix.as_os_str()),
            Component::RootDir => normalized.push(std::path::MAIN_SEPARATOR.to_string()),
            Component::CurDir => {}
            Component::ParentDir => {
                normalized.pop();
            }
            Component::Normal(value) => normalized.push(value),
        }
    }
    if normalized.as_os_str().is_empty() {
        Err(AppError::InvalidArgumentAbsolutePath("path"))
    } else {
        Ok(normalized)
    }
}
