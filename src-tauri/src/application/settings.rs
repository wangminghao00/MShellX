use serde_json::Value;

use crate::errors::Result;
use crate::services::SettingsService;

#[derive(Debug, Clone)]
pub struct SettingsApplicationService {
    inner: SettingsService,
}

impl SettingsApplicationService {
    #[must_use]
    pub fn new(inner: SettingsService) -> Self {
        Self { inner }
    }

    pub fn get_app_config(&self) -> Result<Value> {
        self.inner.get_app_config()
    }

    pub fn save_app_config(&self, value: Value) -> Result<Value> {
        self.inner.save_app_config(value)
    }
}
