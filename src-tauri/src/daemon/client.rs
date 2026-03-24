use std::fs::OpenOptions;
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpStream, ToSocketAddrs};
use std::process::Stdio;
use std::time::{Duration, Instant};

use base64::Engine as _;
use serde::de::DeserializeOwned;
use serde::Serialize;
use serde_json::json;

use crate::api::response::{ApiData, ApiLocale, ApiResponse};
use crate::errors::{AppError, Result};
use crate::protocols::shared::desktop::{DesktopControlChannel, DesktopFrameChannel};
use crate::utils;

use super::{read_manifest, DaemonClientMessage, DaemonManifest, DaemonPaths, DaemonServerMessage};

const CONNECT_TIMEOUT: Duration = Duration::from_secs(5);
const READ_TIMEOUT: Duration = Duration::from_secs(10);
const STARTUP_TIMEOUT: Duration = Duration::from_secs(20);
const STARTUP_POLL_INTERVAL: Duration = Duration::from_millis(250);
const STALE_LOCK_AGE: Duration = Duration::from_secs(30);

#[derive(Debug, Clone)]
pub struct DaemonClient {
    paths: DaemonPaths,
    shell_id: String,
}

impl DaemonClient {
    pub fn new() -> Result<Self> {
        let client = Self {
            paths: DaemonPaths::resolve()?,
            shell_id: utils::generate_id(),
        };
        let _ = client.ensure_ready()?;
        Ok(client)
    }

    pub fn window_id(&self, label: &str) -> String {
        format!("{}:{label}", self.shell_id)
    }

    pub fn invoke<R, P>(
        &self,
        locale: ApiLocale,
        command: &str,
        payload: P,
    ) -> Result<ApiResponse<R>>
    where
        R: DeserializeOwned,
        P: Serialize,
    {
        let payload_value = serde_json::to_value(payload)
            .map_err(|error| AppError::Serialization(format!("daemon payload: {error}")))?;
        let manifest = self.ensure_ready()?;
        match self.invoke_with_manifest(&manifest, locale, command, payload_value.clone()) {
            Ok(value) => Ok(value),
            Err(first_error) => {
                let manifest = self.refresh_manifest()?;
                self.invoke_with_manifest(&manifest, locale, command, payload_value)
                    .map_err(|_| first_error)
            }
        }
    }

    pub fn register_window(&self, window_id: &str) -> Result<()> {
        let response = self.invoke::<serde_json::Value, _>(
            ApiLocale::ZhCn,
            "daemon_window_register",
            json!({ "windowId": window_id }),
        )?;
        ensure_success(response)
    }

    pub fn heartbeat_window(&self, window_id: &str) -> Result<()> {
        let response = self.invoke::<serde_json::Value, _>(
            ApiLocale::ZhCn,
            "daemon_window_heartbeat",
            json!({ "windowId": window_id }),
        )?;
        ensure_success(response)
    }

    pub fn release_window(&self, window_id: &str) -> Result<()> {
        let response = self.invoke::<serde_json::Value, _>(
            ApiLocale::ZhCn,
            "daemon_window_release",
            json!({ "windowId": window_id }),
        )?;
        ensure_success(response)
    }

