//! Utility functions, logging, formatting, and helpers.

use std::time::{SystemTime, UNIX_EPOCH};

/// Current Unix timestamp in milliseconds.
#[inline]
pub fn unix_timestamp_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Generate a unique ID (UUID v4).
#[inline]
pub fn generate_id() -> String {
    uuid::Uuid::new_v4().to_string()
}
