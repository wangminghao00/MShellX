mod basic;
mod cursor;
mod hextile;
mod tight;
mod zrle;

use tokio::io::AsyncReadExt;

use crate::errors::{AppError, Result};
use crate::services::vnc::framebuffer::{CopyRectangle, FramebufferUpdate, RawRectangle};

#[cfg(test)]
pub(crate) use self::basic::{fill_raw_rectangle, paint_raw_subrect};
use self::basic::{read_corre_rectangle, read_rre_rectangle};
use self::cursor::read_cursor_shape;
use self::hextile::read_hextile_rectangles;
#[cfg(test)]
pub(crate) use self::hextile::{fill_hextile_tile, paint_hextile_subrect};
use self::tight::read_tight_rectangle;
#[cfg(test)]
pub(crate) use self::tight::{
    decode_tight_gradient, decode_tight_indexed_palette, decode_tight_mono_palette,
};
use self::zrle::read_zrle_rectangles;
#[cfg(test)]
pub(crate) use self::zrle::{read_cursor_u8, read_zrle_tile};
use super::{
    PixelFormat, TightDecoder, VncStream, ZlibDecoder, ZrleDecoder, VNC_ENCODING_COPY_RECT,
    VNC_ENCODING_CORRE, VNC_ENCODING_CURSOR, VNC_ENCODING_DESKTOP_SIZE,
    VNC_ENCODING_EXTENDED_DESKTOP_SIZE, VNC_ENCODING_HEXTILE, VNC_ENCODING_LAST_RECT,
    VNC_ENCODING_POINTER_POS, VNC_ENCODING_RAW, VNC_ENCODING_RRE, VNC_ENCODING_TIGHT,
    VNC_ENCODING_ZLIB, VNC_ENCODING_ZRLE,
};

pub(crate) async fn handle_framebuffer_update(
    stream: &mut VncStream,
    pixel_format: PixelFormat,
    zlib_decoder: &mut ZlibDecoder,
    zrle_decoder: &mut ZrleDecoder,
    tight_decoder: &mut TightDecoder,
) -> Result<FramebufferUpdate> {
    let _ = stream
        .read_u8()
        .await
        .map_err(|error| AppError::Other(format!("Read VNC framebuffer pad failed: {error}")))?;
    let rectangles = stream.read_u16().await.map_err(|error| {
        AppError::Other(format!(
            "Read VNC framebuffer rectangle count failed: {error}"
        ))
    })?;

    let mut raw_rectangles = Vec::new();
    let mut copy_rectangles = Vec::new();
    let mut raw_bytes = 0usize;
    let mut desktop_size = None;
    let mut extended_desktop_size = false;
    let mut cursor_shape = None;
    let mut cursor_position = None;

    for _ in 0..rectangles {
        let x = stream
            .read_u16()
            .await
            .map_err(|error| AppError::Other(format!("Read VNC rect x failed: {error}")))?;
        let y = stream
            .read_u16()
            .await
            .map_err(|error| AppError::Other(format!("Read VNC rect y failed: {error}")))?;
        let width = stream
            .read_u16()
            .await
            .map_err(|error| AppError::Other(format!("Read VNC rect width failed: {error}")))?;
        let height = stream
            .read_u16()
            .await
            .map_err(|error| AppError::Other(format!("Read VNC rect height failed: {error}")))?;
        let encoding = stream
            .read_i32()
            .await
            .map_err(|error| AppError::Other(format!("Read VNC rect encoding failed: {error}")))?;

        match encoding {
            VNC_ENCODING_RAW => {
                let rect = read_raw_rectangle(stream, x, y, width, height, pixel_format).await?;
                raw_bytes += rect.pixels.len();
                raw_rectangles.push(rect);
            }
            VNC_ENCODING_RRE => {
                let rect = read_rre_rectangle(stream, x, y, width, height, pixel_format).await?;
                raw_bytes += rect.pixels.len();
                raw_rectangles.push(rect);
            }
            VNC_ENCODING_CORRE => {
                let rect = read_corre_rectangle(stream, x, y, width, height, pixel_format).await?;
                raw_bytes += rect.pixels.len();
                raw_rectangles.push(rect);
            }
            VNC_ENCODING_HEXTILE => {
                let decoded =
                    read_hextile_rectangles(stream, x, y, width, height, pixel_format).await?;
                raw_bytes += decoded.iter().map(|rect| rect.pixels.len()).sum::<usize>();
                raw_rectangles.extend(decoded);
            }
            VNC_ENCODING_ZLIB => {
                let rect =
                    read_zlib_rectangle(stream, x, y, width, height, pixel_format, zlib_decoder)
                        .await?;
                raw_bytes += rect.pixels.len();
                raw_rectangles.push(rect);
            }
            VNC_ENCODING_TIGHT => {
                let rect =
                    read_tight_rectangle(stream, x, y, width, height, pixel_format, tight_decoder)
                        .await?;
                raw_bytes += rect.pixels.len();
                raw_rectangles.push(rect);
            }
            VNC_ENCODING_ZRLE => {
                let decoded =
                    read_zrle_update(stream, x, y, width, height, pixel_format, zrle_decoder)
                        .await?;
                raw_bytes += decoded.iter().map(|rect| rect.pixels.len()).sum::<usize>();
                raw_rectangles.extend(decoded);
            }
            VNC_ENCODING_COPY_RECT => {
                copy_rectangles.push(read_copy_rectangle(stream, x, y, width, height).await?);
            }
            VNC_ENCODING_DESKTOP_SIZE => {
                desktop_size = Some((width, height));
            }
            VNC_ENCODING_EXTENDED_DESKTOP_SIZE => {
                read_extended_desktop_size(stream).await?;
                desktop_size = Some((width, height));
                extended_desktop_size = true;
            }
            VNC_ENCODING_POINTER_POS => {
                cursor_position = Some((x, y));
            }
            VNC_ENCODING_CURSOR => {
                cursor_shape =
                    Some(read_cursor_shape(stream, x, y, width, height, pixel_format).await?);
            }
            VNC_ENCODING_LAST_RECT => break,
            other => {
                return Err(AppError::Other(format!(
                    "Unsupported VNC encoding in current runtime: {other}"
                )));
            }
        }
    }

    Ok(FramebufferUpdate {
        raw_rectangles,
        copy_rectangles,
        raw_bytes,
        desktop_size,
        extended_desktop_size,
        cursor_shape,
        cursor_position,
    })
}

