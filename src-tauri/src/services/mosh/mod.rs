use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Sender};
use std::sync::Arc;

use dashmap::DashMap;
use portable_pty::{native_pty_system, CommandBuilder, PtySize};

use crate::errors::{AppError, Result};
use crate::infrastructure::realtime::WebSocketService;
use crate::protocols::shared::desktop::DesktopProxyOptions;
use crate::protocols::shared::terminal::{
    publish_terminal_closed, publish_terminal_connected, publish_terminal_error,
    publish_terminal_output,
};
use crate::services::ssh::SshConnectionOptions;
use crate::services::SshClient;
use crate::types::SshAuthMode;
use crate::utils;

#[derive(Debug, Clone)]
pub struct MoshConnectionOptions {
    pub host: String,
    pub username: String,
    pub ssh_auth_mode: SshAuthMode,
    pub password: Option<String>,
    pub key_path: Option<String>,
    pub private_key: Option<String>,
    pub private_key_passphrase: Option<String>,
    pub ssh_strict_host_key: bool,
    pub ssh_port: u16,
    pub predict_mode: String,
    pub server_command: String,
    pub udp_port_range: String,
    pub terminal_type: String,
    pub startup_command: String,
    pub keepalive_seconds: Option<u64>,
    pub proxy: Option<DesktopProxyOptions>,
    pub initial_rows: u16,
    pub initial_cols: u16,
    pub udp_port: u16,
}

#[derive(Debug, Clone)]
pub struct MoshSessionInfo {
    pub session_id: String,
    pub host: String,
    pub port: u16,
    pub username: String,
}

#[derive(Debug, Clone)]
enum MoshInputEvent {
    Write(Vec<u8>),
    Resize(u16, u16),
    Close,
}

#[derive(Debug, Clone)]
struct MoshSessionState {
    options: MoshConnectionOptions,
    input_tx: Sender<MoshInputEvent>,
    alive: Arc<AtomicBool>,
}

#[derive(Debug, Clone)]
pub struct MoshClient {
    websocket: WebSocketService,
    sessions: Arc<DashMap<String, MoshSessionState>>,
}

impl MoshClient {
    pub fn new(websocket: WebSocketService) -> Self {
        Self {
            websocket,
            sessions: Arc::new(DashMap::new()),
        }
    }

    pub async fn connect(
        &self,
        ssh: &SshClient,
        options: MoshConnectionOptions,
    ) -> Result<MoshSessionInfo> {
        self.connect_with_session_id(ssh, utils::generate_id(), options)
            .await
    }

    pub async fn connect_with_session_id(
        &self,
        ssh: &SshClient,
        session_id: String,
        options: MoshConnectionOptions,
    ) -> Result<MoshSessionInfo> {
        let bootstrap_output = ssh
            .exec_ephemeral(
                build_ssh_bootstrap_options(&options),
                &build_bootstrap_command(&options),
            )
            .await?;
        let (port, key) = parse_mosh_connect_line(&bootstrap_output.stdout)?;
        let client_path = resolve_mosh_client_path()?;

        let info = MoshSessionInfo {
            session_id: session_id.clone(),
            host: options.host.clone(),
            port,
            username: options.username.clone(),
        };
        let alive = Arc::new(AtomicBool::new(true));
        let (input_tx, input_rx) = mpsc::channel::<MoshInputEvent>();

        self.sessions.insert(
            session_id.clone(),
            MoshSessionState {
                options: options.clone(),
                input_tx,
                alive: alive.clone(),
            },
        );

        let websocket = self.websocket.clone();
        let sessions = self.sessions.clone();
        let session_id_for_thread = session_id.clone();
        std::thread::spawn(move || {
            run_mosh_session(
                &session_id_for_thread,
                options,
                client_path,
                port,
                &key,
                input_rx,
                websocket,
                sessions,
                alive,
            );
        });

        Ok(info)
    }

    pub fn write(&self, session_id: &str, data: &str) -> Result<()> {
        let session = self
            .sessions
            .get(session_id)
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;

        session
            .input_tx
            .send(MoshInputEvent::Write(data.as_bytes().to_vec()))
            .map_err(|_| AppError::Other("Send MOSH write failed".to_string()))
    }

