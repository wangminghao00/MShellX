use serde::{Deserialize, Serialize};

pub const DESKTOP_FRAME_RECORD_VERSION: u8 = 2;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum DesktopFrameRecordKindV2 {
    SurfaceReset,
    FullFrame,
    PatchBatch,
    CursorShape,
}

#[derive(Debug, Clone)]
pub struct DesktopFramePatchRecordV2 {
    pub x: u16,
    pub y: u16,
    pub width: u16,
    pub height: u16,
    pub rgba: Vec<u8>,
}

#[derive(Debug, Clone)]
pub enum DesktopFrameRecordV2 {
    SurfaceReset {
        width: u16,
        height: u16,
    },
    FullFrame {
        width: u16,
        height: u16,
        rgba: Vec<u8>,
    },
    PatchBatch {
        surface_width: u16,
        surface_height: u16,
        patches: Vec<DesktopFramePatchRecordV2>,
    },
    CursorShape {
        x: u16,
        y: u16,
        hotspot_x: u16,
        hotspot_y: u16,
        width: u16,
        height: u16,
        visible: bool,
        rgba: Vec<u8>,
    },
}

impl DesktopFrameRecordV2 {
    #[must_use]
    pub fn kind(&self) -> DesktopFrameRecordKindV2 {
        match self {
            Self::SurfaceReset { .. } => DesktopFrameRecordKindV2::SurfaceReset,
            Self::FullFrame { .. } => DesktopFrameRecordKindV2::FullFrame,
            Self::PatchBatch { .. } => DesktopFrameRecordKindV2::PatchBatch,
            Self::CursorShape { .. } => DesktopFrameRecordKindV2::CursorShape,
        }
    }

    #[must_use]
    pub fn encoded_len(&self) -> usize {
        match self {
            Self::SurfaceReset { .. } => 6,
            Self::FullFrame { rgba, .. } => 10 + rgba.len(),
            Self::PatchBatch { patches, .. } => {
                8 + patches
                    .iter()
                    .map(|patch| 12 + patch.rgba.len())
                    .sum::<usize>()
            }
            Self::CursorShape { rgba, .. } => 19 + rgba.len(),
        }
    }

    pub fn encode_into(&self, bytes: &mut [u8]) -> usize {
        let expected_len = self.encoded_len();
        assert!(
            bytes.len() >= expected_len,
            "DesktopFrameRecordV2::encode_into buffer too small: {} < {}",
            bytes.len(),
            expected_len
        );
        let mut offset = 0;
        bytes[offset] = DESKTOP_FRAME_RECORD_VERSION;
        offset += 1;

        match self {
            Self::SurfaceReset { width, height } => {
                bytes[offset] = 1;
                offset += 1;
                offset = write_u16(bytes, offset, *width);
                offset = write_u16(bytes, offset, *height);
            }
            Self::FullFrame {
                width,
                height,
                rgba,
            } => {
                bytes[offset] = 2;
                offset += 1;
                offset = write_u16(bytes, offset, *width);
                offset = write_u16(bytes, offset, *height);
                offset = write_u32(bytes, offset, rgba.len() as u32);
                bytes[offset..offset + rgba.len()].copy_from_slice(rgba);
                offset += rgba.len();
            }
            Self::PatchBatch {
                surface_width,
                surface_height,
                patches,
            } => {
                bytes[offset] = 3;
                offset += 1;
                offset = write_u16(bytes, offset, *surface_width);
                offset = write_u16(bytes, offset, *surface_height);
                offset = write_u16(bytes, offset, patches.len() as u16);
                for patch in patches {
                    offset = write_u16(bytes, offset, patch.x);
                    offset = write_u16(bytes, offset, patch.y);
                    offset = write_u16(bytes, offset, patch.width);
                    offset = write_u16(bytes, offset, patch.height);
                    offset = write_u32(bytes, offset, patch.rgba.len() as u32);
                    bytes[offset..offset + patch.rgba.len()].copy_from_slice(&patch.rgba);
                    offset += patch.rgba.len();
                }
            }
            Self::CursorShape {
                x,
                y,
                hotspot_x,
                hotspot_y,
                width,
                height,
                visible,
                rgba,
            } => {
                bytes[offset] = 4;
                offset += 1;
                offset = write_u16(bytes, offset, *x);
                offset = write_u16(bytes, offset, *y);
                offset = write_u16(bytes, offset, *hotspot_x);
                offset = write_u16(bytes, offset, *hotspot_y);
                offset = write_u16(bytes, offset, *width);
                offset = write_u16(bytes, offset, *height);
                bytes[offset] = u8::from(*visible);
                offset += 1;
                offset = write_u32(bytes, offset, rgba.len() as u32);
                bytes[offset..offset + rgba.len()].copy_from_slice(rgba);
                offset += rgba.len();
            }
        }

        offset
    }

