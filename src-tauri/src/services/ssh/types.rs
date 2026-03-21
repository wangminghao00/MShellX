use serde::{Deserialize, Serialize};

use crate::core::terminal::TerminalEventSnapshot;
use crate::protocols::shared::desktop::DesktopProxyOptions;
use crate::types::SshAuthMode;

#[derive(Debug, Clone)]
pub struct SshConnectionOptions {
    pub host: String,
    pub port: u16,
    pub username: String,
    pub ssh_auth_mode: SshAuthMode,
    pub password: Option<String>,
    pub key_path: Option<String>,
    pub private_key: Option<String>,
    pub private_key_passphrase: Option<String>,
    pub keepalive_seconds: Option<u64>,
    pub initial_rows: Option<u16>,
    pub initial_cols: Option<u16>,
    pub proxy: Option<DesktopProxyOptions>,
    pub terminal_encoding: Option<String>,
    pub terminal_type: Option<String>,
    pub startup_command: Option<String>,
    pub ssh_strict_host_key: bool,
}

#[derive(Debug, Clone)]
pub(crate) struct SshSessionState {
    pub(crate) host: String,
    pub(crate) port: u16,
    pub(crate) username: String,
    pub(crate) ssh_auth_mode: SshAuthMode,
    pub(crate) password: Option<String>,
    pub(crate) key_path: Option<String>,
    pub(crate) private_key: Option<String>,
    pub(crate) private_key_passphrase: Option<String>,
    pub(crate) keepalive_seconds: Option<u64>,
    pub(crate) initial_rows: Option<u16>,
    pub(crate) initial_cols: Option<u16>,
    pub(crate) proxy: Option<DesktopProxyOptions>,
    pub(crate) terminal_encoding: String,
    pub(crate) terminal_type: String,
    pub(crate) startup_command: String,
    pub(crate) ssh_strict_host_key: bool,
}

#[derive(Debug)]
pub(crate) enum ShellCommand {
    Input(String),
    Resize(u16, u16),
    Close,
}

pub type ShellEventSnapshot = TerminalEventSnapshot;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PortForwardInfo {
    pub id: String,
    pub session_id: String,
    pub direction: String,
    pub local_host: String,
    pub local_port: u16,
    pub remote_host: String,
    pub remote_port: u16,
}

impl From<SshConnectionOptions> for SshSessionState {
    fn from(value: SshConnectionOptions) -> Self {
        let terminal_encoding = value
            .terminal_encoding
            .unwrap_or_else(|| "utf-8".to_string());
        let terminal_type = value
            .terminal_type
            .unwrap_or_else(|| "xterm-256color".to_string());
        let startup_command = value.startup_command.unwrap_or_default();
        Self {
            host: value.host,
            port: value.port,
            username: value.username,
            ssh_auth_mode: value.ssh_auth_mode,
            password: value.password,
            key_path: value.key_path,
            private_key: value.private_key,
            private_key_passphrase: value.private_key_passphrase,
            keepalive_seconds: value.keepalive_seconds,
            initial_rows: value.initial_rows,
            initial_cols: value.initial_cols,
            proxy: value.proxy,
            terminal_encoding: terminal_encoding.trim().to_string(),
            terminal_type: terminal_type.trim().to_string(),
            startup_command: startup_command.trim().to_string(),
            ssh_strict_host_key: value.ssh_strict_host_key,
        }
    }
}
