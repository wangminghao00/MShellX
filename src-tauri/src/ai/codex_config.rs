use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use serde::Deserialize;
use serde_json::{Map, Value};
use toml::value::Table;

use crate::errors::{AppError, Result};

use super::types::{
    CodexConfigDto, CodexConfigInputDto, CodexRuntimePatchDto, ProviderKind, ProviderProfileDto,
};

#[derive(Debug, Clone)]
pub struct CodexRuntimeSettings {
    pub model: String,
    pub model_reasoning_effort: String,
    pub model_provider: String,
    pub base_url: String,
    pub wire_api: String,
    pub openai_api_key: Option<String>,
    pub anthropic_api_key: Option<String>,
}

#[derive(Debug, Clone, Default)]
struct CodexCliStatus {
    path: String,
    version: String,
    available: bool,
    error: String,
}

#[derive(Debug, Clone, Deserialize, Default)]
struct CodexToml {
    #[serde(default)]
    model: String,
    #[serde(default)]
    model_reasoning_effort: String,
    #[serde(default)]
    model_provider: String,
    #[serde(default)]
    model_providers: HashMap<String, CodexProviderEntry>,
}

#[derive(Debug, Clone, Deserialize, Default)]
struct CodexProviderEntry {
    #[serde(default)]
    name: String,
    #[serde(default)]
    base_url: String,
    #[serde(default)]
    wire_api: String,
    #[serde(default)]
    requires_openai_auth: bool,
    #[serde(default)]
    requires_anthropic_auth: bool,
}

const MSHELLX_TOML_SECTION: &str = "mshellx";
const MSHELLX_PROVIDER_NAME_KEY: &str = "provider_name";

pub fn read_codex_config() -> Result<CodexConfigDto> {
    let codex_home = resolve_codex_home()?;
    let config_path = codex_home.join("config.toml");
    let auth_path = codex_home.join("auth.json");
    let config_toml = read_text_file(&config_path).unwrap_or_else(default_config_toml);
    let auth_json = read_text_file(&auth_path).unwrap_or_else(default_auth_json);
    let provider_name = read_provider_name(&config_toml);
    let auth_object = parse_auth_value(&auth_json).ok();
    let runtime = parse_runtime_settings(&config_toml, &auth_json);
    let cli = resolve_cli_status();
    Ok(CodexConfigDto {
        provider_name,
        codex_home: codex_home.to_string_lossy().to_string(),
        config_path: config_path.to_string_lossy().to_string(),
        auth_path: auth_path.to_string_lossy().to_string(),
        config_toml,
        auth_json,
        model: runtime.as_ref().map(|item| item.model.clone()).unwrap_or_default(),
        model_reasoning_effort: runtime
            .as_ref()
            .map(|item| item.model_reasoning_effort.clone())
            .unwrap_or_default(),
        model_provider: runtime
            .as_ref()
            .map(|item| item.model_provider.clone())
            .unwrap_or_default(),
        base_url: runtime
            .as_ref()
            .map(|item| item.base_url.clone())
            .unwrap_or_default(),
        wire_api: runtime
            .as_ref()
            .map(|item| item.wire_api.clone())
            .unwrap_or_else(|_| "responses".to_string()),
        cli_path: cli.path,
        cli_version: cli.version,
        cli_available: cli.available,
        cli_error: cli.error,
        has_openai_api_key: auth_object
            .as_ref()
            .and_then(|item| item.get("OPENAI_API_KEY"))
            .and_then(Value::as_str)
            .map(str::trim)
            .is_some_and(|value| !value.is_empty()),
        has_anthropic_api_key: auth_object
            .as_ref()
            .and_then(|item| item.get("ANTHROPIC_API_KEY"))
            .and_then(Value::as_str)
            .map(str::trim)
            .is_some_and(|value| !value.is_empty()),
        load_error: runtime.err().map(|error| error.to_string()).unwrap_or_default(),
    })
}

pub fn save_codex_config(input: CodexConfigInputDto) -> Result<CodexConfigDto> {
    let codex_home = resolve_codex_home()?;
    fs::create_dir_all(&codex_home).map_err(|error| {
        AppError::Other(format!(
            "Create Codex config directory failed: {} ({error})",
            codex_home.to_string_lossy()
        ))
    })?;

    let mut config_value = parse_config_value(&input.config_toml)?;
    write_provider_name(&mut config_value, &input.provider_name);
    let auth_value = parse_auth_value(&input.auth_json)?;

    let normalized_config = toml::to_string_pretty(&config_value)
        .map_err(|error| AppError::Other(format!("Format Codex config.toml failed: {error}")))?;
    let normalized_auth = serde_json::to_string_pretty(&auth_value).map_err(|error| {
        AppError::Other(format!("Format Codex auth.json failed: {error}"))
    })?;

    let config_path = codex_home.join("config.toml");
    let auth_path = codex_home.join("auth.json");
    write_text_file(&config_path, &normalized_config)?;
    write_text_file(&auth_path, &normalized_auth)?;

    read_codex_config()
}

