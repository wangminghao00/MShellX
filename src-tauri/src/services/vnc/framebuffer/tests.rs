use super::*;
use crate::protocols::shared::desktop::{DesktopFrameRecordV2, VncCursorMode};
use crate::services::vnc::protocol::PixelFormat;

#[test]
fn applies_little_endian_raw_rectangle() {
    let mut framebuffer = VncFramebuffer::new(2, 1);
    let pixel_format = PixelFormat::rgba8888();
    let update = FramebufferUpdate {
        raw_bytes: 8,
        desktop_size: None,
        extended_desktop_size: false,
        cursor_shape: None,
        cursor_position: None,
        copy_rectangles: vec![],
        raw_rectangles: vec![RawRectangle {
            x: 0,
            y: 0,
            width: 2,
            height: 1,
            decoded_rgba: false,
            pixels: vec![0x10, 0x20, 0x30, 0x00, 0x40, 0x50, 0x60, 0x00],
        }],
    };

    framebuffer.apply_update(&update, &pixel_format).unwrap();

    assert_eq!(
        framebuffer.rgba,
        vec![0x30, 0x20, 0x10, 0xFF, 0x60, 0x50, 0x40, 0xFF,]
    );
}

#[test]
fn copies_existing_pixels_into_destination_rectangle() {
    let mut framebuffer = VncFramebuffer::new(2, 1);
    framebuffer.rgba = vec![0x11, 0x22, 0x33, 0xFF, 0x44, 0x55, 0x66, 0xFF];

    let update = FramebufferUpdate {
        raw_bytes: 0,
        desktop_size: None,
        extended_desktop_size: false,
        cursor_shape: None,
        cursor_position: None,
        raw_rectangles: vec![],
        copy_rectangles: vec![CopyRectangle {
            src_x: 0,
            src_y: 0,
            x: 1,
            y: 0,
            width: 1,
            height: 1,
        }],
    };

    framebuffer
        .apply_update(&update, &PixelFormat::rgba8888())
        .unwrap();

    assert_eq!(
        framebuffer.rgba,
        vec![0x11, 0x22, 0x33, 0xFF, 0x11, 0x22, 0x33, 0xFF,]
    );
}

#[test]
fn resizes_framebuffer_when_desktop_size_changes() {
    let mut framebuffer = VncFramebuffer::new(1, 1);
    framebuffer.rgba = vec![0xAA, 0xBB, 0xCC, 0xFF];

    let update = FramebufferUpdate {
        raw_bytes: 0,
        desktop_size: Some((2, 2)),
        extended_desktop_size: false,
        cursor_shape: None,
        cursor_position: None,
        raw_rectangles: vec![],
        copy_rectangles: vec![],
    };

    framebuffer
        .apply_update(&update, &PixelFormat::rgba8888())
        .unwrap();

    assert_eq!(framebuffer.width(), 2);
    assert_eq!(framebuffer.height(), 2);
    assert_eq!(framebuffer.rgba.len(), 16);
    assert!(framebuffer.rgba.iter().all(|value| *value == 0));
}

#[test]
fn applies_big_endian_raw_rectangle() {
    let mut framebuffer = VncFramebuffer::new(1, 1);
    let pixel_format = PixelFormat {
        bits_per_pixel: 32,
        depth: 24,
        big_endian: true,
        true_color: true,
        red_max: 255,
        green_max: 255,
        blue_max: 255,
        red_shift: 16,
        green_shift: 8,
        blue_shift: 0,
    };
    let update = FramebufferUpdate {
        raw_bytes: 4,
        desktop_size: None,
        extended_desktop_size: false,
        cursor_shape: None,
        cursor_position: None,
        raw_rectangles: vec![RawRectangle {
            x: 0,
            y: 0,
            width: 1,
            height: 1,
            decoded_rgba: false,
            pixels: vec![0x00, 0x11, 0x22, 0x33],
        }],
        copy_rectangles: vec![],
    };

    framebuffer.apply_update(&update, &pixel_format).unwrap();

    assert_eq!(framebuffer.rgba, vec![0x11, 0x22, 0x33, 0xFF]);
}

#[test]
fn overlays_remote_cursor_using_hotspot() {
    let mut framebuffer = VncFramebuffer::new(3, 3);
    framebuffer.rgba = vec![0; 3 * 3 * 4];
    framebuffer
        .apply_update(
            &FramebufferUpdate {
                raw_rectangles: vec![],
                copy_rectangles: vec![],
                raw_bytes: 0,
                desktop_size: None,
                extended_desktop_size: false,
                cursor_shape: Some(CursorShape {
                    hotspot_x: 1,
                    hotspot_y: 1,
                    width: 2,
                    height: 2,
                    rgba: vec![
                        0x10, 0x20, 0x30, 0xFF, 0x40, 0x50, 0x60, 0xFF, 0x70, 0x80, 0x90, 0xFF,
                        0xA0, 0xB0, 0xC0, 0xFF,
                    ],
                }),
                cursor_position: Some((1, 1)),
            },
            &PixelFormat::rgba8888(),
        )
        .unwrap();

    let composited = framebuffer.composited_rgba(VncCursorMode::Remote);
    assert_eq!(&composited[0..4], &[0x10, 0x20, 0x30, 0xFF]);
    assert_eq!(&composited[4..8], &[0x40, 0x50, 0x60, 0xFF]);
    assert_eq!(&composited[12..16], &[0x70, 0x80, 0x90, 0xFF]);
    assert_eq!(&composited[16..20], &[0xA0, 0xB0, 0xC0, 0xFF]);
}

