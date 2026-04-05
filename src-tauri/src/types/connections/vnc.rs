use std::collections::BTreeMap;
use std::sync::OnceLock;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

pub type VncParams = BTreeMap<String, Value>;
pub type VncSecretRefs = BTreeMap<String, String>;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VncConfigDto {
    #[serde(default = "create_default_vnc_params")]
    pub params: VncParams,
    #[serde(default)]
    pub secret_refs: VncSecretRefs,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VncParamManifestEntry {
    pub r#type: String,
    pub default: Value,
    pub group: String,
    pub section: String,
    pub launch: bool,
    #[serde(default)]
    pub enum_values: Vec<String>,
    #[serde(default)]
    pub secret: bool,
    #[serde(default)]
    pub file: bool,
    #[serde(default)]
    pub path: bool,
}

pub type VncParamsManifest = BTreeMap<String, VncParamManifestEntry>;

static VNC_PARAMS_MANIFEST: OnceLock<VncParamsManifest> = OnceLock::new();

pub fn vnc_params_manifest() -> &'static VncParamsManifest {
    VNC_PARAMS_MANIFEST.get_or_init(|| {
        serde_json::from_str(include_str!(
            "../../../../src/shared/vnc/vnc-params.manifest.json"
        ))
        .expect("VNC params manifest should be valid JSON")
    })
}

pub fn create_default_vnc_params() -> VncParams {
    vnc_params_manifest()
        .iter()
        .map(|(key, entry)| (key.clone(), entry.default.clone()))
        .collect()
}

pub fn create_default_vnc_config() -> VncConfigDto {
    VncConfigDto {
        params: create_default_vnc_params(),
        secret_refs: BTreeMap::new(),
    }
}

impl Default for VncConfigDto {
    fn default() -> Self {
        create_default_vnc_config()
    }
}

pub fn normalize_vnc_param_value(key: &str, value: Option<&Value>) -> Value {
    let Some(entry) = vnc_params_manifest().get(key) else {
        return value.cloned().unwrap_or(Value::String(String::new()));
    };

    match entry.r#type.as_str() {
        "boolean" => Value::Bool(match value {
            Some(Value::Bool(current)) => *current,
            Some(Value::Number(number)) => number.as_i64().unwrap_or_default() != 0,
            Some(Value::String(current)) => matches!(
                current.trim().to_ascii_lowercase().as_str(),
                "1" | "true" | "yes" | "on"
            ),
            _ => entry.default.as_bool().unwrap_or(false),
        }),
        "integer" => Value::Number(serde_json::Number::from(match value {
            Some(Value::Number(number)) => number.as_i64().unwrap_or_default(),
            Some(Value::String(current)) => current
                .trim()
                .parse::<i64>()
                .unwrap_or_else(|_| entry.default.as_i64().unwrap_or_default()),
            Some(Value::Bool(current)) => i64::from(*current),
            _ => entry.default.as_i64().unwrap_or_default(),
        })),
        "enum" => {
            let default = entry.default.as_str().unwrap_or_default().to_string();
            let candidate = value
                .and_then(Value::as_str)
                .map(str::trim)
                .unwrap_or(default.as_str());
            let resolved = entry
                .enum_values
                .iter()
                .find(|item| item.eq_ignore_ascii_case(candidate))
                .cloned()
                .unwrap_or(default);
            Value::String(resolved)
        }
        _ => Value::String(
            value
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|current| !current.is_empty())
                .unwrap_or_else(|| entry.default.as_str().unwrap_or_default())
                .to_string(),
        ),
    }
}

pub fn normalize_vnc_params(input: &VncParams) -> VncParams {
    let mut params = create_default_vnc_params();
    for key in vnc_params_manifest().keys() {
        let normalized = normalize_vnc_param_value(key, input.get(key));
        params.insert(key.clone(), normalized);
    }
    params
}

pub fn normalize_vnc_secret_refs(input: &VncSecretRefs) -> VncSecretRefs {
    let mut refs = BTreeMap::new();
    for key in vnc_params_manifest().keys() {
        let Some(value) = input.get(key) else {
            continue;
        };
        let trimmed = value.trim();
        if trimmed.is_empty() {
            continue;
        }
        refs.insert(key.clone(), trimmed.to_string());
    }
    refs
}