pub fn patch_runtime_settings(input: CodexRuntimePatchDto) -> Result<CodexConfigDto> {
    let codex_home = resolve_codex_home()?;
    fs::create_dir_all(&codex_home).map_err(|error| {
        AppError::Other(format!(
            "Create Codex config directory failed: {} ({error})",
            codex_home.to_string_lossy()
        ))
    })?;

    let config_path = codex_home.join("config.toml");
    let raw = read_text_file(&config_path).unwrap_or_else(default_config_toml);
    let mut config_value = parse_config_value(&raw)?;
    write_string_key(&mut config_value, "model", &input.model);
    write_string_key(
        &mut config_value,
        "model_reasoning_effort",
        &input.model_reasoning_effort,
    );
    let normalized = toml::to_string_pretty(&config_value)
        .map_err(|error| AppError::Other(format!("Format Codex config.toml failed: {error}")))?;
    write_text_file(&config_path, &normalized)?;

    read_codex_config()
}

pub fn hydrate_profile(mut profile: ProviderProfileDto) -> Result<ProviderProfileDto> {
    if profile.kind != ProviderKind::Codex {
        return Ok(profile);
    }

    match read_codex_config() {
        Ok(codex) => {
            profile.base_url = codex.base_url;
            profile.default_model = codex.model;
            profile.has_secret = codex.has_openai_api_key || codex.has_anthropic_api_key;
            profile.secret_ref.clear();
            let mut config = profile.config.as_object().cloned().unwrap_or_default();
            config.insert("source".to_string(), Value::String("codex".to_string()));
            config.insert("configPath".to_string(), Value::String(codex.config_path));
            config.insert("authPath".to_string(), Value::String(codex.auth_path));
            config.insert("wireApi".to_string(), Value::String(codex.wire_api));
            config.insert(
                "modelProvider".to_string(),
                Value::String(codex.model_provider),
            );
            config.insert(
                "modelReasoningEffort".to_string(),
                Value::String(codex.model_reasoning_effort),
            );
            config.insert("cliPath".to_string(), Value::String(codex.cli_path));
            config.insert("cliVersion".to_string(), Value::String(codex.cli_version));
            config.insert("cliAvailable".to_string(), Value::Bool(codex.cli_available));
            config.insert("cliError".to_string(), Value::String(codex.cli_error));
            profile.config = Value::Object(config);
            Ok(profile)
        }
        Err(error) => {
            profile.has_secret = false;
            profile.secret_ref.clear();
            let mut config = profile.config.as_object().cloned().unwrap_or_default();
            config.insert("source".to_string(), Value::String("codex".to_string()));
            config.insert("error".to_string(), Value::String(error.to_string()));
            profile.config = Value::Object(config);
            Ok(profile)
        }
    }
}

pub fn resolve_runtime_settings() -> Result<CodexRuntimeSettings> {
    let codex_home = resolve_codex_home()?;
    let config_toml = read_text_file(&codex_home.join("config.toml")).unwrap_or_else(default_config_toml);
    let auth_json = read_text_file(&codex_home.join("auth.json")).unwrap_or_else(default_auth_json);
    parse_runtime_settings(&config_toml, &auth_json)
}

pub fn locate_cli_path() -> Result<PathBuf> {
    discover_cli_path()
}

