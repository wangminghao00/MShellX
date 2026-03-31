use crate::protocols::shared::desktop::{
    DesktopBandwidthMode, DesktopPerformanceProfile, VncColorLevel, VncPreferredEncoding,
};
use crate::services::vnc::config::VncSessionRequest;

pub(super) fn apply_profile_to_vnc_request(
    request: &mut VncSessionRequest,
    profile: DesktopPerformanceProfile,
) {
    request.connection.profile = profile;
    match profile {
        DesktopPerformanceProfile::Lan1080p60 => {
            request.connection.target_fps = 60;
            request.policy.target_fps = 60;
            request.connection.bandwidth_mode = DesktopBandwidthMode::Unlimited;
            request.policy.bandwidth_mode = DesktopBandwidthMode::Unlimited;
            request.connection.bandwidth_limit_kib = 0;
            request.policy.bandwidth_limit_kib = 0;
            request.color_level = VncColorLevel::High;
            request.preferred_encoding = VncPreferredEncoding::Raw;
            request.compression_level = 2;
            request.quality_level = 8;
        }
        DesktopPerformanceProfile::Qhd60 => {
            request.connection.target_fps = 60;
            request.policy.target_fps = 60;
            request.connection.bandwidth_mode = DesktopBandwidthMode::Unlimited;
            request.policy.bandwidth_mode = DesktopBandwidthMode::Unlimited;
            request.connection.bandwidth_limit_kib = 0;
            request.policy.bandwidth_limit_kib = 0;
            request.preferred_encoding = VncPreferredEncoding::Zrle;
            request.compression_level = 4;
            request.quality_level = 8;
        }
        DesktopPerformanceProfile::WanBalanced => {
            request.connection.target_fps = 30;
            request.policy.target_fps = 30;
            request.connection.bandwidth_mode = DesktopBandwidthMode::Auto;
            request.policy.bandwidth_mode = DesktopBandwidthMode::Auto;
            request.connection.bandwidth_limit_kib = 0;
            request.policy.bandwidth_limit_kib = 0;
            request.preferred_encoding = VncPreferredEncoding::Tight;
            request.compression_level = 7;
            request.quality_level = 6;
        }
    }
}
