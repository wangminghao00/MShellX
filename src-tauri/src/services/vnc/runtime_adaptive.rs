use crate::protocols::shared::desktop::{DesktopPerformanceProfile, VncPreferredEncoding};

pub(super) fn ewma(current: f64, next: f64) -> f64 {
    if next <= 0.0 {
        current
    } else if current <= 0.0 {
        next
    } else {
        current * 0.8 + next * 0.2
    }
}

pub(super) fn select_adaptive_encoding(
    profile: DesktopPerformanceProfile,
    current: VncPreferredEncoding,
    decode_ms_avg: f64,
    upload_ms_avg: f64,
    decoded_bytes: usize,
) -> VncPreferredEncoding {
    match profile {
        DesktopPerformanceProfile::Lan1080p60 => {
            if upload_ms_avg > 18.0 || decoded_bytes > 6 * 1024 * 1024 {
                VncPreferredEncoding::Zrle
            } else if decode_ms_avg > 10.0 {
                VncPreferredEncoding::Zrle
            } else {
                VncPreferredEncoding::Raw
            }
        }
        DesktopPerformanceProfile::Qhd60 => {
            if upload_ms_avg > 20.0 {
                VncPreferredEncoding::Tight
            } else {
                VncPreferredEncoding::Zrle
            }
        }
        DesktopPerformanceProfile::WanBalanced => {
            if upload_ms_avg > 12.0 || decode_ms_avg > 10.0 {
                VncPreferredEncoding::Tight
            } else if matches!(
                current,
                VncPreferredEncoding::Tight | VncPreferredEncoding::Auto
            ) {
                VncPreferredEncoding::Tight
            } else {
                current
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::select_adaptive_encoding;
    use crate::protocols::shared::desktop::{DesktopPerformanceProfile, VncPreferredEncoding};

    #[test]
    fn lan_profile_prefers_raw_when_decode_and_upload_costs_are_low() {
        assert_eq!(
            select_adaptive_encoding(
                DesktopPerformanceProfile::Lan1080p60,
                VncPreferredEncoding::Zrle,
                3.0,
                4.0,
                256 * 1024,
            ),
            VncPreferredEncoding::Raw
        );
    }

    #[test]
    fn lan_profile_falls_back_to_zrle_under_upload_pressure() {
        assert_eq!(
            select_adaptive_encoding(
                DesktopPerformanceProfile::Lan1080p60,
                VncPreferredEncoding::Raw,
                4.0,
                24.0,
                512 * 1024,
            ),
            VncPreferredEncoding::Zrle
        );
    }

    #[test]
    fn lan_profile_avoids_hextile_when_decode_cost_rises() {
        assert_eq!(
            select_adaptive_encoding(
                DesktopPerformanceProfile::Lan1080p60,
                VncPreferredEncoding::Raw,
                14.0,
                4.0,
                512 * 1024,
            ),
            VncPreferredEncoding::Zrle
        );
    }

    #[test]
    fn qhd_profile_uses_tight_when_upload_latency_rises() {
        assert_eq!(
            select_adaptive_encoding(
                DesktopPerformanceProfile::Qhd60,
                VncPreferredEncoding::Zrle,
                5.0,
                25.0,
                1024 * 1024,
            ),
            VncPreferredEncoding::Tight
        );
    }

    #[test]
    fn wan_profile_relaxes_from_tight_when_link_is_stable() {
        assert_eq!(
            select_adaptive_encoding(
                DesktopPerformanceProfile::WanBalanced,
                VncPreferredEncoding::Tight,
                4.0,
                5.0,
                128 * 1024,
            ),
            VncPreferredEncoding::Tight
        );
    }
}
