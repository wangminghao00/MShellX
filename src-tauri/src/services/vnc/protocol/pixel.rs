use crate::errors::{AppError, Result};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PixelFormat {
    pub bits_per_pixel: u8,
    pub depth: u8,
    pub big_endian: bool,
    pub true_color: bool,
    pub red_max: u16,
    pub green_max: u16,
    pub blue_max: u16,
    pub red_shift: u8,
    pub green_shift: u8,
    pub blue_shift: u8,
}

impl PixelFormat {
    pub fn rgba8888() -> Self {
        Self {
            bits_per_pixel: 32,
            depth: 24,
            big_endian: false,
            true_color: true,
            red_max: 255,
            green_max: 255,
            blue_max: 255,
            red_shift: 16,
            green_shift: 8,
            blue_shift: 0,
        }
    }

    pub fn from_server_init(bytes: [u8; 16]) -> Self {
        Self {
            bits_per_pixel: bytes[0],
            depth: bytes[1],
            big_endian: bytes[2] != 0,
            true_color: bytes[3] != 0,
            red_max: u16::from_be_bytes([bytes[4], bytes[5]]),
            green_max: u16::from_be_bytes([bytes[6], bytes[7]]),
            blue_max: u16::from_be_bytes([bytes[8], bytes[9]]),
            red_shift: bytes[10],
            green_shift: bytes[11],
            blue_shift: bytes[12],
        }
    }

    pub fn as_wire_bytes(&self) -> [u8; 16] {
        let red_max = self.red_max.to_be_bytes();
        let green_max = self.green_max.to_be_bytes();
        let blue_max = self.blue_max.to_be_bytes();
        [
            self.bits_per_pixel,
            self.depth,
            u8::from(self.big_endian),
            u8::from(self.true_color),
            red_max[0],
            red_max[1],
            green_max[0],
            green_max[1],
            blue_max[0],
            blue_max[1],
            self.red_shift,
            self.green_shift,
            self.blue_shift,
            0,
            0,
            0,
        ]
    }

    pub fn bytes_per_pixel(&self) -> usize {
        usize::from(self.bits_per_pixel.max(8)) / 8
    }

    pub fn bytes_per_cpixel(&self) -> usize {
        if self.true_color
            && self.bits_per_pixel == 32
            && self.depth <= 24
            && self.red_max <= 255
            && self.green_max <= 255
            && self.blue_max <= 255
            && (self.uses_least_significant_24_bits() || self.uses_most_significant_24_bits())
        {
            3
        } else {
            self.bytes_per_pixel()
        }
    }

    pub fn label(&self) -> String {
        format!(
            "{} bpp, {}, {}",
            self.bits_per_pixel,
            if self.big_endian {
                "big-endian"
            } else {
                "little-endian"
            },
            if self.true_color {
                "true-color"
            } else {
                "indexed"
            }
        )
    }

    pub fn decode_pixel(&self, bytes: &[u8]) -> Result<[u8; 4]> {
        if !self.true_color {
            return Err(AppError::Other(
                "Indexed VNC pixel formats are not supported yet".to_string(),
            ));
        }

        let bytes_per_pixel = self.bytes_per_pixel();
        if bytes.len() != bytes_per_pixel {
            return Err(AppError::Other(format!(
                "Invalid VNC pixel length: expected {bytes_per_pixel}, got {}",
                bytes.len()
            )));
        }

        let mut raw = [0_u8; 4];
        if self.big_endian {
            raw[4 - bytes_per_pixel..].copy_from_slice(bytes);
            Ok(self.pixel_to_rgba(u32::from_be_bytes(raw)))
        } else {
            raw[..bytes_per_pixel].copy_from_slice(bytes);
            Ok(self.pixel_to_rgba(u32::from_le_bytes(raw)))
        }
    }

