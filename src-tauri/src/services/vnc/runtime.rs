mod helpers;
mod reconnect;

use std::sync::{Arc, RwLock as StdRwLock};
use std::time::Instant as StdInstant;

use dashmap::DashMap;
use tauri::AppHandle;
use tokio::sync::mpsc;
use tokio::time::{interval, Instant, MissedTickBehavior};

use crate::errors::AppError;
use crate::protocols::shared::desktop::{
    DesktopConnectionState, DesktopEventData, DesktopEventPublisher, DesktopProtocol,
    DesktopSessionHandle, DesktopSupervisor, DesktopSupervisorLease, DesktopViewerControlEventV2,
    DesktopWorkerChild, DesktopWorkerEnvelope, DesktopWorkerEnvelopeKind, DesktopWorkerHello,
    DesktopWorkerLaunchRequest, DesktopWorkerState,
};

pub(super) use self::helpers::security_from_observation;
use self::helpers::{handle_runtime_error, is_active_runtime};
#[cfg(test)]
pub(crate) use self::helpers::{is_session_stalled, stall_check_period, stalled_session_message};
use self::reconnect::schedule_auto_reconnect;
use super::bandwidth::BandwidthLimiter;
use super::config::VncSessionRequest;
use super::framebuffer::VncFramebuffer;
use super::protocol::{
    handle_framebuffer_update, handle_server_cut_text, send_framebuffer_update_request,
    send_set_encodings, write_client_cut_text, write_key_event, write_pointer_event, TightDecoder,
    VncSessionInit, ZlibDecoder, ZrleDecoder,
};
use super::render::{emit_frame_update, emit_placeholder_frame, frame_request_period};
use super::{VncClient, VncInputEvent, VncSessionState};
use crate::protocols::shared::desktop::{DesktopPerformanceProfile, VncPreferredEncoding};

const VIEWER_METRICS_PUSH_PERIOD: std::time::Duration = std::time::Duration::from_millis(400);

