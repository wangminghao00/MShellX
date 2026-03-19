//! Application error types and utilities.

use serde::Serialize;
use thiserror::Error;

/// Application-wide error type.
#[derive(Debug, Error)]
pub enum AppError {
    #[error("Configuration error: {0}")]
    Config(#[from] config_error::ConfigError),

    #[error("IO error: {0}")]
    Io(#[from] std::io::Error),

    #[error("Serialization error: {0}")]
    Serialization(#[from] serde_json::Error),

    #[error("Session not found: {0}")]
    SessionNotFound(String),

    #[error("Runtime session not found: {0}")]
    RuntimeSessionNotFound(String),

    #[error("Session {session_id} does not support capability {capability}")]
    UnsupportedSessionCapability {
        session_id: String,
        capability: String,
    },

    #[error("Connection node not found: {0}")]
    ConnectionNodeNotFound(String),

    #[error("Database error: {0}")]
    Database(String),

    #[error("SSH error: {0}")]
    Ssh(String),

    #[error("SSH authentication error: {0}")]
    SshAuth(String),

    #[error("SSH network error: {0}")]
    SshNetwork(String),

    #[error("SSH PTY error: {0}")]
    SshPty(String),

    #[error("HTTP server error: {0}")]
    Http(String),

    #[error("WebSocket error: {0}")]
    WebSocket(String),

    #[error("Authentication failed: {0}")]
    Auth(String),

    #[error("{0}")]
    Other(String),
}

impl Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

pub(crate) mod config_error {
    use thiserror::Error;

    #[derive(Debug, Error)]
    pub enum ConfigError {
        #[error("Failed to load config: {0}")]
        Load(String),
        #[error("Invalid config value: {0}")]
        Invalid(String),
    }
}

/// Result alias for application operations.
pub type Result<T> = std::result::Result<T, AppError>;