async fn read_raw_rectangle(
    stream: &mut VncStream,
    x: u16,
    y: u16,
    width: u16,
    height: u16,
    pixel_format: PixelFormat,
) -> Result<RawRectangle> {
    let bytes = usize::from(width) * usize::from(height) * pixel_format.bytes_per_pixel();
    let mut buffer = vec![0_u8; bytes];
    stream
        .read_exact(&mut buffer)
        .await
        .map_err(|error| AppError::Other(format!("Read VNC raw rectangle failed: {error}")))?;

    Ok(RawRectangle {
        x,
        y,
        width,
        height,
        decoded_rgba: false,
        pixels: buffer,
    })
}

async fn read_extended_desktop_size(stream: &mut VncStream) -> Result<()> {
    let screens = stream
        .read_u8()
        .await
        .map_err(|error| AppError::Other(format!("Read VNC extended desktop screen count failed: {error}")))?;
    let mut padding = [0_u8; 3];
    stream
        .read_exact(&mut padding)
        .await
        .map_err(|error| AppError::Other(format!("Read VNC extended desktop padding failed: {error}")))?;
    let payload_len = usize::from(screens) * 16;
    let mut payload = vec![0_u8; payload_len];
    stream
        .read_exact(&mut payload)
        .await
        .map_err(|error| AppError::Other(format!("Read VNC extended desktop payload failed: {error}")))?;
    parse_extended_desktop_size_payload(screens, &payload)?;
    Ok(())
}

pub(crate) fn parse_extended_desktop_size_payload(
    screens: u8,
    payload: &[u8],
) -> Result<()> {
    let expected_len = usize::from(screens) * 16;
    if payload.len() != expected_len {
        return Err(AppError::Other(format!(
            "Invalid VNC extended desktop payload: expected {expected_len} bytes, got {}",
            payload.len()
        )));
    }
    Ok(())
}

async fn read_zlib_rectangle(
    stream: &mut VncStream,
    x: u16,
    y: u16,
    width: u16,
    height: u16,
    pixel_format: PixelFormat,
    zlib_decoder: &mut ZlibDecoder,
) -> Result<RawRectangle> {
    let compressed_len = stream
        .read_u32()
        .await
        .map_err(|error| AppError::Other(format!("Read VNC Zlib length failed: {error}")))?;
    let mut compressed = vec![0_u8; compressed_len as usize];
    stream
        .read_exact(&mut compressed)
        .await
        .map_err(|error| AppError::Other(format!("Read VNC Zlib payload failed: {error}")))?;
    let expected = usize::from(width) * usize::from(height) * pixel_format.bytes_per_pixel();
    let pixels = zlib_decoder.decompress_into(&compressed, expected)?;

    Ok(RawRectangle {
        x,
        y,
        width,
        height,
        decoded_rgba: false,
        pixels,
    })
}

async fn read_zrle_update(
    stream: &mut VncStream,
    x: u16,
    y: u16,
    width: u16,
    height: u16,
    pixel_format: PixelFormat,
    zrle_decoder: &mut ZrleDecoder,
) -> Result<Vec<RawRectangle>> {
    let compressed_len = stream
        .read_u32()
        .await
        .map_err(|error| AppError::Other(format!("Read VNC ZRLE length failed: {error}")))?;
    let mut compressed = vec![0_u8; compressed_len as usize];
    stream
        .read_exact(&mut compressed)
        .await
        .map_err(|error| AppError::Other(format!("Read VNC ZRLE payload failed: {error}")))?;
    let decompressed = zrle_decoder.decompress_chunk(&compressed)?;
    read_zrle_rectangles(&decompressed, x, y, width, height, pixel_format)
}

async fn read_copy_rectangle(
    stream: &mut VncStream,
    x: u16,
    y: u16,
    width: u16,
    height: u16,
) -> Result<CopyRectangle> {
    let src_x = stream
        .read_u16()
        .await
        .map_err(|error| AppError::Other(format!("Read VNC copy-rect src x failed: {error}")))?;
    let src_y = stream
        .read_u16()
        .await
        .map_err(|error| AppError::Other(format!("Read VNC copy-rect src y failed: {error}")))?;

    Ok(CopyRectangle {
        src_x,
        src_y,
        x,
        y,
        width,
        height,
    })
}
