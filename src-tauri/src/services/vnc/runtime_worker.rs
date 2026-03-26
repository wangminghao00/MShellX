use std::sync::{Arc, RwLock as StdRwLock};

use crate::errors::Result;
use crate::protocols::shared::desktop::{
    DesktopSessionHandle, DesktopViewerControlEventV2,
};
use crate::services::vnc::framebuffer::{FramebufferUpdate, VncFramebuffer};
use crate::services::vnc::VncClient;

pub(super) async fn emit_local_cursor_update(
    client: &VncClient,
    session: &DesktopSessionHandle,
    session_id: &str,
    framebuffer: &VncFramebuffer,
    update: &FramebufferUpdate,
    cursor_mode: crate::protocols::shared::desktop::VncCursorMode,
    cursor_metadata: &Arc<
        StdRwLock<Option<crate::protocols::shared::desktop::DesktopCursorMetadata>>,
    >,
    cursor_shape_record: &Arc<
        StdRwLock<Option<crate::protocols::shared::desktop::DesktopFrameRecordV2>>,
    >,
) -> Result<u64> {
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