#[test]
fn overlays_dot_cursor_when_requested() {
    let mut framebuffer = VncFramebuffer::new(5, 5);
    framebuffer.rgba = vec![0; 5 * 5 * 4];
    framebuffer.cursor = Some(cursor::CursorState {
        hotspot_x: 0,
        hotspot_y: 0,
        width: 0,
        height: 0,
        rgba: vec![],
        position: Some((2, 2)),
    });

    let composited = framebuffer.composited_rgba(VncCursorMode::Dot);
    let center = (2 * 5 + 2) * 4;
    assert_eq!(&composited[center..center + 4], &[0xFF, 0x00, 0x00, 0xFF]);
    let neighbor = (2 * 5 + 1) * 4;
    assert_eq!(
        &composited[neighbor..neighbor + 4],
        &[0xFF, 0xFF, 0xFF, 0xFF]
    );
}

#[test]
fn update_damage_region_merges_raw_and_copy_rectangles() {
    let framebuffer = VncFramebuffer::new(20, 20);
    let update = FramebufferUpdate {
        raw_bytes: 0,
        desktop_size: None,
        extended_desktop_size: false,
        cursor_shape: None,
        cursor_position: None,
        raw_rectangles: vec![RawRectangle {
            x: 2,
            y: 3,
            width: 4,
            height: 5,
            decoded_rgba: false,
            pixels: vec![0; 4 * 5 * 4],
        }],
        copy_rectangles: vec![CopyRectangle {
            src_x: 0,
            src_y: 0,
            x: 8,
            y: 10,
            width: 3,
            height: 4,
        }],
    };

    assert_eq!(
        framebuffer.update_damage_region(&update),
        Some(FramebufferRegion {
            x: 2,
            y: 3,
            width: 9,
            height: 11,
        })
    );
}

#[test]
fn cursor_region_tracks_remote_cursor_bounds() {
    let mut framebuffer = VncFramebuffer::new(10, 10);
    framebuffer.cursor = Some(cursor::CursorState {
        hotspot_x: 1,
        hotspot_y: 1,
        width: 4,
        height: 3,
        rgba: vec![0; 4 * 3 * 4],
        position: Some((2, 3)),
    });

    assert_eq!(
        framebuffer.cursor_region(VncCursorMode::Remote),
        Some(FramebufferRegion {
            x: 1,
            y: 2,
            width: 4,
            height: 3,
        })
    );
}

#[test]
fn local_cursor_metadata_tracks_visibility_and_position() {
    let mut framebuffer = VncFramebuffer::new(10, 10);
    framebuffer.cursor = Some(cursor::CursorState {
        hotspot_x: 4,
        hotspot_y: 5,
        width: 12,
        height: 14,
        rgba: vec![0; 12 * 14 * 4],
        position: Some((30, 40)),
    });

    let cursor = framebuffer.cursor_metadata().expect("cursor metadata");

    assert_eq!(cursor.x, 30);
    assert_eq!(cursor.y, 40);
    assert_eq!(cursor.hotspot_x, 4);
    assert_eq!(cursor.hotspot_y, 5);
    assert_eq!(cursor.width, 12);
    assert_eq!(cursor.height, 14);
    assert!(cursor.visible);
}

#[test]
fn local_cursor_record_preserves_rgba_shape() {
    let mut framebuffer = VncFramebuffer::new(10, 10);
    framebuffer.cursor = Some(cursor::CursorState {
        hotspot_x: 1,
        hotspot_y: 2,
        width: 2,
        height: 1,
        rgba: vec![0xAA, 0xBB, 0xCC, 0xFF, 0x10, 0x20, 0x30, 0x80],
        position: Some((7, 8)),
    });

    let record = framebuffer.cursor_record().expect("cursor record");

    match record {
        DesktopFrameRecordV2::CursorShape {
            x,
            y,
            hotspot_x,
            hotspot_y,
            width,
            height,
            visible,
            rgba,
        } => {
            assert_eq!((x, y), (7, 8));
            assert_eq!((hotspot_x, hotspot_y), (1, 2));
            assert_eq!((width, height), (2, 1));
            assert!(visible);
            assert_eq!(rgba, vec![0xAA, 0xBB, 0xCC, 0xFF, 0x10, 0x20, 0x30, 0x80]);
        }
        other => panic!("unexpected record: {other:?}"),
    }
}

#[test]
fn applies_predecoded_rgba_rectangle_without_reinterpreting_pixel_format() {
    let mut framebuffer = VncFramebuffer::new(1, 1);
    let pixel_format = PixelFormat::rgba8888();
    let update = FramebufferUpdate {
        raw_bytes: 4,
        desktop_size: None,
        extended_desktop_size: false,
        cursor_shape: None,
        cursor_position: None,
        raw_rectangles: vec![RawRectangle {
            x: 0,
            y: 0,
            width: 1,
            height: 1,
            decoded_rgba: true,
            pixels: vec![0x11, 0x22, 0x33, 0xFF],
        }],
        copy_rectangles: vec![],
    };

    framebuffer.apply_update(&update, &pixel_format).unwrap();

    assert_eq!(framebuffer.rgba, vec![0x11, 0x22, 0x33, 0xFF]);
}
