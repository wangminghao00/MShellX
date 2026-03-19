#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct FramebufferRegion {
    pub x: u16,
    pub y: u16,
    pub width: u16,
    pub height: u16,
}

impl FramebufferRegion {
    pub fn area(&self) -> usize {
        usize::from(self.width) * usize::from(self.height)
    }

    pub fn union(self, other: Self) -> Self {
        let left = self.x.min(other.x);
        let top = self.y.min(other.y);
        let right = self
            .x
            .saturating_add(self.width)
            .max(other.x.saturating_add(other.width));
        let bottom = self
            .y
            .saturating_add(self.height)
            .max(other.y.saturating_add(other.height));
        Self {
            x: left,
            y: top,
            width: right.saturating_sub(left),
            height: bottom.saturating_sub(top),
        }
    }
}

pub fn union_region(
    current: Option<FramebufferRegion>,
    next: FramebufferRegion,
) -> Option<FramebufferRegion> {
    Some(match current {
        Some(current) => current.union(next),
        None => next,
    })
}

pub(super) fn clip_region_to_framebuffer(
    x: i32,
    y: i32,
    width: i32,
    height: i32,
    framebuffer_width: u16,
    framebuffer_height: u16,
) -> Option<FramebufferRegion> {
    if width <= 0 || height <= 0 {
        return None;
    }

    let left = x.max(0);
    let top = y.max(0);
    let right = (x + width).min(i32::from(framebuffer_width));
    let bottom = (y + height).min(i32::from(framebuffer_height));
    if right <= left || bottom <= top {
        return None;
    }

    Some(FramebufferRegion {
        x: u16::try_from(left).ok()?,
        y: u16::try_from(top).ok()?,
        width: u16::try_from(right - left).ok()?,
        height: u16::try_from(bottom - top).ok()?,
    })
}