    pub fn attach_desktop_viewer(
        &self,
        locale: ApiLocale,
        session_id: &str,
        control_channel: DesktopControlChannel,
        frame_channel: DesktopFrameChannel,
    ) -> Result<()> {
        let request_id = utils::generate_id();
        let manifest = self.ensure_ready()?;
        let started_at = Instant::now();
        log::info!(
            "[daemon-client-viewer] start request_id={} session_id={} locale={} addr={}",
            request_id,
            session_id,
            locale.as_str(),
            manifest.rpc_addr
        );
        let mut stream = connect_stream(&manifest.rpc_addr)?;
        send_message(
            &mut stream,
            &DaemonClientMessage::AttachDesktopViewer {
                token: manifest.auth_token.clone(),
                locale,
                session_id: session_id.to_string(),
            },
        )?;

        let mut reader = BufReader::new(stream);
        let mut line = String::new();
        if reader.read_line(&mut line)? == 0 {
            return Err(AppError::RpcTransport(
                "Daemon closed desktop viewer stream before ready ack".to_string(),
            ));
        }
        match serde_json::from_str::<DaemonServerMessage>(line.trim_end())
            .map_err(|error| AppError::InvalidPayload(format!("desktop viewer ack: {error}")))? 
        {
            DaemonServerMessage::ViewerReady => log::info!("[daemon-client-viewer] finish request_id={} session_id={} duration_ms={} outcome=attached", request_id, session_id, started_at.elapsed().as_millis()),
            DaemonServerMessage::ViewerClosed { reason } => {
                let reason_text = reason.unwrap_or_else(|| "Desktop viewer attach rejected".to_string());
                log::warn!("[daemon-client-viewer] finish request_id={} session_id={} duration_ms={} outcome=rejected message={}", request_id, session_id, started_at.elapsed().as_millis(), truncate_log_value(&reason_text));
                return Err(AppError::RpcTransport(reason_text));
            }
            other => {
                log::warn!("[daemon-client-viewer] finish request_id={} session_id={} duration_ms={} outcome=invalid-ack message={}", request_id, session_id, started_at.elapsed().as_millis(), truncate_log_value(&format!("{other:?}")));
                return Err(AppError::InvalidPayload(format!("Unexpected desktop viewer ack: {other:?}")))
            }
        }

        let client = self.clone();
        let session_id = session_id.to_string();
        std::thread::spawn(move || {
            let mut reader = reader;
            loop {
                let mut line = String::new();
                match reader.read_line(&mut line) {
                    Ok(0) => {
                        log::debug!(
                            "[daemon-client-viewer] stream-closed request_id={} session_id={}",
                            request_id,
                            session_id
                        );
                        break;
                    }
                    Ok(_) => {
                        let message =
                            match serde_json::from_str::<DaemonServerMessage>(line.trim_end()) {
                                Ok(message) => message,
                                Err(error) => {
                                    log::warn!(
                                        "Parse desktop viewer stream message failed: {}",
                                        error
                                    );
                                    break;
                                }
                            };
                        let forward_result = match message {
                            DaemonServerMessage::ViewerControl { event } => {
                                control_channel.send(event)
                            }
                            DaemonServerMessage::ViewerFrame { payload_base64 } => {
                                base64::engine::general_purpose::STANDARD
                                    .decode(payload_base64.as_bytes())
                                    .map_err(|error| {
                                        AppError::InvalidPayload(format!(
                                            "desktop frame payload: {error}"
                                        ))
                                    })
                                    .and_then(|bytes| frame_channel.send(bytes))
                            }
                            DaemonServerMessage::ViewerClosed { .. } => break,
                            DaemonServerMessage::ViewerReady
                            | DaemonServerMessage::InvokeResult { .. } => Ok(()),
                        };
                        if let Err(error) = forward_result {
                            log::warn!("Forward desktop viewer payload failed: {}", error);
                            break;
                        }
                    }
                    Err(error) => {
                        log::warn!("Read desktop viewer stream failed: {}", error);
                        break;
                    }
                }
            }
            let _ = client.invoke::<(), _>(
                locale,
                "desktop_sessions_detach_viewer",
                json!({ "request": { "sessionId": session_id } }),
            );
        });

        Ok(())
    }

    fn ensure_ready(&self) -> Result<DaemonManifest> {
        if let Some(manifest) = read_manifest(&self.paths)? {
            log::info!(
                "[daemon-client] Found manifest with pid={}, attempting ping",
                manifest.pid
            );
            if self.ping_manifest(&manifest).is_ok() {
                log::info!("[daemon-client] Ping succeeded, using existing daemon");
                return Ok(manifest);
            }
            log::warn!("[daemon-client] Ping failed for pid={}", manifest.pid);
            // Only discard the manifest if the daemon process is confirmed dead.
            // If the process is still alive the ping failure may be transient
            // (e.g. under load), and removing the manifest would cause a second
            // daemon to be spawned.
            if !is_process_alive(manifest.pid) {
                log::warn!(
                    "[daemon-client] Process {} is dead, removing stale manifest",
                    manifest.pid
                );
                let _ = std::fs::remove_file(&self.paths.manifest_path);
            } else {
                log::warn!(
                    "[daemon-client] Process {} is still alive, keeping manifest and retrying",
                    manifest.pid
                );
            }
        }
        self.spawn_or_wait_for_daemon()
    }