    #[must_use]
    pub fn encode(&self) -> Vec<u8> {
        let mut bytes = vec![0_u8; self.encoded_len()];
        let written = self.encode_into(&mut bytes);
        debug_assert_eq!(written, bytes.len());
        bytes
    }
}

fn write_u16(bytes: &mut [u8], offset: usize, value: u16) -> usize {
    bytes[offset..offset + 2].copy_from_slice(&value.to_le_bytes());
    offset + 2
}

fn write_u32(bytes: &mut [u8], offset: usize, value: u32) -> usize {
    bytes[offset..offset + 4].copy_from_slice(&value.to_le_bytes());
    offset + 4
}

#[cfg(test)]
mod tests {
    use super::{
        DesktopFramePatchRecordV2, DesktopFrameRecordKindV2, DesktopFrameRecordV2,
        DESKTOP_FRAME_RECORD_VERSION,
    };

    #[test]
    fn surface_reset_encoding_uses_v2_header() {
        let record = DesktopFrameRecordV2::SurfaceReset {
            width: 1920,
            height: 1080,
        };

        assert_eq!(record.kind(), DesktopFrameRecordKindV2::SurfaceReset);
        assert_eq!(
            record.encode(),
            vec![DESKTOP_FRAME_RECORD_VERSION, 1, 0x80, 0x07, 0x38, 0x04,]
        );
    }

    #[test]
    fn patch_batch_encoding_preserves_patch_metadata_and_rgba() {
        let record = DesktopFrameRecordV2::PatchBatch {
            surface_width: 4,
            surface_height: 3,
            patches: vec![DesktopFramePatchRecordV2 {
                x: 1,
                y: 2,
                width: 2,
                height: 1,
                rgba: vec![1, 2, 3, 4, 5, 6, 7, 8],
            }],
        };

        assert_eq!(record.kind(), DesktopFrameRecordKindV2::PatchBatch);
        assert_eq!(
            record.encode(),
            vec![
                DESKTOP_FRAME_RECORD_VERSION,
                3,
                4,
                0,
                3,
                0,
                1,
                0,
                1,
                0,
                2,
                0,
                2,
                0,
                1,
                0,
                8,
                0,
                0,
                0,
                1,
                2,
                3,
                4,
                5,
                6,
                7,
                8,
            ]
        );
    }

    #[test]
    fn cursor_shape_encoding_marks_visibility_and_length() {
        let record = DesktopFrameRecordV2::CursorShape {
            x: 12,
            y: 34,
            hotspot_x: 1,
            hotspot_y: 2,
            width: 3,
            height: 4,
            visible: true,
            rgba: vec![9, 8, 7, 6],
        };

        assert_eq!(record.kind(), DesktopFrameRecordKindV2::CursorShape);
        assert_eq!(
            record.encode(),
            vec![
                DESKTOP_FRAME_RECORD_VERSION,
                4,
                12,
                0,
                34,
                0,
                1,
                0,
                2,
                0,
                3,
                0,
                4,
                0,
                1,
                4,
                0,
                0,
                0,
                9,
                8,
                7,
                6,
            ]
        );
    }

    #[test]
    fn encode_into_matches_owned_encoding_for_full_frame() {
        let record = DesktopFrameRecordV2::FullFrame {
            width: 3,
            height: 2,
            rgba: vec![1, 2, 3, 4, 5, 6, 7, 8],
        };

        let encoded = record.encode();
        let mut reused = vec![0_u8; record.encoded_len()];
        let written = record.encode_into(&mut reused);

        assert_eq!(written, encoded.len());
        assert_eq!(reused, encoded);
    }
}
