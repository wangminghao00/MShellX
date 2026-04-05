use std::sync::{Arc, RwLock as StdRwLock};

use crate::errors::Result;
use crate::protocols::shared::desktop::{
    DesktopCursorMetadata, DesktopFrameRecordV2, DesktopSessionHandle, DesktopViewerControlEventV2,
};
use crate::services::vnc::framebuffer::{FramebufferUpdate, VncFramebuffer};
use crate::services::vnc::VncClient;

pub(super) fn prepare_local_cursor_update(
    framebuffer: &VncFramebuffer,
    update: &FramebufferUpdate,
    cursor_mode: crate::protocols::shared::desktop::VncCursorMode,
) -> Option<(Option<DesktopCursorMetadata>, Option<DesktopFrameRecordV2>)> {
    if !matches!(
        cursor_mode,
        crate::protocols::shared::desktop::VncCursorMode::Local
    ) {
        return None;
    }
    if update.cursor_shape.is_none() && update.cursor_position.is_none() {
        return None;
    }

    Some((
        framebuffer.cursor_metadata(),
        update
            .cursor_shape
            .is_some()
            .then(|| framebuffer.cursor_record())
            .flatten(),
    ))
}

pub(super) async fn publish_local_cursor_update(
    client: &VncClient,
    session: &DesktopSessionHandle,
    session_id: &str,
    prepared: Option<(Option<DesktopCursorMetadata>, Option<DesktopFrameRecordV2>)>,
    cursor_metadata: &Arc<
        StdRwLock<Option<crate::protocols::shared::desktop::DesktopCursorMetadata>>,
    >,
    cursor_shape_record: &Arc<
        StdRwLock<Option<crate::protocols::shared::desktop::DesktopFrameRecordV2>>,
    >,
) -> Result<u64> {
    let Some((metadata, record)) = prepared else {
        return Ok(0);
    };

    let Some(metadata) = metadata else {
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

    let Some(record) = record else {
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
