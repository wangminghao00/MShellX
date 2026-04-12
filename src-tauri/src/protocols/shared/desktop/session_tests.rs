use super::{
    DesktopCapabilities, DesktopConnectionState, DesktopPerformanceProfile, DesktopRendererInfo,
    DesktopSession, DesktopSessionHandle, DesktopSessionMetadata, DesktopSessionMetrics,
    DesktopTransportStats, DesktopWorkerState,
};
use crate::protocols::shared::desktop::{DesktopProtocol, DesktopRemoteResizeMode};
use crate::types::DesktopBandwidthMode;

fn sample_session() -> DesktopSessionHandle {
    DesktopSessionHandle::new(DesktopSession {
        metadata: DesktopSessionMetadata {
            session_id: "session-test".to_string(),
            protocol: DesktopProtocol::Vnc,
            host: "127.0.0.1".to_string(),
            port: 5900,
            route_label: None,
            width: 1280,
            height: 720,
            fullscreen: false,
            display_paused: false,
            target_fps: 60,
            bandwidth_mode: DesktopBandwidthMode::Unlimited,
            bandwidth_limit_kib: 0,
            username: Some("viewer".to_string()),
            security: None,
            vnc_params: None,
            resolved_vnc_params: None,
        },
        state: DesktopConnectionState::Connected,
        capabilities: DesktopCapabilities {
            clipboard: true,
            remote_resize: true,
            remote_resize_mode: DesktopRemoteResizeMode::Protocol,
            viewer_scale: true,
            pointer_input: true,
            keyboard_input: true,
            local_drive_mapping: false,
            smart_acceleration: false,
        },
        metrics: DesktopSessionMetrics {
            started_at: 0,
            connected_at: Some(0),
            frame_count: 0,
            render_bytes: 0,
            last_frame_bytes: 0,
            average_frame_bytes: 0,
            average_fps: 0.0,
            reconnect_count: 0,
            error_count: 0,
        },
        profile: DesktopPerformanceProfile::Lan1080p60,
        renderer: DesktopRendererInfo::default(),
        worker_state: DesktopWorkerState::Running,
        transport: DesktopTransportStats {
            viewer_attached: true,
            ..DesktopTransportStats::default()
        },
        negotiated_security: None,
        channel_states: vec![],
        surface_generation: 0,
        last_frame_seq: 0,
        last_frame_at: 0,
        last_error: None,
        last_runtime_error: None,
        last_failure_kind: None,
        action_required: None,
        clipboard_text: None,
        companion: crate::protocols::shared::desktop::DesktopCompanionState::default(),
        viewer_pressure_clear_streak: 0,
        last_frontend_dropped_frames: 0,
    })
}

#[tokio::test]
async fn detaching_viewer_clears_queue_metrics() {
    let session = sample_session();
    session.update_transport_backlog(7, 5).await;

    session.update_viewer_attached(false).await;

    let snapshot = session.snapshot().await;
    assert!(!snapshot.transport.viewer_attached);
    assert_eq!(snapshot.transport.queue_depth, 0);
    assert_eq!(snapshot.transport.backlog, 0);
}

#[tokio::test]
async fn viewer_stats_keep_dropped_frames_monotonic() {
    let session = sample_session();
    session.sync_viewer_transport_metrics(6, 6, 4).await;
    session.sync_viewer_transport_metrics(2, 2, 1).await;

    let snapshot = session.snapshot().await;
    assert_eq!(snapshot.transport.queue_depth, 2);
    assert_eq!(snapshot.transport.backlog, 2);
    assert_eq!(snapshot.transport.dropped_frames, 4);
}

#[tokio::test]
async fn frontend_viewer_stats_keep_dropped_frames_monotonic() {
    let session = sample_session();
    session.sync_frontend_viewer_metrics(6, 4, None).await;
    session.sync_frontend_viewer_metrics(2, 1, None).await;

    let snapshot = session.snapshot().await;
    assert_eq!(snapshot.transport.viewer_queue_depth, 2);
    assert_eq!(snapshot.transport.viewer_dropped_frames, 4);
}

#[tokio::test]
async fn worker_transport_metrics_keep_drop_and_restart_counts_monotonic() {
    let session = sample_session();
    session.sync_worker_transport_metrics(5, 4, 2).await;
    session.sync_worker_transport_metrics(1, 1, 1).await;

    let snapshot = session.snapshot().await;
    assert_eq!(snapshot.transport.queue_depth, 1);
    assert_eq!(snapshot.transport.backlog, 1);
    assert_eq!(snapshot.transport.dropped_frames, 4);
    assert_eq!(snapshot.transport.restart_count, 2);
}

#[tokio::test]
async fn viewer_backpressure_transitions_worker_state_between_running_and_degraded() {
    let session = sample_session();

    session.sync_viewer_transport_metrics(9, 9, 0).await;
    assert_eq!(
        session.snapshot().await.worker_state,
        DesktopWorkerState::Degraded
    );

    session.sync_viewer_transport_metrics(1, 1, 0).await;
    assert_eq!(
        session.snapshot().await.worker_state,
        DesktopWorkerState::Running
    );
}