    fn refresh_manifest(&self) -> Result<DaemonManifest> {
        let _ = std::fs::remove_file(&self.paths.manifest_path);
        self.spawn_or_wait_for_daemon()
    }

    fn ping_manifest(&self, manifest: &DaemonManifest) -> Result<()> {
        let response: ApiResponse<serde_json::Value> =
            self.invoke_with_manifest(manifest, ApiLocale::ZhCn, "daemon_ping", json!({}))?;
        ensure_success(response)
    }

    fn invoke_with_manifest<R, P>(
        &self,
        manifest: &DaemonManifest,
        locale: ApiLocale,
        command: &str,
        payload: P,
    ) -> Result<ApiResponse<R>>
    where
        R: DeserializeOwned,
        P: Serialize,
    {
        let payload_value = serde_json::to_value(payload)
            .map_err(|error| AppError::Serialization(format!("daemon payload: {error}")))?;
        let request_id = utils::generate_id();
        let payload_bytes = measure_payload_bytes(&payload_value);
        let started_at = Instant::now();
        log::info!(
            "[daemon-client-rpc] start request_id={} command={} locale={} addr={} payload_bytes={}",
            request_id,
            command,
            locale.as_str(),
            manifest.rpc_addr,
            payload_bytes
        );
        let mut stream = connect_stream(&manifest.rpc_addr)?;
        send_message(
            &mut stream,
            &DaemonClientMessage::Invoke {
                token: manifest.auth_token.clone(),
                locale,
                command: command.to_string(),
                payload: payload_value,
            },
        )?;
        let mut reader = BufReader::new(stream);
        let mut line = String::new();
        if reader.read_line(&mut line)? == 0 {
            return Err(AppError::RpcTransport(
                "Daemon closed RPC socket unexpectedly".to_string(),
            ));
        }
        let response = serde_json::from_str::<DaemonServerMessage>(line.trim_end())
            .map_err(|error| AppError::InvalidPayload(format!("daemon response: {error}")))?;
        match response {
            DaemonServerMessage::InvokeResult { response } => {
                log_daemon_client_rpc_finish(
                    &request_id,
                    command,
                    started_at,
                    response.code,
                    &response.msg,
                );
                map_response(response)
            }
            other => Err(AppError::InvalidPayload(format!(
                "Unexpected daemon RPC response: {other:?}"
            ))),
        }
    }

    fn spawn_or_wait_for_daemon(&self) -> Result<DaemonManifest> {
        let start = Instant::now();
        let mut lock_guard = None;
        let my_pid = std::process::id();

        log::debug!(
            "[daemon-client] start spawn_or_wait_for_daemon my_pid={}",
            my_pid
        );

        loop {
            if let Some(manifest) = read_manifest(&self.paths)? {
                log::debug!("[daemon-client] found manifest pid={}", manifest.pid);
                if self.ping_manifest(&manifest).is_ok() {
                    log::info!("[daemon-client] ping succeeded, daemon is ready");
                    drop(lock_guard.take());
                    return Ok(manifest);
                }
                // Only remove the stale manifest if the process is confirmed dead.
                if !is_process_alive(manifest.pid) {
                    log::warn!(
                        "[daemon-client] manifest pid={} is dead, removing",
                        manifest.pid
                    );
                    let _ = std::fs::remove_file(&self.paths.manifest_path);
                } else {
                    log::debug!(
                        "[daemon-client] manifest pid={} is alive but not responding",
                        manifest.pid
                    );
                }
            }

            if lock_guard.is_none() {
                if let Some(file) = try_acquire_lock(&self.paths, my_pid)? {
                    log::info!("[daemon-client] acquired startup lock");
                    lock_guard = Some(file);
                    // Double-check: another process might have spawned daemon while we were waiting for lock.
                    if let Some(manifest) = read_manifest(&self.paths)? {
                        log::debug!("[daemon-client] double-check manifest after lock");
                        if self.ping_manifest(&manifest).is_ok() {
                            log::info!("[daemon-client] double-check ping succeeded, using existing daemon");
                            drop(lock_guard.take());
                            return Ok(manifest);
                        }
                    }
                    log::info!("[daemon-client] spawning backend daemon");
                    self.spawn_daemon_process()?;
                    log::info!("[daemon-client] backend daemon spawn requested");
                } else {
                    log::debug!("[daemon-client] waiting for startup lock");
                }
            }

            if start.elapsed() >= STARTUP_TIMEOUT {
                log::warn!("[daemon-client] timeout waiting for backend daemon startup");
                let _ = std::fs::remove_file(&self.paths.lock_path);
                return Err(AppError::RpcTransport(
                    "Timed out waiting for backend daemon to start".to_string(),
                ));
            }

            std::thread::sleep(STARTUP_POLL_INTERVAL);
        }
    }

