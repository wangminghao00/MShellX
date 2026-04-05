use serde::de::DeserializeOwned;
use serde::Serialize;
use serde_json::Value;

use crate::errors::{AppError, Result};

pub mod chat_repo;
pub mod knowledge_repo;
pub mod provider_repo;
pub mod run_event_repo;
pub mod run_repo;
pub mod schema;
pub mod thread_session_repo;

pub fn json_from_str<T>(raw: &str, context: &str) -> Result<T>
where
    T: DeserializeOwned,
{
    serde_json::from_str(raw)
        .map_err(|error| AppError::Database(format!("Decode {context} JSON failed: {error}")))
}

pub fn json_to_string<T>(value: &T, context: &str) -> Result<String>
where
    T: Serialize,
{
    serde_json::to_string(value)
        .map_err(|error| AppError::Serialization(format!("Encode {context} JSON failed: {error}")))
}

pub fn value_from_str(raw: &str, context: &str) -> Result<Value> {
    json_from_str(raw, context)
}

pub fn value_to_string(value: &Value, context: &str) -> Result<String> {
    json_to_string(value, context)
}

pub fn bool_to_int(value: bool) -> i64 {
    if value {
        1
    } else {
        0
    }
}

pub fn int_to_bool(value: i64) -> bool {
    value != 0
}
