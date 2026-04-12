use std::io;
use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use ironrdp::cliprdr::pdu::{ClipboardFormat, ClipboardFormatId, OwnedFormatDataResponse};
use ironrdp::session::ActiveStageOutput;

use crate::errors::Result;
use crate::infrastructure::desktop_realtime::DesktopRealtimeSessionHub;
use crate::protocols::shared::desktop::{
    DesktopConnectionRequest, DesktopFramePatchRef, DesktopFrameRecordRef, DesktopSessionHandle,
    DesktopSupervisor, DesktopSupervisorLease, DesktopViewerControlEventV2,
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
    let mut connected = connect_rdp_session(&runtime_handle, &config, local_clipboard.clone())?;
    runtime_handle.block_on(async {
        session
            .update_security(Some(connected.security.clone()))
            .await;
        let _ = viewers.send_control(
            &lease.session_id,
            DesktopViewerControlEventV2::trust(session.snapshot().await),
        );
    });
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
                    connected.framed.write_all(&frame).map_err(|error| {
                        format!("Failed to send initial cliprdr format list: {error}")
                    })?;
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
                        connected.framed.write_all(&frame).map_err(|error| {
                            format!("Failed to send cliprdr paste request: {error}")
                        })?;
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
                    connected.framed.write_all(&frame).map_err(|error| {
                        format!("Failed to send cliprdr data response: {error}")
                    })?;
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
                    let resized = request.width != next_request.width
                        || request.height != next_request.height;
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
                        connected.last_frame_rgba.clear();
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
                        push_local_clipboard(
                            connected,
                            local_clipboard.as_deref().unwrap_or_default(),
                        )?;
                    }
                    runtime_handle.block_on(supervisor.heartbeat(lease, session));
                }
                RdpLocalRuntimeCommand::Refresh => {
                    emit_frame_update(
                        runtime_handle,
                        session,
                        viewers,
                        &session_id,
                        connected,
                        true,
                    )?;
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
                            connected.framed.write_all(&frame).map_err(|error| {
                                format!("Failed to send response frame: {error}")
                            })?;
                        }
                        ActiveStageOutput::GraphicsUpdate(_) => {
                            emit_frame_update(
                                runtime_handle,
                                session,
                                viewers,
                                &session_id,
                                connected,
                                false,
                            )?;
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

fn emit_frame_update(
    runtime_handle: &tokio::runtime::Handle,
    session: &DesktopSessionHandle,
    viewers: &DesktopRealtimeSessionHub,
    session_id: &str,
    connected: &mut RdpConnectedSession,
    force_full_frame: bool,
) -> std::result::Result<(), String> {
    let width = connected.image.width().max(1);
    let height = connected.image.height().max(1);
    let size = (width, height);
    let rgba = connected.image.data();

    runtime_handle.block_on(async {
        if !viewers.is_attached(session_id) {
            connected.last_frame_rgba.clear();
            connected.last_surface = None;
            return Ok::<(), String>(());
        }

        if connected.last_surface != Some(size) {
            let reset = DesktopFrameRecordRef::SurfaceReset { width, height };
            viewers
                .send_frame_record_ref(session_id, &reset)
                .await
                .map_err(|error| error.to_string())?;
            connected.last_surface = Some(size);
        }

        let damage_region = if force_full_frame
            || connected.last_frame_rgba.len() != rgba.len()
            || connected.last_frame_rgba.is_empty()
        {
            None
        } else {
            compute_damage_region(rgba, &connected.last_frame_rgba, width, height)
        };

        let full_area = usize::from(width) * usize::from(height);
        let use_full_frame = force_full_frame
            || connected.last_frame_rgba.len() != rgba.len()
            || connected.last_frame_rgba.is_empty()
            || damage_region
                .map(|(_, _, patch_width, patch_height)| {
                    usize::from(patch_width) * usize::from(patch_height) * 10 >= full_area * 6
                })
                .unwrap_or(false);

        let (payload_bytes, encoding) = if use_full_frame {
            let frame = DesktopFrameRecordRef::FullFrame {
                width,
                height,
                rgba,
            };
            viewers
                .send_frame_record_ref(session_id, &frame)
                .await
                .map_err(|error| error.to_string())?;
            (rgba.len() as u64, "rdp-inprocess-full-frame".to_string())
        } else if let Some((x, y, patch_width, patch_height)) = damage_region {
            let patch_rgba = copy_patch_rgba(rgba, width, x, y, patch_width, patch_height);
            let patch = DesktopFramePatchRef {
                x,
                y,
                width: patch_width,
                height: patch_height,
                rgba: &patch_rgba,
            };
            let patches = [patch];
            let frame = DesktopFrameRecordRef::PatchBatch {
                surface_width: width,
                surface_height: height,
                patches: &patches,
            };
            viewers
                .send_frame_record_ref(session_id, &frame)
                .await
                .map_err(|error| error.to_string())?;
            (
                patch_rgba.len() as u64,
                "rdp-inprocess-patch-batch".to_string(),
            )
        } else {
            (0, "rdp-inprocess-noop".to_string())
        };

        connected.last_frame_rgba.clear();
        connected.last_frame_rgba.extend_from_slice(rgba);
        if payload_bytes > 0 {
            session
                .mark_frame(payload_bytes, 0.0, 0.0, Some(encoding))
                .await;
        }
        Ok::<(), String>(())
    })
}

fn compute_damage_region(
    current: &[u8],
    previous: &[u8],
    width: u16,
    height: u16,
) -> Option<(u16, u16, u16, u16)> {
    if current.len() != previous.len()
        || current.len() != usize::from(width) * usize::from(height) * 4
    {
        return None;
    }

    let mut min_x = usize::from(width);
    let mut min_y = usize::from(height);
    let mut max_x = 0usize;
    let mut max_y = 0usize;
    let mut changed = false;

    for y in 0..usize::from(height) {
        for x in 0..usize::from(width) {
            let offset = (y * usize::from(width) + x) * 4;
            if current[offset..offset + 4] != previous[offset..offset + 4] {
                changed = true;
                min_x = min_x.min(x);
                min_y = min_y.min(y);
                max_x = max_x.max(x);
                max_y = max_y.max(y);
            }
        }
    }

    if !changed {
        return None;
    }

    Some((
        min_x as u16,
        min_y as u16,
        max_x.saturating_sub(min_x).saturating_add(1) as u16,
        max_y.saturating_sub(min_y).saturating_add(1) as u16,
    ))
}

fn copy_patch_rgba(
    rgba: &[u8],
    surface_width: u16,
    x: u16,
    y: u16,
    patch_width: u16,
    patch_height: u16,
) -> Vec<u8> {
    let stride = usize::from(surface_width) * 4;
    let patch_stride = usize::from(patch_width) * 4;
    let mut patch = vec![0_u8; patch_stride * usize::from(patch_height)];

    for row in 0..usize::from(patch_height) {
        let src_y = usize::from(y) + row;
        let src_start = src_y * stride + usize::from(x) * 4;
        let src_end = src_start + patch_stride;
        let dst_start = row * patch_stride;
        let dst_end = dst_start + patch_stride;
        patch[dst_start..dst_end].copy_from_slice(&rgba[src_start..src_end]);
    }

    patch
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
        domain: request.rdp_domain.as_ref().and_then(|value| {
            let trimmed = value.trim();
            (!trimmed.is_empty()).then(|| trimmed.to_string())
        }),
        color_depth: match request.rdp_color_depth.as_str() {
            "16" => 16,
            "24" => 24,
            _ => 32,
        },
        audio_mode: request.rdp_audio_mode.clone(),
        proxy: request.proxy.clone(),
        strict_remote_identity: request.strict_remote_identity,
        tls_server_name: request.tls_server_name.clone(),
        tls_validation: request.tls_validation.clone(),
        connect_timeout_ms: request.connect_timeout_ms,
        width: request.width.max(1),
        height: request.height.max(1),
    })
}

