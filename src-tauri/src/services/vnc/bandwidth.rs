use tokio::time::Instant;

use crate::protocols::shared::desktop::DesktopBandwidthMode;

pub(super) const AUTO_BANDWIDTH_INITIAL_KIB_PER_SEC: u32 = 2048;
pub(super) const AUTO_BANDWIDTH_MIN_KIB_PER_SEC: u32 = 256;
pub(super) const AUTO_BANDWIDTH_MAX_KIB_PER_SEC: u32 = 8192;

#[derive(Debug, Clone)]
pub(super) struct BandwidthLimiter {
    mode: DesktopBandwidthMode,
    manual_limit_bytes_per_sec: u64,
    auto_limit_bytes_per_sec: u64,
    target_fps: u16,
    available_bytes: f64,
    smoothed_frame_bytes: f64,
    last_refill: Instant,
    last_sample_at: Option<Instant>,
}

impl BandwidthLimiter {
    pub(super) fn new(mode: DesktopBandwidthMode, limit_kib_per_sec: u32, target_fps: u16) -> Self {
        let manual_limit_bytes_per_sec = u64::from(limit_kib_per_sec) * 1024;
        let mut limiter = Self {
            mode,
            manual_limit_bytes_per_sec,
            auto_limit_bytes_per_sec: u64::from(AUTO_BANDWIDTH_INITIAL_KIB_PER_SEC) * 1024,
            target_fps: target_fps.clamp(1, 60),
            available_bytes: 0.0,
            smoothed_frame_bytes: 0.0,
            last_refill: Instant::now(),
            last_sample_at: None,
        };
        limiter.reset_budget();
        limiter
    }

    pub(super) fn configure(&mut self, mode: DesktopBandwidthMode, limit_kib_per_sec: u32) {
        self.mode = mode;
        self.manual_limit_bytes_per_sec = u64::from(limit_kib_per_sec) * 1024;
        if matches!(mode, DesktopBandwidthMode::Auto) && self.auto_limit_bytes_per_sec == 0 {
            self.auto_limit_bytes_per_sec = u64::from(AUTO_BANDWIDTH_INITIAL_KIB_PER_SEC) * 1024;
        }
        self.reset_budget();
    }

    pub(super) fn set_target_fps(&mut self, target_fps: u16) {
        self.target_fps = target_fps.clamp(1, 60);
    }

    pub(super) fn effective_limit_bytes_per_sec(&self) -> u64 {
        match self.mode {
            DesktopBandwidthMode::Unlimited => 0,
            DesktopBandwidthMode::Manual => self.manual_limit_bytes_per_sec,
            DesktopBandwidthMode::Auto => self.auto_limit_bytes_per_sec,
        }
    }

    pub(super) fn can_request_frame(&mut self) -> bool {
        if self.effective_limit_bytes_per_sec() == 0 {
            return true;
        }
        self.refill();
        self.available_bytes >= self.minimum_request_credit() as f64
    }

    pub(super) fn observe_frame(&mut self, bytes: u64) {
        if bytes > 0 {
            let sample = bytes as f64;
            self.smoothed_frame_bytes = if self.smoothed_frame_bytes <= 0.0 {
                sample
            } else {
                self.smoothed_frame_bytes * 0.7 + sample * 0.3
            };
        }
        if matches!(self.mode, DesktopBandwidthMode::Auto) {
            self.update_auto_limit(bytes);
        }
        self.consume(bytes);
    }

    pub(super) fn consume(&mut self, bytes: u64) {
        let effective_limit = self.effective_limit_bytes_per_sec();
        if effective_limit == 0 {
            return;
        }
        self.refill();
        self.available_bytes = (self.available_bytes - bytes as f64).max(-(effective_limit as f64));
    }

    fn reset_budget(&mut self) {
        let effective = self.effective_limit_bytes_per_sec();
        self.available_bytes = effective as f64;
        self.last_refill = Instant::now();
        self.last_sample_at = None;
    }

    fn update_auto_limit(&mut self, bytes: u64) {
        let now = Instant::now();
        let previous = self.last_sample_at.replace(now);
        let Some(previous) = previous else {
            return;
        };
        let elapsed_secs = now.duration_since(previous).as_secs_f64();
        if elapsed_secs <= 0.0 {
            return;
        }
        let estimated_bytes_per_sec = ((bytes as f64 / elapsed_secs) as u64).clamp(
            u64::from(AUTO_BANDWIDTH_MIN_KIB_PER_SEC) * 1024,
            u64::from(AUTO_BANDWIDTH_MAX_KIB_PER_SEC) * 1024,
        );
        let smoothed = ((self.auto_limit_bytes_per_sec as f64 * 0.7)
            + (estimated_bytes_per_sec as f64 * 0.3))
            .round() as u64;
        self.auto_limit_bytes_per_sec = smoothed.clamp(
            u64::from(AUTO_BANDWIDTH_MIN_KIB_PER_SEC) * 1024,
            u64::from(AUTO_BANDWIDTH_MAX_KIB_PER_SEC) * 1024,
        );
    }

    fn refill(&mut self) {
        let effective_limit = self.effective_limit_bytes_per_sec();
        if effective_limit == 0 {
            return;
        }
        let now = Instant::now();
        let elapsed = now.duration_since(self.last_refill).as_secs_f64();
        self.last_refill = now;
        self.available_bytes =
            (self.available_bytes + elapsed * effective_limit as f64).min(effective_limit as f64);
    }

    fn minimum_request_credit(&self) -> u64 {
        let effective_limit = self.effective_limit_bytes_per_sec();
        if effective_limit == 0 {
            return 0;
        }
        let per_frame_budget = (effective_limit / u64::from(self.target_fps.max(1))).max(1);
        let smoothed_frame_credit = if self.smoothed_frame_bytes <= 0.0 {
            per_frame_budget
        } else {
            (self.smoothed_frame_bytes.round() as u64)
                .min(per_frame_budget.saturating_mul(2))
                .max((per_frame_budget / 2).max(1))
        };
        smoothed_frame_credit.clamp(1, 64 * 1024)
    }

    #[cfg(test)]
    pub(super) fn minimum_request_credit_for_test(&self) -> u64 {
        self.minimum_request_credit()
    }
}
