use crate::errors::Result;
use crate::infrastructure::desktop_realtime::DesktopRealtimeSessionHub;
use crate::protocols::shared::desktop::{
    DesktopFramePatchRecordV2, DesktopFrameRecordRef, DesktopFrameRecordV2, DesktopSessionHandle,
    VncCursorMode,
};

use super::config::VncSessionRequest;
use super::framebuffer::{union_region, FramebufferRegion, FramebufferUpdate, VncFramebuffer};

#[derive(Debug, Clone)]
pub(super) struct PreparedVncFrame {
    pub reset_dimensions: Option<(u16, u16)>,
    pub frame: PreparedVncFrameKind,
    pub payload_bytes: u64,
}

#[derive(Debug, Clone)]
pub(super) enum PreparedVncFrameKind {
    FullFrame { width: u16, height: u16 },
    PatchBatch(DesktopFrameRecordV2),
}

pub(super) fn prepare_frame_update(
    framebuffer: &VncFramebuffer,
    update: &FramebufferUpdate,
    cursor_mode: VncCursorMode,
    previous_cursor_region: Option<FramebufferRegion>,
    current_cursor_region: Option<FramebufferRegion>,
    has_raster_frame: bool,
    force_full_frame: bool,
    interactive_drag_active: bool,
) -> Result<PreparedVncFrame> {
    let damage_region = compose_damage_region(
        framebuffer,
        update,
        previous_cursor_region,
        current_cursor_region,
        cursor_mode,
    );
    let use_full_frame = force_full_frame
        || !has_raster_frame
        || update.desktop_size.is_some()
        || damage_region.is_none()
        || damage_region
            .map(|region| should_emit_full_frame(region, framebuffer, interactive_drag_active))
            .unwrap_or(true);

    let (record, payload_bytes) = if use_full_frame {
        let payload_bytes = u64::from(framebuffer.width()) * u64::from(framebuffer.height()) * 4;
        (
            PreparedVncFrameKind::FullFrame {
                width: framebuffer.width(),
                height: framebuffer.height(),
            },
            payload_bytes,
        )
    } else {
        let patch_region = damage_region.expect("checked above");
        let patch = DesktopFramePatchRecordV2 {
            x: patch_region.x,
            y: patch_region.y,
            width: patch_region.width,
            height: patch_region.height,
            rgba: framebuffer.region_rgba(patch_region, cursor_mode)?,
        };
        let payload_bytes = patch.rgba.len() as u64;
        (
            PreparedVncFrameKind::PatchBatch(DesktopFrameRecordV2::PatchBatch {
                surface_width: framebuffer.width(),
                surface_height: framebuffer.height(),
                patches: vec![patch],
            }),
            payload_bytes,
        )
    };

    Ok(PreparedVncFrame {
        reset_dimensions: if update.desktop_size.is_some() || !has_raster_frame {
            Some((framebuffer.width(), framebuffer.height()))
        } else {
            None
        },
        frame: record,
        payload_bytes,
    })
}

pub(super) fn prepare_recovery_frame(
    framebuffer: &VncFramebuffer,
) -> PreparedVncFrame {
    PreparedVncFrame {
        reset_dimensions: None,
        payload_bytes: u64::from(framebuffer.width()) * u64::from(framebuffer.height()) * 4,
        frame: PreparedVncFrameKind::FullFrame {
            width: framebuffer.width(),
            height: framebuffer.height(),
        },
    }
}

pub(super) async fn send_prepared_frame(
    viewers: &DesktopRealtimeSessionHub,
    session_id: &str,
    prepared: &PreparedVncFrame,
    full_frame_rgba: Option<&[u8]>,
) -> Result<()> {
    if let Some((width, height)) = prepared.reset_dimensions {
        let reset = DesktopFrameRecordRef::SurfaceReset { width, height };
        viewers.send_frame_record_ref(session_id, &reset).await?;
    }
    match &prepared.frame {
        PreparedVncFrameKind::FullFrame { width, height } => {
            let rgba = full_frame_rgba.expect("full-frame payload should be prepared");
            let frame = DesktopFrameRecordRef::FullFrame {
                width: *width,
                height: *height,
                rgba,
            };
            viewers.send_frame_record_ref(session_id, &frame).await
        }
        PreparedVncFrameKind::PatchBatch(record) => {
            viewers.send_frame_record(session_id, record).await
        }
    }
}

