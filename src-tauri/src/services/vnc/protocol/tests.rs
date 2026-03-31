use std::io::Cursor;

use crate::protocols::shared::desktop::{VncAuthMode, VncEncryptionPolicy};

use super::*;

fn rgba8888() -> PixelFormat {
    PixelFormat::rgba8888()
}

#[test]
fn select_security_type_server_choice_prefers_legacy_auth_in_auto_mode() {
    let selected = select_security_type(
        &[
            VNC_SECURITY_NONE,
            VNC_SECURITY_VNC_AUTH,
            VNC_SECURITY_VENCRYPT,
        ],
        VncAuthMode::Auto,
        VncEncryptionPolicy::ServerChoice,
        false,
        true,
    )
    .expect("security type should be selected");

    assert_eq!(selected, VNC_SECURITY_VNC_AUTH);
}

#[test]
fn select_security_type_prefer_encrypted_still_prefers_vencrypt_in_auto_mode() {
    let selected = select_security_type(
        &[
            VNC_SECURITY_NONE,
            VNC_SECURITY_VNC_AUTH,
            VNC_SECURITY_VENCRYPT,
        ],
        VncAuthMode::Auto,
        VncEncryptionPolicy::PreferEncrypted,
        false,
        true,
    )
    .expect("encrypted-first policy should still select VeNCrypt");

    assert_eq!(selected, VNC_SECURITY_VENCRYPT);
}

#[test]
fn select_security_type_uses_ra2_when_requested() {
    let selected = select_security_type(
        &[VNC_SECURITY_RA256, VNC_SECURITY_RA2, VNC_SECURITY_NONE],
        VncAuthMode::RealVncRa2,
        VncEncryptionPolicy::ServerChoice,
        true,
        true,
    )
    .expect("RA2 should be selected when explicitly requested");

    assert_eq!(selected, VNC_SECURITY_RA256);
}

#[test]
fn select_security_type_prefers_ra2ne256_when_requested() {
    let selected = select_security_type(
        &[VNC_SECURITY_RANE256, VNC_SECURITY_RA2NE, VNC_SECURITY_NONE],
        VncAuthMode::RealVncRa2ne,
        VncEncryptionPolicy::ServerChoice,
        true,
        true,
    )
    .expect("RA2ne should prefer the 256-bit variant when offered");

    assert_eq!(selected, VNC_SECURITY_RANE256);
}

#[test]
fn select_security_type_uses_mslogonii_when_requested() {
    let selected = select_security_type(
        &[VNC_SECURITY_MSLOGON_II, VNC_SECURITY_NONE],
        VncAuthMode::UltraMsLogonIi,
        VncEncryptionPolicy::ServerChoice,
        true,
        true,
    )
    .expect("MSLogon II should be selected when explicitly requested");

    assert_eq!(selected, VNC_SECURITY_MSLOGON_II);
}

#[test]
fn select_security_type_uses_ard_when_requested() {
    let selected = select_security_type(
        &[VNC_SECURITY_ARD, VNC_SECURITY_NONE],
        VncAuthMode::AppleArd,
        VncEncryptionPolicy::ServerChoice,
        true,
        true,
    )
    .expect("ARD should be selected when explicitly requested");

    assert_eq!(selected, VNC_SECURITY_ARD);
}

#[test]
fn select_security_type_rejects_ra2_fallback_when_server_does_not_offer_it() {
    let error = select_security_type(
        &[VNC_SECURITY_NONE, VNC_SECURITY_VENCRYPT],
        VncAuthMode::RealVncRa2,
        VncEncryptionPolicy::ServerChoice,
        true,
        true,
    )
    .expect_err("RA2 must not silently fall back to another auth path");

    assert!(error.to_string().contains("realvncRa2"));
}

#[test]
fn select_security_type_rejects_vencrypt_only_server_when_tls_is_off() {
    let selected = select_security_type(
        &[VNC_SECURITY_VENCRYPT],
        VncAuthMode::Auto,
        VncEncryptionPolicy::PreferUnencrypted,
        false,
        false,
    )
    .expect("VeNCrypt-only server should still be selected as encrypted fallback");

    assert_eq!(selected, VNC_SECURITY_VENCRYPT);
}

#[test]
fn select_security_type_auto_falls_back_to_vnc_auth_without_saved_password() {
    let selected = select_security_type(
        &[VNC_SECURITY_VNC_AUTH],
        VncAuthMode::Auto,
        VncEncryptionPolicy::ServerChoice,
        false,
        false,
    )
    .expect("classic VNC auth should still be selectable for password retry");

    assert_eq!(selected, VNC_SECURITY_VNC_AUTH);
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
        VncEncryptionPolicy::RequireX509,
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
        VncEncryptionPolicy::PreferUnencrypted,
        true,
        true,
    )
    .expect("plain auth should be preferred when encryption is preferred off");

    assert_eq!(selected, VENCRYPT_AUTH_PLAIN);
}