    fn spawn_daemon_process(&self) -> Result<()> {
        let exe = std::env::current_exe()?;
        let my_pid = std::process::id();
        log::info!(
            "[daemon-client] spawn daemon process my_pid={} exe={}",
            my_pid,
            exe.display()
        );
        let mut command = std::process::Command::new(exe);
        command.arg("--backend-daemon");
        command.stdin(Stdio::null());
        if cfg!(debug_assertions) {
            command.stdout(Stdio::inherit());
            command.stderr(Stdio::inherit());
        } else {
            command.stdout(Stdio::null());
            command.stderr(Stdio::null());
        }
        let child = command.spawn().map_err(|error| {
            log::warn!("[daemon-client] spawn daemon process failed: {}", error);
            AppError::RpcTransport(format!("Spawn backend daemon failed: {error}"))
        })?;
        log::info!("[daemon-client] spawned backend daemon pid={}", child.id());
        Ok(())
    }
}

fn ensure_success<T>(response: ApiResponse<T>) -> Result<()> {
    if response.is_success() {
        Ok(())
    } else {
        Err(AppError::RpcTransport(response.msg))
    }
}

fn map_response<R>(response: ApiResponse<serde_json::Value>) -> Result<ApiResponse<R>>
where
    R: DeserializeOwned,
{
    if !response.is_success() {
        return Ok(ApiResponse {
            code: response.code,
            data: ApiData { value: None },
            msg: response.msg,
        });
    }

    let typed_value = match response.data.value {
        Some(value) => Some(serde_json::from_value(value).map_err(|error| {
            AppError::InvalidPayload(format!("daemon typed response: {error}"))
        })?),
        None => None,
    };

    Ok(ApiResponse {
        code: response.code,
        data: ApiData { value: typed_value },
        msg: response.msg,
    })
}

fn try_acquire_lock(paths: &DaemonPaths, my_pid: u32) -> Result<Option<std::fs::File>> {
    // Try to create the lock file atomically.
    if let Ok(mut file) = OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(&paths.lock_path)
    {
        // Write our PID to the lock file so other processes know who owns the lock.
        let _ = file.write_all(my_pid.to_string().as_bytes());
        log::info!(
            "[daemon-client] try_acquire_lock: my_pid={} successfully created lock file",
            my_pid
        );
        return Ok(Some(file));
    }

    // Lock file exists. Check if it's stale or if the lock owner is still alive.
    if let Ok(metadata) = std::fs::metadata(&paths.lock_path) {
        if let Ok(modified) = metadata.modified() {
            let age = modified.elapsed().unwrap_or(Duration::from_secs(0));

            log::debug!("[daemon-client] try_acquire_lock: lock file age={:?}", age);

            // If lock is older than STALE_LOCK_AGE, it's definitely stale.
            if age.gt(&STALE_LOCK_AGE) {
                log::warn!(
                    "[daemon-client] try_acquire_lock: lock file is stale (age={:?}), removing",
                    age
                );
                let _ = std::fs::remove_file(&paths.lock_path);
                if let Ok(mut file) = OpenOptions::new()
                    .create_new(true)
                    .write(true)
                    .open(&paths.lock_path)
                {
                    let _ = file.write_all(my_pid.to_string().as_bytes());
                    log::info!(
                        "[daemon-client] try_acquire_lock: my_pid={} acquired stale lock",
                        my_pid
                    );
                    return Ok(Some(file));
                }
            }
        }
    }

    log::debug!(
        "[daemon-client] try_acquire_lock: my_pid={} failed to acquire lock, waiting",
        my_pid
    );
    Ok(None)
}

