use std::io::{Cursor, Read};

use crate::errors::{AppError, Result};
use crate::services::vnc::framebuffer::RawRectangle;

use super::super::PixelFormat;

pub(super) fn read_zrle_rectangles(
    data: &[u8],
    x: u16,
    y: u16,
    width: u16,
    height: u16,
    pixel_format: PixelFormat,
) -> Result<Vec<RawRectangle>> {
    let mut cursor = Cursor::new(data);
    let mut rectangles = Vec::new();

    for tile_y in (0..usize::from(height)).step_by(64) {
        for tile_x in (0..usize::from(width)).step_by(64) {
            let tile_width = (usize::from(width) - tile_x).min(64);
            let tile_height = (usize::from(height) - tile_y).min(64);
            let subencoding = read_cursor_u8(&mut cursor, "Read VNC ZRLE tile subencoding failed")?;
            let pixels = read_zrle_tile(
                &mut cursor,
                tile_width,
                tile_height,
                pixel_format,
                subencoding,
            )?;
            rectangles.push(RawRectangle {
                x: x + tile_x as u16,
                y: y + tile_y as u16,
                width: tile_width as u16,
                height: tile_height as u16,
                decoded_rgba: true,
                pixels,
            });
        }
    }

    if usize::try_from(cursor.position()).unwrap_or(usize::MAX) != data.len() {
        return Err(AppError::Other(
            "VNC ZRLE tile payload had trailing bytes".to_string(),
        ));
    }

    Ok(rectangles)
}

pub(crate) fn read_zrle_tile(
    cursor: &mut Cursor<&[u8]>,
    tile_width: usize,
    tile_height: usize,
    pixel_format: PixelFormat,
    subencoding: u8,
) -> Result<Vec<u8>> {
    match subencoding {
        0 => decode_zrle_raw_tile(cursor, tile_width, tile_height, pixel_format),
        1 => decode_zrle_solid_tile(cursor, tile_width, tile_height, pixel_format),
        2..=16 => decode_zrle_packed_palette_tile(
            cursor,
            tile_width,
            tile_height,
            pixel_format,
            usize::from(subencoding),
        ),
        17..=127 => Err(AppError::Other(format!(
            "Unsupported VNC ZRLE subencoding: {subencoding}"
        ))),
        128 => decode_zrle_plain_rle_tile(cursor, tile_width, tile_height, pixel_format),
        129 => Err(AppError::Other(
            "Unsupported VNC ZRLE subencoding: 129".to_string(),
        )),
        130..=255 => decode_zrle_palette_rle_tile(
            cursor,
            tile_width,
            tile_height,
            pixel_format,
            usize::from(subencoding - 128),
        ),
    }
}

fn decode_zrle_raw_tile(
    cursor: &mut Cursor<&[u8]>,
    tile_width: usize,
    tile_height: usize,
    pixel_format: PixelFormat,
) -> Result<Vec<u8>> {
    let cpixel_len = pixel_format.bytes_per_cpixel();
    let count = tile_width * tile_height;
    let mut rgba = Vec::with_capacity(count * 4);
    for _ in 0..count {
        let mut pixel = vec![0_u8; cpixel_len];
        Read::read_exact(cursor, &mut pixel)
            .map_err(|error| AppError::Other(format!("Read VNC ZRLE raw pixel failed: {error}")))?;
        rgba.extend_from_slice(&pixel_format.decode_cpixel(&pixel)?);
    }
    Ok(rgba)
}

fn decode_zrle_solid_tile(
    cursor: &mut Cursor<&[u8]>,
    tile_width: usize,
    tile_height: usize,
    pixel_format: PixelFormat,
) -> Result<Vec<u8>> {
    let color = read_zrle_cpixel(cursor, pixel_format)?;
    Ok(repeat_rgba(color, tile_width * tile_height))
}

fn decode_zrle_packed_palette_tile(
    cursor: &mut Cursor<&[u8]>,
    tile_width: usize,
    tile_height: usize,
    pixel_format: PixelFormat,
    palette_size: usize,
) -> Result<Vec<u8>> {
    let palette = read_zrle_palette(cursor, pixel_format, palette_size)?;
    let row_bytes = match palette_size {
        2 => tile_width.div_ceil(8),
        3 | 4 => tile_width.div_ceil(4),
        5..=16 => tile_width.div_ceil(2),
        _ => {
            return Err(AppError::Other(format!(
                "Invalid VNC ZRLE packed palette size: {palette_size}"
            )))
        }
    };

    let mut rgba = Vec::with_capacity(tile_width * tile_height * 4);
    for _ in 0..tile_height {
        let mut row = vec![0_u8; row_bytes];
        Read::read_exact(cursor, &mut row).map_err(|error| {
            AppError::Other(format!("Read VNC ZRLE packed palette row failed: {error}"))
        })?;
        for col in 0..tile_width {
            let index = match palette_size {
                2 => usize::from((row[col / 8] >> (7 - (col % 8))) & 0x01),
                3 | 4 => usize::from((row[col / 4] >> (6 - 2 * (col % 4))) & 0x03),
                _ => usize::from((row[col / 2] >> if col % 2 == 0 { 4 } else { 0 }) & 0x0F),
            };
            let color = palette.get(index).ok_or_else(|| {
                AppError::Other(format!("Invalid VNC ZRLE palette index: {index}"))
            })?;
            rgba.extend_from_slice(color);
        }
    }
    Ok(rgba)
}

