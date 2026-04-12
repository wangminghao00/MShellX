mod helpers;
mod reconnect;
#[path = "runtime_adaptive.rs"]
mod runtime_adaptive;
#[path = "runtime_worker.rs"]
mod runtime_worker;

use std::collections::VecDeque;
use std::sync::{Arc, RwLock as StdRwLock};
use std::time::Instant as StdInstant;

use dashmap::DashMap;
use tauri::AppHandle;
use tokio::sync::mpsc;
use tokio::time::{interval, Instant, MissedTickBehavior};

use crate::errors::AppError;
use crate::protocols::shared::desktop::{
    DesktopConnectionState, DesktopRemoteResizeMode, DesktopSessionHandle, DesktopSupervisor,
    DesktopSupervisorLease, VncPreferredEncoding, runtime_error_args,
};

pub(super) use self::helpers::security_from_observation;
use self::helpers::{handle_runtime_error, is_active_runtime};
#[cfg(test)]
pub(crate) use self::helpers::{
    is_session_stalled, stall_check_period, stalled_runtime_error,
};
pub(crate) use self::reconnect::schedule_auto_reconnect;
use self::runtime_adaptive::{ewma, select_adaptive_encoding};
use self::runtime_worker::{prepare_local_cursor_update, publish_local_cursor_update};
use super::bandwidth::BandwidthLimiter;
use super::config::VncSessionRequest;
use super::framebuffer::VncFramebuffer;
use super::protocol::{
    handle_framebuffer_update, handle_server_cut_text, handle_set_color_map_entries,
    send_framebuffer_update_request, send_set_desktop_size, send_set_encodings,
    write_client_cut_text, write_key_event, write_pointer_event, TightDecoder, VncSessionInit,
    ZlibDecoder, ZrleDecoder,
};
use super::render::{frame_request_period, prepare_frame_update, send_prepared_frame};
use super::{VncClient, VncInputEvent, VncInteractionState, VncSessionState};
const VIEWER_METRICS_PUSH_PERIOD: std::time::Duration = std::time::Duration::from_millis(400);
const REMOTE_RESIZE_PROBE_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(2);
const DEFERRED_RECOVERY_CHECK_PERIOD: std::time::Duration = std::time::Duration::from_millis(60);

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
    framebuffer: Arc<StdRwLock<VncFramebuffer>>,
    cursor_metadata: Arc<
        StdRwLock<Option<crate::protocols::shared::desktop::DesktopCursorMetadata>>,
    >,
    cursor_shape_record: Arc<
        StdRwLock<Option<crate::protocols::shared::desktop::DesktopFrameRecordV2>>,
    >,
    interaction: Arc<VncInteractionState>,
) {
    let mut stream = init.stream;
    let pixel_format = init.pixel_format;
    let mut zlib_decoder = ZlibDecoder::new();
    let mut zrle_decoder = ZrleDecoder::new();
    let mut tight_decoder = TightDecoder::new();
    let mut frame_request_interval = interval(frame_request_period(request.policy.target_fps));
    frame_request_interval.set_missed_tick_behavior(MissedTickBehavior::Delay);
    let mut deferred_recovery_interval = interval(DEFERRED_RECOVERY_CHECK_PERIOD);
    deferred_recovery_interval.set_missed_tick_behavior(MissedTickBehavior::Delay);
    let mut keepalive_probe_interval = interval(request.policy.keepalive_interval);
    keepalive_probe_interval.set_missed_tick_behavior(MissedTickBehavior::Delay);
    let mut stall_check_interval =
        interval(helpers::stall_check_period(request.policy.stall_timeout));
    stall_check_interval.set_missed_tick_behavior(MissedTickBehavior::Delay);
    let mut last_server_activity = Instant::now();
    let mut has_raster_frame = false;
    let mut ended_with_error = false;
    let mut display_paused = session.snapshot().await.metadata.display_paused;
    let mut last_client_clipboard_push_at: Option<Instant> = None;
    let mut request_pending = true;
    let mut awaiting_frame_response = false;
    let mut pending_full_refresh = false;
    let mut bandwidth_limiter = BandwidthLimiter::new(
        request.policy.bandwidth_mode,
        request.policy.bandwidth_limit_kib,
        request.policy.target_fps,
    );
    let mut runtime_profile = request.connection.profile;
    let mut runtime_preferred_encoding = request.preferred_encoding;
    let mut runtime_compression_level = request.compression_level;
    let mut runtime_quality_level = request.quality_level;
    let adaptive_encoding_enabled =
        matches!(request.preferred_encoding, VncPreferredEncoding::Auto);
    let mut frame_scratch = Vec::new();
    let mut decode_ms_avg = 0.0_f64;
    let mut upload_ms_avg = 0.0_f64;
    let mut last_adaptive_eval = Instant::now();
    let mut last_encoding_switch = Instant::now();
    let mut last_metrics_push = Instant::now()
        .checked_sub(VIEWER_METRICS_PUSH_PERIOD)
        .unwrap_or_else(Instant::now);
    let mut remote_resize_probe_deadline: Option<Instant> = None;
    let mut pending_inputs = VecDeque::new();

    if request.send_initial_clipboard && request.allow_client_clipboard {
        if let Some(text) = session.snapshot().await.clipboard_text {
            if !text.is_empty() {
                if write_client_cut_text(&mut stream, &text).await.is_ok() {
                    last_client_clipboard_push_at = Some(Instant::now());
                }
            }
        }
    }

    loop {
        tokio::select! {
            _ = deferred_recovery_interval.tick() => {
                let recovering = matches!(
                    session.snapshot().await.transport.viewer_pressure_state,
                    crate::protocols::shared::desktop::DesktopViewerPressureState::Recovering
                );
                if interaction.take_deferred_recovery_frame_if_ready()
                    && recovering
                    && client.viewers.is_attached(&session_id)
                {
                    let _ = client.push_viewer_recovery_frame(&session_id).await;
                }
            }
            _ = stall_check_interval.tick() => {
                if helpers::is_session_stalled(last_server_activity, Instant::now(), request.policy.stall_timeout) {
                    session.mark_stall().await;
                    handle_runtime_error(
                        &client.viewers,
                        &supervisor,
                        &lease,
                        &session,
                        &session_id,
                        &runtime,
                        &lease.worker_id,
                        helpers::stalled_runtime_error(&session_id, request.policy.stall_timeout),
                    ).await;
                    ended_with_error = true;
                    break;
                }
            }
            _ = keepalive_probe_interval.tick() => {
                if let Some(deadline) = remote_resize_probe_deadline {
                    if Instant::now() >= deadline
                        && matches!(
                            session.snapshot().await.capabilities.remote_resize_mode,
                            DesktopRemoteResizeMode::Probing
                        )
                    {
                        session
                            .update_remote_resize_mode(DesktopRemoteResizeMode::Fallback)
                            .await;
                        let _ = client
                            .push_viewer_status(
                                &session_id,
                                Some("desktop.status.vncResizeProbeFallback".to_string()),
                            )
                            .await;
                        remote_resize_probe_deadline = None;
                    }
                }
                if display_paused
                    || awaiting_frame_response
                    || last_server_activity.elapsed() < request.policy.keepalive_interval
                {
                    continue;
                }
                request_pending = true;
                frame_request_interval.reset_immediately();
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
                        &client.viewers,
                        &supervisor,
                        &lease,
                        &session,
                        &session_id,
                        &runtime,
                        &lease.worker_id,
                        helpers::classify_runtime_error(&session_id, &error.to_string()),
                    ).await;
                    ended_with_error = true;
                    break;
                }
                request_pending = false;
                awaiting_frame_response = true;
                pending_full_refresh = false;
            }
            maybe_input = async {
                if let Some(input) = pending_inputs.pop_front() {
                    Some(input)
                } else {
                    input_rx.recv().await
                }
            } => {
                let Some(input) = maybe_input else { break; };
                let result = match input {
                    VncInputEvent::Pointer { x, y, buttons } => {
                        let mut merged_pointer = (x, y, buttons);
                        let mut coalesced_moves = 0_u64;
                        while let Ok(next_input) = input_rx.try_recv() {
                            match next_input {
                                VncInputEvent::Pointer { x, y, buttons } => {
                                    merged_pointer = (x, y, buttons);
                                    coalesced_moves = coalesced_moves.saturating_add(1);
                                }
                                other => {
                                    pending_inputs.push_back(other);
                                    break;
                                }
                            }
                        }
                        interaction.record_coalesced_pointer_moves(coalesced_moves);
                        let (x, y, buttons) = merged_pointer;
                        let result = write_pointer_event(&mut stream, x, y, buttons).await;
                        if result.is_ok() && !display_paused {
                            request_pending = true;
                            frame_request_interval.reset_immediately();
                        }
                        result
                    }
                    VncInputEvent::Key { key, down } => {
                        write_key_event(&mut stream, &key, down).await
                    }
                    VncInputEvent::Clipboard { text } => {
                        if request.allow_client_clipboard {
                            let result =
                                write_client_cut_text(&mut stream, text.as_deref().unwrap_or("")).await;
                            if result.is_ok() {
                                last_client_clipboard_push_at = Some(Instant::now());
                            }
                            result
                        } else {
                            Ok(())
                        }
                    }
                    VncInputEvent::Refresh { full } => {
                        if display_paused {
                            Ok(())
                        } else {
                            request_pending = true;
                            pending_full_refresh = pending_full_refresh || full;
                            frame_request_interval.reset_immediately();
                            Ok(())
                        }
                    }
                    VncInputEvent::Resize { width, height } => {
                        if request.dynamic_resolution {
                            let mode = session.snapshot().await.capabilities.remote_resize_mode;
                            let result = match mode {
                                DesktopRemoteResizeMode::Protocol
                                | DesktopRemoteResizeMode::Probing => {
                                    let result =
                                        send_set_desktop_size(&mut stream, width, height).await;
                                    if result.is_ok() {
                                        if matches!(mode, DesktopRemoteResizeMode::Probing) {
                                            remote_resize_probe_deadline =
                                                Some(Instant::now() + REMOTE_RESIZE_PROBE_TIMEOUT);
                                        }
                                        request_pending = true;
                                        pending_full_refresh = true;
                                        frame_request_interval.reset_immediately();
                                    }
                                    result
                                }
                                DesktopRemoteResizeMode::Fallback | DesktopRemoteResizeMode::Disabled => {
                                    request_pending = true;
                                    pending_full_refresh = true;
                                    frame_request_interval.reset_immediately();
                                    Ok(())
                                }
                            }
                            ;
                            result
                        } else {
                            Ok(())
                        }
                    }
                    VncInputEvent::Pause { paused } => {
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
                        frame_request_interval = interval(frame_request_period(fps));
                        frame_request_interval.set_missed_tick_behavior(MissedTickBehavior::Delay);
                        bandwidth_limiter.set_target_fps(fps);
                        request_pending = true;
                        frame_request_interval.reset_immediately();
                        Ok(())
                    }
                    VncInputEvent::ConfigureBandwidth { mode, kib_per_sec } => {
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
                        &client.viewers,
                        &supervisor,
                        &lease,
                        &session,
                        &session_id,
                        &runtime,
                        &lease.worker_id,
                        helpers::classify_runtime_error(&session_id, &error.to_string()),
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
                                let interactive_drag_active = interaction.is_interactive_drag_active();
                                let force_full_frame = matches!(
                                    session.snapshot().await.transport.viewer_pressure_state,
                                    crate::protocols::shared::desktop::DesktopViewerPressureState::Recovering
                                ) && !interactive_drag_active;
                                let prepared = (|| -> std::result::Result<_, AppError> {
                                    let mut framebuffer_guard = framebuffer.write().map_err(|_| {
                                        AppError::Other(
                                            "VNC framebuffer lock poisoned".to_string(),
                                        )
                                    })?;
                                    let previous_cursor_region =
                                        framebuffer_guard.cursor_region(request.cursor_mode);
                                    framebuffer_guard.apply_update(&update, &pixel_format)?;
                                    let current_cursor_region =
                                        framebuffer_guard.cursor_region(request.cursor_mode);
                                    let prepared_frame = prepare_frame_update(
                                        &framebuffer_guard,
                                        &update,
                                        request.cursor_mode,
                                        previous_cursor_region,
                                        current_cursor_region,
                                        has_raster_frame,
                                        force_full_frame,
                                        interactive_drag_active,
                                    )?;
                                    let prepared_cursor = prepare_local_cursor_update(
                                        &framebuffer_guard,
                                        &update,
                                        request.cursor_mode,
                                    );
                                    Ok((prepared_frame, prepared_cursor))
                                })();
                                match prepared {
                                    Ok((prepared_frame, prepared_cursor)) => {
                                        if interactive_drag_active
                                            && matches!(
                                                prepared_frame.frame,
                                                super::render::PreparedVncFrameKind::FullFrame { .. }
                                            )
                                        {
                                            interaction.note_full_frame_during_drag();
                                        }
                                        if update.extended_desktop_size
                                            && request.dynamic_resolution
                                            && !matches!(
                                                session.snapshot().await.capabilities.remote_resize_mode,
                                                DesktopRemoteResizeMode::Protocol
                                            )
                                        {
                                            session
                                                .update_remote_resize_mode(DesktopRemoteResizeMode::Protocol)
                                                .await;
                                            remote_resize_probe_deadline = None;
                                            let _ = client
                                                .push_viewer_status(
                                                    &session_id,
                                                    Some("desktop.status.vncResizeProtocolConfirmed".to_string()),
                                                )
                                                .await;
                                        }
                                        if let Some((width, height)) = update.desktop_size {
                                            let previous = session.snapshot().await.metadata;
                                            session.update_dimensions(width, height).await;
                                            if has_raster_frame
                                                && (previous.width != width || previous.height != height)
                                            {
                                                let _ = client
                                                    .push_viewer_status_with_args(
                                                        &session_id,
                                                        Some("desktop.status.vncSurfaceResized".to_string()),
                                                        Some(runtime_error_args(&[
                                                            ("width", width.to_string()),
                                                            ("height", height.to_string()),
                                                        ])),
                                                    )
                                                    .await;
                                            }
                                        }
                                        let payload_bytes_result = if display_paused {
                                            session
                                                .mark_frame(
                                                    0,
                                                    decode_started.elapsed().as_secs_f64() * 1000.0,
                                                    0.0,
                                                    Some(runtime_preferred_encoding.label().to_string()),
                                                )
                                                .await;
                                            Ok(0)
                                        } else if client.viewers.is_attached(&session_id) {
                                            let upload_started = StdInstant::now();
                                            let send_result = match &prepared_frame.frame {
                                                super::render::PreparedVncFrameKind::FullFrame { .. } => {
                                                    let scratch_result = (|| -> std::result::Result<(), AppError> {
                                                        let framebuffer_guard = framebuffer.read().map_err(|_| {
                                                            AppError::Other(
                                                                "VNC framebuffer lock poisoned".to_string(),
                                                            )
                                                        })?;
                                                        framebuffer_guard.write_composited_rgba_into(
                                                            request.cursor_mode,
                                                            &mut frame_scratch,
                                                        );
                                                        Ok(())
                                                    })();
                                                    match scratch_result {
                                                        Ok(()) => {
                                                            send_prepared_frame(
                                                                &client.viewers,
                                                                &session_id,
                                                                &prepared_frame,
                                                                Some(frame_scratch.as_slice()),
                                                            )
                                                            .await
                                                        }
                                                        Err(error) => Err(error),
                                                    }
                                                }
                                                super::render::PreparedVncFrameKind::PatchBatch(_) => {
                                                    send_prepared_frame(
                                                        &client.viewers,
                                                        &session_id,
                                                        &prepared_frame,
                                                        None,
                                                    )
                                                    .await
                                                }
                                            };
                                            match send_result {
                                                Ok(()) => {
                                                    let upload_ms =
                                                        upload_started.elapsed().as_secs_f64() * 1000.0;
                                                    session
                                                        .mark_frame(
                                                            prepared_frame.payload_bytes,
                                                            decode_started.elapsed().as_secs_f64() * 1000.0,
                                                            upload_ms,
                                                            Some(runtime_preferred_encoding.label().to_string()),
                                                        )
                                                        .await;
                                                    Ok(prepared_frame.payload_bytes)
                                                }
                                                Err(error) => Err(error),
                                            }
                                        } else {
                                            session
                                                .mark_frame(
                                                    0,
                                                    decode_started.elapsed().as_secs_f64() * 1000.0,
                                                    0.0,
                                                    Some(runtime_preferred_encoding.label().to_string()),
                                                )
                                                .await;
                                            Ok(0)
                                        };
                                        match payload_bytes_result {
                                            Ok(payload_bytes) => {
                                                match publish_local_cursor_update(
                                                    &client,
                                                    &session,
                                                    &session_id,
                                                    prepared_cursor,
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
                                                        decode_ms_avg = ewma(
                                                            decode_ms_avg,
                                                            decode_started.elapsed().as_secs_f64() * 1000.0,
                                                        );
                                                        upload_ms_avg = ewma(
                                                            upload_ms_avg,
                                                            session.snapshot().await.transport.upload_ms_avg,
                                                        );
                                                        let mut adaptive_error = None;
                                                        if adaptive_encoding_enabled
                                                            && last_adaptive_eval.elapsed()
                                                                >= std::time::Duration::from_millis(500)
                                                            && last_encoding_switch.elapsed()
                                                                >= std::time::Duration::from_secs(2)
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
                                                                .await
                                                                {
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
                                            Err(error) => Err(error),
                                        }
                                    }
                                    Err(error) => Err(error),
                                }
                            }
                            Err(error) => Err(error),
                        }
                    }
                    1 => {
                        handle_set_color_map_entries(&mut stream).await
                    }
                    2 => {
                        if request.accept_bell {
                            let _ = client
                                .push_viewer_bell(
                                    &session_id,
                                    Some("desktop.status.vncBellRequested".to_string()),
                                )
                                .await;
                        }
                        Ok(())
                    }
                    3 => {
                        match handle_server_cut_text(&mut stream).await {
                            Ok(text) => {
                                if !request.allow_server_clipboard {
                                    Ok(())
                                } else if request.server_clipboard_grace_time_ms > 0
                                    && last_client_clipboard_push_at
                                        .map(|instant| {
                                            instant.elapsed()
                                                < std::time::Duration::from_millis(
                                                    request.server_clipboard_grace_time_ms,
                                                )
                                        })
                                        .unwrap_or(false)
                                {
                                    Ok(())
                                } else {
                                    session.update_clipboard(Some(text.clone())).await;
                                    let _ = client
                                        .push_viewer_clipboard(&session_id, Some(text.clone()))
                                        .await;
                                    Ok(())
                                }
                            }
                            Err(error) => Err(error),
                        }
                    }
                    _ => Err(AppError::Other(format!("Unsupported VNC server message type: {message_type}"))),
                };

                if let Err(error) = read_result {
                    handle_runtime_error(
                        &client.viewers,
                        &supervisor,
                        &lease,
                        &session,
                        &session_id,
                        &runtime,
                        &lease.worker_id,
                        helpers::classify_runtime_error(&session_id, &error.to_string()),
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
            .push_viewer_status(&session_id, Some("desktop.status.vncSessionClosed".to_string()))
            .await;
    }
    if ended_with_error && is_active {
        if request.auto_reconnect {
            schedule_auto_reconnect(client, app, session_id, session, request);
        }
    }
}
