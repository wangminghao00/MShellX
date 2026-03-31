mod apply;
mod cursor;
mod region;
#[cfg(test)]
mod tests;
mod types;

use crate::errors::Result;
use crate::protocols::shared::desktop::{
    DesktopCursorMetadata, DesktopFrameRecordV2, VncCursorMode,
};

use self::apply::{apply_copy_rectangle, apply_raw_rectangle, crop_region_rgba};
use self::cursor::{overlay_cursor, overlay_dot_cursor, CursorState};
use self::region::clip_region_to_framebuffer;
pub use self::region::{union_region, FramebufferRegion};
pub use self::types::{CopyRectangle, CursorShape, FramebufferUpdate, RawRectangle};
use super::protocol::PixelFormat;

#[derive(Debug, Clone)]
pub struct VncFramebuffer {
    width: u16,
    height: u16,
    rgba: Vec<u8>,
    cursor: Option<CursorState>,
}

impl VncFramebuffer {
    pub fn new(width: u16, height: u16) -> Self {
        let len = usize::from(width) * usize::from(height) * 4;
        Self {
            width,
            height,
            rgba: vec![0; len],
            cursor: None,
        }
    }

    pub fn resize(&mut self, width: u16, height: u16) {
        let len = usize::from(width) * usize::from(height) * 4;
        self.width = width;
        self.height = height;
        self.rgba = vec![0; len];
    }

    pub fn apply_update(
        &mut self,
        update: &FramebufferUpdate,
        pixel_format: &PixelFormat,
    ) -> Result<()> {
        if let Some((width, height)) = update.desktop_size {
            self.resize(width, height);
        }

        for rect in &update.raw_rectangles {
            apply_raw_rectangle(&mut self.rgba, self.width, self.height, rect, pixel_format)?;
        }

        for rect in &update.copy_rectangles {
            apply_copy_rectangle(&mut self.rgba, self.width, self.height, rect)?;
        }

        if let Some(cursor_shape) = &update.cursor_shape {
            let position = self.cursor.as_ref().and_then(|cursor| cursor.position);
            self.cursor = Some(CursorState::from_shape(cursor_shape, position)?);
        }

        if let Some((x, y)) = update.cursor_position {
            self.update_cursor_position(x, y);
        }

        Ok(())
    }

    pub fn width(&self) -> u16 {
        self.width
    }

    pub fn height(&self) -> u16 {
        self.height
    }

    #[cfg(test)]
    pub fn rgba_frame(&self, cursor_mode: VncCursorMode) -> Vec<u8> {
        self.composited_rgba(cursor_mode)
    }

    pub fn write_composited_rgba_into(
        &self,
        cursor_mode: VncCursorMode,
        output: &mut Vec<u8>,
    ) {
        output.resize(self.rgba.len(), 0);
        output.copy_from_slice(&self.rgba);
        match cursor_mode {
            VncCursorMode::Remote => {
                if let Some(cursor) = &self.cursor {
                    overlay_cursor(output, self.width, self.height, cursor);
                }
            }
            VncCursorMode::Dot => {
                if let Some(cursor) = &self.cursor {
                    overlay_dot_cursor(output, self.width, self.height, cursor.position);
                }
            }
            VncCursorMode::Local => {}
        }
    }

    pub fn region_rgba(
        &self,
        region: FramebufferRegion,
        cursor_mode: VncCursorMode,
    ) -> Result<Vec<u8>> {
        let composited = self.composited_rgba(cursor_mode);
        crop_region_rgba(&composited, self.width, self.height, region)
    }

    pub fn full_region(&self) -> FramebufferRegion {
        FramebufferRegion {
            x: 0,
            y: 0,
            width: self.width,
            height: self.height,
        }
    }

    pub fn cursor_region(&self, cursor_mode: VncCursorMode) -> Option<FramebufferRegion> {
        let cursor = self.cursor.as_ref()?;
        let (cursor_x, cursor_y) = cursor.position?;

        match cursor_mode {
            VncCursorMode::Remote => clip_region_to_framebuffer(
                i32::from(cursor_x) - i32::from(cursor.hotspot_x),
                i32::from(cursor_y) - i32::from(cursor.hotspot_y),
                i32::from(cursor.width),
                i32::from(cursor.height),
                self.width,
                self.height,
            ),
            VncCursorMode::Dot => clip_region_to_framebuffer(
                i32::from(cursor_x) - 1,
                i32::from(cursor_y) - 1,
                3,
                3,
                self.width,
                self.height,
            ),
            VncCursorMode::Local => None,
        }
    }

    pub fn cursor_metadata(&self) -> Option<DesktopCursorMetadata> {
        let cursor = self.cursor.as_ref()?;
        let (x, y) = cursor.position.unwrap_or((0, 0));
        Some(DesktopCursorMetadata {
            x,
            y,
            hotspot_x: cursor.hotspot_x,
            hotspot_y: cursor.hotspot_y,
            width: cursor.width,
            height: cursor.height,
            visible: cursor.position.is_some(),
        })
    }

    pub fn cursor_record(&self) -> Option<DesktopFrameRecordV2> {
        let cursor = self.cursor.as_ref()?;
        let (x, y) = cursor.position.unwrap_or((0, 0));
        Some(DesktopFrameRecordV2::CursorShape {
            x,
            y,
            hotspot_x: cursor.hotspot_x,
            hotspot_y: cursor.hotspot_y,
            width: cursor.width,
            height: cursor.height,
            visible: cursor.position.is_some(),
            rgba: cursor.rgba.clone(),
        })
    }

    pub fn update_damage_region(&self, update: &FramebufferUpdate) -> Option<FramebufferRegion> {
        update
            .raw_rectangles
            .iter()
            .map(|rect| FramebufferRegion {
                x: rect.x,
                y: rect.y,
                width: rect.width,
                height: rect.height,
            })
            .chain(update.copy_rectangles.iter().map(|rect| FramebufferRegion {
                x: rect.x,
                y: rect.y,
                width: rect.width,
                height: rect.height,
            }))
            .fold(None, union_region)
    }

    fn update_cursor_position(&mut self, x: u16, y: u16) {
        if let Some(cursor) = &mut self.cursor {
            cursor.position = Some((x, y));
        }
    }

    fn composited_rgba(&self, cursor_mode: VncCursorMode) -> Vec<u8> {
        let mut rgba = self.rgba.clone();
        match cursor_mode {
            VncCursorMode::Remote => {
                if let Some(cursor) = &self.cursor {
                    overlay_cursor(&mut rgba, self.width, self.height, cursor);
                }
            }
            VncCursorMode::Dot => {
                if let Some(cursor) = &self.cursor {
                    overlay_dot_cursor(&mut rgba, self.width, self.height, cursor.position);
                }
            }
            VncCursorMode::Local => {}
        }
        rgba
    }
}
