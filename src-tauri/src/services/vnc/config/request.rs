use std::collections::BTreeMap;

use serde_json::Value;

use crate::protocols::shared::desktop::{
    DesktopBandwidthMode, DesktopCapabilities, DesktopConnectionRequest, DesktopProxyOptions,
    DesktopRemoteResizeMode, VncAuthMode, VncColorLevel, VncConnectOptions, VncCursorMode,
    VncEncryptionPolicy, VncPreferredEncoding,
};

use super::policy::VncRuntimePolicy;
use crate::services::vnc::protocol::{
    PixelFormat, VNC_ENCODING_COMPRESS_LEVEL_0, VNC_ENCODING_COPY_RECT, VNC_ENCODING_CORRE,
    VNC_ENCODING_CURSOR, VNC_ENCODING_DESKTOP_SIZE, VNC_ENCODING_EXTENDED_DESKTOP_SIZE,
    VNC_ENCODING_HEXTILE, VNC_ENCODING_LAST_RECT, VNC_ENCODING_POINTER_POS,
    VNC_ENCODING_QUALITY_LEVEL_0, VNC_ENCODING_RAW, VNC_ENCODING_RRE, VNC_ENCODING_TIGHT,
    VNC_ENCODING_ZLIB, VNC_ENCODING_ZRLE,
};

#[derive(Debug, Clone)]
pub struct VncSessionRequest {
    pub connection: DesktopConnectionRequest,
    pub auth_certificate_path: Option<String>,
    pub view_only: bool,
    pub shared_session: bool,
    pub accept_bell: bool,
    pub allow_client_clipboard: bool,
    pub allow_server_clipboard: bool,
    pub send_initial_clipboard: bool,
    pub server_clipboard_grace_time_ms: u64,
    pub auto_reconnect: bool,
    pub dynamic_resolution: bool,
    pub preferred_encoding: VncPreferredEncoding,
    pub color_level: VncColorLevel,
    pub compression_level: u8,
    pub quality_level: u8,
    pub cursor_mode: VncCursorMode,
    pub auth_mode: VncAuthMode,
    pub encryption_policy: VncEncryptionPolicy,
    pub tls_server_name: Option<String>,
    pub proxy: Option<DesktopProxyOptions>,
    pub policy: VncRuntimePolicy,
    pub effective_params: BTreeMap<String, Value>,
    pub resolved_params: BTreeMap<String, Value>,
}