pub(super) async fn run_vnc_loop(
    client: VncClient,
    app: AppHandle,
    lease: DesktopSupervisorLease,
    session_id: String,
    session: DesktopSessionHandle,
    request: VncSessionRequest,
    init: VncSessionInit,
    mut input_rx: mpsc::UnboundedReceiver<VncInputEvent>,
    runtime: Arc<DashMap<String, VncSessionState>>,
    supervisor: DesktopSupervisor,
    cursor_metadata: Arc<
        StdRwLock<Option<crate::protocols::shared::desktop::DesktopCursorMetadata>>,
    >,
    cursor_shape_record: Arc<
        StdRwLock<Option<crate::protocols::shared::desktop::DesktopFrameRecordV2>>,
    >,
) {
    let publisher = DesktopEventPublisher::new(app.clone());
    let mut stream = init.stream;
    let pixel_format = init.pixel_format;
    let mut zlib_decoder = ZlibDecoder::new();
    let mut zrle_decoder = ZrleDecoder::new();
    let mut tight_decoder = TightDecoder::new();
    let mut framebuffer = VncFramebuffer::new(init.width, init.height);
    let mut frame_request_interval = interval(frame_request_period(request.policy.target_fps));
    frame_request_interval.set_missed_tick_behavior(MissedTickBehavior::Delay);
    let mut stall_check_interval =
        interval(helpers::stall_check_period(request.policy.stall_timeout));
    stall_check_interval.set_missed_tick_behavior(MissedTickBehavior::Delay);
    let mut last_server_activity = Instant::now();
    let mut has_raster_frame = false;
    let mut ended_with_error = false;
    let mut display_paused = session.snapshot().await.metadata.display_paused;
    let mut request_pending = true;
    let mut awaiting_frame_response = false;
    let mut pending_full_refresh = false;
    let mut bandwidth_limiter = BandwidthLimiter::new(
        request.policy.bandwidth_mode,
        request.policy.bandwidth_limit_kib,
    );
    let mut runtime_profile = request.connection.profile;
    let mut runtime_preferred_encoding = request.preferred_encoding;
    let mut runtime_compression_level = request.compression_level;
    let mut runtime_quality_level = request.quality_level;
    let mut decode_ms_avg = 0.0_f64;
    let mut upload_ms_avg = 0.0_f64;
    let mut last_adaptive_eval = Instant::now();
    let mut last_encoding_switch = Instant::now();
    let mut last_metrics_push = Instant::now()
        .checked_sub(VIEWER_METRICS_PUSH_PERIOD)
        .unwrap_or_else(Instant::now);

    loop {
        tokio::select! {
            _ = stall_check_interval.tick() => {
                if helpers::is_session_stalled(last_server_activity, Instant::now(), request.policy.stall_timeout) {
                    session.mark_stall().await;
                    handle_runtime_error(
                        &publisher,
                        &client.viewers,
                        &supervisor,
                        &lease,
                        &session,
                        &session_id,
                        &runtime,
                        &lease.worker_id,
                        helpers::stalled_session_message(request.policy.stall_timeout),
                    ).await;
                    ended_with_error = true;
                    break;
                }
            }
            _ = frame_request_interval.tick() => {
                if display_paused || !request_pending || awaiting_frame_response || !bandwidth_limiter.can_request_frame() {
                    continue;
                }
                let snapshot = session.snapshot().await;
                let incremental = !pending_full_refresh;
                if let Err(error) = send_framebuffer_update_request(
                    &mut stream,
                    incremental,
                    0,
                    0,
                    snapshot.metadata.width,
                    snapshot.metadata.height,
                ).await {
                    handle_runtime_error(
                        &publisher,
                        &client.viewers,
                        &supervisor,
                        &lease,
                        &session,
                        &session_id,
                        &runtime,
                        &lease.worker_id,
                        error.to_string(),
                    ).await;
                    ended_with_error = true;
                    break;
                }
                request_pending = false;
                awaiting_frame_response = true;
                pending_full_refresh = false;
            }
            maybe_input = input_rx.recv() => {
                let Some(input) = maybe_input else { break; };
                let result = match input {
                    VncInputEvent::Pointer { x, y, buttons } => {
                        let _ = emit_vnc_worker_command(
                            &client,
                            &session_id,
                            DesktopWorkerEnvelopeKind::Input,
                            format!("pointer:{x}:{y}:buttons={buttons}"),
                        );
                        write_pointer_event(&mut stream, x, y, buttons).await
                    }
                    VncInputEvent::Key { key, down } => {
                        let _ = emit_vnc_worker_command(
                            &client,
                            &session_id,
                            DesktopWorkerEnvelopeKind::Input,
                            format!("key:{}:{key}", if down { "down" } else { "up" }),
                        );
                        write_key_event(&mut stream, &key, down).await
                    }
                    VncInputEvent::Clipboard { text } => {
                        let _ = emit_vnc_worker_command(
                            &client,
                            &session_id,
                            DesktopWorkerEnvelopeKind::Input,
                            "clipboard sync".to_string(),
                        );
                        write_client_cut_text(&mut stream, text.as_deref().unwrap_or("")).await
                    }
                    VncInputEvent::Refresh { full } => {
                        let _ = emit_vnc_worker_command(
                            &client,
                            &session_id,
                            DesktopWorkerEnvelopeKind::Refresh,
                            if full {
                                "full refresh"
                            } else {
                                "incremental refresh"
                            },
                        );
                        if display_paused {
                            Ok(())
                        } else {
                            request_pending = true;
                            pending_full_refresh = pending_full_refresh || full;
                            frame_request_interval.reset_immediately();
                            Ok(())
                        }
                    }
                    VncInputEvent::Pause { paused } => {
                        let _ = emit_vnc_worker_command(
                            &client,
                            &session_id,
                            DesktopWorkerEnvelopeKind::Pause,
                            if paused { "paused" } else { "resumed" },
                        );
                        display_paused = paused;
                        session.update_display_paused(paused).await;
                        if paused {
                            Ok(())
                        } else {
                            request_pending = true;
                            pending_full_refresh = true;
                            frame_request_interval.reset_immediately();
                            Ok(())
                        }
                    }
                    VncInputEvent::SetTargetFps { fps } => {
                        let _ = emit_vnc_worker_command(
                            &client,
                            &session_id,
                            DesktopWorkerEnvelopeKind::ConfigureSession,
                            format!("target-fps={fps}"),
                        );
                        frame_request_interval = interval(frame_request_period(fps));
                        frame_request_interval.set_missed_tick_behavior(MissedTickBehavior::Delay);
                        request_pending = true;
                        frame_request_interval.reset_immediately();
                        Ok(())
                    }
                    VncInputEvent::ConfigureBandwidth { mode, kib_per_sec } => {
                        let _ = emit_vnc_worker_command(
                            &client,
                            &session_id,
                            DesktopWorkerEnvelopeKind::ConfigureSession,
                            format!("bandwidth-mode={mode:?};kib-per-sec={kib_per_sec}"),
                        );
                        bandwidth_limiter.configure(mode, kib_per_sec);
                        session.update_bandwidth_mode(mode).await;
                        session
                            .update_bandwidth_limit_kib(if matches!(mode, crate::protocols::shared::desktop::DesktopBandwidthMode::Manual) {
                                kib_per_sec
                            } else {
                                0
                            })
                            .await;
                        request_pending = true;
                        frame_request_interval.reset_immediately();
                        Ok(())
                    }
                    VncInputEvent::ApplyProfile {
                        profile,
                        preferred_encoding,
                        compression_level,
                        quality_level,
                    } => {
                        let _ = emit_vnc_worker_command(
                            &client,
                            &session_id,
                            DesktopWorkerEnvelopeKind::SetProfile,
                            format!(
                                "profile={};encoding={};compression={compression_level};quality={quality_level}",
                                profile.label(),
                                preferred_encoding.label(),
                            ),
                        );
                        runtime_profile = profile;
                        runtime_preferred_encoding = preferred_encoding;
                        runtime_compression_level = compression_level;
                        runtime_quality_level = quality_level;
                        let set_result = send_set_encodings(
                            &mut stream,
                            &request.requested_encodings_with(
                                runtime_preferred_encoding,
                                runtime_compression_level,
                                runtime_quality_level,
                            ),
                        )
                        .await;
                        if set_result.is_ok() {
                            last_encoding_switch = Instant::now();
                            request_pending = true;
                            pending_full_refresh = true;
                        }
                        set_result
                    }
                    VncInputEvent::Close => break,
                };

                if let Err(error) = result {
                    handle_runtime_error(
                        &publisher,
                        &client.viewers,
                        &supervisor,
                        &lease,
                        &session,
                        &session_id,
                        &runtime,
                        &lease.worker_id,
                        error.to_string(),
                    ).await;
                    ended_with_error = true;
                    break;
                }
            }
            result = tokio::io::AsyncReadExt::read_u8(&mut stream) => {
                let Ok(message_type) = result else { break; };
                last_server_activity = Instant::now();
                let _ = supervisor.heartbeat(&lease, &session).await;
                let read_result = match message_type {
                    0 => {
                        let decode_started = StdInstant::now();
                        match handle_framebuffer_update(
                            &mut stream,
                            pixel_format,
                            &mut zlib_decoder,
                            &mut zrle_decoder,
                            &mut tight_decoder,
                        ).await {
                            Ok(update) => {
                                awaiting_frame_response = false;
                                let previous_cursor_region = framebuffer.cursor_region(request.cursor_mode);
                                if let Err(error) = framebuffer.apply_update(&update, &pixel_format) {
                                    Err(error)
                                } else {
                                    if let Some((width, height)) = update.desktop_size {
                                        session.update_dimensions(width, height).await;
                                    }
                                    let current_cursor_region = framebuffer.cursor_region(request.cursor_mode);
                                    let emit_result = emit_frame_update(
                                        &client.viewers,
                                        &session,
                                        &framebuffer,
                                        &update,
                                        request.cursor_mode,
                                        previous_cursor_region,
                                        current_cursor_region,
                                        has_raster_frame,
                                        Some(runtime_preferred_encoding.label().to_string()),
                                        decode_started.elapsed().as_secs_f64() * 1000.0,
                                    )
                                    .await;
                                    match emit_result {
                                        Err(error) => Err(error),
                                        Ok(payload_bytes) => {
                                            match emit_local_cursor_update(
                                                &client,
                                                &session,
                                                &session_id,
                                                &framebuffer,
                                                &update,
                                                request.cursor_mode,
                                                &cursor_metadata,
                                                &cursor_shape_record,
                                            )
                                            .await
                                            {
                                                Err(error) => Err(error),
                                                Ok(cursor_payload_bytes) => {
                                                    if !display_paused {
                                                        has_raster_frame = true;
                                                        request_pending = true;
                                                        bandwidth_limiter.observe_frame(
                                                            payload_bytes + cursor_payload_bytes,
                                                        );
                                                    }
                                                    decode_ms_avg = ewma(decode_ms_avg, decode_started.elapsed().as_secs_f64() * 1000.0);
                                                    upload_ms_avg = ewma(upload_ms_avg, session.snapshot().await.transport.upload_ms_avg);
                                                    let mut adaptive_error = None;
                                                    if last_adaptive_eval.elapsed() >= std::time::Duration::from_millis(500)
                                                        && last_encoding_switch.elapsed() >= std::time::Duration::from_secs(2)
                                                    {
                                                        let next_encoding = select_adaptive_encoding(
                                                            runtime_profile,
                                                            runtime_preferred_encoding,
                                                            decode_ms_avg,
                                                            upload_ms_avg,
                                                            update.raw_bytes,
                                                        );
                                                        if next_encoding != runtime_preferred_encoding {
                                                            if let Err(error) = send_set_encodings(
                                                                &mut stream,
                                                                &request.requested_encodings_with(
                                                                    next_encoding,
                                                                    runtime_compression_level,
                                                                    runtime_quality_level,
                                                                ),
                                                            )
                                                            .await {
                                                                adaptive_error = Some(error);
                                                            } else {
                                                                runtime_preferred_encoding = next_encoding;
                                                                last_encoding_switch = Instant::now();
                                                                pending_full_refresh = true;
                                                            }
                                                        }
                                                        last_adaptive_eval = Instant::now();
                                                    }
                                                    if let Some(error) = adaptive_error {
                                                        Err(error)
                                                    } else {
                                                        if client.viewers.is_attached(&session_id)
                                                            && last_metrics_push.elapsed()
                                                                >= VIEWER_METRICS_PUSH_PERIOD
                                                        {
                                                            let _ = client
                                                                .push_viewer_metrics(&session_id)
                                                                .await;
                                                            last_metrics_push = Instant::now();
                                                        }
                                                        Ok(())
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                            Err(error) => Err(error),
                        }
                    }
                    2 => {
                        let _ = client
                            .push_viewer_bell(
                                &session_id,
                                Some("VNC server requested attention".to_string()),
                            )
                            .await;
                        publisher.emit(
                            &session_id,
                            DesktopProtocol::Vnc,
                            "bell",
                            None,
                            DesktopEventData {
                                message: Some("VNC server requested attention".to_string()),
                                ..DesktopEventData::default()
                            },
                        );
                        Ok(())
                    }
                    3 => {
                        match handle_server_cut_text(&mut stream).await {
                            Ok(text) => {
                                session.update_clipboard(Some(text.clone())).await;
                                let _ = client
                                    .push_viewer_clipboard(&session_id, Some(text.clone()))
                                    .await;
                                publisher.emit(
                                    &session_id,
                                    DesktopProtocol::Vnc,
                                    "clipboard",
                                    None,
                                    DesktopEventData {
                                        clipboard: Some(text),
                                        ..DesktopEventData::default()
                                    },
                                );
                                Ok(())
                            }
                            Err(error) => Err(error),
                        }
                    }
                    _ => Err(AppError::Other(format!("Unsupported VNC server message type: {message_type}"))),
                };

                if let Err(error) = read_result {
                    handle_runtime_error(
                        &publisher,
                        &client.viewers,
                        &supervisor,
                        &lease,
                        &session,
                        &session_id,
                        &runtime,
                        &lease.worker_id,
                        error.to_string(),
                    ).await;
                    ended_with_error = true;
                    break;
                }
            }
        }
    }

    let is_active = is_active_runtime(&runtime, &session_id, &lease.worker_id);
    if is_active {
        let _ = runtime.remove(&session_id);
        if supervisor.clear_current(&lease) {
            session.clear_worker_identity().await;
        }
    }
    if !ended_with_error && is_active {
        session
            .update_state(DesktopConnectionState::Disconnected, None)
            .await;
        let _ = client
            .push_viewer_status(&session_id, Some("VNC session closed".to_string()))
            .await;
        publisher.emit(
            &session_id,
            DesktopProtocol::Vnc,
            "status",
            Some(DesktopConnectionState::Disconnected),
            DesktopEventData {
                message: Some("VNC session closed".to_string()),
                ..DesktopEventData::default()
            },
        );
    }
    if !ended_with_error && is_active && session.snapshot().await.last_frame_seq == 0 {
        emit_placeholder_frame(
            &client.viewers,
            &session,
            &request,
            "VNC session closed before first frame",
            &[(
                "Host",
                format!("{}:{}", request.connection.host, request.connection.port),
            )],
        )
        .await;
    }
    if ended_with_error && is_active {
        schedule_auto_reconnect(client, app, session_id, session, request);
    }
}

pub(super) async fn spawn_vnc_worker_bridge(
    client: VncClient,
    supervisor: DesktopSupervisor,
    lease: DesktopSupervisorLease,
    session: DesktopSessionHandle,
    request: &VncSessionRequest,
) -> crate::errors::Result<mpsc::UnboundedSender<DesktopWorkerEnvelope>> {
    let launch = DesktopWorkerLaunchRequest::new(lease.session_id.clone(), "vnc")
        .with_worker_id(lease.worker_id.clone());
    let mut worker = DesktopWorkerChild::spawn_current_exe(launch)?;
    let (worker_tx, mut worker_rx) = mpsc::unbounded_channel::<DesktopWorkerEnvelope>();

    worker.send(
        &DesktopWorkerEnvelope::new(
            DesktopWorkerEnvelopeKind::ConfigureSession,
            lease.session_id.clone(),
        )
        .with_message(format!(
            "vnc runtime bootstrap for {}:{}",
            request.connection.host, request.connection.port
        )),
    )?;
    if session.snapshot().await.transport.viewer_attached {
        worker.send(&DesktopWorkerEnvelope::new(
            DesktopWorkerEnvelopeKind::AttachViewer,
            lease.session_id.clone(),
        ))?;
    }

    tokio::spawn(async move {
        let mut closing = false;
        let mut unexpected_exit_message = None;
        loop {
            tokio::select! {
                maybe_command = worker_rx.recv() => {
                    let Some(command) = maybe_command else { break; };
                    let is_close = matches!(command.kind, DesktopWorkerEnvelopeKind::CloseSession);
                    if let Err(error) = worker.send(&command) {
                        degrade_vnc_worker_bridge(
                            &client,
                            &supervisor,
                            &lease,
                            &session,
                            format!("VNC child worker command send failed: {error}"),
                        )
                        .await;
                        break;
                    }
                    if is_close {
                        closing = true;
                    }
                }
                maybe_envelope = worker.recv() => {
                    match maybe_envelope {
                        Some(Ok(envelope)) => {
                            handle_vnc_worker_envelope(
                                &client,
                                &supervisor,
                                &lease,
                                &session,
                                envelope,
                            )
                            .await;
                        }
                        Some(Err(error)) => {
                            degrade_vnc_worker_bridge(
                                &client,
                                &supervisor,
                                &lease,
                                &session,
                                error,
                            )
                            .await;
                            break;
                        }
                        None => {
                            unexpected_exit_message = Some(match worker.try_wait() {
                                Ok(Some(status)) => format!(
                                    "VNC child worker exited unexpectedly with status {status}"
                                ),
                                Ok(None) => "VNC child worker stdout closed unexpectedly".to_string(),
                                Err(error) => format!(
                                    "VNC child worker exit status check failed: {error}"
                                ),
                            });
                            break;
                        }
                    }
                }
            }

            if closing {
                match worker.try_wait() {
                    Ok(Some(_)) => break,
                    Ok(None) => {}
                    Err(error) => {
                        degrade_vnc_worker_bridge(
                            &client,
                            &supervisor,
                            &lease,
                            &session,
                            format!("VNC child worker wait failed: {error}"),
                        )
                        .await;
                        break;
                    }
                }
            }
        }

        if let Some(message) = unexpected_exit_message {
            degrade_vnc_worker_bridge(&client, &supervisor, &lease, &session, message).await;
        }

        if !closing {
            let _ = worker.close_session();
        }
        if matches!(worker.try_wait(), Ok(None)) {
            let _ = worker.kill();
        }
    });

    Ok(worker_tx)
}

fn emit_vnc_worker_command(
    client: &VncClient,
    session_id: &str,
    kind: DesktopWorkerEnvelopeKind,
    message: impl Into<String>,
) -> crate::errors::Result<()> {
    client.send_worker_envelope(
        session_id,
        DesktopWorkerEnvelope::new(kind, session_id).with_message(message),
    )
}

async fn handle_vnc_worker_envelope(
    client: &VncClient,
    supervisor: &DesktopSupervisor,
    lease: &DesktopSupervisorLease,
    session: &DesktopSessionHandle,
    envelope: DesktopWorkerEnvelope,
) {
    match envelope.kind {
        DesktopWorkerEnvelopeKind::Hello => {
            let Ok(hello) = envelope.parse_payload::<DesktopWorkerHello>() else {
                return;
            };
            if supervisor
                .observe_worker_hello(lease, session, &hello)
                .await
            {
                let _ = client
                    .push_viewer_worker_state(
                        &lease.session_id,
                        Some(format!("VNC child worker {} ready", hello.worker_id)),
                    )
                    .await;
            }
        }
        DesktopWorkerEnvelopeKind::Health => {
            let Ok(health) = envelope.parse_payload() else {
                return;
            };
            if supervisor
                .observe_worker_health(lease, session, &health)
                .await
                && client.viewers.is_attached(&lease.session_id)
            {
                let _ = client.push_viewer_metrics(&lease.session_id).await;
            }
        }
        DesktopWorkerEnvelopeKind::Error => {
            let message = envelope
                .message
                .unwrap_or_else(|| "VNC child worker reported an error".to_string());
            degrade_vnc_worker_bridge(client, supervisor, lease, session, message).await;
        }
        _ => {}
    }
}

async fn degrade_vnc_worker_bridge(
    client: &VncClient,
    supervisor: &DesktopSupervisor,
    lease: &DesktopSupervisorLease,
    session: &DesktopSessionHandle,
    message: String,
) {
    let _ = supervisor.mark_error(lease, Some(message.clone()));
    session
        .update_worker_state(DesktopWorkerState::Degraded)
        .await;
    let _ = client
        .push_viewer_worker_state(&lease.session_id, Some(message))
        .await;
}

async fn emit_local_cursor_update(
    client: &VncClient,
    session: &DesktopSessionHandle,
    session_id: &str,
    framebuffer: &VncFramebuffer,
    update: &super::framebuffer::FramebufferUpdate,
    cursor_mode: crate::protocols::shared::desktop::VncCursorMode,
    cursor_metadata: &Arc<
        StdRwLock<Option<crate::protocols::shared::desktop::DesktopCursorMetadata>>,
    >,
    cursor_shape_record: &Arc<
        StdRwLock<Option<crate::protocols::shared::desktop::DesktopFrameRecordV2>>,
    >,
) -> Result<u64, AppError> {
    if !matches!(
        cursor_mode,
        crate::protocols::shared::desktop::VncCursorMode::Local
    ) {
        return Ok(0);
    }
    if update.cursor_shape.is_none() && update.cursor_position.is_none() {
        return Ok(0);
    }

    let Some(metadata) = framebuffer.cursor_metadata() else {
        if let Ok(mut guard) = cursor_metadata.write() {
            *guard = None;
        }
        if let Ok(mut guard) = cursor_shape_record.write() {
            *guard = None;
        }
        return Ok(0);
    };

    if let Ok(mut guard) = cursor_metadata.write() {
        *guard = Some(metadata.clone());
    }

    if client.viewers.is_attached(session_id) {
        client.viewers.send_control(
            session_id,
            DesktopViewerControlEventV2::cursor(session.snapshot().await, metadata),
        )?;
    }

    if update.cursor_shape.is_none() {
        return Ok(0);
    }

    let Some(record) = framebuffer.cursor_record() else {
        return Ok(0);
    };
    let payload_bytes = record.encoded_len() as u64;

    if let Ok(mut guard) = cursor_shape_record.write() {
        *guard = Some(record.clone());
    }

    if client.viewers.is_attached(session_id) {
        client
            .viewers
            .send_frame_record(session_id, &record)
            .await?;
    }

    Ok(payload_bytes)
}

fn ewma(current: f64, next: f64) -> f64 {
    if next <= 0.0 {
        current
    } else if current <= 0.0 {
        next
    } else {
        current * 0.8 + next * 0.2
    }
}

fn select_adaptive_encoding(
    profile: DesktopPerformanceProfile,
    current: VncPreferredEncoding,
    decode_ms_avg: f64,
    upload_ms_avg: f64,
    decoded_bytes: usize,
) -> VncPreferredEncoding {
    match profile {
        DesktopPerformanceProfile::Lan1080p60 => {
            if upload_ms_avg > 18.0 || decoded_bytes > 6 * 1024 * 1024 {
                VncPreferredEncoding::Zrle
            } else if decode_ms_avg > 10.0 {
                VncPreferredEncoding::Hextile
            } else {
                VncPreferredEncoding::Raw
            }
        }
        DesktopPerformanceProfile::Qhd60 => {
            if upload_ms_avg > 20.0 {
                VncPreferredEncoding::Tight
            } else {
                VncPreferredEncoding::Zrle
            }
        }
        DesktopPerformanceProfile::WanBalanced => {
            if upload_ms_avg > 12.0 || decode_ms_avg > 10.0 {
                VncPreferredEncoding::Tight
            } else if matches!(current, VncPreferredEncoding::Tight) {
                VncPreferredEncoding::Zrle
            } else {
                current
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::select_adaptive_encoding;
    use crate::protocols::shared::desktop::{DesktopPerformanceProfile, VncPreferredEncoding};

    #[test]
    fn lan_profile_prefers_raw_when_decode_and_upload_costs_are_low() {
        assert_eq!(
            select_adaptive_encoding(
                DesktopPerformanceProfile::Lan1080p60,
                VncPreferredEncoding::Zrle,
                3.0,
                4.0,
                256 * 1024,
            ),
            VncPreferredEncoding::Raw
        );
    }

    #[test]
    fn lan_profile_falls_back_to_zrle_under_upload_pressure() {
        assert_eq!(
            select_adaptive_encoding(
                DesktopPerformanceProfile::Lan1080p60,
                VncPreferredEncoding::Raw,
                4.0,
                24.0,
                512 * 1024,
            ),
            VncPreferredEncoding::Zrle
        );
    }

    #[test]
    fn qhd_profile_uses_tight_when_upload_latency_rises() {
        assert_eq!(
            select_adaptive_encoding(
                DesktopPerformanceProfile::Qhd60,
                VncPreferredEncoding::Zrle,
                5.0,
                25.0,
                1024 * 1024,
            ),
            VncPreferredEncoding::Tight
        );
    }

    #[test]
    fn wan_profile_relaxes_from_tight_when_link_is_stable() {
        assert_eq!(
            select_adaptive_encoding(
                DesktopPerformanceProfile::WanBalanced,
                VncPreferredEncoding::Tight,
                4.0,
                5.0,
                128 * 1024,
            ),
            VncPreferredEncoding::Zrle
        );
    }
}
