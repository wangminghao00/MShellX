use std::io::{self, Read};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    mpsc, Arc, Mutex,
};
use std::thread;
use std::time::Duration;

use crate::protocols::shared::desktop::{
    DesktopWorkerEnvelope, DesktopWorkerEnvelopeDecoder, DesktopWorkerEnvelopeKind,
    DesktopWorkerHealthSnapshot, DesktopWorkerHello, DesktopWorkerSessionConfig,
};
use crate::utils;

mod input;
mod runtime;
mod runtime_connection;
mod transport;

#[cfg(test)]
mod tests;

use self::input::parse_rdp_input;
use self::runtime::run_rdp_runtime_loop;
use self::transport::write_worker_stream;

pub(crate) const DESKTOP_WORKER_MODE_FLAG: &str = "--desktop-worker";
pub(crate) const DESKTOP_WORKER_SESSION_ID_FLAG: &str = "--session-id";
pub(crate) const DESKTOP_WORKER_PROTOCOL_FLAG: &str = "--protocol";
pub(crate) const DESKTOP_WORKER_ID_FLAG: &str = "--worker-id";
pub(crate) const DESKTOP_WORKER_TRANSPORT_LABEL: &str = "stdio-length-prefixed-json";
const DESKTOP_WORKER_HEARTBEAT_PERIOD: Duration = Duration::from_secs(1);

