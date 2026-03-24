use std::io::{BufRead, BufReader, Write};
use std::net::TcpListener;
use std::sync::Arc;
use std::time::{Duration, Instant};

use base64::Engine as _;
use serde_json::json;

use crate::api::response::{from_result, ApiLocale, ApiResponse};
use crate::bootstrap::DaemonContext;
use crate::errors::{AppError, Result};
use crate::protocols::shared::desktop::{DesktopControlChannel, DesktopFrameChannel};

use super::dispatch::handle_invoke;
use super::{
    write_manifest, DaemonClientMessage, DaemonManifest, DaemonPaths, DaemonServerMessage,
    WindowLeaseRegistry,
};

pub(crate) const BACKEND_DAEMON_MODE_FLAG: &str = "--backend-daemon";
const WINDOW_LEASE_TTL: Duration = Duration::from_secs(15);
const WINDOW_LEASE_STARTUP_GRACE: Duration = Duration::from_secs(30);
const ACCEPT_POLL_INTERVAL: Duration = Duration::from_millis(200);

pub fn maybe_run_backend_daemon_from_env() -> Option<i32> {
    if !std::env::args()
        .skip(1)
        .any(|arg| arg == BACKEND_DAEMON_MODE_FLAG)
    {
        return None;
    }

    Some(match run_backend_daemon() {
        Ok(()) => 0,
        Err(error) => {
            eprintln!("[mshellx:backend-daemon] {error}");
            1
        }
    })
}

pub fn run_backend_daemon() -> Result<()> {
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
        .map_err(|error| AppError::Other(format!("Create backend runtime failed: {error}")))?;

    let context = Arc::new(DaemonContext::new()?);
    let listener = TcpListener::bind(("127.0.0.1", 0)).map_err(|error| {
        AppError::Other(format!("Bind backend daemon listener failed: {error}"))
    })?;
    listener.set_nonblocking(true).map_err(|error| {
        AppError::Other(format!(
            "Set backend daemon listener nonblocking failed: {error}"
        ))
    })?;

    let addr = listener.local_addr().map_err(|error| {
        AppError::Other(format!("Read backend daemon listener addr failed: {error}"))
    })?;
    let auth_token = crate::utils::generate_id();
    let paths = DaemonPaths::resolve()?;
    write_manifest(
        &paths,
        &DaemonManifest {
            rpc_addr: addr.to_string(),
            auth_token: auth_token.clone(),
            pid: std::process::id(),
            started_at: crate::utils::unix_timestamp_ms(),
        },
    )?;
    let _lock_cleanup = LockCleanup::new(paths.lock_path.clone());
    let _manifest_cleanup = ManifestCleanup::new(paths.manifest_path.clone());

    let leases = WindowLeaseRegistry::new(WINDOW_LEASE_STARTUP_GRACE);
    let runtime_handle = runtime.handle().clone();
    let bootstrap_context = context.clone();
    runtime_handle.spawn(async move {
        if let Err(error) = bootstrap_context.start().await {
            log::error!("Backend daemon context start failed: {}", error);
            return;
        }
        if let Err(error) = bootstrap_context.scheduler().restore_tasks().await {
            bootstrap_context.logging().inner().log_with_source(
                log::Level::Warn,
                "scheduler-recovery",
                &format!("Restore scheduler tasks failed: {error}"),
            );
        }
    });

    loop {
        leases.reap_expired();
        context.workspace_windows().reap_expired();
        if leases.shutdown_requested() {
            break;
        }

        match listener.accept() {
            Ok((stream, _)) => {
                let context = context.clone();
                let auth_token = auth_token.clone();
                let leases = leases.clone();
                let runtime_handle = runtime_handle.clone();
                std::thread::spawn(move || {
                    if let Err(error) =
                        handle_connection(stream, context, &auth_token, &leases, &runtime_handle)
                    {
                        log::warn!("Backend daemon connection failed: {}", error);
                    }
                });
            }
            Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                std::thread::sleep(ACCEPT_POLL_INTERVAL);
            }
            Err(error) => {
                return Err(AppError::Other(format!(
                    "Accept backend daemon connection failed: {error}"
                )));
            }
        }
    }

    Ok(())
}

