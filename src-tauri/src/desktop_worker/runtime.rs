use std::io;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    mpsc, Arc,
};
use std::thread;
use std::time::Duration;

use ironrdp::cliprdr::pdu::{ClipboardFormat, ClipboardFormatId, OwnedFormatDataResponse};
use ironrdp::pdu::input::fast_path::{FastPathInputEvent, KeyboardFlags};
use ironrdp::session::ActiveStageOutput;

use crate::protocols::shared::desktop::{
    DesktopFrameRecordV2, DesktopWorkerClipboardPayload, DesktopWorkerEnvelope,
    DesktopWorkerEnvelopeKind, DesktopWorkerSessionConfig,
};

use super::input::{map_key_to_scan_code, map_pointer_events};
use super::runtime_connection::{connect_rdp_session, send_frame_payload, RdpConnectedSession};
use super::{
    CliprdrBackendEvent, RdpRuntimeConfig, RdpWorkerCommand, RdpWorkerInputEvent,
};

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

pub(super) fn run_rdp_runtime_loop(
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
