use tokio::io::{AsyncReadExt, AsyncWriteExt};

use crate::errors::{AppError, Result};

use super::{PixelFormat, VncStream};

pub(crate) async fn handle_server_cut_text(stream: &mut VncStream) -> Result<String> {
    let mut padding = [0_u8; 3];
    stream
        .read_exact(&mut padding)
        .await
        .map_err(|error| AppError::Other(format!("Read VNC cut text padding failed: {error}")))?;
    let length = stream
        .read_u32()
        .await
        .map_err(|error| AppError::Other(format!("Read VNC cut text length failed: {error}")))?;
    let mut buffer = vec![0_u8; length as usize];
    stream
        .read_exact(&mut buffer)
        .await
        .map_err(|error| AppError::Other(format!("Read VNC cut text failed: {error}")))?;
    Ok(String::from_utf8_lossy(&buffer).to_string())
}

pub(crate) async fn handle_set_color_map_entries(stream: &mut VncStream) -> Result<()> {
    let _ = stream
        .read_u8()
        .await
        .map_err(|error| AppError::Other(format!("Read VNC color-map padding failed: {error}")))?;
    let _ = stream
        .read_u16()
        .await
        .map_err(|error| AppError::Other(format!("Read VNC color-map first-color failed: {error}")))?;
    let count = stream
        .read_u16()
        .await
        .map_err(|error| AppError::Other(format!("Read VNC color-map count failed: {error}")))?;
    let bytes_len = usize::from(count) * 6;
    let mut entries = vec![0_u8; bytes_len];
    stream
        .read_exact(&mut entries)
        .await
        .map_err(|error| AppError::Other(format!("Read VNC color-map entries failed: {error}")))?;
    Ok(())
}

pub(crate) async fn write_pointer_event(
    stream: &mut VncStream,
    x: u16,
    y: u16,
    buttons: u8,
) -> Result<()> {
    stream
        .write_u8(5)
        .await
        .map_err(|error| AppError::Other(format!("Write VNC pointer type failed: {error}")))?;
    stream
        .write_u8(buttons)
        .await
        .map_err(|error| AppError::Other(format!("Write VNC button mask failed: {error}")))?;
    stream
        .write_u16(x)
        .await
        .map_err(|error| AppError::Other(format!("Write VNC pointer x failed: {error}")))?;
    stream
        .write_u16(y)
        .await
        .map_err(|error| AppError::Other(format!("Write VNC pointer y failed: {error}")))?;
    Ok(())
}

pub(crate) async fn write_key_event(stream: &mut VncStream, key: &str, down: bool) -> Result<()> {
    let keysym = key_to_keysym(key);
    stream
        .write_u8(4)
        .await
        .map_err(|error| AppError::Other(format!("Write VNC key type failed: {error}")))?;
    stream
        .write_u8(if down { 1 } else { 0 })
        .await
        .map_err(|error| AppError::Other(format!("Write VNC key flag failed: {error}")))?;
    stream
        .write_u16(0)
        .await
        .map_err(|error| AppError::Other(format!("Write VNC key padding failed: {error}")))?;
    stream
        .write_u32(keysym)
        .await
        .map_err(|error| AppError::Other(format!("Write VNC keysym failed: {error}")))?;
    Ok(())
}

pub(crate) async fn write_client_cut_text(stream: &mut VncStream, text: &str) -> Result<()> {
    stream
        .write_u8(6)
        .await
        .map_err(|error| AppError::Other(format!("Write VNC clipboard type failed: {error}")))?;
    stream
        .write_all(&[0, 0, 0])
        .await
        .map_err(|error| AppError::Other(format!("Write VNC clipboard padding failed: {error}")))?;
    stream
        .write_u32(text.len() as u32)
        .await
        .map_err(|error| AppError::Other(format!("Write VNC clipboard length failed: {error}")))?;
    stream
        .write_all(text.as_bytes())
        .await
        .map_err(|error| AppError::Other(format!("Write VNC clipboard text failed: {error}")))?;
    Ok(())
}