fn parse_runtime_settings(config_toml: &str, auth_json: &str) -> Result<CodexRuntimeSettings> {
    let parsed: CodexToml = toml::from_str(config_toml)
        .map_err(|error| AppError::Other(format!("Parse Codex config.toml failed: {error}")))?;
    let provider_key = parsed.model_provider.trim();
    if provider_key.is_empty() {
        return Err(AppError::Other(
            "Codex config.toml is missing `model_provider`".to_string(),
        ));
    }
    let provider = parsed
        .model_providers
        .get(provider_key)
        .ok_or_else(|| {
            AppError::Other(format!(
                "Codex config.toml is missing [model_providers.{provider_key}]"
            ))
        })?
        .clone();
    let model = parsed.model.trim().to_string();
    if model.is_empty() {
        return Err(AppError::Other(
            "Codex config.toml is missing `model`".to_string(),
        ));
    }
    let base_url = normalize_url(&provider.base_url);
    if base_url.is_empty() {
        return Err(AppError::Other(
            "Codex config.toml is missing provider `base_url`".to_string(),
        ));
    }

    Ok(CodexRuntimeSettings {
        model,
        model_reasoning_effort: parsed.model_reasoning_effort.trim().to_string(),
        model_provider: if provider.name.trim().is_empty() {
            provider_key.to_string()
        } else {
            provider.name.trim().to_string()
        },
        base_url,
        wire_api: normalize_wire_api(&provider.wire_api),
        openai_api_key: if provider.requires_openai_auth {
            auth_key_from_json(auth_json, "OPENAI_API_KEY")?
        } else {
            None
        },
        anthropic_api_key: if provider.requires_anthropic_auth {
            auth_key_from_json(auth_json, "ANTHROPIC_API_KEY")?
        } else {
            None
        },
    })
}

fn auth_key_from_json(auth_json: &str, key: &str) -> Result<Option<String>> {
    let parsed = parse_auth_value(auth_json)?;
    Ok(parsed
        .get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned))
}

fn parse_config_value(raw: &str) -> Result<toml::Value> {
    toml::from_str::<toml::Value>(raw)
        .map_err(|error| AppError::Other(format!("Parse Codex config.toml failed: {error}")))
}

fn parse_auth_value(raw: &str) -> Result<Map<String, Value>> {
    let trimmed = raw.trim();
    let value = if trimmed.is_empty() {
        Value::Object(Map::new())
    } else {
        serde_json::from_str::<Value>(trimmed)
            .map_err(|error| AppError::Other(format!("Parse Codex auth.json failed: {error}")))?
    };
    value
        .as_object()
        .cloned()
        .ok_or_else(|| AppError::Other("Codex auth.json must be a JSON object".to_string()))
}

fn read_provider_name(config_toml: &str) -> String {
    parse_config_value(config_toml)
        .ok()
        .and_then(|value| {
            value
                .get(MSHELLX_TOML_SECTION)
                .and_then(toml::Value::as_table)
                .and_then(|table| table.get(MSHELLX_PROVIDER_NAME_KEY))
                .and_then(toml::Value::as_str)
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .map(ToOwned::to_owned)
        })
        .unwrap_or_default()
}

fn resolve_cli_status() -> CodexCliStatus {
    match discover_cli_path() {
        Ok(path) => match read_cli_version(&path) {
            Ok(version) => CodexCliStatus {
                path: path.to_string_lossy().to_string(),
                version,
                available: true,
                error: String::new(),
            },
            Err(error) => CodexCliStatus {
                path: path.to_string_lossy().to_string(),
                version: String::new(),
                available: false,
                error: error.to_string(),
            },
        },
        Err(error) => CodexCliStatus {
            path: String::new(),
            version: String::new(),
            available: false,
            error: error.to_string(),
        },
    }
}

fn discover_cli_path() -> Result<PathBuf> {
    if let Some(value) = std::env::var_os("CODEX_CLI_PATH") {
        let path = PathBuf::from(value);
        if path.is_file() {
            return Ok(path);
        }
    }

    let path_env = std::env::var_os("PATH")
        .ok_or_else(|| AppError::Other("Resolve PATH for Codex CLI failed".to_string()))?;
    for directory in std::env::split_paths(&path_env) {
        if let Some(candidate) = codex_candidate_in_directory(&directory) {
            return Ok(candidate);
        }
    }

    Err(AppError::Other(
        "Codex CLI was not found in PATH. Install Codex or set CODEX_CLI_PATH.".to_string(),
    ))
}

fn codex_candidate_in_directory(directory: &Path) -> Option<PathBuf> {
    if cfg!(windows) {
        let raw = std::env::var("PATHEXT").unwrap_or_else(|_| ".COM;.EXE;.BAT;.CMD".to_string());
        let mut extensions = raw
            .split(';')
            .map(str::trim)
            .filter(|item| !item.is_empty())
            .map(ToOwned::to_owned)
            .collect::<Vec<_>>();
        if !extensions.iter().any(|item| item.eq_ignore_ascii_case(".exe")) {
            extensions.push(".EXE".to_string());
        }
        for extension in extensions {
            let candidate = directory.join(format!("codex{extension}"));
            if candidate.is_file() {
                return Some(candidate);
            }
        }
        return None;
    }

    let candidate = directory.join("codex");
    candidate.is_file().then_some(candidate)
}

