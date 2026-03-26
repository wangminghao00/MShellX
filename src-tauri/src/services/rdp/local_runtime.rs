use std::io;
use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use ironrdp::cliprdr::pdu::{ClipboardFormat, ClipboardFormatId, OwnedFormatDataResponse};
use ironrdp::session::ActiveStageOutput;

use crate::errors::Result;
use crate::infrastructure::desktop_realtime::DesktopRealtimeSessionHub;
use crate::protocols::shared::desktop::{
    DesktopConnectionRequest, DesktopFrameRecordV2, DesktopSessionHandle, DesktopSupervisor,
    DesktopSupervisorLease, DesktopViewerControlEventV2,
};

use super::input_map::{map_key_to_scan_code, map_pointer_events};
use super::runtime_connection::{
    connect_rdp_session, CliprdrBackendEvent, RdpConnectedSession, RdpRuntimeConfig,
};

#[derive(Debug, Clone)]
pub enum RdpLocalRuntimeCommand {
    UpdateRequest(DesktopConnectionRequest),
    Pointer { x: u16, y: u16, buttons: u8 },
    Key { key: String, down: bool },
    Clipboard { text: Option<String> },
    Refresh,
    Pause(bool),
    Close,
}

#[derive(Debug, Clone)]
pub enum RdpLocalRuntimeEvent {
    Stopped {
        requested: bool,
        message: Option<String>,
    },
}

pub type RdpLocalRuntimeSender = mpsc::Sender<RdpLocalRuntimeCommand>;

pub fn spawn_rdp_local_runtime(
    runtime_handle: tokio::runtime::Handle,
    lease: DesktopSupervisorLease,
    session: DesktopSessionHandle,
    request: DesktopConnectionRequest,
    viewers: DesktopRealtimeSessionHub,
    supervisor: DesktopSupervisor,
    event_tx: tokio::sync::mpsc::UnboundedSender<RdpLocalRuntimeEvent>,
) -> Result<RdpLocalRuntimeSender> {
    let (command_tx, command_rx) = mpsc::channel::<RdpLocalRuntimeCommand>();

    thread::spawn(move || {
        let outcome = run_rdp_local_runtime_loop(
            runtime_handle,
            lease,
            session,
            request,
            viewers,
            supervisor,
            command_rx,
        );
        let event = match outcome {
            Ok(requested) => RdpLocalRuntimeEvent::Stopped {
                requested,
                message: None,
            },
            Err(message) => RdpLocalRuntimeEvent::Stopped {
                requested: false,
                message: Some(message),
            },
        };
        let _ = event_tx.send(event);
    });

    Ok(command_tx)
}

fn run_rdp_local_runtime_loop(
    runtime_handle: tokio::runtime::Handle,
    lease: DesktopSupervisorLease,
    session: DesktopSessionHandle,
    mut request: DesktopConnectionRequest,
    viewers: DesktopRealtimeSessionHub,
    supervisor: DesktopSupervisor,
    command_rx: mpsc::Receiver<RdpLocalRuntimeCommand>,
) -> std::result::Result<bool, String> {
    let mut local_clipboard = None;
    let config = runtime_config_from_request(&request)?;
    let mut connected = connect_rdp_session(&config, local_clipboard.clone())?;
    run_connected_session(
        &runtime_handle,
        &lease,
        &session,
        &mut request,
        &mut local_clipboard,
        &viewers,
        &supervisor,
        &command_rx,
        &mut connected,
    )
}