pub(crate) async fn send_framebuffer_update_request(
    stream: &mut VncStream,
    incremental: bool,
    x: u16,
    y: u16,
    width: u16,
    height: u16,
) -> Result<()> {
    stream.write_u8(3).await.map_err(|error| {
        AppError::Other(format!(
            "Write VNC framebuffer request type failed: {error}"
        ))
    })?;
    stream
        .write_u8(if incremental { 1 } else { 0 })
        .await
        .map_err(|error| {
            AppError::Other(format!(
                "Write VNC framebuffer incremental flag failed: {error}"
            ))
        })?;
    stream
        .write_u16(x)
        .await
        .map_err(|error| AppError::Other(format!("Write VNC framebuffer x failed: {error}")))?;
    stream
        .write_u16(y)
        .await
        .map_err(|error| AppError::Other(format!("Write VNC framebuffer y failed: {error}")))?;
    stream
        .write_u16(width)
        .await
        .map_err(|error| AppError::Other(format!("Write VNC framebuffer width failed: {error}")))?;
    stream.write_u16(height).await.map_err(|error| {
        AppError::Other(format!("Write VNC framebuffer height failed: {error}"))
    })?;
    Ok(())
}

pub(crate) async fn send_set_desktop_size(
    stream: &mut VncStream,
    width: u16,
    height: u16,
) -> Result<()> {
    let payload = encode_set_desktop_size_message(width, height);
    stream
        .write_all(&payload)
        .await
        .map_err(|error| AppError::Other(format!("Write VNC set-desktop-size payload failed: {error}")))?;
    Ok(())
}

pub(crate) fn encode_set_desktop_size_message(width: u16, height: u16) -> Vec<u8> {
    let mut payload = Vec::with_capacity(20);
    payload.push(251);
    payload.push(0);
    payload.extend_from_slice(&width.to_be_bytes());
    payload.extend_from_slice(&height.to_be_bytes());
    payload.push(1);
    payload.extend_from_slice(&[0, 0, 0]);
    payload.extend_from_slice(&0_u32.to_be_bytes());
    payload.extend_from_slice(&0_u16.to_be_bytes());
    payload.extend_from_slice(&0_u16.to_be_bytes());
    payload.extend_from_slice(&width.to_be_bytes());
    payload.extend_from_slice(&height.to_be_bytes());
    payload.extend_from_slice(&0_u32.to_be_bytes());
    payload
}

#[cfg(test)]
mod tests {
    use super::encode_set_desktop_size_message;

    #[test]
    fn set_desktop_size_message_encodes_single_screen_layout() {
        let encoded = encode_set_desktop_size_message(1920, 1080);

        assert_eq!(encoded[0], 251);
        assert_eq!(encoded[1], 0);
        assert_eq!(&encoded[2..4], &1920_u16.to_be_bytes());
        assert_eq!(&encoded[4..6], &1080_u16.to_be_bytes());
        assert_eq!(encoded[6], 1);
        assert_eq!(&encoded[7..10], &[0, 0, 0]);
        assert_eq!(&encoded[10..14], &0_u32.to_be_bytes());
        assert_eq!(&encoded[14..16], &0_u16.to_be_bytes());
        assert_eq!(&encoded[16..18], &0_u16.to_be_bytes());
        assert_eq!(&encoded[18..20], &1920_u16.to_be_bytes());
        assert_eq!(&encoded[20..22], &1080_u16.to_be_bytes());
        assert_eq!(&encoded[22..26], &0_u32.to_be_bytes());
    }
}

pub(super) async fn send_set_pixel_format(
    stream: &mut VncStream,
    pixel_format: &PixelFormat,
) -> Result<()> {
    stream.write_u8(0).await.map_err(|error| {
        AppError::Other(format!("Write VNC set-pixel-format type failed: {error}"))
    })?;
    stream.write_all(&[0, 0, 0]).await.map_err(|error| {
        AppError::Other(format!(
            "Write VNC set-pixel-format padding failed: {error}"
        ))
    })?;
    stream
        .write_all(&pixel_format.as_wire_bytes())
        .await
        .map_err(|error| AppError::Other(format!("Write VNC pixel format failed: {error}")))?;
    Ok(())
}

pub(crate) async fn send_set_encodings(stream: &mut VncStream, encodings: &[i32]) -> Result<()> {
    stream.write_u8(2).await.map_err(|error| {
        AppError::Other(format!("Write VNC set-encodings type failed: {error}"))
    })?;
    stream
        .write_u8(0)
        .await
        .map_err(|error| AppError::Other(format!("Write VNC set-encodings pad failed: {error}")))?;
    stream
        .write_u16(encodings.len() as u16)
        .await
        .map_err(|error| {
            AppError::Other(format!("Write VNC set-encodings count failed: {error}"))
        })?;
    for encoding in encodings {
        stream
            .write_i32(*encoding)
            .await
            .map_err(|error| AppError::Other(format!("Write VNC encoding failed: {error}")))?;
    }
    Ok(())
}

