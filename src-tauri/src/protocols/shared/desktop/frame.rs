use serde::{Deserialize, Serialize};

pub const DESKTOP_FRAME_RECORD_VERSION: u8 = 3;
const DESKTOP_FRAME_HEADER_LEN: usize = 22;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum DesktopFrameRecordKindV2 {
    SurfaceReset,
    FullFrame,
    FullFrameChunk,
    PatchBatch,
    CursorShape,
    FrameEnd,
}

#[derive(Debug, Clone)]
pub struct DesktopFramePatchRecordV2 {
    pub x: u16,
    pub y: u16,
    pub width: u16,
    pub height: u16,
    pub rgba: Vec<u8>,
}

#[derive(Debug, Clone, Copy)]
pub struct DesktopFramePatchRef<'a> {
    pub x: u16,
    pub y: u16,
    pub width: u16,
    pub height: u16,
    pub rgba: &'a [u8],
}

#[derive(Debug, Clone, Copy)]
pub enum DesktopFrameRecordRef<'a> {
    SurfaceReset {
        width: u16,
        height: u16,
    },
    FullFrame {
        width: u16,
        height: u16,
        rgba: &'a [u8],
    },
    FullFrameChunk {
        width: u16,
        height: u16,
        total_len: u32,
        offset: u32,
        rgba: &'a [u8],
    },
    PatchBatch {
        surface_width: u16,
        surface_height: u16,
        patches: &'a [DesktopFramePatchRef<'a>],
    },
    CursorShape {
        x: u16,
        y: u16,
        hotspot_x: u16,
        hotspot_y: u16,
        width: u16,
        height: u16,
        visible: bool,
        rgba: &'a [u8],
    },
    FrameEnd {
        frame_kind: DesktopFrameRecordKindV2,
    },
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
    FullFrameChunk {
        width: u16,
        height: u16,
        total_len: u32,
        offset: u32,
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
    FrameEnd {
        frame_kind: DesktopFrameRecordKindV2,
    },
}

impl DesktopFrameRecordV2 {
    #[must_use]
    pub fn kind(&self) -> DesktopFrameRecordKindV2 {
        match self {
            Self::SurfaceReset { .. } => DesktopFrameRecordKindV2::SurfaceReset,
            Self::FullFrame { .. } => DesktopFrameRecordKindV2::FullFrame,
            Self::FullFrameChunk { .. } => DesktopFrameRecordKindV2::FullFrameChunk,
            Self::PatchBatch { .. } => DesktopFrameRecordKindV2::PatchBatch,
            Self::CursorShape { .. } => DesktopFrameRecordKindV2::CursorShape,
            Self::FrameEnd { .. } => DesktopFrameRecordKindV2::FrameEnd,
        }
    }

    #[must_use]
    pub fn encoded_len(&self) -> usize {
        match self {
            Self::SurfaceReset { .. } => DESKTOP_FRAME_HEADER_LEN + 4,
            Self::FullFrame { rgba, .. } => DESKTOP_FRAME_HEADER_LEN + 8 + rgba.len(),
            Self::FullFrameChunk { rgba, .. } => DESKTOP_FRAME_HEADER_LEN + 16 + rgba.len(),
            Self::PatchBatch { patches, .. } => {
                DESKTOP_FRAME_HEADER_LEN
                    + 6
                    + patches
                        .iter()
                        .map(|patch| 12 + patch.rgba.len())
                        .sum::<usize>()
            }
            Self::CursorShape { rgba, .. } => DESKTOP_FRAME_HEADER_LEN + 17 + rgba.len(),
            Self::FrameEnd { .. } => DESKTOP_FRAME_HEADER_LEN + 1,
        }
    }

