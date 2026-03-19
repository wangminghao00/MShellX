use std::io::{self, Read, Write};
use std::net::{SocketAddr, TcpStream, ToSocketAddrs};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    mpsc, Arc, Mutex,
};
use std::thread;
use std::time::Duration;

use ironrdp::cliprdr::backend::CliprdrBackend;
use ironrdp::cliprdr::pdu::{
    ClipboardFormat, ClipboardFormatId, ClipboardGeneralCapabilityFlags, FileContentsRequest,
    FileContentsResponse, FormatDataRequest, FormatDataResponse, LockDataId,
    OwnedFormatDataResponse,
};
use ironrdp::connector::{self, Credentials};
use ironrdp::graphics::image_processing::PixelFormat;
use ironrdp::pdu::gcc::KeyboardType;
use ironrdp::pdu::input::fast_path::{FastPathInputEvent, KeyboardFlags};
use ironrdp::pdu::input::mouse::PointerFlags;
use ironrdp::pdu::input::MousePdu;
use ironrdp::pdu::rdp::capability_sets::MajorPlatformType;
use ironrdp::session::{ActiveStage, ActiveStageOutput};
use ironrdp_blocking::{connect_begin, connect_finalize, mark_as_upgraded, Framed};
use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
use rustls::pki_types;
use rustls::{ClientConfig, ClientConnection, DigitallySignedStruct, SignatureScheme, StreamOwned};
use sspi::network_client::reqwest_network_client::ReqwestNetworkClient;
use x509_cert::der::Decode as _;

use crate::protocols::shared::desktop::{
    encode_worker_envelope, DesktopFrameRecordV2, DesktopWorkerClipboardPayload,
    DesktopWorkerEnvelope, DesktopWorkerEnvelopeDecoder, DesktopWorkerEnvelopeKind,
    DesktopWorkerFramePayload, DesktopWorkerHealthSnapshot, DesktopWorkerHello,
    DesktopWorkerSessionConfig,
};
use crate::utils;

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
    RequestFormatData(ClipboardFormatId),
    RemoteFormats(Vec<ClipboardFormatId>),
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
                other => {
                    return Err(format!("Unknown desktop worker argument: {other}"));
                }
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

fn parse_rdp_input(envelope: &DesktopWorkerEnvelope) -> Option<RdpWorkerInputEvent> {
    let message = envelope.message.as_deref().unwrap_or_default();
    if let Some(rest) = message.strip_prefix("pointer:") {
        let (coords, button_part) = rest.split_once(":buttons=")?;
        let (x_raw, y_raw) = coords.split_once(':')?;
        let x = x_raw.parse::<u16>().ok()?;
        let y = y_raw.parse::<u16>().ok()?;
        let buttons = button_part.parse::<u8>().ok()? & 0b0000_0111;
        return Some(RdpWorkerInputEvent::Pointer { x, y, buttons });
    }

    if let Some(rest) = message.strip_prefix("key:") {
        let (state, key) = rest.split_once(':')?;
        let down = match state {
            "down" => true,
            "up" => false,
            _ => return None,
        };
        return Some(RdpWorkerInputEvent::Key {
            key: key.to_string(),
            down,
        });
    }

    if message.contains("clipboard") {
        if let Ok(payload) = envelope.parse_payload::<DesktopWorkerClipboardPayload>() {
            return Some(RdpWorkerInputEvent::Clipboard { text: payload.text });
        }
        return Some(RdpWorkerInputEvent::Clipboard { text: None });
    }

    None
}

#[derive(Debug)]
struct RdpRuntimeState {
    config: Option<RdpRuntimeConfig>,
    local_clipboard: Option<String>,
}

impl RdpRuntimeState {
    fn new() -> Self {
        Self {
            config: None,
            local_clipboard: None,
        }
    }

    fn apply_command(&mut self, command: RdpWorkerCommand) -> bool {
        match command {
            RdpWorkerCommand::Configure(config) => {
                if let Some(next) = merge_runtime_config(self.config.clone(), config) {
                    self.config = Some(next);
                }
                true
            }
            RdpWorkerCommand::Input(RdpWorkerInputEvent::Clipboard { text }) => {
                self.local_clipboard = text;
                true
            }
            RdpWorkerCommand::Close => false,
            _ => true,
        }
    }
}

fn merge_runtime_config(
    current: Option<RdpRuntimeConfig>,
    incoming: DesktopWorkerSessionConfig,
) -> Option<RdpRuntimeConfig> {
    let mut next = current.unwrap_or(RdpRuntimeConfig {
        host: String::new(),
        port: 3389,
        username: String::new(),
        password: String::new(),
        clipboard_enabled: false,
        width: incoming.width.max(1),
        height: incoming.height.max(1),
    });
    next.width = incoming.width.max(1);
    next.height = incoming.height.max(1);
    if let Some(host) = incoming.host {
        next.host = host.trim().to_string();
    }
    if let Some(port) = incoming.port {
        next.port = port;
    }
    if let Some(username) = incoming.username {
        next.username = username;
    }
    if let Some(password) = incoming.password {
        next.password = password;
    }
    if let Some(clipboard) = incoming.clipboard {
        next.clipboard_enabled = clipboard;
    }
    if next.host.is_empty() || next.username.is_empty() {
        return None;
    }
    Some(next)
}

