use tokio::io::AsyncReadExt;

use crate::errors::{AppError, Result};
use crate::services::vnc::framebuffer::RawRectangle;

use super::super::{PixelFormat, VncStream};

pub(super) async fn read_rre_rectangle(
    stream: &mut VncStream,
    x: u16,
    y: u16,
    width: u16,
    height: u16,
    pixel_format: PixelFormat,
) -> Result<RawRectangle> {
    let bytes_per_pixel = pixel_format.bytes_per_pixel();
    let subrects = stream
        .read_u32()
        .await
        .map_err(|error| AppError::Other(format!("Read VNC RRE subrect count failed: {error}")))?;
    let mut background = vec![0_u8; bytes_per_pixel];
    stream
        .read_exact(&mut background)
        .await
        .map_err(|error| AppError::Other(format!("Read VNC RRE background failed: {error}")))?;

    let mut pixels = vec![0_u8; usize::from(width) * usize::from(height) * bytes_per_pixel];
    fill_raw_rectangle(
        &mut pixels,
        usize::from(width),
        usize::from(height),
        &background,
    );

    for _ in 0..subrects {
        let mut color = vec![0_u8; bytes_per_pixel];
        stream.read_exact(&mut color).await.map_err(|error| {
            AppError::Other(format!("Read VNC RRE subrect color failed: {error}"))
        })?;
        let sub_x = stream
            .read_u16()
            .await
            .map_err(|error| AppError::Other(format!("Read VNC RRE subrect x failed: {error}")))?;
        let sub_y = stream
            .read_u16()
            .await
            .map_err(|error| AppError::Other(format!("Read VNC RRE subrect y failed: {error}")))?;
        let sub_width = stream.read_u16().await.map_err(|error| {
            AppError::Other(format!("Read VNC RRE subrect width failed: {error}"))
        })?;
        let sub_height = stream.read_u16().await.map_err(|error| {
            AppError::Other(format!("Read VNC RRE subrect height failed: {error}"))
        })?;
        paint_raw_subrect(
            &mut pixels,
            usize::from(width),
            usize::from(height),
            usize::from(sub_x),
            usize::from(sub_y),
            usize::from(sub_width),
            usize::from(sub_height),
            &color,
        )?;
    }

    Ok(RawRectangle {
        x,
        y,
        width,
        height,
        decoded_rgba: false,
        pixels,
    })
}

pub(super) async fn read_corre_rectangle(
    stream: &mut VncStream,
    x: u16,
    y: u16,
    width: u16,
    height: u16,
    pixel_format: PixelFormat,
) -> Result<RawRectangle> {
    let bytes_per_pixel = pixel_format.bytes_per_pixel();
    let subrects = stream.read_u32().await.map_err(|error| {
        AppError::Other(format!("Read VNC CoRRE subrect count failed: {error}"))
    })?;
    let mut background = vec![0_u8; bytes_per_pixel];
    stream
        .read_exact(&mut background)
        .await
        .map_err(|error| AppError::Other(format!("Read VNC CoRRE background failed: {error}")))?;

    let mut pixels = vec![0_u8; usize::from(width) * usize::from(height) * bytes_per_pixel];
    fill_raw_rectangle(
        &mut pixels,
        usize::from(width),
        usize::from(height),
        &background,
    );

    for _ in 0..subrects {
        let mut color = vec![0_u8; bytes_per_pixel];
        stream.read_exact(&mut color).await.map_err(|error| {
            AppError::Other(format!("Read VNC CoRRE subrect color failed: {error}"))
        })?;
        let sub_x = stream.read_u8().await.map_err(|error| {
            AppError::Other(format!("Read VNC CoRRE subrect x failed: {error}"))
        })?;
        let sub_y = stream.read_u8().await.map_err(|error| {
            AppError::Other(format!("Read VNC CoRRE subrect y failed: {error}"))
        })?;
        let sub_width = stream.read_u8().await.map_err(|error| {
            AppError::Other(format!("Read VNC CoRRE subrect width failed: {error}"))
        })?;
        let sub_height = stream.read_u8().await.map_err(|error| {
            AppError::Other(format!("Read VNC CoRRE subrect height failed: {error}"))
        })?;
        paint_raw_subrect(
            &mut pixels,
            usize::from(width),
            usize::from(height),
            usize::from(sub_x),
            usize::from(sub_y),
            usize::from(sub_width),
            usize::from(sub_height),
            &color,
        )?;
    }

    Ok(RawRectangle {
        x,
        y,
        width,
        height,
        decoded_rgba: false,
        pixels,
    })
}

pub(crate) fn fill_raw_rectangle(
    pixels: &mut [u8],
    rect_width: usize,
    rect_height: usize,
    color: &[u8],
) {
    let bytes_per_pixel = color.len();
    for row in 0..rect_height {
        for col in 0..rect_width {
            let start = (row * rect_width + col) * bytes_per_pixel;
            pixels[start..start + bytes_per_pixel].copy_from_slice(color);
        }
    }
}

pub(crate) fn paint_raw_subrect(
    pixels: &mut [u8],
    rect_width: usize,
    rect_height: usize,
    start_x: usize,
    start_y: usize,
    width: usize,
    height: usize,
    color: &[u8],
) -> Result<()> {
    let bytes_per_pixel = color.len();
    if width == 0 || height == 0 || start_x + width > rect_width || start_y + height > rect_height {
        return Err(AppError::Other(format!(
            "Invalid VNC subrect: start {},{} size {}x{} over rectangle {}x{}",
            start_x, start_y, width, height, rect_width, rect_height
        )));
    }

    for row in start_y..start_y + height {
        for col in start_x..start_x + width {
            let start = (row * rect_width + col) * bytes_per_pixel;
            pixels[start..start + bytes_per_pixel].copy_from_slice(color);
        }
    }

    Ok(())
}