pub fn normalize_vnc_config(mut config: VncConfigDto) -> VncConfigDto {
    config.params = normalize_vnc_params(&config.params);
    config.secret_refs = normalize_vnc_secret_refs(&config.secret_refs);
    config
}

pub fn vnc_params_to_json_map(params: &VncParams) -> Value {
    let mut map = Map::new();
    for (key, value) in params {
        map.insert(key.clone(), value.clone());
    }
    Value::Object(map)
}

pub fn redact_vnc_params(params: &VncParams) -> VncParams {
    let mut redacted = params.clone();
    for (key, entry) in vnc_params_manifest() {
        if !entry.secret {
            continue;
        }
        if redacted.contains_key(key) {
            redacted.insert(key.clone(), Value::String("<redacted>".to_string()));
        }
    }
    redacted
}

pub fn redact_vnc_value(value: &Value) -> Value {
    let Some(source) = value.as_object() else {
        return value.clone();
    };
    let mut map = Map::new();
    for (key, current) in source {
        let next = if vnc_params_manifest()
            .get(key)
            .map(|entry| entry.secret)
            .unwrap_or(false)
        {
            Value::String("<redacted>".to_string())
        } else {
            current.clone()
        };
        map.insert(key.clone(), next);
    }
    Value::Object(map)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{
        create_default_vnc_config, create_default_vnc_params, redact_vnc_params, redact_vnc_value,
        vnc_params_manifest,
    };

    #[test]
    fn contract_vnc_manifest_materializes_every_default_param() {
        let manifest = vnc_params_manifest();
        let defaults = create_default_vnc_params();

        assert!(!manifest.is_empty());
        assert_eq!(defaults.len(), manifest.len());
        assert_eq!(
            defaults
                .get("ColorLevel")
                .and_then(serde_json::Value::as_str),
            Some("rgb565")
        );

        for (key, entry) in manifest {
            assert!(
                matches!(
                    entry.r#type.as_str(),
                    "string" | "integer" | "boolean" | "enum"
                ),
                "unexpected manifest type for {key}: {}",
                entry.r#type
            );
            assert!(
                matches!(
                    entry.section.as_str(),
                    "general" | "security" | "viewer" | "performance"
                ),
                "unexpected manifest section for {key}: {}",
                entry.section
            );
            assert!(
                !entry.group.trim().is_empty(),
                "manifest group must not be empty for {key}"
            );
            assert!(
                defaults.contains_key(key),
                "default params missing manifest key {key}"
            );
            if entry.r#type == "enum" {
                assert!(
                    !entry.enum_values.is_empty(),
                    "enum param {key} must declare enum_values"
                );
                let default = entry.default.as_str().unwrap_or_default();
                assert!(
                    entry
                        .enum_values
                        .iter()
                        .any(|value| value.eq_ignore_ascii_case(default)),
                    "enum default {default} must exist in enum_values for {key}"
                );
            }
        }
    }

    #[test]
    fn contract_vnc_default_config_contains_empty_secret_refs() {
        let config = create_default_vnc_config();

        assert!(config.secret_refs.is_empty());
        assert_eq!(
            config
                .params
                .get("DesktopSize")
                .and_then(serde_json::Value::as_str),
            Some("1440x864")
        );
        assert_eq!(
            config
                .params
                .get("PreferredEncoding")
                .and_then(serde_json::Value::as_str),
            Some("Auto")
        );
    }

    #[test]
    fn redact_vnc_helpers_hide_manifest_secret_params() {
        let mut params = create_default_vnc_params();
        params.insert("Password".to_string(), json!("secret"));
        params.insert("UserName".to_string(), json!("viewer"));

        let redacted = redact_vnc_params(&params);
        assert_eq!(redacted.get("Password"), Some(&json!("<redacted>")));
        assert_eq!(redacted.get("UserName"), Some(&json!("viewer")));

        let value = redact_vnc_value(&json!({
            "Password": "secret",
            "UserName": "viewer",
            "authMode": "auto"
        }));
        assert_eq!(value["Password"], json!("<redacted>"));
        assert_eq!(value["UserName"], json!("viewer"));
        assert_eq!(value["authMode"], json!("auto"));
    }
}