fn drain_commands_for_backoff(
    command_rx: &mpsc::Receiver<RdpWorkerCommand>,
    runtime: &mut RdpRuntimeState,
    duration: Duration,
) -> bool {
    let started = std::time::Instant::now();
    while started.elapsed() < duration {
        match command_rx.recv_timeout(Duration::from_millis(100)) {
            Ok(command) => {
                if !runtime.apply_command(command) {
                    return false;
                }
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {}
            Err(mpsc::RecvTimeoutError::Disconnected) => return false,
        }
    }
    true
}

struct RdpConnectedSession {
    framed: Framed<StreamOwned<ClientConnection, TcpStream>>,
    active_stage: ActiveStage,
    image: ironrdp::session::image::DecodedImage,
    cliprdr_events: mpsc::Receiver<CliprdrBackendEvent>,
    last_buttons: u8,
    last_surface: Option<(u16, u16)>,
    sequence: u64,
}

fn run_rdp_runtime_loop(
    running: Arc<AtomicBool>,
    outgoing_tx: mpsc::Sender<DesktopWorkerEnvelope>,
    session_id: String,
    command_rx: mpsc::Receiver<RdpWorkerCommand>,
) -> std::result::Result<(), String> {
    let mut runtime = RdpRuntimeState::new();
    while running.load(Ordering::SeqCst) {
        let config = match runtime.config.clone() {
            Some(config) => config,
            None => {
                match command_rx.recv_timeout(Duration::from_millis(200)) {
                    Ok(command) => {
                        if !runtime.apply_command(command) {
                            return Ok(());
                        }
                    }
                    Err(mpsc::RecvTimeoutError::Timeout) => {}
                    Err(mpsc::RecvTimeoutError::Disconnected) => return Ok(()),
                }
                continue;
            }
        };

        let mut connected = match connect_rdp_session(&config, runtime.local_clipboard.clone()) {
            Ok(connected) => connected,
            Err(error) => {
                let _ = send_worker_error(
                    &outgoing_tx,
                    &session_id,
                    format!("RDP connect failed: {error}"),
                );
                if !drain_commands_for_backoff(&command_rx, &mut runtime, Duration::from_secs(1)) {
                    return Ok(());
                }
                continue;
            }
        };

        if let Err(error) = run_rdp_connected_session(
            &running,
            &outgoing_tx,
            &session_id,
            &command_rx,
            &mut runtime,
            &mut connected,
        ) {
            let _ = send_worker_error(
                &outgoing_tx,
                &session_id,
                format!("RDP runtime degraded: {error}"),
            );
            if !drain_commands_for_backoff(&command_rx, &mut runtime, Duration::from_millis(500)) {
                return Ok(());
            }
        }
    }
    Ok(())
}

fn connect_rdp_session(
    config: &RdpRuntimeConfig,
    local_clipboard: Option<String>,
) -> std::result::Result<RdpConnectedSession, String> {
    let addr = resolve_socket_addr(&config.host, config.port)?;
    let stream = TcpStream::connect_timeout(&addr, Duration::from_secs(8))
        .map_err(|error| error.to_string())?;
    stream
        .set_nodelay(true)
        .map_err(|error| format!("Failed to set TCP_NODELAY: {error}"))?;
    stream
        .set_read_timeout(Some(Duration::from_millis(50)))
        .map_err(|error| format!("Failed to set read timeout: {error}"))?;
    let client_addr = stream
        .local_addr()
        .map_err(|error| format!("Failed to inspect local socket address: {error}"))?;

    let (backend_tx, backend_rx) = mpsc::channel::<CliprdrBackendEvent>();
    let cliprdr = ironrdp::cliprdr::Cliprdr::new(Box::new(WorkerCliprdrBackend::new(
        backend_tx,
        local_clipboard.is_some(),
    )));
    let connector_config = build_connector_config(config);
    let mut connector = connector::ClientConnector::new(connector_config, client_addr);
    connector.attach_static_channel(cliprdr);
    let mut framed = Framed::new(stream);
    let should_upgrade =
        connect_begin(&mut framed, &mut connector).map_err(|error| error.to_string())?;
    let tcp_stream = framed.into_inner_no_leftover();
    let (tls_stream, server_public_key) = tls_upgrade(tcp_stream, &config.host)?;

    let upgraded = mark_as_upgraded(should_upgrade, &mut connector);
    let mut framed = Framed::new(tls_stream);
    let mut network_client = ReqwestNetworkClient;
    let connection_result = connect_finalize(
        upgraded,
        &mut framed,
        connector,
        config.host.clone().into(),
        server_public_key,
        &mut network_client,
        None,
    )
    .map_err(|error| error.to_string())?;
    let image = ironrdp::session::image::DecodedImage::new(
        PixelFormat::RgbA32,
        connection_result.desktop_size.width,
        connection_result.desktop_size.height,
    );
    let active_stage = ActiveStage::new(connection_result);
    Ok(RdpConnectedSession {
        framed,
        active_stage,
        image,
        cliprdr_events: backend_rx,
        last_buttons: 0,
        last_surface: None,
        sequence: 1,
    })
}

fn build_connector_config(config: &RdpRuntimeConfig) -> connector::Config {
    connector::Config {
        credentials: Credentials::UsernamePassword {
            username: config.username.clone(),
            password: config.password.clone(),
        },
        domain: None,
        enable_tls: false,
        enable_credssp: true,
        keyboard_type: KeyboardType::IbmEnhanced,
        keyboard_subtype: 0,
        keyboard_layout: 0,
        keyboard_functional_keys_count: 12,
        ime_file_name: String::new(),
        dig_product_id: String::new(),
        desktop_size: connector::DesktopSize {
            width: config.width.max(1),
            height: config.height.max(1),
        },
        bitmap: None,
        client_build: 0,
        client_name: "mshellx-worker".to_string(),
        client_dir: "C:\\Windows\\System32\\mstscax.dll".to_string(),
        #[cfg(windows)]
        platform: MajorPlatformType::WINDOWS,
        #[cfg(target_os = "macos")]
        platform: MajorPlatformType::MACINTOSH,
        #[cfg(target_os = "ios")]
        platform: MajorPlatformType::IOS,
        #[cfg(target_os = "linux")]
        platform: MajorPlatformType::UNIX,
        #[cfg(target_os = "android")]
        platform: MajorPlatformType::ANDROID,
        #[cfg(target_os = "freebsd")]
        platform: MajorPlatformType::UNIX,
        #[cfg(target_os = "dragonfly")]
        platform: MajorPlatformType::UNIX,
        #[cfg(target_os = "openbsd")]
        platform: MajorPlatformType::UNIX,
        #[cfg(target_os = "netbsd")]
        platform: MajorPlatformType::UNIX,
        enable_server_pointer: true,
        request_data: None,
        autologon: false,
        enable_audio_playback: false,
        pointer_software_rendering: true,
        performance_flags: Default::default(),
        desktop_scale_factor: 0,
        hardware_id: None,
        license_cache: None,
        timezone_info: Default::default(),
    }
}

fn run_rdp_connected_session(
    running: &Arc<AtomicBool>,
    outgoing_tx: &mpsc::Sender<DesktopWorkerEnvelope>,
    session_id: &str,
    command_rx: &mpsc::Receiver<RdpWorkerCommand>,
    runtime: &mut RdpRuntimeState,
    session: &mut RdpConnectedSession,
) -> std::result::Result<(), String> {
    let mut paused = false;
    while running.load(Ordering::SeqCst) {
        while let Ok(event) = session.cliprdr_events.try_recv() {
            match event {
                CliprdrBackendEvent::RequestFormatList => {
                    if !runtime
                        .config
                        .as_ref()
                        .map(|config| config.clipboard_enabled)
                        .unwrap_or(false)
                    {
                        continue;
                    }
                    let Some(cliprdr) = session
                        .active_stage
                        .get_svc_processor::<ironrdp::cliprdr::CliprdrClient>()
                    else {
                        continue;
                    };
                    let messages = cliprdr
                        .initiate_copy(&[ClipboardFormat::new(ClipboardFormatId::CF_UNICODETEXT)])
                        .map_err(|error| error.to_string())?;
                    let frame = session
                        .active_stage
                        .process_svc_processor_messages(messages)
                        .map_err(|error| error.to_string())?;
                    session.framed.write_all(&frame).map_err(|error| {
                        format!("Failed to send initial cliprdr format list: {error}")
                    })?;
                }
                CliprdrBackendEvent::RemoteFormats(formats) => {
                    if !runtime
                        .config
                        .as_ref()
                        .map(|config| config.clipboard_enabled)
                        .unwrap_or(false)
                    {
                        continue;
                    }
                    if formats
                        .iter()
                        .any(|format| *format == ClipboardFormatId::CF_UNICODETEXT)
                    {
                        let Some(cliprdr) = session
                            .active_stage
                            .get_svc_processor::<ironrdp::cliprdr::CliprdrClient>()
                        else {
                            continue;
                        };
                        let messages = cliprdr
                            .initiate_paste(ClipboardFormatId::CF_UNICODETEXT)
                            .map_err(|error| error.to_string())?;
                        let frame = session
                            .active_stage
                            .process_svc_processor_messages(messages)
                            .map_err(|error| error.to_string())?;
                        session.framed.write_all(&frame).map_err(|error| {
                            format!("Failed to send cliprdr paste request: {error}")
                        })?;
                    }
                }
                CliprdrBackendEvent::RequestFormatData(format) => {
                    let Some(cliprdr) = session
                        .active_stage
                        .get_svc_processor::<ironrdp::cliprdr::CliprdrClient>()
                    else {
                        continue;
                    };
                    let response = if format == ClipboardFormatId::CF_UNICODETEXT {
                        OwnedFormatDataResponse::new_unicode_string(
                            runtime.local_clipboard.as_deref().unwrap_or_default(),
                        )
                    } else {
                        OwnedFormatDataResponse::new_error()
                    };
                    let messages = cliprdr
                        .submit_format_data(response)
                        .map_err(|error| error.to_string())?;
                    let frame = session
                        .active_stage
                        .process_svc_processor_messages(messages)
                        .map_err(|error| error.to_string())?;
                    session.framed.write_all(&frame).map_err(|error| {
                        format!("Failed to send cliprdr data response: {error}")
                    })?;
                }
                CliprdrBackendEvent::RemoteText(text) => {
                    runtime.local_clipboard = Some(text.clone());
                    send_clipboard_payload(outgoing_tx, session_id, Some(text))?;
                }
            }
        }

        while let Ok(command) = command_rx.try_recv() {
            match command {
                RdpWorkerCommand::Configure(config) => {
                    if let Some(next) = merge_runtime_config(runtime.config.clone(), config) {
                        let resized = runtime
                            .config
                            .as_ref()
                            .map(|current| {
                                current.width != next.width || current.height != next.height
                            })
                            .unwrap_or(true);
                        runtime.config = Some(next.clone());
                        if resized {
                            if let Some(frame) = session
                                .active_stage
                                .encode_resize(
                                    u32::from(next.width),
                                    u32::from(next.height),
                                    None,
                                    None,
                                )
                                .transpose()
                                .map_err(|error| error.to_string())?
                            {
                                session.framed.write_all(&frame).map_err(|error| {
                                    format!("Failed to send resize frame: {error}")
                                })?;
                            }
                        }
                    }
                }
                RdpWorkerCommand::Input(input) => {
                    handle_rdp_input(runtime, session, input)?;
                }
                RdpWorkerCommand::Refresh => {
                    emit_full_frame_payload(outgoing_tx, session_id, session)?;
                }
                RdpWorkerCommand::Pause(next_paused) => paused = next_paused,
                RdpWorkerCommand::Close => {
                    if let Ok(outputs) = session.active_stage.graceful_shutdown() {
                        for output in outputs {
                            if let ActiveStageOutput::ResponseFrame(frame) = output {
                                let _ = session.framed.write_all(&frame);
                            }
                        }
                    }
                    return Ok(());
                }
            }
        }

        if paused {
            thread::sleep(Duration::from_millis(25));
            continue;
        }

        match session.framed.read_pdu() {
            Ok((action, payload)) => {
                let outputs = session
                    .active_stage
                    .process(&mut session.image, action, &payload)
                    .map_err(|error| error.to_string())?;
                for output in outputs {
                    match output {
                        ActiveStageOutput::ResponseFrame(frame) => {
                            session.framed.write_all(&frame).map_err(|error| {
                                format!("Failed to send response frame: {error}")
                            })?;
                        }
                        ActiveStageOutput::GraphicsUpdate(_) => {
                            emit_full_frame_payload(outgoing_tx, session_id, session)?;
                        }
                        ActiveStageOutput::Terminate(_) => return Ok(()),
                        _ => {}
                    }
                }
            }
            Err(error) => {
                if error.kind() == io::ErrorKind::WouldBlock
                    || error.kind() == io::ErrorKind::TimedOut
                {
                    continue;
                }
                return Err(format!("RDP read failed: {error}"));
            }
        }
    }
    Ok(())
}

fn handle_rdp_input(
    runtime: &mut RdpRuntimeState,
    session: &mut RdpConnectedSession,
    input: RdpWorkerInputEvent,
) -> std::result::Result<(), String> {
    match input {
        RdpWorkerInputEvent::Pointer { x, y, buttons } => {
            let events = map_pointer_events(session.last_buttons, buttons, x, y);
            session.last_buttons = buttons;
            if events.is_empty() {
                return Ok(());
            }
            let outputs = session
                .active_stage
                .process_fastpath_input(&mut session.image, &events)
                .map_err(|error| error.to_string())?;
            for output in outputs {
                if let ActiveStageOutput::ResponseFrame(frame) = output {
                    session
                        .framed
                        .write_all(&frame)
                        .map_err(|error| format!("Failed to send pointer event: {error}"))?;
                }
            }
        }
        RdpWorkerInputEvent::Key { key, down } => {
            let Some((scan_code, extended)) = map_key_to_scan_code(&key) else {
                return Ok(());
            };
            let mut flags = KeyboardFlags::empty();
            if !down {
                flags |= KeyboardFlags::RELEASE;
            }
            if extended {
                flags |= KeyboardFlags::EXTENDED;
            }
            let event = FastPathInputEvent::KeyboardEvent(flags, scan_code);
            let outputs = session
                .active_stage
                .process_fastpath_input(&mut session.image, &[event])
                .map_err(|error| error.to_string())?;
            for output in outputs {
                if let ActiveStageOutput::ResponseFrame(frame) = output {
                    session
                        .framed
                        .write_all(&frame)
                        .map_err(|error| format!("Failed to send keyboard event: {error}"))?;
                }
            }
        }
        RdpWorkerInputEvent::Clipboard { text } => {
            runtime.local_clipboard = text;
            if !runtime
                .config
                .as_ref()
                .map(|config| config.clipboard_enabled)
                .unwrap_or(false)
            {
                return Ok(());
            }
            let Some(cliprdr) = session
                .active_stage
                .get_svc_processor::<ironrdp::cliprdr::CliprdrClient>()
            else {
                return Ok(());
            };
            let messages = cliprdr
                .initiate_copy(&[ClipboardFormat::new(ClipboardFormatId::CF_UNICODETEXT)])
                .map_err(|error| error.to_string())?;
            let frame = session
                .active_stage
                .process_svc_processor_messages(messages)
                .map_err(|error| error.to_string())?;
            session
                .framed
                .write_all(&frame)
                .map_err(|error| format!("Failed to send cliprdr initiate-copy: {error}"))?;
        }
    }
    Ok(())
}

fn map_pointer_events(previous: u8, current: u8, x: u16, y: u16) -> Vec<FastPathInputEvent> {
    let previous = previous & 0b0000_0111;
    let current = current & 0b0000_0111;
    let mut events = vec![FastPathInputEvent::MouseEvent(MousePdu {
        flags: PointerFlags::MOVE,
        number_of_wheel_rotation_units: 0,
        x_position: x,
        y_position: y,
    })];
    let changes = previous ^ current;
    for (mask, flag) in [
        (1_u8, PointerFlags::LEFT_BUTTON),
        (2_u8, PointerFlags::RIGHT_BUTTON),
        (4_u8, PointerFlags::MIDDLE_BUTTON_OR_WHEEL),
    ] {
        if changes & mask == 0 {
            continue;
        }
        let mut flags = flag;
        if current & mask != 0 {
            flags |= PointerFlags::DOWN;
        }
        events.push(FastPathInputEvent::MouseEvent(MousePdu {
            flags,
            number_of_wheel_rotation_units: 0,
            x_position: x,
            y_position: y,
        }));
    }
    events
}

fn map_key_to_scan_code(key: &str) -> Option<(u8, bool)> {
    let normalized = key.trim();
    let lower = normalized.to_ascii_lowercase();
    let single = lower.chars().next().filter(|_| lower.len() == 1);
    if let Some(ch) = single {
        let code = match ch {
            '1' => 0x02,
            '2' => 0x03,
            '3' => 0x04,
            '4' => 0x05,
            '5' => 0x06,
            '6' => 0x07,
            '7' => 0x08,
            '8' => 0x09,
            '9' => 0x0A,
            '0' => 0x0B,
            'q' => 0x10,
            'w' => 0x11,
            'e' => 0x12,
            'r' => 0x13,
            't' => 0x14,
            'y' => 0x15,
            'u' => 0x16,
            'i' => 0x17,
            'o' => 0x18,
            'p' => 0x19,
            'a' => 0x1E,
            's' => 0x1F,
            'd' => 0x20,
            'f' => 0x21,
            'g' => 0x22,
            'h' => 0x23,
            'j' => 0x24,
            'k' => 0x25,
            'l' => 0x26,
            'z' => 0x2C,
            'x' => 0x2D,
            'c' => 0x2E,
            'v' => 0x2F,
            'b' => 0x30,
            'n' => 0x31,
            'm' => 0x32,
            '-' => 0x0C,
            '=' => 0x0D,
            '[' => 0x1A,
            ']' => 0x1B,
            ';' => 0x27,
            '\'' => 0x28,
            ',' => 0x33,
            '.' => 0x34,
            '/' => 0x35,
            '\\' => 0x2B,
            '`' => 0x29,
            ' ' => 0x39,
            _ => return None,
        };
        return Some((code, false));
    }

    match normalized {
        "Enter" => Some((0x1C, false)),
        "NumpadEnter" => Some((0x1C, true)),
        "Escape" => Some((0x01, false)),
        "Backspace" => Some((0x0E, false)),
        "Tab" => Some((0x0F, false)),
        "ShiftLeft" => Some((0x2A, false)),
        "ShiftRight" => Some((0x36, false)),
        "ControlLeft" => Some((0x1D, false)),
        "ControlRight" => Some((0x1D, true)),
        "AltLeft" => Some((0x38, false)),
        "AltRight" => Some((0x38, true)),
        "MetaLeft" => Some((0x5B, true)),
        "MetaRight" => Some((0x5C, true)),
        "Insert" => Some((0x52, true)),
        "Delete" => Some((0x53, true)),
        "Home" => Some((0x47, true)),
        "End" => Some((0x4F, true)),
        "PageUp" => Some((0x49, true)),
        "PageDown" => Some((0x51, true)),
        "ArrowUp" => Some((0x48, true)),
        "ArrowDown" => Some((0x50, true)),
        "ArrowLeft" => Some((0x4B, true)),
        "ArrowRight" => Some((0x4D, true)),
        "F1" => Some((0x3B, false)),
        "F2" => Some((0x3C, false)),
        "F3" => Some((0x3D, false)),
        "F4" => Some((0x3E, false)),
        "F5" => Some((0x3F, false)),
        "F6" => Some((0x40, false)),
        "F7" => Some((0x41, false)),
        "F8" => Some((0x42, false)),
        "F9" => Some((0x43, false)),
        "F10" => Some((0x44, false)),
        "F11" => Some((0x57, false)),
        "F12" => Some((0x58, false)),
        _ => None,
    }
}

fn emit_full_frame_payload(
    outgoing_tx: &mpsc::Sender<DesktopWorkerEnvelope>,
    session_id: &str,
    session: &mut RdpConnectedSession,
) -> std::result::Result<(), String> {
    let width = session.image.width().max(1);
    let height = session.image.height().max(1);
    let size = (width, height);
    if session.last_surface != Some(size) {
        let reset = DesktopFrameRecordV2::SurfaceReset { width, height };
        send_frame_payload(
            outgoing_tx,
            session_id,
            reset,
            next_sequence(&mut session.sequence),
        )?;
        session.last_surface = Some(size);
    }
    let frame = DesktopFrameRecordV2::FullFrame {
        width,
        height,
        rgba: session.image.data().to_vec(),
    };
    send_frame_payload(
        outgoing_tx,
        session_id,
        frame,
        next_sequence(&mut session.sequence),
    )
}

fn send_clipboard_payload(
    outgoing_tx: &mpsc::Sender<DesktopWorkerEnvelope>,
    session_id: &str,
    text: Option<String>,
) -> std::result::Result<(), String> {
    let payload = DesktopWorkerClipboardPayload { text };
    let envelope = DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::Clipboard, session_id)
        .with_payload(&payload)
        .map_err(|error| format!("Desktop worker clipboard payload encode failed: {error:?}"))?;
    outgoing_tx
        .send(envelope)
        .map_err(|_| "Desktop worker writer channel closed while sending clipboard".to_string())
}

