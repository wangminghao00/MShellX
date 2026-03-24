use ironrdp::pdu::input::fast_path::FastPathInputEvent;
use ironrdp::pdu::input::mouse::PointerFlags;
use ironrdp::pdu::input::MousePdu;

use crate::protocols::shared::desktop::{DesktopWorkerClipboardPayload, DesktopWorkerEnvelope};

use super::RdpWorkerInputEvent;

pub(super) fn parse_rdp_input(envelope: &DesktopWorkerEnvelope) -> Option<RdpWorkerInputEvent> {
    let message = envelope.message.as_deref().unwrap_or_default();
    if let Some(rest) = message.strip_prefix("pointer:") {
        let (coords, button_part) = rest.split_once(":buttons=")?;
        let (x_raw, y_raw) = coords.split_once(':')?;
        let x = x_raw.parse::<u16>().ok()?;
        let y = y_raw.parse::<u16>().ok()?;
        let buttons = button_part.parse::<u8>().ok()? & 0b0000_0111;
        return Some(RdpWorkerInputEvent::Pointer { x, y, buttons });
    }

    if let Some(rest) = message.strip_prefix("key:") {
        let (state, key) = rest.split_once(':')?;
        let down = match state {
            "down" => true,
            "up" => false,
            _ => return None,
        };
        return Some(RdpWorkerInputEvent::Key {
            key: key.to_string(),
            down,
        });
    }

    if message.contains("clipboard") {
        if let Ok(payload) = envelope.parse_payload::<DesktopWorkerClipboardPayload>() {
            return Some(RdpWorkerInputEvent::Clipboard { text: payload.text });
        }
        return Some(RdpWorkerInputEvent::Clipboard { text: None });
    }

    None
}

pub(super) fn map_pointer_events(
    previous: u8,
    current: u8,
    x: u16,
    y: u16,
) -> Vec<FastPathInputEvent> {
    let previous = previous & 0b0000_0111;
    let current = current & 0b0000_0111;
    let mut events = vec![FastPathInputEvent::MouseEvent(MousePdu {
        flags: PointerFlags::MOVE,
        number_of_wheel_rotation_units: 0,
        x_position: x,
        y_position: y,
    })];
    let changes = previous ^ current;
    for (mask, flag) in [
        (1_u8, PointerFlags::LEFT_BUTTON),
        (2_u8, PointerFlags::RIGHT_BUTTON),
        (4_u8, PointerFlags::MIDDLE_BUTTON_OR_WHEEL),
    ] {
        if changes & mask == 0 {
            continue;
        }
        let mut flags = flag;
        if current & mask != 0 {
            flags |= PointerFlags::DOWN;
        }
        events.push(FastPathInputEvent::MouseEvent(MousePdu {
            flags,
            number_of_wheel_rotation_units: 0,
            x_position: x,
            y_position: y,
        }));
    }
    events
}

pub(super) fn map_key_to_scan_code(key: &str) -> Option<(u8, bool)> {
    let normalized = key.trim();
    let lower = normalized.to_ascii_lowercase();
    let single = lower.chars().next().filter(|_| lower.len() == 1);
    if let Some(ch) = single {
        let code = match ch {
            '1' => 0x02,
            '2' => 0x03,
            '3' => 0x04,
            '4' => 0x05,
            '5' => 0x06,
            '6' => 0x07,
            '7' => 0x08,
            '8' => 0x09,
            '9' => 0x0A,
            '0' => 0x0B,
            'q' => 0x10,
            'w' => 0x11,
            'e' => 0x12,
            'r' => 0x13,
            't' => 0x14,
            'y' => 0x15,
            'u' => 0x16,
            'i' => 0x17,
            'o' => 0x18,
            'p' => 0x19,
            'a' => 0x1E,
            's' => 0x1F,
            'd' => 0x20,
            'f' => 0x21,
            'g' => 0x22,
            'h' => 0x23,
            'j' => 0x24,
            'k' => 0x25,
            'l' => 0x26,
            'z' => 0x2C,
            'x' => 0x2D,
            'c' => 0x2E,
            'v' => 0x2F,
            'b' => 0x30,
            'n' => 0x31,
            'm' => 0x32,
            '-' => 0x0C,
            '=' => 0x0D,
            '[' => 0x1A,
            ']' => 0x1B,
            ';' => 0x27,
            '\'' => 0x28,
            ',' => 0x33,
            '.' => 0x34,
            '/' => 0x35,
            '\\' => 0x2B,
            '`' => 0x29,
            ' ' => 0x39,
            _ => return None,
        };
        return Some((code, false));
    }

    match normalized {
        "Enter" => Some((0x1C, false)),
        "NumpadEnter" => Some((0x1C, true)),
        "Escape" => Some((0x01, false)),
        "Backspace" => Some((0x0E, false)),
        "Tab" => Some((0x0F, false)),
        "ShiftLeft" => Some((0x2A, false)),
        "ShiftRight" => Some((0x36, false)),
        "ControlLeft" => Some((0x1D, false)),
        "ControlRight" => Some((0x1D, true)),
        "AltLeft" => Some((0x38, false)),
        "AltRight" => Some((0x38, true)),
        "MetaLeft" => Some((0x5B, true)),
        "MetaRight" => Some((0x5C, true)),
        "Insert" => Some((0x52, true)),
        "Delete" => Some((0x53, true)),
        "Home" => Some((0x47, true)),
        "End" => Some((0x4F, true)),
        "PageUp" => Some((0x49, true)),
        "PageDown" => Some((0x51, true)),
        "ArrowUp" => Some((0x48, true)),
        "ArrowDown" => Some((0x50, true)),
        "ArrowLeft" => Some((0x4B, true)),
        "ArrowRight" => Some((0x4D, true)),
        "F1" => Some((0x3B, false)),
        "F2" => Some((0x3C, false)),
        "F3" => Some((0x3D, false)),
        "F4" => Some((0x3E, false)),
        "F5" => Some((0x3F, false)),
        "F6" => Some((0x40, false)),
        "F7" => Some((0x41, false)),
        "F8" => Some((0x42, false)),
        "F9" => Some((0x43, false)),
        "F10" => Some((0x44, false)),
        "F11" => Some((0x57, false)),
        "F12" => Some((0x58, false)),
        _ => None,
    }
}
