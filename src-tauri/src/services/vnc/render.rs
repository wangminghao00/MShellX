use std::time::Instant;

use crate::errors::Result;
use crate::infrastructure::desktop_realtime::DesktopRealtimeSessionHub;
use crate::protocols::shared::desktop::{
    DesktopFramePatchRecordV2, DesktopFrameRecordV2, DesktopSessionHandle, VncCursorMode,
};

use super::config::VncSessionRequest;
use super::framebuffer::{union_region, FramebufferRegion, FramebufferUpdate, VncFramebuffer};

pub(super) async fn emit_frame_update(
    viewers: &DesktopRealtimeSessionHub,
    session: &DesktopSessionHandle,
    framebuffer: &VncFramebuffer,
    update: &FramebufferUpdate,
    cursor_mode: VncCursorMode,
    previous_cursor_region: Option<FramebufferRegion>,
    current_cursor_region: Option<FramebufferRegion>,
    has_raster_frame: bool,
    effective_encoding: Option<String>,
    decode_ms: f64,
) -> Result<u64> {
    let snapshot = session.snapshot().await;
    if snapshot.metadata.display_paused {
        return Ok(0);
    }

    let damage_region = compose_damage_region(
        framebuffer,
        update,
        previous_cursor_region,
        current_cursor_region,
        cursor_mode,
    );
    let use_full_frame = !has_raster_frame
        || update.desktop_size.is_some()
        || damage_region.is_none()
        || damage_region
            .map(|region| should_emit_full_frame(region, framebuffer))
            .unwrap_or(true);

    if !viewers.is_attached(&snapshot.metadata.session_id) {
        session
            .mark_frame(0, decode_ms, 0.0, effective_encoding)
            .await;
        return Ok(0);
    }

    let upload_started = Instant::now();
    if update.desktop_size.is_some() || !has_raster_frame {
        let reset = DesktopFrameRecordV2::SurfaceReset {
            width: framebuffer.width(),
            height: framebuffer.height(),
        };
        viewers
            .send_frame_record(&snapshot.metadata.session_id, &reset)
            .await?;
    }

    let payload_bytes = if use_full_frame {
        let rgba = framebuffer.rgba_frame(cursor_mode);
        let payload_bytes = rgba.len() as u64;
        let record = DesktopFrameRecordV2::FullFrame {
            width: framebuffer.width(),
            height: framebuffer.height(),
            rgba,
        };
        viewers
            .send_frame_record(&snapshot.metadata.session_id, &record)
            .await?;
        payload_bytes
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
        let record = DesktopFrameRecordV2::PatchBatch {
            surface_width: framebuffer.width(),
            surface_height: framebuffer.height(),
            patches: vec![patch],
        };
        viewers
            .send_frame_record(&snapshot.metadata.session_id, &record)
            .await?;
        payload_bytes
    };
    let upload_ms = upload_started.elapsed().as_secs_f64() * 1000.0;
    session
        .mark_frame(payload_bytes, decode_ms, upload_ms, effective_encoding)
        .await;
    Ok(payload_bytes)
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
        .mark_frame(0, 0.0, 0.0, Some("placeholder".to_string()))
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

fn should_emit_full_frame(region: FramebufferRegion, framebuffer: &VncFramebuffer) -> bool {
    let full_area = framebuffer.full_region().area().max(1);
    region.area() * 10 >= full_area * 6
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
