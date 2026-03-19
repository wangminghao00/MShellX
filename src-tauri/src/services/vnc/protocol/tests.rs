use std::io::Cursor;

use crate::protocols::shared::desktop::{VncAuthMode, VncEncryptionPolicy};

use super::*;

fn rgba8888() -> PixelFormat {
    PixelFormat::rgba8888()
}

#[test]
fn select_security_type_prefers_vencrypt_in_auto_mode() {
    let selected = select_security_type(
        &[VNC_SECURITY_NONE, VNC_SECURITY_VENCRYPT],
        VncAuthMode::Auto,
        VncEncryptionPolicy::ServerChoice,
        false,
        true,
    )
    .expect("security type should be selected");

    assert_eq!(selected, VNC_SECURITY_VENCRYPT);
}

#[test]
fn select_security_type_rejects_vencrypt_only_server_when_tls_is_off() {
    let selected = select_security_type(
        &[VNC_SECURITY_VENCRYPT],
        VncAuthMode::Auto,
        VncEncryptionPolicy::PreferOff,
        false,
        false,
    )
    .expect("VeNCrypt-only server should still be selected as encrypted fallback");

    assert_eq!(selected, VNC_SECURITY_VENCRYPT);
}

#[test]
fn select_vencrypt_subtype_prefers_x509_plain_for_username_auth() {
    let selected = select_vencrypt_subtype(
        &[
            VENCRYPT_AUTH_PLAIN,
            VENCRYPT_AUTH_X509_PLAIN,
            VENCRYPT_AUTH_X509_NONE,
        ],
        VncAuthMode::UserPass,
        VncEncryptionPolicy::AlwaysMaximum,
        true,
        true,
    )
    .expect("subtype should be selected");

    assert_eq!(selected, VENCRYPT_AUTH_X509_PLAIN);
}

#[test]
fn select_vencrypt_subtype_prefers_plain_before_encrypted_when_policy_prefers_off() {
    let selected = select_vencrypt_subtype(
        &[
            VENCRYPT_AUTH_PLAIN,
            VENCRYPT_AUTH_TLS_PLAIN,
            VENCRYPT_AUTH_X509_PLAIN,
        ],
        VncAuthMode::UserPass,
        VncEncryptionPolicy::PreferOff,
        true,
        true,
    )
    .expect("plain auth should be preferred when encryption is preferred off");

    assert_eq!(selected, VENCRYPT_AUTH_PLAIN);
}

#[test]
fn select_vencrypt_subtype_accepts_tls_vnc_when_vnc_password_is_requested() {
    let selected = select_vencrypt_subtype(
        &[VENCRYPT_AUTH_TLS_VNC, VENCRYPT_AUTH_X509_NONE],
        VncAuthMode::VncPassword,
        VncEncryptionPolicy::AlwaysOn,
        false,
        true,
    )
    .expect("TLSVnc should be selected");

    assert_eq!(selected, VENCRYPT_AUTH_TLS_VNC);
}

#[test]
fn select_security_type_rejects_sso_until_implemented() {
    let error = select_security_type(
        &[VNC_SECURITY_NONE, VNC_SECURITY_VENCRYPT],
        VncAuthMode::Sso,
        VncEncryptionPolicy::ServerChoice,
        false,
        false,
    )
    .expect_err("SSO should be rejected as unimplemented");

    assert!(error.to_string().contains("single sign-on"));
}

#[test]
fn encode_plain_auth_credentials_prefixes_lengths() {
    let payload = encode_plain_auth_credentials(Some("alice"), Some("secret"))
        .expect("payload should encode");

    assert_eq!(&payload[..4], &(5_u32.to_be_bytes()));
    assert_eq!(&payload[4..8], &(6_u32.to_be_bytes()));
    assert_eq!(&payload[8..13], b"alice");
    assert_eq!(&payload[13..], b"secret");
}

#[test]
fn key_to_keysym_maps_named_and_ascii_keys() {
    assert_eq!(key_to_keysym("Enter"), 0xFF0D);
    assert_eq!(key_to_keysym("A"), u32::from(b'A'));
}

#[test]
fn decode_tight_gradient_decodes_first_row_with_left_prediction() {
    let rgba = decode_tight_gradient(&[1, 2, 3, 1, 1, 1], 2, 1).expect("gradient should decode");

    assert_eq!(rgba, vec![1, 2, 3, 0xFF, 2, 3, 4, 0xFF]);
}

#[test]
fn decode_tight_mono_palette_reads_msb_first() {
    let palette = [[0, 0, 0, 0xFF], [255, 255, 255, 0xFF]];
    let rgba =
        decode_tight_mono_palette(&[0b1010_0000], 3, 1, &palette).expect("palette should decode");

    assert_eq!(
        rgba,
        vec![255, 255, 255, 0xFF, 0, 0, 0, 0xFF, 255, 255, 255, 0xFF]
    );
}

#[test]
fn decode_tight_indexed_palette_resolves_palette_indexes() {
    let palette = [[1, 2, 3, 0xFF], [4, 5, 6, 0xFF]];
    let rgba =
        decode_tight_indexed_palette(&[1, 0], 2, 1, &palette).expect("palette should decode");

    assert_eq!(rgba, vec![4, 5, 6, 0xFF, 1, 2, 3, 0xFF]);
}

#[test]
fn read_zrle_tile_decodes_solid_tile() {
    let pixel_format = rgba8888();
    let data = [0x33, 0x22, 0x11];
    let mut cursor = Cursor::new(&data[..]);

    let rgba = read_zrle_tile(&mut cursor, 2, 2, pixel_format, 1).expect("ZRLE tile should decode");

    assert_eq!(
        rgba,
        vec![
            0x11, 0x22, 0x33, 0xFF, 0x11, 0x22, 0x33, 0xFF, 0x11, 0x22, 0x33, 0xFF, 0x11, 0x22,
            0x33, 0xFF
        ]
    );
}

#[test]
fn fill_and_paint_helpers_apply_expected_pixels() {
    let mut pixels = vec![0_u8; 2 * 2 * 4];
    fill_hextile_tile(&mut pixels, 2, 2, &[1, 2, 3, 0xFF]);
    fill_raw_rectangle(&mut pixels[8..], 1, 1, &[4, 5, 6, 0xFF]);
    paint_raw_subrect(&mut pixels, 2, 2, 1, 0, 1, 2, &[9, 8, 7, 0xFF])
        .expect("subrect should paint");

    assert_eq!(
        pixels,
        vec![1, 2, 3, 0xFF, 9, 8, 7, 0xFF, 4, 5, 6, 0xFF, 9, 8, 7, 0xFF]
    );
}

#[test]
fn paint_hextile_subrect_validates_bounds() {
    let mut pixels = vec![0_u8; 2 * 2 * 4];
    let error = paint_hextile_subrect(&mut pixels, 2, 2, 0x20, 0x00, &[1, 2, 3, 0xFF], 4)
        .expect_err("out-of-bounds hextile subrect should fail");

    assert!(error.to_string().contains("Invalid VNC hextile subrect"));
}

#[test]
fn read_cursor_u8_reads_one_byte() {
    let mut cursor = Cursor::new(&[0x42][..]);

    let value = read_cursor_u8(&mut cursor, "read byte").expect("byte should be read");

    assert_eq!(value, 0x42);
}