fn connect_stream(addr: &str) -> Result<TcpStream> {
    let socket_addr = addr
        .to_socket_addrs()
        .map_err(|error| {
            AppError::RpcTransport(format!("Resolve daemon RPC address failed: {error}"))
        })?
        .next()
        .ok_or_else(|| AppError::RpcTransport(format!("Daemon RPC address is invalid: {addr}")))?;
    let stream = TcpStream::connect_timeout(&socket_addr, CONNECT_TIMEOUT)
        .map_err(|error| AppError::RpcTransport(format!("Connect daemon RPC failed: {error}")))?;
    stream
        .set_read_timeout(Some(READ_TIMEOUT))
        .map_err(|error| {
            AppError::RpcTransport(format!("Set daemon read timeout failed: {error}"))
        })?;
    stream
        .set_write_timeout(Some(READ_TIMEOUT))
        .map_err(|error| {
            AppError::RpcTransport(format!("Set daemon write timeout failed: {error}"))
        })?;
    Ok(stream)
}

fn send_message(stream: &mut TcpStream, message: &DaemonClientMessage) -> Result<()> {
    let raw = serde_json::to_string(message)
        .map_err(|error| AppError::Serialization(format!("daemon message: {error}")))?;
    stream.write_all(raw.as_bytes())?;
    stream.write_all(b"\n")?;
    stream.flush()?;
    Ok(())
}

fn log_daemon_client_rpc_finish(
    request_id: &str,
    command: &str,
    started_at: Instant,
    code: i32,
    message: &str,
) {
    let duration_ms = started_at.elapsed().as_millis();
    if code == 0 {
        log::info!(
            "[daemon-client-rpc] finish request_id={} command={} duration_ms={} code={} outcome=success",
            request_id,
            command,
            duration_ms,
            code
        );
    } else {
        log::warn!(
            "[daemon-client-rpc] finish request_id={} command={} duration_ms={} code={} outcome=error message={}",
            request_id,
            command,
            duration_ms,
            code,
            truncate_log_value(message)
        );
    }
}

fn measure_payload_bytes(payload: &serde_json::Value) -> usize {
    serde_json::to_vec(payload)
        .map(|bytes| bytes.len())
        .unwrap_or(0)
}

fn truncate_log_value(value: &str) -> String {
    const MAX_LOG_CHARS: usize = 160;
    let trimmed = value.trim();
    let mut chars = trimmed.chars();
    let shortened: String = chars.by_ref().take(MAX_LOG_CHARS).collect();
    if chars.next().is_some() {
        format!("{shortened}...")
    } else {
        shortened
    }
}

/// Returns true if a process with the given pid exists and is still running.
/// Uses a simple heuristic: if the manifest was written recently (< 5 seconds ago),
/// assume the daemon is alive even if we can't verify the process.
fn is_process_alive(pid: u32) -> bool {
    #[cfg(windows)]
    {
        // On Windows, use tasklist which is most reliable.
        // tasklist output format: "process_name    PID"
        match std::process::Command::new("tasklist").output() {
            Ok(output) => {
                let stdout = String::from_utf8_lossy(&output.stdout);
                // Check if the PID appears in the output.
                // tasklist always shows PID in the output.
                let found = stdout.lines().any(|line| line.contains(&pid.to_string()));
                log::debug!("[daemon-client] is_process_alive(pid={}) -> {}", pid, found);
                found
            }
            Err(e) => {
                log::warn!("[daemon-client] tasklist failed: {}", e);
                false
            }
        }
    }
    #[cfg(not(windows))]
    {
        // On Unix, /proc/{pid} existing means the process is alive.
        let exists = std::path::Path::new(&format!("/proc/{pid}")).exists();
        log::debug!(
            "[daemon-client] is_process_alive(pid={}) -> {}",
            pid,
            exists
        );
        exists
    }
}
