//! Shared type definitions across the application.

mod connections;
mod desktop;
mod monitor;
mod runtime;
mod scripts;
mod workspace_window;

pub use connections::*;
pub use desktop::*;
pub use monitor::*;
pub use runtime::*;
pub use scripts::*;
pub use workspace_window::*;

/// Application configuration (runtime, env + toml merged).
#[derive(Debug, Clone)]
pub struct AppConfig {
    // Configuration can be extended here if needed in the future
}

/// TOML file root (for deserialization).
#[derive(Debug, Clone, serde::Deserialize, Default)]
#[serde(rename_all = "kebab-case", deny_unknown_fields)]
pub struct ConfigFile {
    // Configuration file structure can be extended here if needed
}