#[tokio::test]
async fn frontend_viewer_backpressure_also_degrades_worker_state() {
    let session = sample_session();

    session.sync_frontend_viewer_metrics(9, 0, None).await;
    assert_eq!(
        session.snapshot().await.worker_state,
        DesktopWorkerState::Degraded
    );

    session.sync_frontend_viewer_metrics(1, 0, None).await;
    assert_eq!(
        session.snapshot().await.worker_state,
        DesktopWorkerState::Running
    );
}

#[tokio::test]
async fn viewer_pressure_state_enters_recovery_and_clears_after_stable_reports() {
    let session = sample_session();

    session
        .sync_frontend_viewer_metrics(2, 1, Some("webgl1".to_string()))
        .await;
    let recovering = session.snapshot().await;
    assert_eq!(
        recovering.transport.viewer_pressure_state,
        super::DesktopViewerPressureState::Recovering
    );
    assert_eq!(
        recovering.transport.viewer_renderer_backend.as_deref(),
        Some("webgl1")
    );

    session.sync_frontend_viewer_metrics(0, 1, None).await;
    session.sync_frontend_viewer_metrics(0, 1, None).await;
    session.sync_frontend_viewer_metrics(0, 1, None).await;

    assert_eq!(
        session.snapshot().await.transport.viewer_pressure_state,
        super::DesktopViewerPressureState::Healthy
    );
}

#[tokio::test]
async fn worker_identity_and_heartbeat_are_reflected_in_snapshot() {
    let session = sample_session();
    session
        .update_worker_identity("worker-1".to_string(), 3, "in-process".to_string())
        .await;
    session.touch_worker_heartbeat(1234).await;

    let snapshot = session.snapshot().await;
    assert_eq!(snapshot.transport.worker_id.as_deref(), Some("worker-1"));
    assert_eq!(snapshot.transport.worker_generation, 3);
    assert_eq!(
        snapshot.transport.worker_runtime.as_deref(),
        Some("in-process")
    );
    assert_eq!(snapshot.transport.worker_heartbeat_at, Some(1234));
}

#[tokio::test]
async fn clearing_worker_identity_preserves_generation_but_resets_live_worker_fields() {
    let session = sample_session();
    session
        .update_worker_identity("worker-1".to_string(), 3, "in-process".to_string())
        .await;
    session.touch_worker_heartbeat(1234).await;

    session.clear_worker_identity().await;

    let snapshot = session.snapshot().await;
    assert_eq!(snapshot.transport.worker_generation, 3);
    assert_eq!(snapshot.transport.worker_id, None);
    assert_eq!(snapshot.transport.worker_runtime, None);
    assert_eq!(snapshot.transport.worker_heartbeat_at, None);
}

#[tokio::test]
async fn ignored_and_deferred_control_counters_are_tracked() {
    let session = sample_session();
    session.mark_ignored_input().await;
    session.mark_ignored_input().await;
    session.mark_deferred_control().await;

    let snapshot = session.snapshot().await;
    assert_eq!(snapshot.transport.ignored_input_count, 2);
    assert_eq!(snapshot.transport.deferred_control_count, 1);
}

#[tokio::test]
async fn reconnecting_state_keeps_last_runtime_error_visible() {
    let session = sample_session();

    session
        .update_state(
            DesktopConnectionState::Error,
            Some("VNC runtime stream closed unexpectedly".to_string()),
        )
        .await;
    session
        .update_state(DesktopConnectionState::Reconnecting, None)
        .await;

    let snapshot = session.snapshot().await;
    assert_eq!(snapshot.state, DesktopConnectionState::Reconnecting);
    assert_eq!(
        snapshot.last_error.as_deref(),
        Some("VNC runtime stream closed unexpectedly")
    );
}

#[tokio::test]
async fn mark_connected_resets_connection_scoped_frame_metrics() {
    let session = sample_session();
    session
        .mark_frame(4096, 4.0, 2.0, Some("zrle".to_string()))
        .await;
    session
        .update_state(
            DesktopConnectionState::Error,
            Some("pre-frame runtime error".to_string()),
        )
        .await;
    session.mark_reconnect_attempt().await;

    session.mark_connected().await;

    let snapshot = session.snapshot().await;
    assert_eq!(snapshot.metrics.frame_count, 0);
    assert_eq!(snapshot.metrics.render_bytes, 0);
    assert_eq!(snapshot.metrics.average_frame_bytes, 0);
    assert_eq!(snapshot.metrics.average_fps, 0.0);
    assert_eq!(snapshot.transport.effective_fps, 0.0);
    assert_eq!(
        snapshot.last_error.as_deref(),
        Some("pre-frame runtime error")
    );
    assert_eq!(snapshot.transport.restart_count, 1);
    assert_eq!(snapshot.metrics.reconnect_count, 1);
}

#[tokio::test]
async fn first_real_frame_clears_last_runtime_error() {
    let session = sample_session();
    session
        .update_state(
            DesktopConnectionState::Error,
            Some("pre-frame runtime error".to_string()),
        )
        .await;
    session.mark_connected().await;

    session
        .mark_frame(1024, 1.0, 1.0, Some("raw".to_string()))
        .await;

    let snapshot = session.snapshot().await;
    assert_eq!(snapshot.last_error, None);
}