impl VncSessionRequest {
    pub fn from_options(options: VncConnectOptions) -> Self {
        let strict_remote_identity = options.strict_remote_identity;
        let encryption_policy = effective_encryption_policy(
            options.encryption_policy,
            strict_remote_identity,
        );
        let mut resolved_params = options.resolved_params();
        resolved_params.insert(
            "encryptionPolicy".to_string(),
            Value::String(encryption_policy.label().to_string()),
        );
        resolved_params.insert(
            "strictRemoteIdentity".to_string(),
            Value::Bool(strict_remote_identity),
        );
        resolved_params.insert(
            "tlsValidation".to_string(),
            Value::String(if strict_remote_identity {
                "systemOrTrustStore".to_string()
            } else {
                "insecureNoValidation".to_string()
            }),
        );
        let effective_params = options.effective_params.clone();
        let proxy = options.proxy.clone();
        Self {
            connection: DesktopConnectionRequest {
                host: options.host,
                port: options.port,
                username: options.username,
                password: options.password,
                proxy: proxy.clone(),
                strict_remote_identity,
                tls_server_name: options.tls_server_name.clone(),
                tls_validation: if strict_remote_identity {
                    "systemOrTrustStore".to_string()
                } else {
                    "insecureNoValidation".to_string()
                },
                width: options.display.width,
                height: options.display.height,
                fullscreen: matches!(
                    options.launch_window_mode,
                    crate::protocols::shared::desktop::VncLaunchWindowMode::Maximized
                ),
                target_fps: options.target_fps,
                dynamic_resize: options.dynamic_resolution,
                bandwidth_mode: options.bandwidth_mode,
                bandwidth_limit_kib: if matches!(
                    options.bandwidth_mode,
                    DesktopBandwidthMode::Manual
                ) {
                    options.bandwidth_limit_kib
                } else {
                    0
                },
                profile: options.session_preset,
                clipboard: options.clipboard,
                local_drive_mapping: false,
                printer_redirect: false,
                smart_acceleration: false,
                rdp_domain: None,
                rdp_color_depth: "32".to_string(),
                rdp_audio_mode: "redirect".to_string(),
                rdp_admin_mode: false,
                auto_reconnect: options.auto_reconnect,
                retry_max_attempts: options.retry_max_attempts,
                retry_backoff_base_ms: options.retry_backoff_base_ms,
                retry_backoff_max_ms: options.retry_backoff_max_ms,
                retry_jitter_ratio: options.retry_jitter_ratio,
                connect_timeout_ms: 8000,
                health_check_ms: 5000,
                backup_targets: vec![],
                transport_priority: options.transport_priority,
                quic_enabled: options.quic_enabled,
                nat_mode: options.nat_mode,
                stun_servers: options.stun_servers,
                turn_servers: options.turn_servers,
                relay_endpoint: options.relay_endpoint,
                relay_token: options.relay_token,
            },
            auth_certificate_path: options.auth_certificate_path,
            view_only: options.view_only,
            shared_session: options.shared_session,
            accept_bell: options.accept_bell,
            allow_client_clipboard: options.allow_client_clipboard,
            allow_server_clipboard: options.allow_server_clipboard,
            send_initial_clipboard: options.send_initial_clipboard,
            server_clipboard_grace_time_ms: options.server_clipboard_grace_time_ms,
            auto_reconnect: options.auto_reconnect,
            dynamic_resolution: options.dynamic_resolution,
            preferred_encoding: options.preferred_encoding,
            color_level: options.color_level,
            compression_level: options.compression_level,
            quality_level: options.quality_level,
            cursor_mode: options.cursor_mode,
            auth_mode: options.auth_mode,
            encryption_policy,
            tls_server_name: options.tls_server_name,
            proxy,
            policy: VncRuntimePolicy {
                target_fps: options.target_fps,
                bandwidth_mode: options.bandwidth_mode,
                bandwidth_limit_kib: if matches!(
                    options.bandwidth_mode,
                    DesktopBandwidthMode::Manual
                ) {
                    options.bandwidth_limit_kib
                } else {
                    0
                },
                keepalive_interval: std::time::Duration::from_secs(
                    options.keep_alive_interval_secs.max(1),
                ),
                stall_timeout: std::time::Duration::from_secs(
                    options
                        .keep_alive_interval_secs
                        .saturating_add(options.keep_alive_response_timeout_secs)
                        .max(1),
                ),
                reconnect_backoff: super::policy::build_reconnect_backoff(
                    options.retry_max_attempts,
                    options.retry_backoff_base_ms,
                    options.retry_backoff_max_ms,
                    options.retry_jitter_ratio,
                ),
                ..VncRuntimePolicy::default()
            },
            effective_params,
            resolved_params,
        }
    }

    pub fn desktop_capabilities(&self) -> DesktopCapabilities {
        DesktopCapabilities {
            clipboard: self.connection.clipboard,
            remote_resize: self.dynamic_resolution,
            remote_resize_mode: if self.dynamic_resolution {
                DesktopRemoteResizeMode::Probing
            } else {
                DesktopRemoteResizeMode::Disabled
            },
            viewer_scale: true,
            pointer_input: !self.view_only,
            keyboard_input: !self.view_only,
            local_drive_mapping: false,
            smart_acceleration: false,
        }
    }

    pub fn shared_flag(&self) -> u8 {
        u8::from(self.shared_session)
    }

    pub fn accepts_pointer_input(&self) -> bool {
        !self.view_only
    }

    pub fn accepts_keyboard_input(&self) -> bool {
        !self.view_only
    }

    pub fn requested_encodings(&self) -> Vec<i32> {
        self.requested_encodings_with(
            self.preferred_encoding,
            self.compression_level,
            self.quality_level,
        )
    }

