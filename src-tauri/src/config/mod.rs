//! Configuration loading and parsing (TOML + env overlay).

use crate::errors::config_error::ConfigError;
use crate::errors::{AppError, Result};
use crate::types::{AppConfig, ConfigFile};

/// Paths to try for config file (in order).
const CONFIG_PATHS: &[&str] = &["config.toml", "config/default.toml"];
/// Embedded default config when no file is found.
const DEFAULT_TOML: &str = include_str!("../../config/default.toml");

/// Load application configuration: TOML file (if present) then env overrides.
pub fn load() -> Result<AppConfig> {
    let _file_config = load_config_file()?;

    // Configuration is now minimal since we don't need HTTP/WebSocket ports
    Ok(AppConfig {})
}

/// Load config from first existing path, or default embedded TOML.
fn load_config_file() -> Result<ConfigFile> {
    for path in CONFIG_PATHS {
        if let Ok(content) = std::fs::read_to_string(path) {
            let cfg: ConfigFile = toml::from_str(&content)
                .map_err(|e| AppError::Config(ConfigError::Invalid(format!("{path}: {e}"))))?;
            log::debug!("Loaded config from {}", path);
            return Ok(cfg);
        }
    }
    toml::from_str(DEFAULT_TOML)
        .map_err(|e| AppError::Config(ConfigError::Invalid(format!("default.toml: {}", e))))
}
