use std::io::{BufRead, BufReader, Write};
use std::net::TcpListener;
use std::sync::Arc;
use std::time::Duration;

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
    runtime.block_on(async {
        context.start().await?;
        context.scheduler().restore_tasks().await
    })?;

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
            if token != auth_token {
                send_server_message(
                    &mut stream,
                    &DaemonServerMessage::InvokeResult {
                        response: ApiResponse::error(
                            crate::api::response::ApiErrorCode::AuthenticationFailure,
                            AppError::Auth("Backend daemon auth failed".to_string())
                                .localized_message(locale),
                        ),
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

            send_server_message(&mut stream, &DaemonServerMessage::InvokeResult { response })?;
        }
        DaemonClientMessage::AttachDesktopViewer {
            token,
            locale,
            session_id,
        } => {
            if token != auth_token {
                send_server_message(
                    &mut stream,
                    &DaemonServerMessage::ViewerClosed {
                        reason: Some(
                            AppError::Auth("Backend daemon auth failed".to_string())
                                .localized_message(locale),
                        ),
                    },
                )?;
                return Err(AppError::Auth("Backend daemon auth failed".to_string()));
            }
            handle_viewer_attach(stream, context, runtime_handle, locale, session_id)?;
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
    let (tx, rx) = std::sync::mpsc::channel::<DaemonServerMessage>();
    let control_tx = tx.clone();
    let frame_tx = tx.clone();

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
        if send_server_message(&mut stream, &message).is_err() {
            break;
        }
    }

    let _ = runtime_handle
        .block_on(async { context.desktop_sessions().detach_viewer(&session_id).await });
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