fn read_cli_version(path: &Path) -> Result<String> {
    let output = Command::new(path)
        .arg("--version")
        .output()
        .map_err(|error| AppError::Other(format!("Read Codex CLI version failed: {error}")))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let message = if stderr.is_empty() {
            format!("Codex CLI exited with {}", output.status)
        } else {
            stderr
        };
        return Err(AppError::Other(message));
    }
    Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
}

fn write_provider_name(config_value: &mut toml::Value, provider_name: &str) {
    let Some(root) = config_value.as_table_mut() else {
        return;
    };

    let provider_name = provider_name.trim();
    if provider_name.is_empty() {
        if let Some(section) = root
            .get_mut(MSHELLX_TOML_SECTION)
            .and_then(toml::Value::as_table_mut)
        {
            section.remove(MSHELLX_PROVIDER_NAME_KEY);
            if section.is_empty() {
                root.remove(MSHELLX_TOML_SECTION);
            }
        }
        return;
    }

    let section = root
        .entry(MSHELLX_TOML_SECTION.to_string())
        .or_insert_with(|| toml::Value::Table(Table::new()));
    if !section.is_table() {
        *section = toml::Value::Table(Table::new());
    }
    if let Some(section) = section.as_table_mut() {
        section.insert(
            MSHELLX_PROVIDER_NAME_KEY.to_string(),
            toml::Value::String(provider_name.to_string()),
        );
    }
}

fn write_string_key(config_value: &mut toml::Value, key: &str, value: &str) {
    let Some(root) = config_value.as_table_mut() else {
        return;
    };

    let normalized = value.trim();
    if normalized.is_empty() {
        root.remove(key);
        return;
    }

    root.insert(key.to_string(), toml::Value::String(normalized.to_string()));
}

fn resolve_codex_home() -> Result<PathBuf> {
    dirs::home_dir()
        .map(|home| home.join(".codex"))
        .ok_or_else(|| AppError::Other("Resolve user home directory for Codex failed".to_string()))
}

fn read_text_file(path: &Path) -> Option<String> {
    fs::read_to_string(path)
        .ok()
        .map(|value| value.replace("\r\n", "\n"))
        .map(|value| value.trim_end_matches('\n').to_string())
}

fn write_text_file(path: &Path, content: &str) -> Result<()> {
    fs::write(path, format!("{content}\n")).map_err(|error| {
        AppError::Other(format!("Write file failed: {} ({error})", path.to_string_lossy()))
    })
}

fn normalize_url(value: &str) -> String {
    value.trim().trim_end_matches('/').to_string()
}

fn normalize_wire_api(value: &str) -> String {
    let normalized = value.trim().to_ascii_lowercase();
    if normalized.is_empty() {
        "responses".to_string()
    } else {
        normalized
    }
}

fn default_config_toml() -> String {
    r#"model = "gpt-5.4"
model_reasoning_effort = "high"
model_provider = "codex"

[model_providers.codex]
name = "codex"
base_url = "https://api.openai.com/v1"
wire_api = "responses"
requires_openai_auth = true"#
        .to_string()
}

fn default_auth_json() -> String {
    "{}".to_string()
}

#[cfg(test)]
mod tests {
    use super::{read_provider_name, write_provider_name};

    #[test]
    fn provider_name_roundtrip_uses_mshellx_section() {
        let mut value = toml::from_str::<toml::Value>(
            r#"
model = "gpt-5.4"
model_provider = "custom"

[model_providers.custom]
name = "custom"
base_url = "https://api.openai.com/v1"
"#,
        )
        .expect("valid toml");

        write_provider_name(&mut value, "aixj");

        let raw = toml::to_string_pretty(&value).expect("formatted toml");
        assert_eq!(read_provider_name(&raw), "aixj");
        assert!(raw.contains("[mshellx]"));
        assert!(raw.contains("provider_name = \"aixj\""));
    }

    #[test]
    fn empty_provider_name_removes_mshellx_section_when_unused() {
        let mut value = toml::from_str::<toml::Value>(
            r#"
[mshellx]
provider_name = "codex"
"#,
        )
        .expect("valid toml");

        write_provider_name(&mut value, "");

        let raw = toml::to_string_pretty(&value).expect("formatted toml");
        assert!(read_provider_name(&raw).is_empty());
        assert!(!raw.contains("[mshellx]"));
    }
}
