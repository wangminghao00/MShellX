#[derive(Debug, Clone)]
pub struct RawRectangle {
    pub x: u16,
    pub y: u16,
    pub width: u16,
    pub height: u16,
    pub decoded_rgba: bool,
    pub pixels: Vec<u8>,
}

#[derive(Debug, Clone)]
pub struct FramebufferUpdate {
    pub raw_rectangles: Vec<RawRectangle>,
    pub copy_rectangles: Vec<CopyRectangle>,
    pub raw_bytes: usize,
    pub desktop_size: Option<(u16, u16)>,
    pub extended_desktop_size: bool,
    pub cursor_shape: Option<CursorShape>,
    pub cursor_position: Option<(u16, u16)>,
}

#[derive(Debug, Clone)]
pub struct CopyRectangle {
    pub src_x: u16,
    pub src_y: u16,
    pub x: u16,
    pub y: u16,
    pub width: u16,
    pub height: u16,
}

#[derive(Debug, Clone)]
pub struct CursorShape {
    pub hotspot_x: u16,
    pub hotspot_y: u16,
    pub width: u16,
    pub height: u16,
    pub rgba: Vec<u8>,
}