    pub fn encode_into_with_header(
        &self,
        bytes: &mut [u8],
        sequence: u64,
        surface_generation: u64,
    ) -> usize {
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
        offset = write_u64(bytes, offset, sequence);
        offset = write_u64(bytes, offset, surface_generation);
        bytes[offset] = self.kind_code();
        offset += 1;
        offset = write_u32(bytes, offset, self.payload_len() as u32);

        match self {
            Self::SurfaceReset { width, height } => {
                offset = write_u16(bytes, offset, *width);
                offset = write_u16(bytes, offset, *height);
            }
            Self::FullFrame {
                width,
                height,
                rgba,
            } => {
                offset = write_u16(bytes, offset, *width);
                offset = write_u16(bytes, offset, *height);
                offset = write_u32(bytes, offset, rgba.len() as u32);
                bytes[offset..offset + rgba.len()].copy_from_slice(rgba);
                offset += rgba.len();
            }
            Self::FullFrameChunk {
                width,
                height,
                total_len,
                offset: chunk_offset,
                rgba,
            } => {
                offset = write_u16(bytes, offset, *width);
                offset = write_u16(bytes, offset, *height);
                offset = write_u32(bytes, offset, *total_len);
                offset = write_u32(bytes, offset, *chunk_offset);
                offset = write_u32(bytes, offset, rgba.len() as u32);
                bytes[offset..offset + rgba.len()].copy_from_slice(rgba);
                offset += rgba.len();
            }
            Self::PatchBatch {
                surface_width,
                surface_height,
                patches,
            } => {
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
            Self::FrameEnd { frame_kind } => {
                bytes[offset] = frame_kind.kind_code();
                offset += 1;
            }
        }

        offset
    }

    #[must_use]
    pub fn encode(&self, sequence: u64, surface_generation: u64) -> Vec<u8> {
        let mut bytes = vec![0_u8; self.encoded_len()];
        let written = self.encode_into_with_header(&mut bytes, sequence, surface_generation);
        debug_assert_eq!(written, bytes.len());
        bytes
    }

    fn kind_code(&self) -> u8 {
        match self {
            Self::SurfaceReset { .. } => 1,
            Self::FullFrame { .. } => 2,
            Self::FullFrameChunk { .. } => 3,
            Self::PatchBatch { .. } => 4,
            Self::CursorShape { .. } => 5,
            Self::FrameEnd { .. } => 6,
        }
    }

    fn payload_len(&self) -> usize {
        match self {
            Self::SurfaceReset { .. } => 4,
            Self::FullFrame { rgba, .. } => 8 + rgba.len(),
            Self::FullFrameChunk { rgba, .. } => 16 + rgba.len(),
            Self::PatchBatch { patches, .. } => {
                6 + patches
                    .iter()
                    .map(|patch| 12 + patch.rgba.len())
                    .sum::<usize>()
            }
            Self::CursorShape { rgba, .. } => 17 + rgba.len(),
            Self::FrameEnd { .. } => 1,
        }
    }
}

impl DesktopFramePatchRecordV2 {
    #[must_use]
    pub fn as_ref(&self) -> DesktopFramePatchRef<'_> {
        DesktopFramePatchRef {
            x: self.x,
            y: self.y,
            width: self.width,
            height: self.height,
            rgba: &self.rgba,
        }
    }
}

impl<'a> DesktopFrameRecordRef<'a> {
    #[must_use]
    pub fn kind(&self) -> DesktopFrameRecordKindV2 {
        match self {
            Self::SurfaceReset { .. } => DesktopFrameRecordKindV2::SurfaceReset,
            Self::FullFrame { .. } => DesktopFrameRecordKindV2::FullFrame,
            Self::FullFrameChunk { .. } => DesktopFrameRecordKindV2::FullFrameChunk,
            Self::PatchBatch { .. } => DesktopFrameRecordKindV2::PatchBatch,
            Self::CursorShape { .. } => DesktopFrameRecordKindV2::CursorShape,
            Self::FrameEnd { .. } => DesktopFrameRecordKindV2::FrameEnd,
        }
    }

