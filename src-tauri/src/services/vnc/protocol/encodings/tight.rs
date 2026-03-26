use jpeg_decoder::{Decoder as JpegDecoder, PixelFormat as JpegPixelFormat};
use std::io::Cursor;
use tokio::io::AsyncReadExt;

use crate::errors::{AppError, Result};
use crate::services::vnc::framebuffer::RawRectangle;

use super::super::{PixelFormat, TightDecoder, VncStream};

pub(super) async fn read_tight_rectangle(
    stream: &mut VncStream,
    x: u16,
    y: u16,
    width: u16,
    height: u16,
    pixel_format: PixelFormat,
    tight_decoder: &mut TightDecoder,
) -> Result<RawRectangle> {
    let control = stream
        .read_u8()
        .await
        .map_err(|error| AppError::Other(format!("Read VNC Tight control byte failed: {error}")))?;

    for stream_id in 0..4 {
        if ((control >> stream_id) & 0x01) == 1 {
            tight_decoder.reset_stream(stream_id);
        }
    }

    let ctl = control >> 4;
    let pixels = match ctl {
        0x08 => read_tight_fill(stream, width, height, pixel_format).await?,
        0x09 => read_tight_jpeg(stream, width, height).await?,
        0x0A => read_tight_png(stream, width, height).await?,
        _ if (ctl & 0x08) == 0 => {
            let filter = if (ctl & 0x04) != 0 {
                stream.read_u8().await.map_err(|error| {
                    AppError::Other(format!("Read VNC Tight filter id failed: {error}"))
                })?
            } else {
                0
            };
            let stream_id = usize::from(ctl & 0x03);
            read_tight_basic(
                stream,
                width,
                height,
                pixel_format,
                tight_decoder,
                stream_id,
                filter,
            )
            .await?
        }
        other => {
            return Err(AppError::Other(format!(
                "Illegal VNC Tight control byte: {other:#x}"
            )))
        }
    };

    Ok(RawRectangle {
        x,
        y,
        width,
        height,
        decoded_rgba: true,
        pixels,
    })
}

async fn read_tight_jpeg(stream: &mut VncStream, width: u16, height: u16) -> Result<Vec<u8>> {
    let jpeg_len = read_compact_length(stream).await?;
    let mut jpeg = vec![0_u8; jpeg_len];
    stream
        .read_exact(&mut jpeg)
        .await
        .map_err(|error| AppError::Other(format!("Read VNC Tight JPEG payload failed: {error}")))?;
    decode_jpeg_to_rgba(&jpeg, width, height)
}

async fn read_tight_png(stream: &mut VncStream, width: u16, height: u16) -> Result<Vec<u8>> {
    let png_len = read_compact_length(stream).await?;
    let mut data = vec![0_u8; png_len];
    stream
        .read_exact(&mut data)
        .await
        .map_err(|error| AppError::Other(format!("Read VNC Tight PNG payload failed: {error}")))?;
    decode_png_to_rgba(&data, width, height)
}

async fn read_tight_fill(
    stream: &mut VncStream,
    width: u16,
    height: u16,
    pixel_format: PixelFormat,
) -> Result<Vec<u8>> {
    let mut color = vec![0_u8; pixel_format.bytes_per_cpixel()];
    stream
        .read_exact(&mut color)
        .await
        .map_err(|error| AppError::Other(format!("Read VNC Tight fill color failed: {error}")))?;
    let rgba = pixel_format.decode_cpixel(&color)?;
    Ok(repeat_rgba(rgba, usize::from(width) * usize::from(height)))
}

async fn read_tight_basic(
    stream: &mut VncStream,
    width: u16,
    height: u16,
    pixel_format: PixelFormat,
    tight_decoder: &mut TightDecoder,
    stream_id: usize,
    filter: u8,
) -> Result<Vec<u8>> {
    match filter {
        0 => {
            read_tight_copy_filter(
                stream,
                width,
                height,
                pixel_format,
                tight_decoder,
                stream_id,
            )
            .await
        }
        1 => {
            read_tight_palette_filter(
                stream,
                width,
                height,
                pixel_format,
                tight_decoder,
                stream_id,
            )
            .await
        }
        2 => {
            read_tight_gradient_filter(
                stream,
                width,
                height,
                pixel_format,
                tight_decoder,
                stream_id,
            )
            .await
        }
        other => Err(AppError::Other(format!(
            "Illegal VNC Tight filter id: {other}"
        ))),
    }
}