fn run_connected_session(
    runtime_handle: &tokio::runtime::Handle,
    lease: &DesktopSupervisorLease,
    session: &DesktopSessionHandle,
    request: &mut DesktopConnectionRequest,
    local_clipboard: &mut Option<String>,
    viewers: &DesktopRealtimeSessionHub,
    supervisor: &DesktopSupervisor,
    command_rx: &mpsc::Receiver<RdpLocalRuntimeCommand>,
    connected: &mut RdpConnectedSession,
) -> std::result::Result<bool, String> {
    let session_id = lease.session_id.clone();
    let mut paused = false;

    loop {
        while let Ok(event) = connected.cliprdr_events.try_recv() {
            match event {
                CliprdrBackendEvent::RequestFormatList => {
                    if !request.clipboard {
                        continue;
                    }
                    let Some(cliprdr) = connected
                        .active_stage
                        .get_svc_processor::<ironrdp::cliprdr::CliprdrClient>()
                    else {
                        continue;
                    };
                    let messages = cliprdr
                        .initiate_copy(&[ClipboardFormat::new(ClipboardFormatId::CF_UNICODETEXT)])
                        .map_err(|error| error.to_string())?;
                    let frame = connected
                        .active_stage
                        .process_svc_processor_messages(messages)
                        .map_err(|error| error.to_string())?;
                    connected
                        .framed
                        .write_all(&frame)
                        .map_err(|error| format!("Failed to send initial cliprdr format list: {error}"))?;
                }
                CliprdrBackendEvent::RemoteFormats(formats) => {
                    if !request.clipboard {
                        continue;
                    }
                    if formats
                        .iter()
                        .any(|format| *format == ClipboardFormatId::CF_UNICODETEXT)
                    {
                        let Some(cliprdr) = connected
                            .active_stage
                            .get_svc_processor::<ironrdp::cliprdr::CliprdrClient>()
                        else {
                            continue;
                        };
                        let messages = cliprdr
                            .initiate_paste(ClipboardFormatId::CF_UNICODETEXT)
                            .map_err(|error| error.to_string())?;
                        let frame = connected
                            .active_stage
                            .process_svc_processor_messages(messages)
                            .map_err(|error| error.to_string())?;
                        connected
                            .framed
                            .write_all(&frame)
                            .map_err(|error| format!("Failed to send cliprdr paste request: {error}"))?;
                    }
                }
                CliprdrBackendEvent::RequestFormatData(format) => {
                    let Some(cliprdr) = connected
                        .active_stage
                        .get_svc_processor::<ironrdp::cliprdr::CliprdrClient>()
                    else {
                        continue;
                    };
                    let response = if format == ClipboardFormatId::CF_UNICODETEXT {
                        OwnedFormatDataResponse::new_unicode_string(
                            local_clipboard.as_deref().unwrap_or_default(),
                        )
                    } else {
                        OwnedFormatDataResponse::new_error()
                    };
                    let messages = cliprdr
                        .submit_format_data(response)
                        .map_err(|error| error.to_string())?;
                    let frame = connected
                        .active_stage
                        .process_svc_processor_messages(messages)
                        .map_err(|error| error.to_string())?;
                    connected
                        .framed
                        .write_all(&frame)
                        .map_err(|error| format!("Failed to send cliprdr data response: {error}"))?;
                }
                CliprdrBackendEvent::RemoteText(text) => {
                    *local_clipboard = Some(text.clone());
                    runtime_handle.block_on(async {
                        session.update_clipboard(Some(text.clone())).await;
                        let _ = viewers.send_control(
                            &session_id,
                            DesktopViewerControlEventV2::clipboard(
                                session.snapshot().await,
                                Some(text),
                            ),
                        );
                    });
                }
            }
        }

        while let Ok(command) = command_rx.try_recv() {
            match command {
                RdpLocalRuntimeCommand::UpdateRequest(next_request) => {
                    let resized =
                        request.width != next_request.width || request.height != next_request.height;
                    *request = next_request;
                    if resized {
                        if let Some(frame) = connected
                            .active_stage
                            .encode_resize(
                                u32::from(request.width.max(1)),
                                u32::from(request.height.max(1)),
                                None,
                                None,
                            )
                            .transpose()
                            .map_err(|error| error.to_string())?
                        {
                            connected
                                .framed
                                .write_all(&frame)
                                .map_err(|error| format!("Failed to send resize frame: {error}"))?;
                        }
                        connected.last_surface = None;
                    }
                }
                RdpLocalRuntimeCommand::Pointer { x, y, buttons } => {
                    handle_pointer_input(connected, x, y, buttons)?;
                    runtime_handle.block_on(supervisor.heartbeat(lease, session));
                }
                RdpLocalRuntimeCommand::Key { key, down } => {
                    handle_key_input(connected, &key, down)?;
                    runtime_handle.block_on(supervisor.heartbeat(lease, session));
                }
                RdpLocalRuntimeCommand::Clipboard { text } => {
                    *local_clipboard = text.clone();
                    if request.clipboard {
                        push_local_clipboard(connected, local_clipboard.as_deref().unwrap_or_default())?;
                    }
                    runtime_handle.block_on(supervisor.heartbeat(lease, session));
                }
                RdpLocalRuntimeCommand::Refresh => {
                    emit_full_frame(runtime_handle, session, viewers, &session_id, connected)?;
                    runtime_handle.block_on(supervisor.heartbeat(lease, session));
                }
                RdpLocalRuntimeCommand::Pause(next_paused) => {
                    paused = next_paused;
                }
                RdpLocalRuntimeCommand::Close => {
                    if let Ok(outputs) = connected.active_stage.graceful_shutdown() {
                        for output in outputs {
                            if let ActiveStageOutput::ResponseFrame(frame) = output {
                                let _ = connected.framed.write_all(&frame);
                            }
                        }
                    }
                    return Ok(true);
                }
            }
        }

        if paused {
            thread::sleep(Duration::from_millis(25));
            continue;
        }

        match connected.framed.read_pdu() {
            Ok((action, payload)) => {
                let outputs = connected
                    .active_stage
                    .process(&mut connected.image, action, &payload)
                    .map_err(|error| error.to_string())?;
                for output in outputs {
                    match output {
                        ActiveStageOutput::ResponseFrame(frame) => {
                            connected
                                .framed
                                .write_all(&frame)
                                .map_err(|error| format!("Failed to send response frame: {error}"))?;
                        }
                        ActiveStageOutput::GraphicsUpdate(_) => {
                            emit_full_frame(runtime_handle, session, viewers, &session_id, connected)?;
                            runtime_handle.block_on(supervisor.heartbeat(lease, session));
                        }
                        ActiveStageOutput::Terminate(reason) => {
                            return Err(format!("RDP session terminated: {reason:?}"));
                        }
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
}

fn emit_full_frame(
    runtime_handle: &tokio::runtime::Handle,
    session: &DesktopSessionHandle,
    viewers: &DesktopRealtimeSessionHub,
    session_id: &str,
    connected: &mut RdpConnectedSession,
) -> std::result::Result<(), String> {
    let width = connected.image.width().max(1);
    let height = connected.image.height().max(1);
    let size = (width, height);
    let payload_bytes = connected.image.data().len() as u64;
    let rgba = connected.image.data().to_vec();

    runtime_handle.block_on(async {
        if viewers.is_attached(session_id) {
            if connected.last_surface != Some(size) {
                let reset = DesktopFrameRecordV2::SurfaceReset { width, height };
                viewers
                    .send_frame_record(session_id, &reset)
                    .await
                    .map_err(|error| error.to_string())?;
                connected.last_surface = Some(size);
            }

            let frame = DesktopFrameRecordV2::FullFrame {
                width,
                height,
                rgba,
            };
            viewers
                .send_frame_record(session_id, &frame)
                .await
                .map_err(|error| error.to_string())?;
            session
                .mark_frame(
                    payload_bytes,
                    0.0,
                    0.0,
                    Some("rdp-inprocess-full-frame".to_string()),
                )
                .await;
        }
        Ok::<(), String>(())
    })
}

fn handle_pointer_input(
    connected: &mut RdpConnectedSession,
    x: u16,
    y: u16,
    buttons: u8,
) -> std::result::Result<(), String> {
    let events = map_pointer_events(connected.last_buttons, buttons, x, y);
    connected.last_buttons = buttons;
    if events.is_empty() {
        return Ok(());
    }

    let outputs = connected
        .active_stage
        .process_fastpath_input(&mut connected.image, &events)
        .map_err(|error| error.to_string())?;
    for output in outputs {
        if let ActiveStageOutput::ResponseFrame(frame) = output {
            connected
                .framed
                .write_all(&frame)
                .map_err(|error| format!("Failed to send pointer event: {error}"))?;
        }
    }
    Ok(())
}

fn handle_key_input(
    connected: &mut RdpConnectedSession,
    key: &str,
    down: bool,
) -> std::result::Result<(), String> {
    let Some((scan_code, extended)) = map_key_to_scan_code(key) else {
        return Ok(());
    };

    let mut flags = ironrdp::pdu::input::fast_path::KeyboardFlags::empty();
    if !down {
        flags |= ironrdp::pdu::input::fast_path::KeyboardFlags::RELEASE;
    }
    if extended {
        flags |= ironrdp::pdu::input::fast_path::KeyboardFlags::EXTENDED;
    }

    let event = ironrdp::pdu::input::fast_path::FastPathInputEvent::KeyboardEvent(flags, scan_code);
    let outputs = connected
        .active_stage
        .process_fastpath_input(&mut connected.image, &[event])
        .map_err(|error| error.to_string())?;
    for output in outputs {
        if let ActiveStageOutput::ResponseFrame(frame) = output {
            connected
                .framed
                .write_all(&frame)
                .map_err(|error| format!("Failed to send keyboard event: {error}"))?;
        }
    }
    Ok(())
}

fn push_local_clipboard(
    connected: &mut RdpConnectedSession,
    text: &str,
) -> std::result::Result<(), String> {
    let response = OwnedFormatDataResponse::new_unicode_string(text);
    let messages = {
        let Some(cliprdr) = connected
            .active_stage
            .get_svc_processor::<ironrdp::cliprdr::CliprdrClient>()
        else {
            return Ok(());
        };
        cliprdr
            .submit_format_data(response)
            .map_err(|error| error.to_string())?
    };
    let frame = connected
        .active_stage
        .process_svc_processor_messages(messages)
        .map_err(|error| error.to_string())?;
    connected
        .framed
        .write_all(&frame)
        .map_err(|error| format!("Failed to send cliprdr data response: {error}"))?;

    let messages = {
        let Some(cliprdr) = connected
            .active_stage
            .get_svc_processor::<ironrdp::cliprdr::CliprdrClient>()
        else {
            return Ok(());
        };
        cliprdr
            .initiate_copy(&[ClipboardFormat::new(ClipboardFormatId::CF_UNICODETEXT)])
            .map_err(|error| error.to_string())?
    };
    let frame = connected
        .active_stage
        .process_svc_processor_messages(messages)
        .map_err(|error| error.to_string())?;
    connected
        .framed
        .write_all(&frame)
        .map_err(|error| format!("Failed to send cliprdr initiate-copy: {error}"))?;
    Ok(())
}

fn runtime_config_from_request(
    request: &DesktopConnectionRequest,
) -> std::result::Result<RdpRuntimeConfig, String> {
    let username = request
        .username
        .clone()
        .ok_or_else(|| "RDP username is missing".to_string())?;
    Ok(RdpRuntimeConfig {
        host: request.host.clone(),
        port: request.port,
        username,
        password: request.password.clone().unwrap_or_default(),
        width: request.width.max(1),
        height: request.height.max(1),
    })
}