fn handle_connection(
    mut stream: std::net::TcpStream,
    context: Arc<DaemonContext>,
    auth_token: &str,
    leases: &WindowLeaseRegistry,
    runtime_handle: &tokio::runtime::Handle,
) -> Result<()> {
    let mut reader = BufReader::new(stream.try_clone().map_err(|error| {
        AppError::Other(format!("Clone backend daemon stream failed: {error}"))
    })?);
    let mut line = String::new();
    if reader.read_line(&mut line)? == 0 {
        return Ok(());
    }

    let message = serde_json::from_str::<DaemonClientMessage>(line.trim_end())
        .map_err(|error| AppError::InvalidPayload(format!("backend daemon message: {error}")))?;

    match message {
        DaemonClientMessage::Invoke {
            token,
            locale,
            command,
            payload,
        } => {
            let request_id = crate::utils::generate_id();
            let peer = describe_peer_addr(&stream);
            let payload_bytes = measure_payload_bytes(&payload);
            let started_at = Instant::now();
            log::info!(
                "[daemon-rpc] start request_id={} peer={} locale={} command={} payload_bytes={}",
                request_id,
                peer,
                locale.as_str(),
                command,
                payload_bytes
            );
            if token != auth_token {
                let response = ApiResponse::error(
                    crate::api::response::ApiErrorCode::AuthenticationFailure,
                    AppError::Auth("Backend daemon auth failed".to_string())
                        .localized_message(locale),
                );
                log_daemon_rpc_finish(&request_id, &command, started_at, &response);
                send_server_message(
                    &mut stream,
                    &DaemonServerMessage::InvokeResult {
                        response,
                    },
                )?;
                return Err(AppError::Auth("Backend daemon auth failed".to_string()));
            }

            let response = match command.as_str() {
                "daemon_window_register" => from_result(
                    Some(locale.as_str().to_string()),
                    payload
                        .get("windowId")
                        .and_then(serde_json::Value::as_str)
                        .ok_or_else(|| AppError::InvalidArgumentRequired("windowId"))
                        .map(|window_id| {
                            leases.register(window_id.to_string(), WINDOW_LEASE_TTL);
                            json!({ "activeCount": leases.active_count() })
                        }),
                ),
                "daemon_window_heartbeat" => from_result(
                    Some(locale.as_str().to_string()),
                    payload
                        .get("windowId")
                        .and_then(serde_json::Value::as_str)
                        .ok_or_else(|| AppError::InvalidArgumentRequired("windowId"))
                        .map(|window_id| {
                            leases.heartbeat(window_id, WINDOW_LEASE_TTL);
                            json!({ "activeCount": leases.active_count() })
                        }),
                ),
                "daemon_window_release" => from_result(
                    Some(locale.as_str().to_string()),
                    payload
                        .get("windowId")
                        .and_then(serde_json::Value::as_str)
                        .ok_or_else(|| AppError::InvalidArgumentRequired("windowId"))
                        .map(|window_id| {
                            let remaining = leases.release(window_id);
                            json!({ "activeCount": remaining })
                        }),
                ),
                _ => from_result(
                    Some(locale.as_str().to_string()),
                    runtime_handle.block_on(handle_invoke(&context, &command, payload)),
                ),
            };
            log_daemon_rpc_finish(&request_id, &command, started_at, &response);

            send_server_message(&mut stream, &DaemonServerMessage::InvokeResult { response })?;
        }
        DaemonClientMessage::AttachDesktopViewer {
            token,
            locale,
            session_id,
        } => {
            let request_id = crate::utils::generate_id();
            let peer = describe_peer_addr(&stream);
            let started_at = Instant::now();
            log::info!(
                "[daemon-viewer] start request_id={} peer={} locale={} session_id={}",
                request_id,
                peer,
                locale.as_str(),
                session_id
            );
            if token != auth_token {
                let reason = AppError::Auth("Backend daemon auth failed".to_string())
                    .localized_message(locale);
                log::warn!(
                    "[daemon-viewer] finish request_id={} session_id={} duration_ms={} outcome=rejected reason={}",
                    request_id,
                    session_id,
                    started_at.elapsed().as_millis(),
                    truncate_log_value(&reason)
                );
                send_server_message(
                    &mut stream,
                    &DaemonServerMessage::ViewerClosed {
                        reason: Some(reason),
                    },
                )?;
                return Err(AppError::Auth("Backend daemon auth failed".to_string()));
            }
            let session_id_for_log = session_id.clone();
            let result = handle_viewer_attach(stream, context, runtime_handle, locale, session_id);
            match &result {
                Ok(()) => log::info!(
                    "[daemon-viewer] finish request_id={} session_id={} duration_ms={} outcome=attached",
                    request_id,
                    session_id_for_log,
                    started_at.elapsed().as_millis()
                ),
                Err(error) => log::warn!(
                    "[daemon-viewer] finish request_id={} session_id={} duration_ms={} outcome=error code={} message={}",
                    request_id,
                    session_id_for_log,
                    started_at.elapsed().as_millis(),
                    error.code().value(),
                    truncate_log_value(&error.to_string())
                ),
            }
            result?;
        }
    }

    Ok(())
}