fn send_worker_error(
    outgoing_tx: &mpsc::Sender<DesktopWorkerEnvelope>,
    session_id: &str,
    message: String,
) -> std::result::Result<(), String> {
    outgoing_tx
        .send(
            DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::Error, session_id)
                .with_message(message),
        )
        .map_err(|_| "Desktop worker writer channel closed while sending error".to_string())
}

fn next_sequence(sequence: &mut u64) -> u64 {
    let next = *sequence;
    *sequence = sequence.saturating_add(1);
    next
}

fn resolve_socket_addr(host: &str, port: u16) -> std::result::Result<SocketAddr, String> {
    (host, port)
        .to_socket_addrs()
        .map_err(|error| format!("Resolve {host}:{port} failed: {error}"))?
        .next()
        .ok_or_else(|| format!("Resolve {host}:{port} returned no addresses"))
}

fn tls_upgrade(
    stream: TcpStream,
    server_name: &str,
) -> std::result::Result<(StreamOwned<ClientConnection, TcpStream>, Vec<u8>), String> {
    let mut config = ClientConfig::builder()
        .dangerous()
        .with_custom_certificate_verifier(Arc::new(NoCertificateVerification))
        .with_no_client_auth();
    config.resumption = rustls::client::Resumption::disabled();
    let client_config = Arc::new(config);
    let server_name = server_name
        .to_string()
        .try_into()
        .map_err(|error| format!("Invalid server name for TLS: {error}"))?;
    let client = ClientConnection::new(client_config, server_name)
        .map_err(|error| format!("Create TLS client failed: {error}"))?;
    let mut tls_stream = StreamOwned::new(client, stream);
    tls_stream
        .flush()
        .map_err(|error| format!("TLS flush failed: {error}"))?;
    let cert = tls_stream
        .conn
        .peer_certificates()
        .and_then(|certs| certs.first())
        .ok_or_else(|| "Peer certificate is missing".to_string())?;
    let parsed = x509_cert::Certificate::from_der(cert.as_ref())
        .map_err(|error| format!("Decode peer certificate failed: {error}"))?;
    let server_public_key = parsed
        .tbs_certificate
        .subject_public_key_info
        .subject_public_key
        .as_bytes()
        .ok_or_else(|| "Peer certificate public key is not byte-aligned".to_string())?
        .to_vec();
    Ok((tls_stream, server_public_key))
}