    pub fn resize(&self, session_id: &str, rows: u16, cols: u16) -> Result<()> {
        let session = self
            .sessions
            .get(session_id)
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;

        session
            .input_tx
            .send(MoshInputEvent::Resize(rows, cols))
            .map_err(|_| AppError::Other("Send MOSH resize failed".to_string()))
    }

    pub fn disconnect(&self, session_id: &str) -> Result<()> {
        let session = self
            .sessions
            .remove(session_id)
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;

        session
            .1
            .input_tx
            .send(MoshInputEvent::Close)
            .map_err(|_| AppError::Other("Send MOSH close failed".to_string()))
    }

    pub fn shutdown_all(&self) {
        let session_ids = self
            .sessions
            .iter()
            .map(|entry| entry.key().clone())
            .collect::<Vec<_>>();

        for session_id in session_ids {
            let _ = self.disconnect(&session_id);
        }
    }

    #[must_use]
    pub fn has_session(&self, session_id: &str) -> bool {
        self.sessions.contains_key(session_id)
    }

    pub fn check_connection(&self, session_id: &str) -> Result<bool> {
        let session = self
            .sessions
            .get(session_id)
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        Ok(session.alive.load(Ordering::SeqCst))
    }

    pub async fn reconnect(&self, session_id: &str, ssh: &SshClient) -> Result<String> {
        let session = self
            .sessions
            .get(session_id)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        let options = session.options;
        let _ = self.disconnect(session_id);
        self.connect_with_session_id(ssh, session_id.to_string(), options)
            .await
            .map(|info| info.session_id)
    }
}

fn run_mosh_session(
    session_id: &str,
    options: MoshConnectionOptions,
    client_path: PathBuf,
    port: u16,
    key: &str,
    input_rx: mpsc::Receiver<MoshInputEvent>,
    websocket: WebSocketService,
    sessions: Arc<DashMap<String, MoshSessionState>>,
    alive: Arc<AtomicBool>,
) {
    match run_mosh_loop(
        session_id,
        &options,
        &client_path,
        port,
        key,
        input_rx,
        &websocket,
    ) {
        Ok(user_closed) => {
            finalize_mosh_session(session_id, user_closed, None, &websocket, &sessions, &alive);
        }
        Err(error) => {
            finalize_mosh_session(
                session_id,
                false,
                Some(error.to_string()),
                &websocket,
                &sessions,
                &alive,
            );
        }
    }
}

