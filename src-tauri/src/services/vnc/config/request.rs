use crate::protocols::shared::desktop::{
    DesktopBandwidthMode, DesktopCapabilities, DesktopConnectionRequest, DesktopPerformanceProfile,
    DesktopProxyOptions, VncAuthMode, VncColorLevel, VncConnectOptions, VncCursorMode,
    VncEncryptionPolicy, VncPreferredEncoding,
};

use super::policy::VncRuntimePolicy;
use crate::services::vnc::protocol::{
    PixelFormat, VNC_ENCODING_COMPRESS_LEVEL_0, VNC_ENCODING_COPY_RECT, VNC_ENCODING_CORRE,
    VNC_ENCODING_CURSOR, VNC_ENCODING_DESKTOP_SIZE, VNC_ENCODING_HEXTILE, VNC_ENCODING_LAST_RECT,
    VNC_ENCODING_POINTER_POS, VNC_ENCODING_QUALITY_LEVEL_0, VNC_ENCODING_RAW, VNC_ENCODING_RRE,
    VNC_ENCODING_TIGHT, VNC_ENCODING_ZLIB, VNC_ENCODING_ZRLE,
};

#[derive(Debug, Clone)]
pub struct VncSessionRequest {
    pub connection: DesktopConnectionRequest,
    pub view_only: bool,
    pub shared_session: bool,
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
}

impl VncSessionRequest {
    pub fn from_options(options: VncConnectOptions) -> Self {
        let mut request = Self {
            connection: DesktopConnectionRequest {
                host: options.host,
                port: options.port,
                username: options.username,
                password: options.password,
                proxy: options.proxy.clone(),
                width: options.display.width,
                height: options.display.height,
                fullscreen: options.fullscreen,
                target_fps: VncRuntimePolicy::default_target_fps(),
                bandwidth_mode: VncRuntimePolicy::default_bandwidth_mode(),
                bandwidth_limit_kib: VncRuntimePolicy::default_bandwidth_limit_kib(),
                profile: DesktopPerformanceProfile::default(),
                clipboard: options.clipboard,
                local_drive_mapping: false,
                smart_acceleration: false,
                transport_priority: options.transport_priority,
                quic_enabled: options.quic_enabled,
                nat_mode: options.nat_mode,
                stun_servers: options.stun_servers,
                turn_servers: options.turn_servers,
                relay_endpoint: options.relay_endpoint,
                relay_token: options.relay_token,
            },
            view_only: options.view_only,
            shared_session: options.shared_session,
            preferred_encoding: options.preferred_encoding,
            color_level: options.color_level,
            compression_level: options.compression_level,
            quality_level: options.quality_level,
            cursor_mode: options.cursor_mode,
            auth_mode: options.auth_mode,
            encryption_policy: options.encryption_policy,
            tls_server_name: options.tls_server_name,
            proxy: options.proxy,
            policy: VncRuntimePolicy::default(),
        };
        apply_profile_defaults(&mut request, DesktopPerformanceProfile::default());
        request
    }

    pub fn desktop_capabilities(&self) -> DesktopCapabilities {
        DesktopCapabilities {
            clipboard: self.connection.clipboard,
            resize: false,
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
            VncPreferredEncoding::Auto => encodings.push(VNC_ENCODING_ZRLE),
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

fn apply_profile_defaults(request: &mut VncSessionRequest, profile: DesktopPerformanceProfile) {
    request.connection.profile = profile;
    match profile {
        DesktopPerformanceProfile::Lan1080p60 => {
            request.connection.target_fps = 60;
            request.policy.target_fps = 60;
            request.connection.bandwidth_mode = DesktopBandwidthMode::Unlimited;
            request.policy.bandwidth_mode = DesktopBandwidthMode::Unlimited;
            request.preferred_encoding = VncPreferredEncoding::Hextile;
            request.compression_level = 2;
            request.quality_level = 8;
        }
        DesktopPerformanceProfile::Qhd60 => {
            request.connection.target_fps = 60;
            request.policy.target_fps = 60;
            request.connection.bandwidth_mode = DesktopBandwidthMode::Unlimited;
            request.policy.bandwidth_mode = DesktopBandwidthMode::Unlimited;
            request.preferred_encoding = VncPreferredEncoding::Zrle;
            request.compression_level = 4;
            request.quality_level = 8;
        }
        DesktopPerformanceProfile::WanBalanced => {
            request.connection.target_fps = 30;
            request.policy.target_fps = 30;
            request.connection.bandwidth_mode = DesktopBandwidthMode::Auto;
            request.policy.bandwidth_mode = DesktopBandwidthMode::Auto;
            request.preferred_encoding = VncPreferredEncoding::Tight;
            request.compression_level = 7;
            request.quality_level = 6;
        }
    }
}