#[derive(Debug)]
struct WorkerCliprdrBackend {
    temporary_directory: String,
    event_tx: mpsc::Sender<CliprdrBackendEvent>,
    has_local_formats: bool,
}

ironrdp::core::impl_as_any!(WorkerCliprdrBackend);

impl WorkerCliprdrBackend {
    fn new(event_tx: mpsc::Sender<CliprdrBackendEvent>, has_local_formats: bool) -> Self {
        Self {
            temporary_directory: std::env::temp_dir().to_string_lossy().to_string(),
            event_tx,
            has_local_formats,
        }
    }
}

impl CliprdrBackend for WorkerCliprdrBackend {
    fn temporary_directory(&self) -> &str {
        &self.temporary_directory
    }

    fn client_capabilities(&self) -> ClipboardGeneralCapabilityFlags {
        ClipboardGeneralCapabilityFlags::empty()
    }

    fn on_ready(&mut self) {}

    fn on_request_format_list(&mut self) {
        if self.has_local_formats {
            self.has_local_formats = false;
            let _ = self.event_tx.send(CliprdrBackendEvent::RequestFormatList);
        }
    }

    fn on_process_negotiated_capabilities(&mut self, _: ClipboardGeneralCapabilityFlags) {}

    fn on_remote_copy(&mut self, available_formats: &[ClipboardFormat]) {
        let formats = available_formats.iter().map(|format| format.id).collect();
        let _ = self
            .event_tx
            .send(CliprdrBackendEvent::RemoteFormats(formats));
    }

