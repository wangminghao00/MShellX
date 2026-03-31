use crate::errors::{AppError, Result};

use super::region::FramebufferRegion;
use super::types::{CopyRectangle, RawRectangle};
use crate::services::vnc::protocol::PixelFormat;

pub(super) fn apply_raw_rectangle(
    rgba: &mut [u8],
    framebuffer_width: u16,
    framebuffer_height: u16,
    rectangle: &RawRectangle,
    pixel_format: &PixelFormat,
) -> Result<()> {
    let bytes_per_pixel = if rectangle.decoded_rgba {
        4
    } else {
        pixel_format.bytes_per_pixel()
    };
    let expected_len =
        usize::from(rectangle.width) * usize::from(rectangle.height) * bytes_per_pixel;
    if rectangle.pixels.len() != expected_len {
        return Err(AppError::Other(format!(
            "Invalid VNC rectangle payload: expected {expected_len}, got {}",
            rectangle.pixels.len()
        )));
    }

    ensure_region_in_bounds(
        rectangle.x,
        rectangle.y,
        rectangle.width,
        rectangle.height,
        framebuffer_width,
        framebuffer_height,
        "VNC rectangle out of bounds",
    )?;

    for row in 0..usize::from(rectangle.height) {
        for col in 0..usize::from(rectangle.width) {
            let src_index = (row * usize::from(rectangle.width) + col) * bytes_per_pixel;
            let dst_x = usize::from(rectangle.x) + col;
            let dst_y = usize::from(rectangle.y) + row;
            let dst_index = (dst_y * usize::from(framebuffer_width) + dst_x) * 4;
            if rectangle.decoded_rgba {
                rgba[dst_index..dst_index + 4]
                    .copy_from_slice(&rectangle.pixels[src_index..src_index + 4]);
            } else {
                let rgba_pixel = pixel_format
                    .decode_pixel(&rectangle.pixels[src_index..src_index + bytes_per_pixel])?;
                rgba[dst_index..dst_index + 4].copy_from_slice(&rgba_pixel);
            }
        }
    }

    Ok(())
}

pub(super) fn apply_copy_rectangle(
    rgba: &mut [u8],
    framebuffer_width: u16,
    framebuffer_height: u16,
    rectangle: &CopyRectangle,
) -> Result<()> {
    let width = usize::from(framebuffer_width);
    let height = usize::from(framebuffer_height);
    let src_max_x = usize::from(rectangle.src_x) + usize::from(rectangle.width);
    let src_max_y = usize::from(rectangle.src_y) + usize::from(rectangle.height);
    let dst_max_x = usize::from(rectangle.x) + usize::from(rectangle.width);
    let dst_max_y = usize::from(rectangle.y) + usize::from(rectangle.height);

    if src_max_x > width || src_max_y > height || dst_max_x > width || dst_max_y > height {
        return Err(AppError::Other(format!(
            "VNC copy-rect out of bounds: src {},{} dst {},{} size {}x{} over framebuffer {}x{}",
            rectangle.src_x,
            rectangle.src_y,
            rectangle.x,
            rectangle.y,
            rectangle.width,
            rectangle.height,
            framebuffer_width,
            framebuffer_height
        )));
    }

    let mut scratch = vec![0_u8; usize::from(rectangle.width) * usize::from(rectangle.height) * 4];
    for row in 0..usize::from(rectangle.height) {
        let src_index =
            ((usize::from(rectangle.src_y) + row) * width + usize::from(rectangle.src_x)) * 4;
        let row_len = usize::from(rectangle.width) * 4;
        let dst_index = row * row_len;
        scratch[dst_index..dst_index + row_len]
            .copy_from_slice(&rgba[src_index..src_index + row_len]);
    }

    for row in 0..usize::from(rectangle.height) {
        let dst_index = ((usize::from(rectangle.y) + row) * width + usize::from(rectangle.x)) * 4;
        let row_len = usize::from(rectangle.width) * 4;
        let src_index = row * row_len;
        rgba[dst_index..dst_index + row_len]
            .copy_from_slice(&scratch[src_index..src_index + row_len]);
    }

    Ok(())
}

pub(super) fn crop_region_rgba(
    rgba: &[u8],
    framebuffer_width: u16,
    framebuffer_height: u16,
    region: FramebufferRegion,
) -> Result<Vec<u8>> {
    ensure_region_in_bounds(
        region.x,
        region.y,
        region.width,
        region.height,
        framebuffer_width,
        framebuffer_height,
        "VNC framebuffer patch out of bounds",
    )?;

    let patch_width = usize::from(region.width);
    let mut cropped = vec![0_u8; patch_width * usize::from(region.height) * 4];
    for row in 0..usize::from(region.height) {
        let src_index = ((usize::from(region.y) + row) * usize::from(framebuffer_width)
            + usize::from(region.x))
            * 4;
        let dst_index = row * patch_width * 4;
        let row_len = patch_width * 4;
        cropped[dst_index..dst_index + row_len]
            .copy_from_slice(&rgba[src_index..src_index + row_len]);
    }

    Ok(cropped)
}

fn ensure_region_in_bounds(
    x: u16,
    y: u16,
    width: u16,
    height: u16,
    framebuffer_width: u16,
    framebuffer_height: u16,
    context: &str,
) -> Result<()> {
    let max_x = usize::from(x) + usize::from(width);
    let max_y = usize::from(y) + usize::from(height);
    if max_x > usize::from(framebuffer_width) || max_y > usize::from(framebuffer_height) {
        return Err(AppError::Other(format!(
            "{context}: {}x{} at {},{} over framebuffer {}x{}",
            width, height, x, y, framebuffer_width, framebuffer_height
        )));
    }
    Ok(())
}
