use crate::errors::{AppError, Result};

use super::types::CursorShape;

#[derive(Debug, Clone)]
pub(super) struct CursorState {
    pub(super) hotspot_x: u16,
    pub(super) hotspot_y: u16,
    pub(super) width: u16,
    pub(super) height: u16,
    pub(super) rgba: Vec<u8>,
    pub(super) position: Option<(u16, u16)>,
}

impl CursorState {
    pub(super) fn from_shape(
        cursor_shape: &CursorShape,
        position: Option<(u16, u16)>,
    ) -> Result<Self> {
        let expected = usize::from(cursor_shape.width) * usize::from(cursor_shape.height) * 4;
        if cursor_shape.rgba.len() != expected {
            return Err(AppError::Other(format!(
                "Invalid VNC cursor payload: expected {expected}, got {}",
                cursor_shape.rgba.len()
            )));
        }

        Ok(Self {
            hotspot_x: cursor_shape.hotspot_x,
            hotspot_y: cursor_shape.hotspot_y,
            width: cursor_shape.width,
            height: cursor_shape.height,
            rgba: cursor_shape.rgba.clone(),
            position,
        })
    }
}

pub(super) fn overlay_cursor(
    rgba: &mut [u8],
    framebuffer_width: u16,
    framebuffer_height: u16,
    cursor: &CursorState,
) {
    let Some((cursor_x, cursor_y)) = cursor.position else {
        return;
    };
    let start_x = i32::from(cursor_x) - i32::from(cursor.hotspot_x);
    let start_y = i32::from(cursor_y) - i32::from(cursor.hotspot_y);
    let framebuffer_width = i32::from(framebuffer_width);
    let framebuffer_height = i32::from(framebuffer_height);

    for row in 0..i32::from(cursor.height) {
        for col in 0..i32::from(cursor.width) {
            let dst_x = start_x + col;
            let dst_y = start_y + row;
            if dst_x < 0 || dst_y < 0 || dst_x >= framebuffer_width || dst_y >= framebuffer_height {
                continue;
            }

            let src_index = (usize::try_from(row).unwrap() * usize::from(cursor.width)
                + usize::try_from(col).unwrap())
                * 4;
            let alpha = f32::from(cursor.rgba[src_index + 3]) / 255.0;
            if alpha == 0.0 {
                continue;
            }

            let dst_index = (usize::try_from(dst_y).unwrap()
                * usize::try_from(framebuffer_width).unwrap()
                + usize::try_from(dst_x).unwrap())
                * 4;
            for channel in 0..3 {
                let src = f32::from(cursor.rgba[src_index + channel]);
                let dst = f32::from(rgba[dst_index + channel]);
                rgba[dst_index + channel] = ((src * alpha) + (dst * (1.0 - alpha))).round() as u8;
            }
            rgba[dst_index + 3] = 0xFF;
        }
    }
}

pub(super) fn overlay_dot_cursor(
    rgba: &mut [u8],
    framebuffer_width: u16,
    framebuffer_height: u16,
    position: Option<(u16, u16)>,
) {
    let Some((cursor_x, cursor_y)) = position else {
        return;
    };
    let framebuffer_width = i32::from(framebuffer_width);
    let framebuffer_height = i32::from(framebuffer_height);
    for dy in -1..=1 {
        for dx in -1..=1 {
            let x = i32::from(cursor_x) + dx;
            let y = i32::from(cursor_y) + dy;
            if x < 0 || y < 0 || x >= framebuffer_width || y >= framebuffer_height {
                continue;
            }
            let index = (usize::try_from(y).unwrap() * usize::try_from(framebuffer_width).unwrap()
                + usize::try_from(x).unwrap())
                * 4;
            let is_center = dx == 0 && dy == 0;
            rgba[index..index + 4].copy_from_slice(if is_center {
                &[0xFF, 0x00, 0x00, 0xFF]
            } else {
                &[0xFF, 0xFF, 0xFF, 0xFF]
            });
        }
    }
}
