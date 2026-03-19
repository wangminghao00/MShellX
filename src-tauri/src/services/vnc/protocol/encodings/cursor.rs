use tokio::io::AsyncReadExt;

use crate::errors::{AppError, Result};
use crate::services::vnc::framebuffer::CursorShape;

use super::super::{PixelFormat, VncStream};

pub(super) async fn read_cursor_shape(
    stream: &mut VncStream,
    hotspot_x: u16,
    hotspot_y: u16,
    width: u16,
    height: u16,
    pixel_format: PixelFormat,
) -> Result<CursorShape> {
    let bytes_per_pixel = pixel_format.bytes_per_pixel();
    let pixels_len = usize::from(width) * usize::from(height) * bytes_per_pixel;
    let mut pixels = vec![0_u8; pixels_len];
    stream
        .read_exact(&mut pixels)
        .await
        .map_err(|error| AppError::Other(format!("Read VNC cursor pixel data failed: {error}")))?;

    let mask_row_len = usize::from(width).div_ceil(8);
    let mask_len = mask_row_len * usize::from(height);
    let mut mask = vec![0_u8; mask_len];
    stream
        .read_exact(&mut mask)
        .await
        .map_err(|error| AppError::Other(format!("Read VNC cursor mask failed: {error}")))?;

    let mut rgba = Vec::with_capacity(usize::from(width) * usize::from(height) * 4);
    for row in 0..usize::from(height) {
        for col in 0..usize::from(width) {
            let src_index = (row * usize::from(width) + col) * bytes_per_pixel;
            let mut pixel =
                pixel_format.decode_pixel(&pixels[src_index..src_index + bytes_per_pixel])?;
            let mask_byte = mask[row * mask_row_len + (col / 8)];
            let bit = 7 - (col % 8);
            let visible = ((mask_byte >> bit) & 0x01) == 1;
            pixel[3] = if visible { 0xFF } else { 0x00 };
            rgba.extend_from_slice(&pixel);
        }
    }

    Ok(CursorShape {
        hotspot_x,
        hotspot_y,
        width,
        height,
        rgba,
    })
}
