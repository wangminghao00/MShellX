use crate::api::response::{ApiLocale, ApiResponse};
use crate::errors::{AppError, Result};

pub(crate) const MIN_DESKTOP_TARGET_FPS: u16 = 1;
pub(crate) const MAX_DESKTOP_TARGET_FPS: u16 = 60;

pub(crate) fn resolve_api_locale(locale: Option<String>) -> ApiLocale {
    ApiLocale::parse(locale)
}

pub(crate) fn local_response<T>(locale: Option<String>, result: Result<T>) -> ApiResponse<T> {
    let locale = resolve_api_locale(locale);
    match result {
        Ok(value) => ApiResponse::success(value),
        Err(error) => ApiResponse::error(error.code(), error.localized_message(locale)),
    }
}

pub(crate) fn empty_response(locale: Option<String>, result: Result<()>) -> ApiResponse<()> {
    let locale = resolve_api_locale(locale);
    match result {
        Ok(()) => ApiResponse::empty(),
        Err(error) => ApiResponse::error(error.code(), error.localized_message(locale)),
    }
}

pub(crate) fn proxy_response<T>(
    locale: Option<String>,
    result: Result<ApiResponse<T>>,
) -> ApiResponse<T> {
    let locale = resolve_api_locale(locale);
    match result {
        Ok(response) => response,
        Err(error) => ApiResponse::error(error.code(), error.localized_message(locale)),
    }
}

pub(crate) fn ok_local<T>(locale: Option<String>, result: Result<T>) -> Result<ApiResponse<T>> {
    Ok(local_response(locale, result))
}

pub(crate) fn ok_empty(locale: Option<String>, result: Result<()>) -> Result<ApiResponse<()>> {
    Ok(empty_response(locale, result))
}

pub(crate) fn ok_proxy<T>(
    locale: Option<String>,
    result: Result<ApiResponse<T>>,
) -> Result<ApiResponse<T>> {
    Ok(proxy_response(locale, result))
}

pub(crate) fn require_non_blank(value: &str, field: &str) -> Result<()> {
    if value.trim().is_empty() {
        return Err(AppError::InvalidArgumentRequired(field));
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
        return Err(AppError::InvalidArgumentPositive(field));
    }
    Ok(value)
}