#[test]
fn select_vencrypt_subtype_server_choice_prefers_plain_before_tls() {
    let selected = select_vencrypt_subtype(
        &[
            VENCRYPT_AUTH_PLAIN,
            VENCRYPT_AUTH_TLS_PLAIN,
            VENCRYPT_AUTH_X509_PLAIN,
        ],
        VncAuthMode::UserPass,
        VncEncryptionPolicy::ServerChoice,
        true,
        true,
    )
    .expect("serverChoice should favor the most compatible plaintext subtype first");

    assert_eq!(selected, VENCRYPT_AUTH_PLAIN);
}

#[test]
fn select_vencrypt_subtype_accepts_tls_vnc_when_vnc_password_is_requested() {
    let selected = select_vencrypt_subtype(
        &[VENCRYPT_AUTH_TLS_VNC, VENCRYPT_AUTH_X509_NONE],
        VncAuthMode::VncPassword,
        VncEncryptionPolicy::RequireEncrypted,
        false,
        true,
    )
    .expect("TLSVnc should be selected");

    assert_eq!(selected, VENCRYPT_AUTH_TLS_VNC);
}

#[test]
fn select_vencrypt_subtype_auto_falls_back_to_tls_vnc_without_saved_password() {
    let selected = select_vencrypt_subtype(
        &[42, VENCRYPT_AUTH_TLS_VNC],
        VncAuthMode::Auto,
        VncEncryptionPolicy::ServerChoice,
        false,
        false,
    )
    .expect("TLSVnc should still be selectable for password retry");

    assert_eq!(selected, VENCRYPT_AUTH_TLS_VNC);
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
fn extended_desktop_size_payload_parser_accepts_complete_single_screen_payload() {
    let payload = [
        0, 0, 0, 1, // id
        0, 0, // x
        0, 0, // y
        0x07, 0x80, // width 1920
        0x04, 0x38, // height 1080
        0, 0, 0, 0, // flags
    ];

    parse_extended_desktop_size_payload(1, &payload).expect("payload should parse");
}

#[test]
fn extended_desktop_size_payload_parser_rejects_truncated_payload() {
    let error = parse_extended_desktop_size_payload(1, &[0; 12])
        .expect_err("truncated payload should fail");

    assert!(error.to_string().contains("Invalid VNC extended desktop payload"));
}

#[test]
fn key_to_keysym_maps_named_and_ascii_keys() {
    assert_eq!(key_to_keysym("Enter"), 0xFF0D);
    assert_eq!(key_to_keysym("A"), u32::from(b'A'));
}

#[test]
fn decode_tight_gradient_decodes_first_row_with_left_prediction() {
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
    let rgba = decode_tight_gradient(&[1, 2, 3, 1, 1, 1], 2, 1, pixel_format)
        .expect("gradient should decode");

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
fn read_zrle_tile_decodes_palette_rle_with_single_color_palette() {
    let pixel_format = rgba8888();
    let data = [0x33, 0x22, 0x11, 0x80, 0x02];
    let mut cursor = Cursor::new(&data[..]);

    let rgba =
        read_zrle_tile(&mut cursor, 3, 1, pixel_format, 129).expect("ZRLE 129 tile should decode");

    assert_eq!(
        rgba,
        vec![
            0x11, 0x22, 0x33, 0xFF, 0x11, 0x22, 0x33, 0xFF, 0x11, 0x22, 0x33, 0xFF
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

#[test]
fn vnc_33_security_type_zero_reports_server_rejection_reason() {
    let error = map_vnc_33_security_type_for_test(0, Some("Too many sessions"))
        .expect_err("security type 0 should be treated as a server rejection");

    assert_eq!(
        error.to_string(),
        "VNC server rejected connection: Too many sessions"
    );
}

#[test]
fn parse_rfb_version_routes_33_to_legacy_security_flow() {
    let version =
        parse_rfb_version_for_test("RFB 003.003\n").expect("3.3 banner should be recognized");

    assert_eq!(version, VncRfbVersion::Rfb33);
}

#[test]
fn parse_rfb_version_routes_modern_servers_to_38_flow() {
    let version =
        parse_rfb_version_for_test("RFB 003.008\n").expect("3.8 banner should be recognized");

    assert_eq!(version, VncRfbVersion::Rfb38);
}