    pub fn decode_cpixel(&self, bytes: &[u8]) -> Result<[u8; 4]> {
        if bytes.len() == self.bytes_per_pixel() {
            return self.decode_pixel(bytes);
        }
        if bytes.len() != self.bytes_per_cpixel() {
            return Err(AppError::Other(format!(
                "Invalid VNC compact pixel length: expected {}, got {}",
                self.bytes_per_cpixel(),
                bytes.len()
            )));
        }

        let mut full = [0_u8; 4];
        if self.uses_least_significant_24_bits() {
            if self.big_endian {
                full[1..4].copy_from_slice(bytes);
            } else {
                full[..3].copy_from_slice(bytes);
            }
        } else if self.uses_most_significant_24_bits() {
            if self.big_endian {
                full[..3].copy_from_slice(bytes);
            } else {
                full[1..4].copy_from_slice(bytes);
            }
        } else {
            return Err(AppError::Other(
                "Compact VNC pixels are not supported for this pixel format".to_string(),
            ));
        }

        self.decode_pixel(&full)
    }

    pub(crate) fn compact_rgb_channel_offsets(&self) -> Result<[usize; 3]> {
        if self.bytes_per_cpixel() != 3 {
            return Err(AppError::Other(format!(
                "Compact RGB channel offsets require 3-byte pixels, got {}",
                self.bytes_per_cpixel()
            )));
        }
        if self.red_shift % 8 != 0 || self.green_shift % 8 != 0 || self.blue_shift % 8 != 0 {
            return Err(AppError::Other(
                "Compact RGB channel offsets require byte-aligned channel shifts".to_string(),
            ));
        }

        let offsets = if self.uses_least_significant_24_bits() {
            if self.big_endian {
                [
                    usize::from((16_u8.saturating_sub(self.red_shift)) / 8),
                    usize::from((16_u8.saturating_sub(self.green_shift)) / 8),
                    usize::from((16_u8.saturating_sub(self.blue_shift)) / 8),
                ]
            } else {
                [
                    usize::from(self.red_shift / 8),
                    usize::from(self.green_shift / 8),
                    usize::from(self.blue_shift / 8),
                ]
            }
        } else if self.uses_most_significant_24_bits() {
            if self.big_endian {
                [
                    usize::from((24_u8.saturating_sub(self.red_shift)) / 8),
                    usize::from((24_u8.saturating_sub(self.green_shift)) / 8),
                    usize::from((24_u8.saturating_sub(self.blue_shift)) / 8),
                ]
            } else {
                [
                    usize::from((self.red_shift - 8) / 8),
                    usize::from((self.green_shift - 8) / 8),
                    usize::from((self.blue_shift - 8) / 8),
                ]
            }
        } else {
            return Err(AppError::Other(
                "Compact RGB channel offsets are not supported for this pixel format".to_string(),
            ));
        };

        if offsets.iter().any(|offset| *offset > 2) {
            return Err(AppError::Other(
                "Compact RGB channel offsets resolved out of bounds".to_string(),
            ));
        }

        Ok(offsets)
    }

    fn pixel_to_rgba(&self, pixel: u32) -> [u8; 4] {
        [
            scale_channel(
                (pixel >> self.red_shift) & u32::from(self.red_max),
                self.red_max,
            ),
            scale_channel(
                (pixel >> self.green_shift) & u32::from(self.green_max),
                self.green_max,
            ),
            scale_channel(
                (pixel >> self.blue_shift) & u32::from(self.blue_max),
                self.blue_max,
            ),
            0xFF,
        ]
    }

    fn uses_least_significant_24_bits(&self) -> bool {
        self.red_shift < 24 && self.green_shift < 24 && self.blue_shift < 24
    }

    fn uses_most_significant_24_bits(&self) -> bool {
        self.red_shift >= 8 && self.green_shift >= 8 && self.blue_shift >= 8
    }
}

fn scale_channel(value: u32, max: u16) -> u8 {
    if max == 0 {
        return 0;
    }
    ((value * 255) / u32::from(max)).min(255) as u8
}