    pub fn requested_encodings_with(
        &self,
        preferred_encoding: VncPreferredEncoding,
        compression_level: u8,
        quality_level: u8,
    ) -> Vec<i32> {
        let mut encodings = Vec::with_capacity(12);
        match preferred_encoding {
            VncPreferredEncoding::Tight => {
                encodings.push(VNC_ENCODING_TIGHT);
                encodings.push(VNC_ENCODING_COMPRESS_LEVEL_0 + i32::from(compression_level));
                encodings.push(VNC_ENCODING_QUALITY_LEVEL_0 + i32::from(quality_level));
            }
            VncPreferredEncoding::Zrle => encodings.push(VNC_ENCODING_ZRLE),
            VncPreferredEncoding::Auto => {
                encodings.push(VNC_ENCODING_TIGHT);
                encodings.push(VNC_ENCODING_COMPRESS_LEVEL_0 + i32::from(compression_level));
                encodings.push(VNC_ENCODING_QUALITY_LEVEL_0 + i32::from(quality_level));
            }
            VncPreferredEncoding::Hextile => encodings.push(VNC_ENCODING_HEXTILE),
            VncPreferredEncoding::Raw => encodings.push(VNC_ENCODING_RAW),
        }
        for encoding in [
            VNC_ENCODING_ZRLE,
            VNC_ENCODING_ZLIB,
            VNC_ENCODING_HEXTILE,
            VNC_ENCODING_CORRE,
            VNC_ENCODING_RRE,
            VNC_ENCODING_RAW,
        ] {
            if !encodings.contains(&encoding) {
                encodings.push(encoding);
            }
        }
        encodings.push(VNC_ENCODING_COPY_RECT);
        match self.cursor_mode {
            VncCursorMode::Remote => {
                encodings.push(VNC_ENCODING_CURSOR);
                encodings.push(VNC_ENCODING_POINTER_POS);
            }
            VncCursorMode::Dot => {
                encodings.push(VNC_ENCODING_POINTER_POS);
            }
            VncCursorMode::Local => {
                encodings.push(VNC_ENCODING_CURSOR);
                encodings.push(VNC_ENCODING_POINTER_POS);
            }
        }
        if self.dynamic_resolution {
            encodings.push(VNC_ENCODING_EXTENDED_DESKTOP_SIZE);
        }
        encodings.push(VNC_ENCODING_DESKTOP_SIZE);
        encodings.push(VNC_ENCODING_LAST_RECT);
        encodings
    }

    pub fn requested_pixel_format(&self) -> PixelFormat {
        match self.color_level {
            VncColorLevel::Full => PixelFormat::rgba8888(),
            VncColorLevel::High => PixelFormat {
                bits_per_pixel: 16,
                depth: 16,
                big_endian: false,
                true_color: true,
                red_max: 31,
                green_max: 63,
                blue_max: 31,
                red_shift: 11,
                green_shift: 5,
                blue_shift: 0,
            },
            VncColorLevel::Medium => PixelFormat {
                bits_per_pixel: 8,
                depth: 8,
                big_endian: false,
                true_color: true,
                red_max: 7,
                green_max: 7,
                blue_max: 3,
                red_shift: 5,
                green_shift: 2,
                blue_shift: 0,
            },
            VncColorLevel::Low => PixelFormat {
                bits_per_pixel: 8,
                depth: 6,
                big_endian: false,
                true_color: true,
                red_max: 3,
                green_max: 3,
                blue_max: 3,
                red_shift: 4,
                green_shift: 2,
                blue_shift: 0,
            },
        }
    }
}

fn effective_encryption_policy(
    requested: VncEncryptionPolicy,
    strict_remote_identity: bool,
) -> VncEncryptionPolicy {
    if !strict_remote_identity {
        return requested;
    }

    match requested {
        VncEncryptionPolicy::RequireX509 | VncEncryptionPolicy::RequireEncrypted => requested,
        VncEncryptionPolicy::ServerChoice
        | VncEncryptionPolicy::PreferEncrypted
        | VncEncryptionPolicy::PreferUnencrypted => VncEncryptionPolicy::RequireEncrypted,
    }
}