fn decode_zrle_plain_rle_tile(
    cursor: &mut Cursor<&[u8]>,
    tile_width: usize,
    tile_height: usize,
    pixel_format: PixelFormat,
) -> Result<Vec<u8>> {
    let target_pixels = tile_width * tile_height;
    let mut rgba = Vec::with_capacity(target_pixels * 4);
    let mut written = 0usize;
    while written < target_pixels {
        let color = read_zrle_cpixel(cursor, pixel_format)?;
        let run_length = read_zrle_run_length(cursor)?;
        if written + run_length > target_pixels {
            return Err(AppError::Other(
                "VNC ZRLE plain RLE tile overflowed expected pixel count".to_string(),
            ));
        }
        rgba.extend_from_slice(&repeat_rgba(color, run_length));
        written += run_length;
    }
    Ok(rgba)
}

fn decode_zrle_palette_rle_tile(
    cursor: &mut Cursor<&[u8]>,
    tile_width: usize,
    tile_height: usize,
    pixel_format: PixelFormat,
    palette_size: usize,
) -> Result<Vec<u8>> {
    let palette = read_zrle_palette(cursor, pixel_format, palette_size)?;
    let target_pixels = tile_width * tile_height;
    let mut rgba = Vec::with_capacity(target_pixels * 4);
    let mut written = 0usize;

    while written < target_pixels {
        let index = read_cursor_u8(cursor, "Read VNC ZRLE palette RLE index failed")?;
        let palette_index = usize::from(index & 0x7F);
        let color = *palette.get(palette_index).ok_or_else(|| {
            AppError::Other(format!(
                "Invalid VNC ZRLE palette RLE index: {palette_index}"
            ))
        })?;
        let run_length = if (index & 0x80) != 0 {
            read_zrle_run_length(cursor)?
        } else {
            1
        };
        if written + run_length > target_pixels {
            return Err(AppError::Other(
                "VNC ZRLE palette RLE tile overflowed expected pixel count".to_string(),
            ));
        }
        rgba.extend_from_slice(&repeat_rgba(color, run_length));
        written += run_length;
    }

    Ok(rgba)
}

fn read_zrle_palette(
    cursor: &mut Cursor<&[u8]>,
    pixel_format: PixelFormat,
    palette_size: usize,
) -> Result<Vec<[u8; 4]>> {
    let mut palette = Vec::with_capacity(palette_size);
    for _ in 0..palette_size {
        palette.push(read_zrle_cpixel(cursor, pixel_format)?);
    }
    Ok(palette)
}

fn read_zrle_cpixel(cursor: &mut Cursor<&[u8]>, pixel_format: PixelFormat) -> Result<[u8; 4]> {
    let mut pixel = vec![0_u8; pixel_format.bytes_per_cpixel()];
    Read::read_exact(cursor, &mut pixel)
        .map_err(|error| AppError::Other(format!("Read VNC ZRLE compact pixel failed: {error}")))?;
    pixel_format.decode_cpixel(&pixel)
}

fn read_zrle_run_length(cursor: &mut Cursor<&[u8]>) -> Result<usize> {
    let mut run_length = 1usize;
    loop {
        let byte = read_cursor_u8(cursor, "Read VNC ZRLE run length failed")?;
        run_length += usize::from(byte);
        if byte != u8::MAX {
            return Ok(run_length);
        }
    }
}

pub(crate) fn read_cursor_u8(cursor: &mut Cursor<&[u8]>, context: &str) -> Result<u8> {
    let mut byte = [0_u8; 1];
    Read::read_exact(cursor, &mut byte)
        .map_err(|error| AppError::Other(format!("{context}: {error}")))?;
    Ok(byte[0])
}

fn repeat_rgba(color: [u8; 4], count: usize) -> Vec<u8> {
    let mut rgba = Vec::with_capacity(count * 4);
    for _ in 0..count {
        rgba.extend_from_slice(&color);
    }
    rgba
}