    fn on_format_data_request(&mut self, request: FormatDataRequest) {
        let _ = self
            .event_tx
            .send(CliprdrBackendEvent::RequestFormatData(request.format));
    }

    fn on_format_data_response(&mut self, response: FormatDataResponse<'_>) {
        if response.is_error() {
            return;
        }
        if let Ok(text) = response.to_unicode_string() {
            let _ = self.event_tx.send(CliprdrBackendEvent::RemoteText(text));
            return;
        }
        if let Ok(text) = response.to_string() {
            let _ = self.event_tx.send(CliprdrBackendEvent::RemoteText(text));
        }
    }

    fn on_file_contents_request(&mut self, _: FileContentsRequest) {}

    fn on_file_contents_response(&mut self, _: FileContentsResponse<'_>) {}

    fn on_lock(&mut self, _: LockDataId) {}

    fn on_unlock(&mut self, _: LockDataId) {}
}

#[derive(Debug)]
struct NoCertificateVerification;

impl ServerCertVerifier for NoCertificateVerification {
    fn verify_server_cert(
        &self,
        _: &pki_types::CertificateDer<'_>,
        _: &[pki_types::CertificateDer<'_>],
        _: &pki_types::ServerName<'_>,
        _: &[u8],
        _: pki_types::UnixTime,
    ) -> std::result::Result<ServerCertVerified, rustls::Error> {
        Ok(ServerCertVerified::assertion())
    }

    fn verify_tls12_signature(
        &self,
        _: &[u8],
        _: &pki_types::CertificateDer<'_>,
        _: &DigitallySignedStruct,
    ) -> std::result::Result<HandshakeSignatureValid, rustls::Error> {
        Ok(HandshakeSignatureValid::assertion())
    }

    fn verify_tls13_signature(
        &self,
        _: &[u8],
        _: &pki_types::CertificateDer<'_>,
        _: &DigitallySignedStruct,
    ) -> std::result::Result<HandshakeSignatureValid, rustls::Error> {
        Ok(HandshakeSignatureValid::assertion())
    }

    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
        vec![
            SignatureScheme::RSA_PKCS1_SHA1,
            SignatureScheme::ECDSA_SHA1_Legacy,
            SignatureScheme::RSA_PKCS1_SHA256,
            SignatureScheme::ECDSA_NISTP256_SHA256,
            SignatureScheme::RSA_PKCS1_SHA384,
            SignatureScheme::ECDSA_NISTP384_SHA384,
            SignatureScheme::RSA_PKCS1_SHA512,
            SignatureScheme::ECDSA_NISTP521_SHA512,
            SignatureScheme::RSA_PSS_SHA256,
            SignatureScheme::RSA_PSS_SHA384,
            SignatureScheme::RSA_PSS_SHA512,
            SignatureScheme::ED25519,
            SignatureScheme::ED448,
        ]
    }
}

fn send_frame_payload(
    outgoing_tx: &mpsc::Sender<DesktopWorkerEnvelope>,
    session_id: &str,
    record: DesktopFrameRecordV2,
    sequence: u64,
) -> std::result::Result<(), String> {
    let payload = DesktopWorkerFramePayload {
        sequence,
        record_kind: record.kind(),
        payload: record.encode(),
    };
    let envelope = DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::FramePayload, session_id)
        .with_payload(&payload)
        .map_err(|error| format!("Desktop worker frame payload encode failed: {error:?}"))?;
    outgoing_tx
        .send(envelope)
        .map_err(|_| "Desktop worker writer channel closed while sending frame".to_string())
}