pub(super) fn key_to_keysym(key: &str) -> u32 {
    match key {
        "Enter" => 0xFF0D,
        "NumpadEnter" => 0xFF8D,
        "Tab" => 0xFF09,
        "ISO_Left_Tab" => 0xFE20,
        "Backspace" => 0xFF08,
        "Escape" => 0xFF1B,
        "ArrowUp" => 0xFF52,
        "ArrowDown" => 0xFF54,
        "ArrowLeft" => 0xFF51,
        "ArrowRight" => 0xFF53,
        "Shift" => 0xFFE1,
        "ShiftLeft" => 0xFFE1,
        "ShiftRight" => 0xFFE2,
        "Control" => 0xFFE3,
        "ControlLeft" => 0xFFE3,
        "ControlRight" => 0xFFE4,
        "Alt" => 0xFFE9,
        "AltLeft" => 0xFFE9,
        "AltRight" => 0xFFEA,
        "Meta" => 0xFFE7,
        "MetaLeft" => 0xFFE7,
        "MetaRight" => 0xFFE8,
        "Menu" => 0xFF67,
        "MediaPlayPause" => 0x1008FF14,
        "MediaStop" => 0x1008FF15,
        "MediaTrackPrevious" => 0x1008FF16,
        "MediaTrackNext" => 0x1008FF17,
        "LaunchMediaPlayer" => 0x1008FF32,
        "AudioVolumeDown" => 0x1008FF11,
        "AudioVolumeUp" => 0x1008FF13,
        "AudioVolumeMute" => 0x1008FF12,
        "Delete" => 0xFFFF,
        "Home" => 0xFF50,
        "End" => 0xFF57,
        "PageUp" => 0xFF55,
        "PageDown" => 0xFF56,
        "Insert" => 0xFF63,
        "Clear" => 0xFF0B,
        "Select" => 0xFF60,
        "Execute" => 0xFF62,
        "Help" => 0xFF6A,
        "Pause" => 0xFF13,
        "PrintScreen" => 0xFF61,
        "ScrollLock" => 0xFF14,
        "CapsLock" => 0xFFE5,
        "NumLock" => 0xFF7F,
        "F1" => 0xFFBE,
        "F2" => 0xFFBF,
        "F3" => 0xFFC0,
        "F4" => 0xFFC1,
        "F5" => 0xFFC2,
        "F6" => 0xFFC3,
        "F7" => 0xFFC4,
        "F8" => 0xFFC5,
        "F9" => 0xFFC6,
        "F10" => 0xFFC7,
        "F11" => 0xFFC8,
        "F12" => 0xFFC9,
        "Numpad0" => 0xFFB0,
        "Numpad1" => 0xFFB1,
        "Numpad2" => 0xFFB2,
        "Numpad3" => 0xFFB3,
        "Numpad4" => 0xFFB4,
        "Numpad5" => 0xFFB5,
        "Numpad6" => 0xFFB6,
        "Numpad7" => 0xFFB7,
        "Numpad8" => 0xFFB8,
        "Numpad9" => 0xFFB9,
        "NumpadDecimal" => 0xFFAE,
        "NumpadAdd" => 0xFFAB,
        "NumpadSubtract" => 0xFFAD,
        "NumpadMultiply" => 0xFFAA,
        "NumpadDivide" => 0xFFAF,
        "NumpadEqual" => 0xFFBD,
        "NumpadSeparator" => 0xFFAC,
        " " => 0x20,
        _ if key.len() == 1 => key.chars().next().map(u32::from).unwrap_or(0),
        _ => 0,
    }
}

pub(super) async fn read_vnc_reason(stream: &mut VncStream) -> Result<String> {
    let length = stream
        .read_u32()
        .await
        .map_err(|error| AppError::Other(format!("Read VNC reason length failed: {error}")))?;
    let mut buffer = vec![0_u8; length as usize];
    stream
        .read_exact(&mut buffer)
        .await
        .map_err(|error| AppError::Other(format!("Read VNC reason failed: {error}")))?;
    Ok(String::from_utf8_lossy(&buffer).to_string())
}