async fn read_tight_copy_filter(
    stream: &mut VncStream,
    width: u16,
    height: u16,
    pixel_format: PixelFormat,
    tight_decoder: &mut TightDecoder,
    stream_id: usize,
) -> Result<Vec<u8>> {
    let expected = usize::from(width) * usize::from(height) * pixel_format.bytes_per_cpixel();
    let data = read_tight_payload(stream, tight_decoder, stream_id, expected).await?;
    decode_cpixel_sequence(&data, pixel_format)
}

async fn read_tight_palette_filter(
    stream: &mut VncStream,
    width: u16,
    height: u16,
    pixel_format: PixelFormat,
    tight_decoder: &mut TightDecoder,
    stream_id: usize,
) -> Result<Vec<u8>> {
    let palette_size_minus_one = stream
        .read_u8()
        .await
        .map_err(|error| AppError::Other(format!("Read VNC Tight palette size failed: {error}")))?;
    let palette_size = usize::from(palette_size_minus_one) + 1;
    let mut palette_bytes = vec![0_u8; palette_size * pixel_format.bytes_per_cpixel()];
    stream
        .read_exact(&mut palette_bytes)
        .await
        .map_err(|error| {
            AppError::Other(format!("Read VNC Tight palette bytes failed: {error}"))
        })?;

    let mut palette = Vec::with_capacity(palette_size);
    for chunk in palette_bytes.chunks(pixel_format.bytes_per_cpixel()) {
        palette.push(pixel_format.decode_cpixel(chunk)?);
    }

    let row_size = if palette_size <= 2 {
        usize::from(width).div_ceil(8)
    } else {
        usize::from(width)
    };
    let expected = row_size * usize::from(height);
    let data = read_tight_payload(stream, tight_decoder, stream_id, expected).await?;

    if palette_size <= 2 {
        decode_tight_mono_palette(&data, width, height, &palette)
    } else {
        decode_tight_indexed_palette(&data, width, height, &palette)
    }
}

async fn read_tight_gradient_filter(
    stream: &mut VncStream,
    width: u16,
    height: u16,
    pixel_format: PixelFormat,
    tight_decoder: &mut TightDecoder,
    stream_id: usize,
) -> Result<Vec<u8>> {
    let expected = usize::from(width) * usize::from(height) * 3;
    let data = read_tight_payload(stream, tight_decoder, stream_id, expected).await?;
    decode_tight_gradient(&data, width, height, pixel_format)
        .map_err(|error| AppError::Other(format!("Decode VNC Tight gradient failed: {error}")))
}

async fn read_tight_payload(
    stream: &mut VncStream,
    tight_decoder: &mut TightDecoder,
    stream_id: usize,
    expected_size: usize,
) -> Result<Vec<u8>> {
    if expected_size == 0 {
        return Ok(Vec::new());
    }
    if expected_size < 12 {
        let mut raw = vec![0_u8; expected_size];
        stream.read_exact(&mut raw).await.map_err(|error| {
            AppError::Other(format!("Read VNC Tight inline payload failed: {error}"))
        })?;
        return Ok(raw);
    }

    let compressed_len = read_compact_length(stream).await?;
    let mut compressed = vec![0_u8; compressed_len];
    stream.read_exact(&mut compressed).await.map_err(|error| {
        AppError::Other(format!("Read VNC Tight compressed payload failed: {error}"))
    })?;
    tight_decoder.decompress_into(stream_id, &compressed, expected_size)
}

async fn read_compact_length(stream: &mut VncStream) -> Result<usize> {
    let mut result = 0usize;
    let mut shift = 0usize;
    for index in 0..3 {
        let byte = stream.read_u8().await.map_err(|error| {
            AppError::Other(format!("Read VNC Tight compact length failed: {error}"))
        })?;
        result |= usize::from(byte & 0x7F) << shift;
        if (byte & 0x80) == 0 {
            return Ok(result);
        }
        shift += 7;
        if index == 2 {
            break;
        }
    }
    Err(AppError::Other(
        "Invalid VNC Tight compact length encoding".to_string(),
    ))
}

fn decode_cpixel_sequence(data: &[u8], pixel_format: PixelFormat) -> Result<Vec<u8>> {
    let cpixel_len = pixel_format.bytes_per_cpixel();
    if data.len() % cpixel_len != 0 {
        return Err(AppError::Other(format!(
            "Invalid VNC Tight copy-filter payload length: {}",
            data.len()
        )));
    }
    let mut rgba = Vec::with_capacity((data.len() / cpixel_len) * 4);
    for chunk in data.chunks(cpixel_len) {
        rgba.extend_from_slice(&pixel_format.decode_cpixel(chunk)?);
    }
    Ok(rgba)
}

