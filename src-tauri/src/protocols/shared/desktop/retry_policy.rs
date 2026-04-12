use std::time::Duration;

use rand::Rng;

pub fn build_retry_backoff(
    max_attempts: u16,
    base_ms: u64,
    max_ms: u64,
    jitter_ratio: f64,
) -> Vec<Duration> {
    let attempts = usize::from(max_attempts);
    if attempts == 0 {
        return Vec::new();
    }

    let base = base_ms.max(1);
    let cap = max_ms.max(base);
    let jitter = jitter_ratio.clamp(0.0, 1.0);
    let mut rng = rand::thread_rng();
    let mut delays = Vec::with_capacity(attempts);
    for attempt in 0..attempts {
        let exponent = u32::try_from(attempt).unwrap_or(0).min(20);
        let unclamped = base.saturating_mul(2_u64.saturating_pow(exponent));
        let capped = unclamped.min(cap);
        let jitter_span = ((capped as f64) * jitter).round() as u64;
        let jitter_ms = if jitter_span == 0 {
            0
        } else {
            rng.gen_range(0..=jitter_span)
        };
        delays.push(Duration::from_millis(
            (capped.saturating_add(jitter_ms)).min(cap),
        ));
    }
    delays
}
