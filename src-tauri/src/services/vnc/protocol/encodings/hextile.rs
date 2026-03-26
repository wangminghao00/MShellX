use tokio::io::AsyncReadExt;

use crate::errors::{AppError, Result};
use crate::services::vnc::framebuffer::RawRectangle;

use super::super::{PixelFormat, VncStream};

pub(super) async fn read_hextile_rectangles(
    stream: &mut VncStream,
    x: u16,
    y: u16,
    width: u16,
    height: u16,
    pixel_format: PixelFormat,
) -> Result<Vec<RawRectangle>> {
    let bytes_per_pixel = pixel_format.bytes_per_pixel();
    let mut rectangles = Vec::new();
    let mut background = vec![0_u8; bytes_per_pixel];
    let mut foreground = vec![0_u8; bytes_per_pixel];

    for tile_y in (0..usize::from(height)).step_by(16) {
        for tile_x in (0..usize::from(width)).step_by(16) {
            let tile_width = (usize::from(width) - tile_x).min(16);
            let tile_height = (usize::from(height) - tile_y).min(16);
            let subencoding = stream.read_u8().await.map_err(|error| {
                AppError::Other(format!("Read VNC hextile subencoding failed: {error}"))
            })?;

            let pixels = if (subencoding & 0x01) != 0 {
                read_hextile_raw_tile(stream, tile_width, tile_height, bytes_per_pixel).await?
            } else {
                if (subencoding & 0x02) != 0 {
                    stream.read_exact(&mut background).await.map_err(|error| {
                        AppError::Other(format!("Read VNC hextile background failed: {error}"))
                    })?;
                }

                let mut pixels = vec![0_u8; tile_width * tile_height * bytes_per_pixel];
                fill_hextile_tile(&mut pixels, tile_width, tile_height, &background);

                if (subencoding & 0x04) != 0 {
                    stream.read_exact(&mut foreground).await.map_err(|error| {
                        AppError::Other(format!("Read VNC hextile foreground failed: {error}"))
                    })?;
                }

                if (subencoding & 0x08) != 0 {
                    let subrects = stream.read_u8().await.map_err(|error| {
                        AppError::Other(format!("Read VNC hextile subrect count failed: {error}"))
                    })?;
                    let colored = (subencoding & 0x10) != 0;
                    for _ in 0..subrects {
                        let mut color = foreground.clone();
                        if colored {
                            stream.read_exact(&mut color).await.map_err(|error| {
                                AppError::Other(format!(
                                    "Read VNC hextile coloured subrect pixel failed: {error}"
                                ))
                            })?;
                        }
                        let xy = stream.read_u8().await.map_err(|error| {
                            AppError::Other(format!("Read VNC hextile subrect xy failed: {error}"))
                        })?;
                        let wh = stream.read_u8().await.map_err(|error| {
                            AppError::Other(format!("Read VNC hextile subrect wh failed: {error}"))
                        })?;
                        paint_hextile_subrect(
                            &mut pixels,
                            tile_width,
                            tile_height,
                            xy,
                            wh,
                            &color,
                            bytes_per_pixel,
                        )?;
                    }
                }

                pixels
            };

            rectangles.push(RawRectangle {
                x: x + tile_x as u16,
                y: y + tile_y as u16,
                width: tile_width as u16,
                height: tile_height as u16,
                decoded_rgba: false,
                pixels,
            });
        }
    }

    Ok(rectangles)
}

async fn read_hextile_raw_tile(
    stream: &mut VncStream,
    tile_width: usize,
    tile_height: usize,
    bytes_per_pixel: usize,
) -> Result<Vec<u8>> {
    let bytes = tile_width * tile_height * bytes_per_pixel;
    let mut buffer = vec![0_u8; bytes];
    stream
        .read_exact(&mut buffer)
        .await
        .map_err(|error| AppError::Other(format!("Read VNC hextile raw tile failed: {error}")))?;
    Ok(buffer)
}

pub(crate) fn fill_hextile_tile(
    pixels: &mut [u8],
    tile_width: usize,
    tile_height: usize,
    background: &[u8],
) {
    let bytes_per_pixel = background.len();
    for row in 0..tile_height {
        for col in 0..tile_width {
            let start = (row * tile_width + col) * bytes_per_pixel;
            pixels[start..start + bytes_per_pixel].copy_from_slice(background);
        }
    }
}

pub(crate) fn paint_hextile_subrect(
    pixels: &mut [u8],
    tile_width: usize,
    tile_height: usize,
    xy: u8,
    wh: u8,
    color: &[u8],
    bytes_per_pixel: usize,
) -> Result<()> {
    let start_x = usize::from(xy >> 4);
    let start_y = usize::from(xy & 0x0F);
    let width = usize::from((wh >> 4) + 1);
    let height = usize::from((wh & 0x0F) + 1);

    if start_x + width > tile_width || start_y + height > tile_height {
        return Err(AppError::Other(format!(
            "Invalid VNC hextile subrect: start {},{} size {}x{} over tile {}x{}",
            start_x, start_y, width, height, tile_width, tile_height
        )));
    }

    for row in start_y..start_y + height {
        for col in start_x..start_x + width {
            let start = (row * tile_width + col) * bytes_per_pixel;
            pixels[start..start + bytes_per_pixel].copy_from_slice(color);
        }
    }

    Ok(())
}