    #[must_use]
    pub fn encoded_len(&self) -> usize {
        match self {
            Self::SurfaceReset { .. } => DESKTOP_FRAME_HEADER_LEN + 4,
            Self::FullFrame { rgba, .. } => DESKTOP_FRAME_HEADER_LEN + 8 + rgba.len(),
            Self::FullFrameChunk { rgba, .. } => DESKTOP_FRAME_HEADER_LEN + 16 + rgba.len(),
            Self::PatchBatch { patches, .. } => {
                DESKTOP_FRAME_HEADER_LEN
                    + 6
                    + patches
                        .iter()
                        .map(|patch| 12 + patch.rgba.len())
                        .sum::<usize>()
            }
            Self::CursorShape { rgba, .. } => DESKTOP_FRAME_HEADER_LEN + 17 + rgba.len(),
            Self::FrameEnd { .. } => DESKTOP_FRAME_HEADER_LEN + 1,
        }
    }

    pub fn encode_into(&self, bytes: &mut [u8], sequence: u64, surface_generation: u64) -> usize {
        let expected_len = self.encoded_len();
        assert!(
            bytes.len() >= expected_len,
            "DesktopFrameRecordRef::encode_into buffer too small: {} < {}",
            bytes.len(),
            expected_len
        );
        let mut offset = 0;
        bytes[offset] = DESKTOP_FRAME_RECORD_VERSION;
        offset += 1;
        offset = write_u64(bytes, offset, sequence);
        offset = write_u64(bytes, offset, surface_generation);
        bytes[offset] = self.kind_code();
        offset += 1;
        offset = write_u32(bytes, offset, self.payload_len() as u32);

        match self {
            Self::SurfaceReset { width, height } => {
                offset = write_u16(bytes, offset, *width);
                offset = write_u16(bytes, offset, *height);
            }
            Self::FullFrame {
                width,
                height,
                rgba,
            } => {
                offset = write_u16(bytes, offset, *width);
                offset = write_u16(bytes, offset, *height);
                offset = write_u32(bytes, offset, rgba.len() as u32);
                bytes[offset..offset + rgba.len()].copy_from_slice(rgba);
                offset += rgba.len();
            }
            Self::FullFrameChunk {
                width,
                height,
                total_len,
                offset: chunk_offset,
                rgba,
            } => {
                offset = write_u16(bytes, offset, *width);
                offset = write_u16(bytes, offset, *height);
                offset = write_u32(bytes, offset, *total_len);
                offset = write_u32(bytes, offset, *chunk_offset);
                offset = write_u32(bytes, offset, rgba.len() as u32);
                bytes[offset..offset + rgba.len()].copy_from_slice(rgba);
                offset += rgba.len();
            }
            Self::PatchBatch {
                surface_width,
                surface_height,
                patches,
            } => {
                offset = write_u16(bytes, offset, *surface_width);
                offset = write_u16(bytes, offset, *surface_height);
                offset = write_u16(bytes, offset, patches.len() as u16);
                for patch in *patches {
                    offset = write_u16(bytes, offset, patch.x);
                    offset = write_u16(bytes, offset, patch.y);
                    offset = write_u16(bytes, offset, patch.width);
                    offset = write_u16(bytes, offset, patch.height);
                    offset = write_u32(bytes, offset, patch.rgba.len() as u32);
                    bytes[offset..offset + patch.rgba.len()].copy_from_slice(patch.rgba);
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
            Self::FrameEnd { frame_kind } => {
                bytes[offset] = frame_kind.kind_code();
                offset += 1;
            }
        }

        offset
    }

    fn kind_code(&self) -> u8 {
        match self {
            Self::SurfaceReset { .. } => 1,
            Self::FullFrame { .. } => 2,
            Self::FullFrameChunk { .. } => 3,
            Self::PatchBatch { .. } => 4,
            Self::CursorShape { .. } => 5,
            Self::FrameEnd { .. } => 6,
        }
    }

    fn payload_len(&self) -> usize {
        match self {
            Self::SurfaceReset { .. } => 4,
            Self::FullFrame { rgba, .. } => 8 + rgba.len(),
            Self::FullFrameChunk { rgba, .. } => 16 + rgba.len(),
            Self::PatchBatch { patches, .. } => {
                6 + patches
                    .iter()
                    .map(|patch| 12 + patch.rgba.len())
                    .sum::<usize>()
            }
            Self::CursorShape { rgba, .. } => 17 + rgba.len(),
            Self::FrameEnd { .. } => 1,
        }
    }
}

impl DesktopFrameRecordKindV2 {
    #[must_use]
    pub fn kind_code(self) -> u8 {
        match self {
            Self::SurfaceReset => 1,
            Self::FullFrame => 2,
            Self::FullFrameChunk => 3,
            Self::PatchBatch => 4,
            Self::CursorShape => 5,
            Self::FrameEnd => 6,
        }
    }
}

fn write_u16(bytes: &mut [u8], offset: usize, value: u16) -> usize {
    bytes[offset..offset + 2].copy_from_slice(&value.to_le_bytes());
    offset + 2
}

fn write_u64(bytes: &mut [u8], offset: usize, value: u64) -> usize {
    bytes[offset..offset + 8].copy_from_slice(&value.to_le_bytes());
    offset + 8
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

        let encoded = record.encode(7, 3);

        assert_eq!(record.kind(), DesktopFrameRecordKindV2::SurfaceReset);
        assert_eq!(encoded[0], DESKTOP_FRAME_RECORD_VERSION);
        assert_eq!(u64::from_le_bytes(encoded[1..9].try_into().unwrap()), 7);
        assert_eq!(u64::from_le_bytes(encoded[9..17].try_into().unwrap()), 3);
        assert_eq!(encoded[17], 1);
        assert_eq!(u32::from_le_bytes(encoded[18..22].try_into().unwrap()), 4);
        assert_eq!(
            u16::from_le_bytes(encoded[22..24].try_into().unwrap()),
            1920
        );
        assert_eq!(
            u16::from_le_bytes(encoded[24..26].try_into().unwrap()),
            1080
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

        let encoded = record.encode(2, 9);

        assert_eq!(record.kind(), DesktopFrameRecordKindV2::PatchBatch);
        assert_eq!(encoded[0], DESKTOP_FRAME_RECORD_VERSION);
        assert_eq!(u64::from_le_bytes(encoded[1..9].try_into().unwrap()), 2);
        assert_eq!(u64::from_le_bytes(encoded[9..17].try_into().unwrap()), 9);
        assert_eq!(encoded[17], 4);
        assert_eq!(u16::from_le_bytes(encoded[22..24].try_into().unwrap()), 4);
        assert_eq!(u16::from_le_bytes(encoded[24..26].try_into().unwrap()), 3);
        assert_eq!(u16::from_le_bytes(encoded[26..28].try_into().unwrap()), 1);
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

        let encoded = record.encode(5, 11);

        assert_eq!(record.kind(), DesktopFrameRecordKindV2::CursorShape);
        assert_eq!(encoded[0], DESKTOP_FRAME_RECORD_VERSION);
        assert_eq!(u64::from_le_bytes(encoded[1..9].try_into().unwrap()), 5);
        assert_eq!(u64::from_le_bytes(encoded[9..17].try_into().unwrap()), 11);
        assert_eq!(encoded[17], 5);
        assert_eq!(u16::from_le_bytes(encoded[22..24].try_into().unwrap()), 12);
        assert_eq!(u16::from_le_bytes(encoded[24..26].try_into().unwrap()), 34);
        assert_eq!(u16::from_le_bytes(encoded[30..32].try_into().unwrap()), 3);
        assert_eq!(u16::from_le_bytes(encoded[32..34].try_into().unwrap()), 4);
        assert_eq!(encoded[34], 1);
    }

    #[test]
    fn encode_into_matches_owned_encoding_for_full_frame() {
        let record = DesktopFrameRecordV2::FullFrame {
            width: 3,
            height: 2,
            rgba: vec![1, 2, 3, 4, 5, 6, 7, 8],
        };

        let encoded = record.encode(13, 21);
        let mut reused = vec![0_u8; record.encoded_len()];
        let written = record.encode_into_with_header(&mut reused, 13, 21);

        assert_eq!(written, encoded.len());
        assert_eq!(reused, encoded);
    }
}