fn handle_viewer_attach(
    mut stream: std::net::TcpStream,
    context: Arc<DaemonContext>,
    runtime_handle: &tokio::runtime::Handle,
    locale: ApiLocale,
    session_id: String,
) -> Result<()> {
    let attach_started = Instant::now();
    let (tx, rx) = std::sync::mpsc::channel::<DaemonServerMessage>();
    let control_tx = tx.clone();
    let frame_tx = tx.clone();
    let mut stats = ViewerStreamStats::default();

    let control_channel = DesktopControlChannel::new(move |event| {
        control_tx
            .send(DaemonServerMessage::ViewerControl { event })
            .map_err(|_| AppError::Other("Desktop viewer control pipe closed".to_string()))
    });
    let frame_channel = DesktopFrameChannel::new(move |bytes| {
        frame_tx
            .send(DaemonServerMessage::ViewerFrame {
                payload_base64: base64::engine::general_purpose::STANDARD.encode(bytes),
            })
            .map_err(|_| AppError::Other("Desktop viewer frame pipe closed".to_string()))
    });

    match runtime_handle.block_on(async {
        context
            .desktop_sessions()
            .attach_viewer(&session_id, control_channel, frame_channel)
            .await
    }) {
        Ok(()) => send_server_message(&mut stream, &DaemonServerMessage::ViewerReady)?,
        Err(error) => {
            send_server_message(
                &mut stream,
                &DaemonServerMessage::ViewerClosed {
                    reason: Some(error.localized_message(locale)),
                },
            )?;
            return Err(error);
        }
    }

    while let Ok(message) = rx.recv() {
        stats.record(&message);
        if send_server_message(&mut stream, &message).is_err() {
            break;
        }
    }

    let _ = runtime_handle
        .block_on(async { context.desktop_sessions().detach_viewer(&session_id).await });
    log::info!(
        "[daemon-viewer] stream-summary session_id={} duration_ms={} control_events={} frame_events={} frame_payload_chars={}",
        session_id,
        attach_started.elapsed().as_millis(),
        stats.control_events,
        stats.frame_events,
        stats.frame_payload_chars
    );
    Ok(())
}

fn send_server_message(
    stream: &mut std::net::TcpStream,
    message: &DaemonServerMessage,
) -> Result<()> {
    let raw = serde_json::to_string(message)
        .map_err(|error| AppError::Serialization(format!("backend daemon message: {error}")))?;
    stream.write_all(raw.as_bytes())?;
    stream.write_all(b"\n")?;
    stream.flush()?;
    Ok(())
}

fn log_daemon_rpc_finish(
    request_id: &str,
    command: &str,
    started_at: Instant,
    response: &ApiResponse<serde_json::Value>,
) {
    let duration_ms = started_at.elapsed().as_millis();
    if response.is_success() {
        log::info!(
            "[daemon-rpc] finish request_id={} command={} duration_ms={} code={} outcome=success",
            request_id,
            command,
            duration_ms,
            response.code
        );
    } else {
        log::warn!(
            "[daemon-rpc] finish request_id={} command={} duration_ms={} code={} outcome=error message={}",
            request_id,
            command,
            duration_ms,
            response.code,
            truncate_log_value(&response.msg)
        );
    }
}

fn describe_peer_addr(stream: &std::net::TcpStream) -> String {
    stream
        .peer_addr()
        .map(|addr| addr.to_string())
        .unwrap_or_else(|_| "unknown".to_string())
}

fn measure_payload_bytes(payload: &serde_json::Value) -> usize {
    serde_json::to_vec(payload).map(|bytes| bytes.len()).unwrap_or(0)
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

#[derive(Default)]
struct ViewerStreamStats {
    control_events: usize,
    frame_events: usize,
    frame_payload_chars: usize,
}

impl ViewerStreamStats {
    fn record(&mut self, message: &DaemonServerMessage) {
        match message {
            DaemonServerMessage::ViewerControl { .. } => {
                self.control_events += 1;
            }
            DaemonServerMessage::ViewerFrame { payload_base64 } => {
                self.frame_events += 1;
                self.frame_payload_chars += payload_base64.len();
            }
            DaemonServerMessage::InvokeResult { .. }
            | DaemonServerMessage::ViewerReady
            | DaemonServerMessage::ViewerClosed { .. } => {}
        }
    }
}

struct LockCleanup {
    path: std::path::PathBuf,
}

impl LockCleanup {
    fn new(path: std::path::PathBuf) -> Self {
        Self { path }
    }
}

impl Drop for LockCleanup {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.path);
    }
}

struct ManifestCleanup {
    path: std::path::PathBuf,
}

impl ManifestCleanup {
    fn new(path: std::path::PathBuf) -> Self {
        Self { path }
    }
}

impl Drop for ManifestCleanup {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.path);
    }
}
