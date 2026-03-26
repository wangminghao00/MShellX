use std::sync::Arc;

use dashmap::DashMap;

use crate::errors::Result;
use crate::infrastructure::desktop_realtime::DesktopRealtimeSessionHub;
use crate::protocols::shared::desktop::{
    DesktopConnectionRequest, DesktopConnectionState, DesktopFrameRecordV2,
    DesktopViewerControlEventV2, DesktopWorkerState,
};
use crate::services::rdp::probe::RdpProbeResult;

pub(crate) async fn emit_runtime_frame(
    viewers: &DesktopRealtimeSessionHub,
    session: &crate::protocols::shared::desktop::DesktopSessionHandle,
    request: &DesktopConnectionRequest,
    probes: &Arc<DashMap<String, RdpProbeResult>>,
    subtitle_override: Option<String>,
) -> Result<()> {
    let snapshot = session.snapshot().await;
    let probe: Option<RdpProbeResult> = probes
        .get(&snapshot.metadata.session_id)
        .map(|entry| entry.value().clone());
    let subtitle = subtitle_override.unwrap_or_else(|| {
        probe
            .as_ref()
            .map(|result| format!("Negotiated {}", result.security_protocol))
            .unwrap_or_else(|| "RDP negotiation pending".to_string())
    });
    let width = snapshot.metadata.width.max(1);
    let height = snapshot.metadata.height.max(1);

    if should_emit_placeholder_frame(snapshot.state, snapshot.worker_state) {
        if viewers.is_attached(&snapshot.metadata.session_id) {
            let reset = DesktopFrameRecordV2::SurfaceReset { width, height };
            viewers
                .send_frame_record(&snapshot.metadata.session_id, &reset)
                .await?;
            let frame = DesktopFrameRecordV2::FullFrame {
                width,
                height,
                rgba: build_placeholder_rgba(width, height, &subtitle, request, probe.as_ref()),
            };
            let payload_bytes = match &frame {
                DesktopFrameRecordV2::FullFrame { rgba, .. } => rgba.len() as u64,
                _ => 0,
            };
            viewers
                .send_frame_record(&snapshot.metadata.session_id, &frame)
                .await?;
            session
                .mark_frame(
                    payload_bytes,
                    0.0,
                    0.0,
                    Some("rdp-placeholder-fallback".to_string()),
                )
                .await;
        } else {
            session
                .mark_frame(0, 0.0, 0.0, Some("rdp-placeholder-fallback".to_string()))
                .await;
        }
    } else {
        session
            .mark_frame(0, 0.0, 0.0, Some("rdp-runtime-live".to_string()))
            .await;
    }

    let _ = viewers.send_control(
        &snapshot.metadata.session_id,
        DesktopViewerControlEventV2::metrics(session.snapshot().await),
    );
    Ok(())
}

pub(super) fn should_emit_placeholder_frame(
    state: DesktopConnectionState,
    worker_state: DesktopWorkerState,
) -> bool {
    !matches!(
        (state, worker_state),
        (DesktopConnectionState::Ready, DesktopWorkerState::Running)
    )
}

fn build_placeholder_rgba(
    width: u16,
    height: u16,
    subtitle: &str,
    request: &DesktopConnectionRequest,
    probe: Option<&RdpProbeResult>,
) -> Vec<u8> {
    let mut rgba = vec![0_u8; usize::from(width) * usize::from(height) * 4];
    let accent = subtitle
        .bytes()
        .fold(0_u8, |sum, next| sum.wrapping_add(next))
        .max(32);
    for y in 0..usize::from(height) {
        for x in 0..usize::from(width) {
            let index = (y * usize::from(width) + x) * 4;
            let band = ((x / 32) + (y / 32)) % 2 == 0;
            rgba[index] = if band { 12 } else { 20 };
            rgba[index + 1] = if band { 28 } else { 42 };
            rgba[index + 2] = if band {
                56_u8.saturating_add(accent / 4)
            } else {
                80_u8.saturating_add(accent / 6)
            };
            rgba[index + 3] = 255;
        }
    }

    let stripe_width = usize::from(width).saturating_div(8).max(1);
    let offset = probe
        .map(|value| usize::from(value.supports_tls) + usize::from(value.supports_nla))
        .unwrap_or_default();
    for x in 0..usize::from(width) {
        let stripe = ((x / stripe_width) + offset) % 3;
        if stripe == 0 {
            for y in 0..usize::from(height.min(48)) {
                let index = (y * usize::from(width) + x) * 4;
                rgba[index] = 32;
                rgba[index + 1] = 118;
                rgba[index + 2] = 172;
            }
        }
    }

    let footer_rows = usize::from(height).saturating_sub(36);
    for y in footer_rows..usize::from(height) {
        for x in 0..usize::from(width) {
            let index = (y * usize::from(width) + x) * 4;
            rgba[index] = rgba[index].saturating_add(usize::from(request.clipboard) as u8 * 18);
            rgba[index + 1] =
                rgba[index + 1].saturating_add(usize::from(request.local_drive_mapping) as u8 * 22);
            rgba[index + 2] =
                rgba[index + 2].saturating_add(usize::from(request.smart_acceleration) as u8 * 18);
        }
    }

    rgba
}

#[cfg(test)]
mod tests {
    use super::should_emit_placeholder_frame;
    use crate::protocols::shared::desktop::{DesktopConnectionState, DesktopWorkerState};

    #[test]
    fn placeholder_is_suppressed_for_healthy_live_runtime() {
        assert!(!should_emit_placeholder_frame(
            DesktopConnectionState::Ready,
            DesktopWorkerState::Running
        ));
    }

    #[test]
    fn placeholder_is_allowed_for_non_live_or_non_ready_states() {
        assert!(should_emit_placeholder_frame(
            DesktopConnectionState::Connecting,
            DesktopWorkerState::Starting
        ));
        assert!(should_emit_placeholder_frame(
            DesktopConnectionState::Ready,
            DesktopWorkerState::Degraded
        ));
        assert!(should_emit_placeholder_frame(
            DesktopConnectionState::Reconnecting,
            DesktopWorkerState::Restarting
        ));
    }
}