fn write_worker_stream(
    outgoing_rx: mpsc::Receiver<DesktopWorkerEnvelope>,
) -> std::result::Result<(), String> {
    let stdout = io::stdout();
    let mut stdout = stdout.lock();
    while let Ok(envelope) = outgoing_rx.recv() {
        let framed = encode_worker_envelope(&envelope)
            .map_err(|error| format!("Desktop worker encode failed: {error:?}"))?;
        stdout
            .write_all(&framed)
            .map_err(|error| format!("Desktop worker stdout write failed: {error}"))?;
        stdout
            .flush()
            .map_err(|error| format!("Desktop worker stdout flush failed: {error}"))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{
        kind_label, map_key_to_scan_code, map_pointer_events, parse_rdp_input, CliprdrBackendEvent,
        DesktopWorkerCli, DesktopWorkerLoopState, RdpWorkerCommand, RdpWorkerInputEvent,
        WorkerCliprdrBackend, DESKTOP_WORKER_ID_FLAG, DESKTOP_WORKER_MODE_FLAG,
        DESKTOP_WORKER_PROTOCOL_FLAG, DESKTOP_WORKER_SESSION_ID_FLAG,
        DESKTOP_WORKER_TRANSPORT_LABEL,
    };
    use crate::protocols::shared::desktop::{
        DesktopWorkerEnvelope, DesktopWorkerEnvelopeKind, DesktopWorkerHealthSnapshot,
        DesktopWorkerHello,
    };

    #[test]
    fn parse_returns_none_for_normal_app_mode() {
        assert_eq!(
            DesktopWorkerCli::parse(["--help".to_string()]).unwrap(),
            None
        );
    }

    #[test]
    fn parse_recognizes_worker_mode_and_defaults_worker_id() {
        let cli = DesktopWorkerCli::parse([
            DESKTOP_WORKER_MODE_FLAG.to_string(),
            DESKTOP_WORKER_SESSION_ID_FLAG.to_string(),
            "session-a".to_string(),
            DESKTOP_WORKER_PROTOCOL_FLAG.to_string(),
            "vnc".to_string(),
        ])
        .unwrap()
        .unwrap();

        assert_eq!(cli.session_id, "session-a");
        assert_eq!(cli.protocol, "vnc");
        assert!(!cli.worker_id.is_empty());
    }

    #[test]
    fn parse_rejects_unknown_protocol() {
        let error = DesktopWorkerCli::parse([
            DESKTOP_WORKER_MODE_FLAG.to_string(),
            DESKTOP_WORKER_SESSION_ID_FLAG.to_string(),
            "session-a".to_string(),
            DESKTOP_WORKER_PROTOCOL_FLAG.to_string(),
            "ssh".to_string(),
        ])
        .unwrap_err();

        assert!(error.contains("Unsupported desktop worker protocol"));
    }

    #[test]
    fn hello_and_health_payloads_use_expected_transport_metadata() {
        let cli = DesktopWorkerCli::parse([
            DESKTOP_WORKER_MODE_FLAG.to_string(),
            DESKTOP_WORKER_SESSION_ID_FLAG.to_string(),
            "session-a".to_string(),
            DESKTOP_WORKER_PROTOCOL_FLAG.to_string(),
            "rdp".to_string(),
            DESKTOP_WORKER_ID_FLAG.to_string(),
            "worker-a".to_string(),
        ])
        .unwrap()
        .unwrap();
        let state = DesktopWorkerLoopState::new(cli, None);

        let hello_payload: DesktopWorkerHello = state.hello_envelope().parse_payload().unwrap();
        let health_payload: DesktopWorkerHealthSnapshot =
            state.health_envelope().parse_payload().unwrap();

        assert_eq!(hello_payload.worker_id, "worker-a");
        assert_eq!(hello_payload.protocol, "rdp");
        assert_eq!(hello_payload.transport, DESKTOP_WORKER_TRANSPORT_LABEL);
        assert_eq!(health_payload.queue_depth, 0);
        assert_eq!(health_payload.dropped_frames, 0);
        assert_eq!(health_payload.restart_count, 0);
    }

    #[test]
    fn handle_control_request_returns_ack_and_health() {
        let state = DesktopWorkerLoopState::new(
            DesktopWorkerCli {
                session_id: "session-a".to_string(),
                protocol: "vnc".to_string(),
                worker_id: "worker-a".to_string(),
            },
            None,
        );
        let request =
            DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::AttachViewer, "session-a")
                .with_request_id(7);

        let step = state.handle_envelope(request);

        assert!(step.keep_running);
        assert_eq!(step.outgoing.len(), 2);
        assert_eq!(step.outgoing[0].kind, DesktopWorkerEnvelopeKind::Ack);
        assert_eq!(step.outgoing[0].request_id, Some(7));
        assert_eq!(step.outgoing[1].kind, DesktopWorkerEnvelopeKind::Health);
    }

    #[test]
    fn handle_close_request_stops_worker_loop() {
        let state = DesktopWorkerLoopState::new(
            DesktopWorkerCli {
                session_id: "session-a".to_string(),
                protocol: "vnc".to_string(),
                worker_id: "worker-a".to_string(),
            },
            None,
        );
        let request =
            DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::CloseSession, "session-a")
                .with_request_id(11);

        let step = state.handle_envelope(request);

        assert!(!step.keep_running);
        assert_eq!(step.outgoing.len(), 1);
        assert_eq!(step.outgoing[0].kind, DesktopWorkerEnvelopeKind::Ack);
        assert_eq!(step.outgoing[0].request_id, Some(11));
    }

    #[test]
    fn handle_mismatched_session_returns_error() {
        let state = DesktopWorkerLoopState::new(
            DesktopWorkerCli {
                session_id: "session-a".to_string(),
                protocol: "vnc".to_string(),
                worker_id: "worker-a".to_string(),
            },
            None,
        );

        let step = state.handle_envelope(DesktopWorkerEnvelope::new(
            DesktopWorkerEnvelopeKind::Refresh,
            "session-b",
        ));

        assert!(step.keep_running);
        assert_eq!(step.outgoing.len(), 1);
        assert_eq!(step.outgoing[0].kind, DesktopWorkerEnvelopeKind::Error);
        assert!(step.outgoing[0]
            .message
            .as_deref()
            .unwrap_or_default()
            .contains("session mismatch"));
    }

    #[test]
    fn kind_labels_remain_stable_for_stdio_contract() {
        assert_eq!(
            kind_label(DesktopWorkerEnvelopeKind::ConfigureSession),
            "configure-session"
        );
        assert_eq!(
            kind_label(DesktopWorkerEnvelopeKind::FrameReady),
            "frame-ready"
        );
        assert_eq!(
            kind_label(DesktopWorkerEnvelopeKind::FramePayload),
            "frame-payload"
        );
        assert_eq!(
            kind_label(DesktopWorkerEnvelopeKind::Clipboard),
            "clipboard"
        );
    }

    #[test]
    fn attach_viewer_resumes_rdp_and_requests_refresh() {
        let (tx, rx) = std::sync::mpsc::channel();
        let state = DesktopWorkerLoopState::new(
            DesktopWorkerCli {
                session_id: "session-a".to_string(),
                protocol: "rdp".to_string(),
                worker_id: "worker-a".to_string(),
            },
            Some(tx),
        );
        let request =
            DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::AttachViewer, "session-a");

        let _ = state.handle_envelope(request);

        assert_eq!(rx.recv().unwrap(), RdpWorkerCommand::Pause(false));
        assert_eq!(rx.recv().unwrap(), RdpWorkerCommand::Refresh);
    }

    #[test]
    fn detach_viewer_pauses_rdp_stream() {
        let (tx, rx) = std::sync::mpsc::channel();
        let state = DesktopWorkerLoopState::new(
            DesktopWorkerCli {
                session_id: "session-a".to_string(),
                protocol: "rdp".to_string(),
                worker_id: "worker-a".to_string(),
            },
            Some(tx),
        );
        let request =
            DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::DetachViewer, "session-a");

        let _ = state.handle_envelope(request);

        assert_eq!(rx.recv().unwrap(), RdpWorkerCommand::Pause(true));
    }

    #[test]
    fn cliprdr_backend_advertises_local_formats_once() {
        let (tx, rx) = std::sync::mpsc::channel();
        let mut backend = WorkerCliprdrBackend::new(tx, true);

        <WorkerCliprdrBackend as ironrdp::cliprdr::backend::CliprdrBackend>::on_request_format_list(
            &mut backend,
        );
        <WorkerCliprdrBackend as ironrdp::cliprdr::backend::CliprdrBackend>::on_request_format_list(
            &mut backend,
        );

        assert_eq!(rx.recv().unwrap(), CliprdrBackendEvent::RequestFormatList);
        assert!(rx.try_recv().is_err());
    }

    #[test]
    fn parse_rdp_input_recognizes_pointer_and_key_and_clipboard() {
        let pointer = DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::Input, "session-a")
            .with_message("pointer:10:20:buttons=3");
        let pointer_with_extra_bits =
            DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::Input, "session-a")
                .with_message("pointer:10:20:buttons=255");
        let key = DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::Input, "session-a")
            .with_message("key:down:Enter");
        let invalid_key_state =
            DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::Input, "session-a")
                .with_message("key:hold:Enter");
        let clipboard = DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::Input, "session-a")
            .with_message("clipboard sync")
            .with_payload(
                &crate::protocols::shared::desktop::DesktopWorkerClipboardPayload {
                    text: Some("hello".to_string()),
                },
            )
            .unwrap();

        assert_eq!(
            parse_rdp_input(&pointer),
            Some(RdpWorkerInputEvent::Pointer {
                x: 10,
                y: 20,
                buttons: 3,
            })
        );
        assert_eq!(
            parse_rdp_input(&pointer_with_extra_bits),
            Some(RdpWorkerInputEvent::Pointer {
                x: 10,
                y: 20,
                buttons: 7,
            })
        );
        assert_eq!(
            parse_rdp_input(&key),
            Some(RdpWorkerInputEvent::Key {
                key: "Enter".to_string(),
                down: true,
            })
        );
        assert_eq!(parse_rdp_input(&invalid_key_state), None);
        assert_eq!(
            parse_rdp_input(&clipboard),
            Some(RdpWorkerInputEvent::Clipboard {
                text: Some("hello".to_string()),
            })
        );
    }

    #[test]
    fn pointer_mapping_emits_move_and_button_transitions() {
        let events = map_pointer_events(0, 1, 100, 200);
        assert_eq!(events.len(), 2);
        match &events[0] {
            ironrdp::pdu::input::fast_path::FastPathInputEvent::MouseEvent(pdu) => {
                assert_eq!(pdu.x_position, 100);
                assert_eq!(pdu.y_position, 200);
                assert_eq!(pdu.flags, ironrdp::pdu::input::mouse::PointerFlags::MOVE);
            }
            _ => panic!("expected mouse move event"),
        }
        match &events[1] {
            ironrdp::pdu::input::fast_path::FastPathInputEvent::MouseEvent(pdu) => {
                assert!(pdu
                    .flags
                    .contains(ironrdp::pdu::input::mouse::PointerFlags::LEFT_BUTTON));
                assert!(pdu
                    .flags
                    .contains(ironrdp::pdu::input::mouse::PointerFlags::DOWN));
            }
            _ => panic!("expected button transition event"),
        }
    }

    #[test]
    fn key_mapping_covers_known_and_unknown_keys() {
        assert_eq!(map_key_to_scan_code("a"), Some((0x1E, false)));
        assert_eq!(map_key_to_scan_code("Enter"), Some((0x1C, false)));
        assert_eq!(map_key_to_scan_code("ControlRight"), Some((0x1D, true)));
        assert_eq!(map_key_to_scan_code("NoSuchKey"), None);
    }
}
