use crate::errors::{AppError, Result};

pub(crate) const MIN_DESKTOP_TARGET_FPS: u16 = 1;
pub(crate) const MAX_DESKTOP_TARGET_FPS: u16 = 60;

pub(crate) fn require_non_blank(value: &str, field: &str) -> Result<()> {
    if value.trim().is_empty() {
        return Err(AppError::Other(format!(
            "Invalid {field}: value is required"
        )));
    }
    Ok(())
}

pub(crate) fn ensure_non_blank(value: &str, field: &str) -> Result<()> {
    require_non_blank(value, field)
}

pub(crate) fn normalize_required_string(value: String, field: &str) -> Result<String> {
    let trimmed = value.trim();
    require_non_blank(trimmed, field)?;
    Ok(trimmed.to_string())
}

pub(crate) fn normalize_target_fps(target_fps: u16) -> u16 {
    target_fps.clamp(MIN_DESKTOP_TARGET_FPS, MAX_DESKTOP_TARGET_FPS)
}

pub(crate) fn require_positive_dimension(value: u16, field: &str) -> Result<u16> {
    if value == 0 {
        return Err(AppError::Other(format!(
            "Invalid {field}: value must be greater than 0"
        )));
    }
    Ok(value)
}
