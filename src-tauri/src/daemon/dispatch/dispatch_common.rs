use serde::de::DeserializeOwned;
use serde::Deserialize;
use serde::Serialize;
use serde_json::Value;

use crate::errors::{AppError, Result};

pub(super) fn field<T: DeserializeOwned>(payload: &Value, key: &str) -> Result<T> {
    serde_json::from_value(payload.get(key).cloned().unwrap_or(Value::Null))
        .map_err(|error| AppError::InvalidPayload(format!("field={key}; error={error}")))
}

pub(super) fn request<T: DeserializeOwned>(payload: &Value) -> Result<T> {
    field(payload, "request")
}

pub(super) fn to_value<T: Serialize>(value: T) -> Result<Value> {
    serde_json::to_value(value)
        .map_err(|error| AppError::Serialization(format!("value serialization failed: {error}")))
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct IdArgs {
    pub id: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct WindowIdArgs {
    pub window_id: String,
}