fn run_mosh_loop(
    session_id: &str,
    options: &MoshConnectionOptions,
    client_path: &Path,
    port: u16,
    key: &str,
    input_rx: mpsc::Receiver<MoshInputEvent>,
    websocket: &WebSocketService,
) -> Result<bool> {
    let pty_system = native_pty_system();
    let pty_pair = pty_system
        .openpty(PtySize {
            rows: options.initial_rows,
            cols: options.initial_cols,
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|error| AppError::Other(format!("Create MOSH PTY failed: {error}")))?;

    let mut command = CommandBuilder::new(client_path.to_string_lossy().to_string());
    command.arg(options.host.clone());
    command.arg(port.to_string());
    command.env("MOSH_KEY", key);
    if !options.predict_mode.trim().is_empty() {
        command.env("MOSH_PREDICTION_DISPLAY", options.predict_mode.trim());
    }
    if !options.terminal_type.trim().is_empty() {
        command.env("TERM", options.terminal_type.trim());
    }

    let mut child = pty_pair
        .slave
        .spawn_command(command)
        .map_err(|error| AppError::Other(format!("Start mosh-client failed: {error}")))?;

    publish_terminal_connected(websocket, session_id);

    let mut reader = pty_pair
        .master
        .try_clone_reader()
        .map_err(|error| AppError::Other(format!("Clone MOSH PTY reader failed: {error}")))?;
    let mut writer = pty_pair
        .master
        .take_writer()
        .map_err(|error| AppError::Other(format!("Acquire MOSH PTY writer failed: {error}")))?;

    let session_id_for_output = session_id.to_string();
    let websocket_for_output = websocket.clone();
    let output_handle = std::thread::spawn(move || -> Result<()> {
        let mut buffer = [0_u8; 8192];
        loop {
            let read = reader
                .read(&mut buffer)
                .map_err(|error| AppError::Other(format!("Read MOSH output failed: {error}")))?;
            if read == 0 {
                break;
            }
            let output = String::from_utf8_lossy(&buffer[..read]).to_string();
            publish_terminal_output(&websocket_for_output, &session_id_for_output, &output);
        }
        Ok(())
    });

    let mut user_closed = false;
    loop {
        match input_rx.recv() {
            Ok(MoshInputEvent::Write(data)) => {
                writer.write_all(&data).map_err(|error| {
                    AppError::Other(format!("Write MOSH input failed: {error}"))
                })?;
                writer.flush().map_err(|error| {
                    AppError::Other(format!("Flush MOSH input failed: {error}"))
                })?;
            }
            Ok(MoshInputEvent::Resize(rows, cols)) => {
                pty_pair
                    .master
                    .resize(PtySize {
                        rows,
                        cols,
                        pixel_width: 0,
                        pixel_height: 0,
                    })
                    .map_err(|error| {
                        AppError::Other(format!("Resize MOSH terminal failed: {error}"))
                    })?;
            }
            Ok(MoshInputEvent::Close) => {
                user_closed = true;
                let _ = child.kill();
                break;
            }
            Err(_) => break,
        }
    }

    let _ = child.wait();
    match output_handle.join() {
        Ok(result) => result?,
        Err(_) => {
            return Err(AppError::Other(
                "MOSH output thread terminated unexpectedly".to_string(),
            ));
        }
    }

    Ok(user_closed)
}

fn finalize_mosh_session(
    session_id: &str,
    user_closed: bool,
    error: Option<String>,
    websocket: &WebSocketService,
    sessions: &Arc<DashMap<String, MoshSessionState>>,
    alive: &Arc<AtomicBool>,
) {
    if !alive.swap(false, Ordering::SeqCst) {
        return;
    }
    sessions.remove(session_id);
    if let Some(detail) = error {
        publish_terminal_error(websocket, session_id, &format!("runtime:mosh:{detail}"));
    }
    publish_terminal_closed(websocket, session_id, user_closed);
}

fn build_ssh_bootstrap_options(options: &MoshConnectionOptions) -> SshConnectionOptions {
    SshConnectionOptions {
        host: options.host.clone(),
        port: options.ssh_port,
        username: options.username.clone(),
        ssh_auth_mode: options.ssh_auth_mode,
        password: options.password.clone(),
        key_path: options.key_path.clone(),
        private_key: options.private_key.clone(),
        private_key_passphrase: options.private_key_passphrase.clone(),
        keepalive_seconds: options.keepalive_seconds,
        initial_rows: None,
        initial_cols: None,
        proxy: options.proxy.clone(),
        terminal_encoding: Some("utf-8".to_string()),
        terminal_type: Some(options.terminal_type.clone()),
        startup_command: None,
        ssh_strict_host_key: options.ssh_strict_host_key,
    }
}

fn build_bootstrap_command(options: &MoshConnectionOptions) -> String {
    let server_command = if options.server_command.trim().is_empty() {
        "mosh-server".to_string()
    } else {
        options.server_command.trim().to_string()
    };
    let mut command = format!("{server_command} new -s");
    let udp_range = if !options.udp_port_range.trim().is_empty() {
        options.udp_port_range.trim().to_string()
    } else {
        format!("{}:{}", options.udp_port, options.udp_port)
    };
    command.push_str(&format!(" -p {udp_range}"));
    if !options.startup_command.trim().is_empty() {
        command.push_str(" -- ");
        command.push_str(options.startup_command.trim());
    }
    command
}

fn parse_mosh_connect_line(output: &str) -> Result<(u16, String)> {
    let connect_line = output
        .lines()
        .find(|line| line.trim_start().starts_with("MOSH CONNECT "))
        .ok_or_else(|| AppError::Other(format!("MOSH bootstrap failed: {output}")))?;
    let parts = connect_line.split_whitespace().collect::<Vec<_>>();
    if parts.len() < 4 {
        return Err(AppError::Other(format!(
            "Invalid MOSH CONNECT response: {connect_line}"
        )));
    }
    let port = parts[2]
        .parse::<u16>()
        .map_err(|_| AppError::Other(format!("Invalid MOSH port in response: {connect_line}")))?;
    Ok((port, parts[3].to_string()))
}

fn resolve_mosh_client_path() -> Result<PathBuf> {
    if let Some(explicit) = std::env::var_os("MSHELLX_MOSH_CLIENT_PATH").map(PathBuf::from) {
        if explicit.is_file() {
            return Ok(explicit);
        }
    }

    let candidates = if cfg!(target_os = "windows") {
        vec!["mosh-client.exe", "mosh-client", "mosh.exe", "mosh"]
    } else {
        vec!["mosh-client", "mosh"]
    };

    let path = std::env::var_os("PATH")
        .ok_or_else(|| AppError::Other("PATH environment variable is not available".to_string()))?;

    for dir in std::env::split_paths(&path) {
        for candidate in &candidates {
            let full = dir.join(candidate);
            if full.is_file() {
                return Ok(full);
            }
        }
    }

    for candidate in resolve_platform_mosh_candidates() {
        if candidate.is_file() {
            return Ok(candidate);
        }
    }

    Err(AppError::Other(
        "MOSH client executable was not found. Set MSHELLX_MOSH_CLIENT_PATH or install mosh-client into a standard PATH location.".to_string(),
    ))
}

fn resolve_platform_mosh_candidates() -> Vec<PathBuf> {
    let mut paths = Vec::new();

    if cfg!(target_os = "windows") {
        if let Some(program_files) = std::env::var_os("ProgramFiles") {
            paths.push(
                PathBuf::from(&program_files)
                    .join("Mosh")
                    .join("mosh-client.exe"),
            );
        }
        if let Some(program_files_x86) = std::env::var_os("ProgramFiles(x86)") {
            paths.push(
                PathBuf::from(&program_files_x86)
                    .join("Mosh")
                    .join("mosh-client.exe"),
            );
        }
        if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
            paths.push(
                PathBuf::from(local_app_data)
                    .join("Programs")
                    .join("Mosh")
                    .join("mosh-client.exe"),
            );
        }
    } else if cfg!(target_os = "macos") {
        paths.push(PathBuf::from("/opt/homebrew/bin/mosh-client"));
        paths.push(PathBuf::from("/usr/local/bin/mosh-client"));
        paths.push(PathBuf::from("/opt/homebrew/bin/mosh"));
        paths.push(PathBuf::from("/usr/local/bin/mosh"));
    } else if cfg!(target_os = "linux") {
        paths.push(PathBuf::from("/usr/bin/mosh-client"));
        paths.push(PathBuf::from("/usr/local/bin/mosh-client"));
        paths.push(PathBuf::from("/usr/bin/mosh"));
        paths.push(PathBuf::from("/usr/local/bin/mosh"));
    }

    paths
}