pub(crate) fn decode_tight_mono_palette(
    data: &[u8],
    width: u16,
    height: u16,
    palette: &[[u8; 4]],
) -> Result<Vec<u8>> {
    let row_size = usize::from(width).div_ceil(8);
    if data.len() != row_size * usize::from(height) || palette.len() < 2 {
        return Err(AppError::Other(
            "Invalid VNC Tight mono palette payload".to_string(),
        ));
    }
    let mut rgba = Vec::with_capacity(usize::from(width) * usize::from(height) * 4);
    for row in 0..usize::from(height) {
        for col in 0..usize::from(width) {
            let byte = data[row * row_size + (col / 8)];
            let bit = (byte >> (7 - (col % 8))) & 0x01;
            rgba.extend_from_slice(&palette[usize::from(bit)]);
        }
    }
    Ok(rgba)
}

pub(crate) fn decode_tight_indexed_palette(
    data: &[u8],
    width: u16,
    height: u16,
    palette: &[[u8; 4]],
) -> Result<Vec<u8>> {
    let expected = usize::from(width) * usize::from(height);
    if data.len() != expected {
        return Err(AppError::Other(
            "Invalid VNC Tight indexed palette payload".to_string(),
        ));
    }
    let mut rgba = Vec::with_capacity(expected * 4);
    for index in data {
        let color = palette
            .get(usize::from(*index))
            .ok_or_else(|| AppError::Other(format!("Invalid VNC Tight palette index: {index}")))?;
        rgba.extend_from_slice(color);
    }
    Ok(rgba)
}

pub(crate) fn decode_tight_gradient(
    data: &[u8],
    width: u16,
    height: u16,
    pixel_format: PixelFormat,
) -> std::result::Result<Vec<u8>, String> {
    if data.len() != usize::from(width) * usize::from(height) * 3 {
        return Err("gradient payload size mismatch".to_string());
    }

    let width = usize::from(width);
    let height = usize::from(height);
    let channel_offsets = pixel_format
        .compact_rgb_channel_offsets()
        .map_err(|error| error.to_string())?;
    let mut rgba = vec![0_u8; width * height * 4];
    let mut data_index = 0usize;
    let mut left = [0_u8; 3];

    for x in 0..width {
        let encoded = &data[data_index..data_index + 3];
        data_index += 3;
        let dst = x * 4;
        let mut cpixel = [0_u8; 3];
        for channel in 0..3 {
            let value = encoded[channel_offsets[channel]].wrapping_add(left[channel]);
            cpixel[channel_offsets[channel]] = value;
            left[channel] = value;
        }
        let decoded = pixel_format
            .decode_cpixel(&cpixel)
            .map_err(|error| error.to_string())?;
        rgba[dst..dst + 4].copy_from_slice(&decoded);
        rgba[dst + 3] = 0xFF;
    }

    for y in 1..height {
        left = [0_u8; 3];
        let mut upper_left = [0_u8; 3];
        for x in 0..width {
            let upper_idx = ((y - 1) * width + x) * 4;
            let dst = (y * width + x) * 4;
            let encoded = &data[data_index..data_index + 3];
            data_index += 3;
            let mut cpixel = [0_u8; 3];
            for channel in 0..3 {
                let upper = rgba[upper_idx + channel];
                let prediction = left[channel] as i16 + upper as i16 - upper_left[channel] as i16;
                let prediction = prediction.clamp(0, 255) as u8;
                let value = encoded[channel_offsets[channel]].wrapping_add(prediction);
                cpixel[channel_offsets[channel]] = value;
                upper_left[channel] = upper;
                left[channel] = value;
            }
            let decoded = pixel_format
                .decode_cpixel(&cpixel)
                .map_err(|error| error.to_string())?;
            rgba[dst..dst + 4].copy_from_slice(&decoded);
            rgba[dst + 3] = 0xFF;
        }
    }

    Ok(rgba)
}

