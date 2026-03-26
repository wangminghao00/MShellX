use std::time::Duration;

use crate::protocols::shared::desktop::DesktopBandwidthMode;

#[derive(Debug, Clone)]
pub struct VncRuntimePolicy {
    pub connect_timeout: Duration,
    pub target_fps: u16,
    pub bandwidth_mode: DesktopBandwidthMode,
    pub bandwidth_limit_kib: u32,
    pub keepalive_interval: Duration,
    pub stall_timeout: Duration,
    pub reconnect_backoff: Vec<Duration>,
}

impl VncRuntimePolicy {
    pub fn default_connect_timeout() -> Duration {
        Duration::from_secs(8)
    }

    pub fn default_target_fps() -> u16 {
        30
    }

    pub fn default_bandwidth_limit_kib() -> u32 {
        0
    }

    pub fn default_bandwidth_mode() -> DesktopBandwidthMode {
        DesktopBandwidthMode::Unlimited
    }

    pub fn default_keepalive_interval() -> Duration {
        Duration::from_secs(30)
    }

    pub fn default_stall_timeout() -> Duration {
        Duration::from_secs(60)
    }

    pub fn default_reconnect_backoff() -> Vec<Duration> {
        vec![
            Duration::from_secs(1),
            Duration::from_secs(2),
            Duration::from_secs(5),
            Duration::from_secs(10),
            Duration::from_secs(15),
        ]
    }
}

impl Default for VncRuntimePolicy {
    fn default() -> Self {
        Self {
            connect_timeout: Self::default_connect_timeout(),
            target_fps: Self::default_target_fps(),
            bandwidth_mode: Self::default_bandwidth_mode(),
            bandwidth_limit_kib: Self::default_bandwidth_limit_kib(),
            keepalive_interval: Self::default_keepalive_interval(),
            stall_timeout: Self::default_stall_timeout(),
            reconnect_backoff: Self::default_reconnect_backoff(),
        }
    }
}
