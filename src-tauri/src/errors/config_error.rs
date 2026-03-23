#[derive(Debug, Clone)]
pub struct ConfigError {
    message: String,
}

impl ConfigError {
    #[allow(non_snake_case)]
    #[must_use]
    pub fn Load(message: String) -> Self {
        Self {
            message: format!("Failed to load config: {message}"),
        }
    }

    #[allow(non_snake_case)]
    #[must_use]
    pub fn Invalid(message: String) -> Self {
        Self {
            message: format!("Invalid config value: {message}"),
        }
    }
}

impl std::fmt::Display for ConfigError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(formatter, "{}", self.message)
    }
}

impl std::error::Error for ConfigError {}