pub(super) fn decode_jpeg_to_rgba(data: &[u8], width: u16, height: u16) -> Result<Vec<u8>> {
    let mut decoder = JpegDecoder::new(Cursor::new(data));
    let pixels = decoder
        .decode()
        .map_err(|error| AppError::Other(format!("Decode VNC Tight JPEG failed: {error}")))?;
    let info = decoder
        .info()
        .ok_or_else(|| AppError::Other("VNC Tight JPEG metadata missing".to_string()))?;

    if info.width != width || info.height != height {
        return Err(AppError::Other(format!(
            "VNC Tight JPEG size mismatch: expected {}x{}, got {}x{}",
            width, height, info.width, info.height
        )));
    }

    match info.pixel_format {
        JpegPixelFormat::L8 => {
            let mut rgba = Vec::with_capacity(pixels.len() * 4);
            for value in pixels {
                rgba.extend_from_slice(&[value, value, value, 0xFF]);
            }
            Ok(rgba)
        }
        JpegPixelFormat::RGB24 => {
            let mut rgba = Vec::with_capacity((pixels.len() / 3) * 4);
            for chunk in pixels.chunks(3) {
                rgba.extend_from_slice(&[chunk[0], chunk[1], chunk[2], 0xFF]);
            }
            Ok(rgba)
        }
        JpegPixelFormat::CMYK32 => {
            let mut rgba = Vec::with_capacity((pixels.len() / 4) * 4);
            for chunk in pixels.chunks(4) {
                let c = u16::from(chunk[0]);
                let m = u16::from(chunk[1]);
                let y = u16::from(chunk[2]);
                let k = u16::from(chunk[3]);
                let r = 255_u16.saturating_sub((c + k).min(255)) as u8;
                let g = 255_u16.saturating_sub((m + k).min(255)) as u8;
                let b = 255_u16.saturating_sub((y + k).min(255)) as u8;
                rgba.extend_from_slice(&[r, g, b, 0xFF]);
            }
            Ok(rgba)
        }
        other => Err(AppError::Other(format!(
            "Unsupported VNC Tight JPEG pixel format: {other:?}"
        ))),
    }
}

pub(super) fn decode_png_to_rgba(data: &[u8], width: u16, height: u16) -> Result<Vec<u8>> {
    let decoder = png::Decoder::new(Cursor::new(data));
    let mut reader = decoder
        .read_info()
        .map_err(|error| AppError::Other(format!("Decode VNC Tight PNG header failed: {error}")))?;
    let mut buffer = vec![0; reader.output_buffer_size()];
    let info = reader
        .next_frame(&mut buffer)
        .map_err(|error| AppError::Other(format!("Decode VNC Tight PNG payload failed: {error}")))?;
    if info.width != u32::from(width) || info.height != u32::from(height) {
        return Err(AppError::Other(format!(
            "VNC Tight PNG size mismatch: expected {}x{}, got {}x{}",
            width, height, info.width, info.height
        )));
    }

    let bytes = &buffer[..info.buffer_size()];
    match info.color_type {
        png::ColorType::Rgb => {
            let mut rgba = Vec::with_capacity((bytes.len() / 3) * 4);
            for chunk in bytes.chunks(3) {
                rgba.extend_from_slice(&[chunk[0], chunk[1], chunk[2], 0xFF]);
            }
            Ok(rgba)
        }
        png::ColorType::Rgba => Ok(bytes.to_vec()),
        png::ColorType::Grayscale => {
            let mut rgba = Vec::with_capacity(bytes.len() * 4);
            for value in bytes {
                rgba.extend_from_slice(&[*value, *value, *value, 0xFF]);
            }
            Ok(rgba)
        }
        png::ColorType::GrayscaleAlpha => {
            let mut rgba = Vec::with_capacity((bytes.len() / 2) * 4);
            for chunk in bytes.chunks(2) {
                rgba.extend_from_slice(&[chunk[0], chunk[0], chunk[0], chunk[1]]);
            }
            Ok(rgba)
        }
        png::ColorType::Indexed => Err(AppError::Other(
            "Indexed VNC Tight PNG payloads are not supported".to_string(),
        )),
    }
}

fn repeat_rgba(color: [u8; 4], count: usize) -> Vec<u8> {
    let mut rgba = Vec::with_capacity(count * 4);
    for _ in 0..count {
        rgba.extend_from_slice(&color);
    }
    rgba
}

#[cfg(test)]
mod tests {
    use super::{decode_png_to_rgba, decode_tight_gradient};
    use crate::services::vnc::protocol::PixelFormat;

    #[test]
    fn decode_png_to_rgba_reads_simple_rgba_frame() {
        let mut bytes = Vec::new();
        {
            let mut encoder = png::Encoder::new(&mut bytes, 1, 1);
            encoder.set_color(png::ColorType::Rgba);
            encoder.set_depth(png::BitDepth::Eight);
            let mut writer = encoder.write_header().expect("png header");
            writer
                .write_image_data(&[0x12, 0x34, 0x56, 0x78])
                .expect("png data");
        }

        let rgba = decode_png_to_rgba(&bytes, 1, 1).expect("png should decode");
        assert_eq!(rgba, vec![0x12, 0x34, 0x56, 0x78]);
    }

    #[test]
    fn decode_tight_gradient_respects_little_endian_compact_pixel_order() {
        let rgba = decode_tight_gradient(
            &[0x03, 0x02, 0x01, 0x01, 0x01, 0x01],
            2,
            1,
            PixelFormat::rgba8888(),
        )
        .expect("gradient should decode");

        assert_eq!(rgba, vec![0x01, 0x02, 0x03, 0xFF, 0x02, 0x03, 0x04, 0xFF]);
    }
}