#[cfg(test)]
mod tests {
    use super::build_ssh_bootstrap_options;
    use crate::protocols::shared::desktop::{DesktopProxyOptions, DesktopProxyType};
    use crate::services::MoshConnectionOptions;
    use crate::types::SshAuthMode;

    #[test]
    fn mosh_bootstrap_options_forward_proxy_settings() {
        let options = MoshConnectionOptions {
            host: "example.test".to_string(),
            username: "demo".to_string(),
            ssh_auth_mode: SshAuthMode::Password,
            password: Some("secret".to_string()),
            key_path: None,
            private_key: None,
            private_key_passphrase: None,
            ssh_strict_host_key: true,
            ssh_port: 2222,
            predict_mode: "adaptive".to_string(),
            server_command: String::new(),
            udp_port_range: String::new(),
            terminal_type: "xterm-256color".to_string(),
            startup_command: String::new(),
            keepalive_seconds: Some(30),
            proxy: Some(DesktopProxyOptions {
                proxy_type: DesktopProxyType::Socks5,
                host: "127.0.0.1".to_string(),
                port: 1080,
                username: Some("svc".to_string()),
                password: Some("pwd".to_string()),
            }),
            initial_rows: 32,
            initial_cols: 120,
            udp_port: 60001,
        };

        let ssh = build_ssh_bootstrap_options(&options);
        assert_eq!(ssh.port, 2222);
        assert_eq!(
            ssh.proxy.as_ref().map(|proxy| proxy.host.as_str()),
            Some("127.0.0.1")
        );
        assert_eq!(
            ssh.proxy
                .as_ref()
                .and_then(|proxy| proxy.username.as_deref()),
            Some("svc")
        );
    }
}