pub fn maybe_run_desktop_worker_from_env() -> Option<i32> {
    match DesktopWorkerCli::parse(std::env::args().skip(1)) {
        Ok(None) => None,
        Ok(Some(cli)) => Some(match run_desktop_worker(cli) {
            Ok(()) => 0,
            Err(error) => {
                eprintln!("[mshellx:desktop-worker] {error}");
                1
            }
        }),
        Err(error) => {
            eprintln!("[mshellx:desktop-worker] {error}");
            Some(2)
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct DesktopWorkerCli {
    session_id: String,
    protocol: String,
    worker_id: String,
}

#[derive(Debug, Clone)]
struct DesktopWorkerLoopState {
    session_id: String,
    protocol: String,
    worker_id: String,
    runtime: Arc<Mutex<DesktopWorkerRuntimeState>>,
    rdp_tx: Option<mpsc::Sender<RdpWorkerCommand>>,
}

#[derive(Debug, Clone)]
struct DesktopWorkerRuntimeState {
    viewer_attached: bool,
    paused: bool,
    width: u16,
    height: u16,
    target_fps: u16,
    host: Option<String>,
    port: Option<u16>,
    username: Option<String>,
    password: Option<String>,
    clipboard: bool,
    surface_reset_pending: bool,
    refresh_requested: bool,
}

#[derive(Debug, Clone, PartialEq)]
struct DesktopWorkerStep {
    keep_running: bool,
    outgoing: Vec<DesktopWorkerEnvelope>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum RdpWorkerCommand {
    Configure(DesktopWorkerSessionConfig),
    Input(RdpWorkerInputEvent),
    Refresh,
    Pause(bool),
    Close,
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum RdpWorkerInputEvent {
    Pointer { x: u16, y: u16, buttons: u8 },
    Key { key: String, down: bool },
    Clipboard { text: Option<String> },
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum CliprdrBackendEvent {
    RequestFormatList,
    RequestFormatData(ironrdp::cliprdr::pdu::ClipboardFormatId),
    RemoteFormats(Vec<ironrdp::cliprdr::pdu::ClipboardFormatId>),
    RemoteText(String),
}

#[derive(Debug, Clone)]
struct RdpRuntimeConfig {
    host: String,
    port: u16,
    username: String,
    password: String,
    clipboard_enabled: bool,
    width: u16,
    height: u16,
}

impl DesktopWorkerCli {
    fn parse<I>(args: I) -> std::result::Result<Option<Self>, String>
    where
        I: IntoIterator<Item = String>,
    {
        let mut args = args.into_iter();
        let Some(first) = args.next() else {
            return Ok(None);
        };
        if first != DESKTOP_WORKER_MODE_FLAG {
            return Ok(None);
        }

        let mut session_id = None;
        let mut protocol = None;
        let mut worker_id = None;

        while let Some(arg) = args.next() {
            match arg.as_str() {
                DESKTOP_WORKER_SESSION_ID_FLAG => {
                    session_id = Some(next_worker_arg(&mut args, DESKTOP_WORKER_SESSION_ID_FLAG)?);
                }
                DESKTOP_WORKER_PROTOCOL_FLAG => {
                    protocol = Some(next_worker_arg(&mut args, DESKTOP_WORKER_PROTOCOL_FLAG)?);
                }
                DESKTOP_WORKER_ID_FLAG => {
                    worker_id = Some(next_worker_arg(&mut args, DESKTOP_WORKER_ID_FLAG)?);
                }
                other => return Err(format!("Unknown desktop worker argument: {other}")),
            }
        }

        let session_id =
            session_id.ok_or_else(|| "Missing desktop worker session id".to_string())?;
        let protocol = protocol.ok_or_else(|| "Missing desktop worker protocol".to_string())?;
        if !matches!(protocol.as_str(), "vnc" | "rdp") {
            return Err(format!(
                "Unsupported desktop worker protocol: {protocol}. Expected vnc or rdp"
            ));
        }

        Ok(Some(Self {
            session_id,
            protocol,
            worker_id: worker_id.unwrap_or_else(utils::generate_id),
        }))
    }
}

impl DesktopWorkerLoopState {
    fn new(cli: DesktopWorkerCli, rdp_tx: Option<mpsc::Sender<RdpWorkerCommand>>) -> Self {
        Self {
            session_id: cli.session_id,
            protocol: cli.protocol,
            worker_id: cli.worker_id,
            runtime: Arc::new(Mutex::new(DesktopWorkerRuntimeState::new())),
            rdp_tx,
        }
    }

    fn hello_envelope(&self) -> DesktopWorkerEnvelope {
        DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::Hello, self.session_id.clone())
            .with_payload(&DesktopWorkerHello {
                worker_id: self.worker_id.clone(),
                protocol: self.protocol.clone(),
                transport: DESKTOP_WORKER_TRANSPORT_LABEL.to_string(),
            })
            .expect("desktop worker hello payload should serialize")
    }

    fn health_envelope(&self) -> DesktopWorkerEnvelope {
        DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::Health, self.session_id.clone())
            .with_payload(&DesktopWorkerHealthSnapshot {
                queue_depth: 0,
                dropped_frames: 0,
                restart_count: 0,
            })
            .expect("desktop worker health payload should serialize")
    }

    fn ack_envelope(
        &self,
        request_id: Option<u64>,
        message: impl Into<String>,
    ) -> DesktopWorkerEnvelope {
        with_request_id(
            DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::Ack, self.session_id.clone())
                .with_message(message),
            request_id,
        )
    }

    fn error_envelope(
        &self,
        request_id: Option<u64>,
        message: impl Into<String>,
    ) -> DesktopWorkerEnvelope {
        with_request_id(
            DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::Error, self.session_id.clone())
                .with_message(message),
            request_id,
        )
    }

    fn handle_envelope(&self, envelope: DesktopWorkerEnvelope) -> DesktopWorkerStep {
        if envelope.session_id != self.session_id {
            return DesktopWorkerStep {
                keep_running: true,
                outgoing: vec![self.error_envelope(
                    envelope.request_id,
                    format!(
                        "Worker session mismatch: expected {}, got {}",
                        self.session_id, envelope.session_id
                    ),
                )],
            };
        }

        match envelope.kind {
            DesktopWorkerEnvelopeKind::ConfigureSession => {
                if let Ok(mut runtime) = self.runtime.lock() {
                    if let Ok(config) = envelope.parse_payload::<DesktopWorkerSessionConfig>() {
                        runtime.width = config.width.max(1);
                        runtime.height = config.height.max(1);
                        runtime.target_fps = config.target_fps.max(1);
                        if let Some(host) = config.host.clone() {
                            runtime.host = Some(host);
                        }
                        if let Some(port) = config.port {
                            runtime.port = Some(port);
                        }
                        if let Some(username) = config.username.clone() {
                            runtime.username = Some(username);
                        }
                        if let Some(password) = config.password.clone() {
                            runtime.password = Some(password);
                        }
                        if let Some(clipboard) = config.clipboard {
                            runtime.clipboard = clipboard;
                        }
                        runtime.surface_reset_pending = true;
                        runtime.refresh_requested = true;
                        if let Some(tx) = self.rdp_tx.as_ref() {
                            let _ = tx.send(RdpWorkerCommand::Configure(config));
                        }
                    }
                }
                DesktopWorkerStep {
                    keep_running: true,
                    outgoing: vec![
                        self.ack_envelope(
                            envelope.request_id,
                            format!("{} accepted", kind_label(envelope.kind)),
                        ),
                        self.health_envelope(),
                    ],
                }
            }
            DesktopWorkerEnvelopeKind::AttachViewer => {
                if let Ok(mut runtime) = self.runtime.lock() {
                    runtime.viewer_attached = true;
                    runtime.paused = false;
                    runtime.surface_reset_pending = true;
                    runtime.refresh_requested = true;
                }
                if let Some(tx) = self.rdp_tx.as_ref() {
                    let _ = tx.send(RdpWorkerCommand::Pause(false));
                    let _ = tx.send(RdpWorkerCommand::Refresh);
                }
                DesktopWorkerStep {
                    keep_running: true,
                    outgoing: vec![
                        self.ack_envelope(
                            envelope.request_id,
                            format!("{} accepted", kind_label(envelope.kind)),
                        ),
                        self.health_envelope(),
                    ],
                }
            }
            DesktopWorkerEnvelopeKind::DetachViewer => {
                if let Ok(mut runtime) = self.runtime.lock() {
                    runtime.viewer_attached = false;
                    runtime.paused = true;
                }
                if let Some(tx) = self.rdp_tx.as_ref() {
                    let _ = tx.send(RdpWorkerCommand::Pause(true));
                }
                DesktopWorkerStep {
                    keep_running: true,
                    outgoing: vec![
                        self.ack_envelope(
                            envelope.request_id,
                            format!("{} accepted", kind_label(envelope.kind)),
                        ),
                        self.health_envelope(),
                    ],
                }
            }
            DesktopWorkerEnvelopeKind::Pause => {
                if let Ok(mut runtime) = self.runtime.lock() {
                    let paused = envelope
                        .message
                        .as_deref()
                        .map(|value| value.contains("paused"))
                        .unwrap_or(true);
                    runtime.paused = paused;
                    if !paused {
                        runtime.refresh_requested = true;
                        runtime.surface_reset_pending = true;
                    }
                    if let Some(tx) = self.rdp_tx.as_ref() {
                        let _ = tx.send(RdpWorkerCommand::Pause(paused));
                    }
                }
                DesktopWorkerStep {
                    keep_running: true,
                    outgoing: vec![
                        self.ack_envelope(
                            envelope.request_id,
                            format!("{} accepted", kind_label(envelope.kind)),
                        ),
                        self.health_envelope(),
                    ],
                }
            }
            DesktopWorkerEnvelopeKind::Refresh => {
                if let Ok(mut runtime) = self.runtime.lock() {
                    runtime.refresh_requested = true;
                    runtime.surface_reset_pending = true;
                }
                if let Some(tx) = self.rdp_tx.as_ref() {
                    let _ = tx.send(RdpWorkerCommand::Refresh);
                }
                DesktopWorkerStep {
                    keep_running: true,
                    outgoing: vec![
                        self.ack_envelope(
                            envelope.request_id,
                            format!("{} accepted", kind_label(envelope.kind)),
                        ),
                        self.health_envelope(),
                    ],
                }
            }
            DesktopWorkerEnvelopeKind::Input => {
                if let Some(tx) = self.rdp_tx.as_ref() {
                    if let Some(input) = parse_rdp_input(&envelope) {
                        let _ = tx.send(RdpWorkerCommand::Input(input));
                    }
                }
                DesktopWorkerStep {
                    keep_running: true,
                    outgoing: vec![
                        self.ack_envelope(
                            envelope.request_id,
                            format!("{} accepted", kind_label(envelope.kind)),
                        ),
                        self.health_envelope(),
                    ],
                }
            }
            DesktopWorkerEnvelopeKind::SetProfile => DesktopWorkerStep {
                keep_running: true,
                outgoing: vec![
                    self.ack_envelope(
                        envelope.request_id,
                        format!("{} accepted", kind_label(envelope.kind)),
                    ),
                    self.health_envelope(),
                ],
            },
            DesktopWorkerEnvelopeKind::CloseSession => {
                if let Some(tx) = self.rdp_tx.as_ref() {
                    let _ = tx.send(RdpWorkerCommand::Close);
                }
                DesktopWorkerStep {
                    keep_running: false,
                    outgoing: vec![self.ack_envelope(envelope.request_id, "close-session accepted")],
                }
            }
            DesktopWorkerEnvelopeKind::Health => DesktopWorkerStep {
                keep_running: true,
                outgoing: vec![self.health_envelope()],
            },
            DesktopWorkerEnvelopeKind::Hello
            | DesktopWorkerEnvelopeKind::FrameReady
            | DesktopWorkerEnvelopeKind::FramePayload
            | DesktopWorkerEnvelopeKind::Clipboard
            | DesktopWorkerEnvelopeKind::Metrics
            | DesktopWorkerEnvelopeKind::Ack
            | DesktopWorkerEnvelopeKind::Error => DesktopWorkerStep {
                keep_running: true,
                outgoing: vec![self.error_envelope(
                    envelope.request_id,
                    format!(
                        "Unsupported upstream worker envelope: {}",
                        kind_label(envelope.kind)
                    ),
                )],
            },
        }
    }
}

impl DesktopWorkerRuntimeState {
    fn new() -> Self {
        Self {
            viewer_attached: false,
            paused: false,
            width: 1280,
            height: 720,
            target_fps: 30,
            host: None,
            port: None,
            username: None,
            password: None,
            clipboard: false,
            surface_reset_pending: true,
            refresh_requested: false,
        }
    }
}

fn next_worker_arg<I>(args: &mut I, flag: &str) -> std::result::Result<String, String>
where
    I: Iterator<Item = String>,
{
    args.next()
        .ok_or_else(|| format!("Missing value for desktop worker argument {flag}"))
}

fn with_request_id(
    envelope: DesktopWorkerEnvelope,
    request_id: Option<u64>,
) -> DesktopWorkerEnvelope {
    match request_id {
        Some(request_id) => envelope.with_request_id(request_id),
        None => envelope,
    }
}

fn kind_label(kind: DesktopWorkerEnvelopeKind) -> &'static str {
    match kind {
        DesktopWorkerEnvelopeKind::Hello => "hello",
        DesktopWorkerEnvelopeKind::ConfigureSession => "configure-session",
        DesktopWorkerEnvelopeKind::AttachViewer => "attach-viewer",
        DesktopWorkerEnvelopeKind::DetachViewer => "detach-viewer",
        DesktopWorkerEnvelopeKind::Input => "input",
        DesktopWorkerEnvelopeKind::SetProfile => "set-profile",
        DesktopWorkerEnvelopeKind::Refresh => "refresh",
        DesktopWorkerEnvelopeKind::Pause => "pause",
        DesktopWorkerEnvelopeKind::CloseSession => "close-session",
        DesktopWorkerEnvelopeKind::FrameReady => "frame-ready",
        DesktopWorkerEnvelopeKind::FramePayload => "frame-payload",
        DesktopWorkerEnvelopeKind::Clipboard => "clipboard",
        DesktopWorkerEnvelopeKind::Metrics => "metrics",
        DesktopWorkerEnvelopeKind::Health => "health",
        DesktopWorkerEnvelopeKind::Ack => "ack",
        DesktopWorkerEnvelopeKind::Error => "error",
    }
}

fn run_desktop_worker(cli: DesktopWorkerCli) -> std::result::Result<(), String> {
    let running = Arc::new(AtomicBool::new(true));
    let (outgoing_tx, outgoing_rx) = mpsc::channel::<DesktopWorkerEnvelope>();
    let (rdp_tx, rdp_thread) = if cli.protocol == "rdp" {
        let (command_tx, command_rx) = mpsc::channel::<RdpWorkerCommand>();
        let thread_running = running.clone();
        let thread_outgoing = outgoing_tx.clone();
        let thread_session_id = cli.session_id.clone();
        let thread_handle = thread::spawn(move || {
            run_rdp_runtime_loop(
                thread_running,
                thread_outgoing,
                thread_session_id,
                command_rx,
            )
        });
        (Some(command_tx), Some(thread_handle))
    } else {
        (None, None)
    };
    let state = DesktopWorkerLoopState::new(cli, rdp_tx.clone());

    let writer_thread = thread::spawn(move || write_worker_stream(outgoing_rx));

    outgoing_tx
        .send(state.hello_envelope())
        .map_err(|_| "Desktop worker writer channel closed before hello".to_string())?;
    outgoing_tx
        .send(state.health_envelope())
        .map_err(|_| "Desktop worker writer channel closed before health".to_string())?;

    let heartbeat_tx = outgoing_tx.clone();
    let heartbeat_state = state.clone();
    let heartbeat_running = running.clone();
    let heartbeat_thread = thread::spawn(move || {
        while heartbeat_running.load(Ordering::SeqCst) {
            thread::sleep(DESKTOP_WORKER_HEARTBEAT_PERIOD);
            if !heartbeat_running.load(Ordering::SeqCst) {
                break;
            }
            if heartbeat_tx
                .send(heartbeat_state.health_envelope())
                .is_err()
            {
                break;
            }
        }
    });

    let stdin = io::stdin();
    let mut stdin = stdin.lock();
    let mut decoder = DesktopWorkerEnvelopeDecoder::default();
    let mut buffer = [0_u8; 8192];

    while running.load(Ordering::SeqCst) {
        let bytes_read = stdin
            .read(&mut buffer)
            .map_err(|error| format!("Desktop worker stdin read failed: {error}"))?;
        if bytes_read == 0 {
            break;
        }

        decoder.push_bytes(&buffer[..bytes_read]);
        loop {
            match decoder.next_envelope() {
                Ok(Some(envelope)) => {
                    let step = state.handle_envelope(envelope);
                    for response in step.outgoing {
                        outgoing_tx.send(response).map_err(|_| {
                            "Desktop worker writer channel closed while sending response"
                                .to_string()
                        })?;
                    }
                    if !step.keep_running {
                        running.store(false, Ordering::SeqCst);
                        break;
                    }
                }
                Ok(None) => break,
                Err(error) => {
                    let _ = outgoing_tx.send(state.error_envelope(
                        None,
                        format!("Worker control stream decode failed: {error:?}"),
                    ));
                    running.store(false, Ordering::SeqCst);
                    break;
                }
            }
        }
    }

    running.store(false, Ordering::SeqCst);
    if let Some(tx) = rdp_tx {
        let _ = tx.send(RdpWorkerCommand::Close);
    }
    drop(outgoing_tx);

    heartbeat_thread
        .join()
        .map_err(|_| "Desktop worker heartbeat thread panicked".to_string())?;
    if let Some(thread) = rdp_thread {
        thread
            .join()
            .map_err(|_| "Desktop worker RDP thread panicked".to_string())??;
    }
    writer_thread
        .join()
        .map_err(|_| "Desktop worker writer thread panicked".to_string())?
}
