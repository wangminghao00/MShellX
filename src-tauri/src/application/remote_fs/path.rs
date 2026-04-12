use std::path::{Path, PathBuf};

use crate::errors::{AppError, Result};

pub(super) fn ensure_absolute_local_path(path: &Path, field: &str) -> Result<()> {
    if path.is_absolute() {
        return Ok(());
    }
    Err(AppError::InvalidArgumentAbsolutePath(field))
}

pub(super) fn sanitize_download_target_path(path: &Path) -> PathBuf {
    let Some(file_name) = path.file_name().and_then(|value| value.to_str()) else {
        return path.to_path_buf();
    };

    let sanitized_file_name = sanitize_local_entry_name(file_name);
    if sanitized_file_name == file_name {
        return path.to_path_buf();
    }

    match path.parent() {
        Some(parent) if !parent.as_os_str().is_empty() => parent.join(sanitized_file_name),
        _ => PathBuf::from(sanitized_file_name),
    }
}

pub(super) fn sanitize_local_entry_name(name: &str) -> String {
    #[cfg(target_os = "windows")]
    {
        sanitize_windows_entry_name(name)
    }

    #[cfg(not(target_os = "windows"))]
    {
        let trimmed = name.trim();
        if trimmed.is_empty() {
            "download".to_string()
        } else {
            trimmed.to_string()
        }
    }
}

pub(super) fn get_remote_name(path: &str) -> String {
    path.rsplit('/')
        .find(|segment| !segment.is_empty())
        .map(ToString::to_string)
        .unwrap_or_else(|| "root".to_string())
}

#[cfg(target_os = "windows")]
fn sanitize_windows_entry_name(name: &str) -> String {
    let invalid = ['<', '>', ':', '"', '/', '\\', '|', '?', '*'];
    let mut sanitized = name
        .chars()
        .map(|ch| {
            if ch.is_control() || invalid.contains(&ch) {
                '_'
            } else {
                ch
            }
        })
        .collect::<String>();

    sanitized = sanitized.trim_end_matches(['.', ' ']).to_string();
    if sanitized.is_empty() || sanitized == "." || sanitized == ".." {
        return "download".to_string();
    }

    let stem = sanitized.split('.').next().unwrap_or_default();
    if is_windows_reserved_name(stem) {
        if let Some((prefix, suffix)) = sanitized.split_once('.') {
            sanitized = format!("{prefix}_.{suffix}");
        } else {
            sanitized.push('_');
        }
    }

    sanitized
}

#[cfg(target_os = "windows")]
fn is_windows_reserved_name(name: &str) -> bool {
    let normalized = name.trim().to_ascii_uppercase();
    matches!(
        normalized.as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    )
}