#[cfg(test)]
mod tests {
    use super::runtime_config_from_request;
    use crate::protocols::shared::desktop::{
        DesktopBandwidthMode, DesktopConnectionRequest, DesktopPerformanceProfile,
        DesktopProxyOptions, DesktopProxyType,
    };

    #[test]
    fn runtime_config_includes_proxy_and_security_preferences() {
        let request = DesktopConnectionRequest {
            host: "rdp.example.test".to_string(),
            port: 3389,
            username: Some("Administrator".to_string()),
            password: Some("secret".to_string()),
            proxy: Some(DesktopProxyOptions {
                proxy_type: DesktopProxyType::Http,
                host: "proxy.example.test".to_string(),
                port: 8080,
                username: Some("user".to_string()),
                password: Some("pass".to_string()),
            }),
            strict_remote_identity: true,
            tls_server_name: Some("gateway.example.test".to_string()),
            tls_validation: "systemOrTrustStore".to_string(),
            width: 1600,
            height: 900,
            fullscreen: false,
            target_fps: 30,
            dynamic_resize: true,
            bandwidth_mode: DesktopBandwidthMode::Unlimited,
            bandwidth_limit_kib: 0,
            profile: DesktopPerformanceProfile::WanBalanced,
            clipboard: true,
            local_drive_mapping: false,
            printer_redirect: false,
            smart_acceleration: true,
            rdp_domain: Some("LAB".to_string()),
            rdp_color_depth: "32".to_string(),
            rdp_audio_mode: "redirect".to_string(),
            rdp_admin_mode: false,
            auto_reconnect: true,
            retry_max_attempts: 3,
            retry_backoff_base_ms: 500,
            retry_backoff_max_ms: 5000,
            retry_jitter_ratio: 0.15,
            connect_timeout_ms: 8000,
            health_check_ms: 5000,
            backup_targets: vec![],
            transport_priority: vec!["tcp".to_string()],
            quic_enabled: false,
            nat_mode: "off".to_string(),
            stun_servers: vec![],
            turn_servers: vec![],
            relay_endpoint: None,
            relay_token: None,
        };

        let config = runtime_config_from_request(&request).expect("runtime config");

        assert_eq!(config.host, "rdp.example.test");
        assert_eq!(config.port, 3389);
        assert!(config.strict_remote_identity);
        assert_eq!(config.domain.as_deref(), Some("LAB"));
        assert_eq!(config.color_depth, 32);
        assert_eq!(config.audio_mode, "redirect");
        assert_eq!(
            config.tls_server_name.as_deref(),
            Some("gateway.example.test")
        );
        assert_eq!(
            config.proxy.as_ref().map(|proxy| proxy.host.as_str()),
            Some("proxy.example.test")
        );
    }
}