pub(super) async fn emit_placeholder_frame(
    viewers: &DesktopRealtimeSessionHub,
    session: &DesktopSessionHandle,
    request: &VncSessionRequest,
    _subtitle: &str,
    _details: &[(&str, String)],
) {
    let snapshot = session.snapshot().await;
    let width = snapshot.metadata.width.max(request.connection.width).max(1);
    let height = snapshot
        .metadata
        .height
        .max(request.connection.height)
        .max(1);
    let rgba = build_placeholder_rgba(width, height);
    if viewers.is_attached(&snapshot.metadata.session_id) {
        let reset = DesktopFrameRecordV2::SurfaceReset { width, height };
        let frame = DesktopFrameRecordV2::FullFrame {
            width,
            height,
            rgba,
        };
        let _ = viewers
            .send_frame_record(&snapshot.metadata.session_id, &reset)
            .await;
        let _ = viewers
            .send_frame_record(&snapshot.metadata.session_id, &frame)
            .await;
    }
    session
        .mark_frame(0, 0.0, 0.0, None)
        .await;
}

pub(super) fn frame_request_period(target_fps: u16) -> std::time::Duration {
    let fps = target_fps.clamp(1, 60);
    std::time::Duration::from_millis((1000 / u64::from(fps)).max(1))
}

fn compose_damage_region(
    framebuffer: &VncFramebuffer,
    update: &FramebufferUpdate,
    previous_cursor_region: Option<FramebufferRegion>,
    current_cursor_region: Option<FramebufferRegion>,
    cursor_mode: VncCursorMode,
) -> Option<FramebufferRegion> {
    let mut damage_region = framebuffer.update_damage_region(update);
    if matches!(cursor_mode, VncCursorMode::Remote | VncCursorMode::Dot)
        && (update.cursor_position.is_some() || update.cursor_shape.is_some())
    {
        if let Some(previous) = previous_cursor_region {
            damage_region = union_region(damage_region, previous);
        }
        if let Some(current) = current_cursor_region {
            damage_region = union_region(damage_region, current);
        }
    }
    damage_region
}

fn should_emit_full_frame(
    region: FramebufferRegion,
    framebuffer: &VncFramebuffer,
    interactive_drag_active: bool,
) -> bool {
    let full_area = framebuffer.full_region().area().max(1);
    let threshold = if interactive_drag_active { 9 } else { 6 };
    region.area() * 10 >= full_area * threshold
}

fn build_placeholder_rgba(width: u16, height: u16) -> Vec<u8> {
    let mut rgba = vec![0_u8; usize::from(width) * usize::from(height) * 4];
    for y in 0..usize::from(height) {
        for x in 0..usize::from(width) {
            let index = (y * usize::from(width) + x) * 4;
            let stripe = ((x / 24) + (y / 24)) % 2 == 0;
            rgba[index] = if stripe { 28 } else { 18 };
            rgba[index + 1] = if stripe { 48 } else { 30 };
            rgba[index + 2] = if stripe { 74 } else { 52 };
            rgba[index + 3] = 255;
        }
    }
    rgba
}

#[cfg(test)]
mod tests {
    use super::prepare_frame_update;
    use crate::protocols::shared::desktop::VncCursorMode;
    use crate::services::vnc::framebuffer::{FramebufferUpdate, RawRectangle, VncFramebuffer};

    fn patch_update() -> FramebufferUpdate {
        FramebufferUpdate {
            raw_rectangles: vec![RawRectangle {
                x: 0,
                y: 0,
                width: 1,
                height: 1,
                decoded_rgba: true,
                pixels: vec![0, 0, 0, 0xFF],
            }],
            copy_rectangles: vec![],
            raw_bytes: 4,
            desktop_size: None,
            extended_desktop_size: false,
            cursor_shape: None,
            cursor_position: None,
        }
    }

    #[test]
    fn normal_mode_keeps_small_damage_as_patch_batch() {
        let framebuffer = VncFramebuffer::new(4, 4);
        let prepared = prepare_frame_update(
            &framebuffer,
            &patch_update(),
            VncCursorMode::Local,
            None,
            None,
            true,
            false,
            false,
        )
        .expect("frame should prepare");

        assert!(prepared.reset_dimensions.is_none());
        assert!(matches!(
            prepared.frame,
            super::PreparedVncFrameKind::PatchBatch(
                crate::protocols::shared::desktop::DesktopFrameRecordV2::PatchBatch { .. }
            )
        ));
    }

    #[test]
    fn recovery_mode_forces_full_frame_without_surface_reset() {
        let framebuffer = VncFramebuffer::new(4, 4);
        let prepared = prepare_frame_update(
            &framebuffer,
            &patch_update(),
            VncCursorMode::Local,
            None,
            None,
            true,
            true,
            false,
        )
        .expect("recovery frame should prepare");

        assert_eq!(prepared.reset_dimensions, None);
        assert!(matches!(
            prepared.frame,
            super::PreparedVncFrameKind::FullFrame { .. }
        ));
    }
}
