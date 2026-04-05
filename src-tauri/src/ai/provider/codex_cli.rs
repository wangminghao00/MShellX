use std::ffi::OsString;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use serde_json::Value;

use crate::ai::models::{CodexConfigDto, CodexConfigInputDto, ProviderKind, ProviderProfileDto};
use crate::errors::{AppError, Result};

const MSHELLX_TOML_SECTION: &str = "mshellx";
const MSHELLX_PROVIDER_NAME_KEY: &str = "provider_name";
const MSHELLX_MCP_SERVER: &str = "mshellx";
const MSHELLX_MCP_APPROVAL_MODE: &str = "approve";
const MSHELLX_MCP_TOOLS: [&str; 3] = ["mshellx_ssh", "mshellx_file", "mshellx_session_lookup"];
const DEFAULT_CONFIG_TOML: &str = r#"model = "gpt-5.4"
model_provider = "codex"
model_reasoning_effort = "high"
approval_policy = "never"
sandbox_mode = "workspace-write"

[mshellx]
provider_name = "codex"
"#;

#[derive(Debug, Clone)]
pub struct CodexRuntimeSettings {
    pub provider_name: String,
    pub codex_home: PathBuf,
    pub config_path: PathBuf,
    pub auth_path: PathBuf,
    pub cli_path: String,
    pub cli_version: String,
    pub cli_available: bool,
    pub model: String,
    pub model_provider: String,
    pub model_reasoning_effort: String,
    pub default_profile: String,
    pub sandbox_mode: String,
    pub approval_policy: String,
    pub mcp_bridge_registered: bool,
    pub mcp_bridge_command: String,
    pub mcp_tools_approved: bool,
    pub mcp_tools_missing_approval: Vec<String>,
    pub auth_configured: bool,
}

pub fn read_codex_config() -> Result<CodexConfigDto> {
    let codex_home = resolve_codex_home()?;
    let config_path = codex_home.join("config.toml");
    let auth_path = codex_home.join("auth.json");
    let config_toml = load_config_toml_with_repair(&codex_home, &config_path)?;
    let auth_json = read_text_file(&auth_path).unwrap_or_else(default_auth_json);
    let load_result = parse_runtime_settings(&config_toml, &auth_json, &codex_home);
    let provider_name = load_result
        .as_ref()
        .map(|item| item.provider_name.clone())
        .unwrap_or_else(|_| "codex".to_string());
    let (cli_path, cli_version, cli_available) = detect_cli_status();
    let auth_configured = auth_is_configured(&auth_json);
    let model_options = collect_model_options(&config_toml, load_result.as_ref().ok());

    Ok(CodexConfigDto {
        provider_name,
        codex_home: codex_home.to_string_lossy().to_string(),
        config_path: config_path.to_string_lossy().to_string(),
        auth_path: auth_path.to_string_lossy().to_string(),
        config_toml,
        auth_json,
        cli_path,
        cli_version,
        cli_available,
        model: load_result
            .as_ref()
            .map(|item| item.model.clone())
            .unwrap_or_default(),
        model_options,
        model_provider: load_result
            .as_ref()
            .map(|item| item.model_provider.clone())
            .unwrap_or_default(),
        model_reasoning_effort: load_result
            .as_ref()
            .map(|item| item.model_reasoning_effort.clone())
            .unwrap_or_default(),
        default_profile: load_result
            .as_ref()
            .map(|item| item.default_profile.clone())
            .unwrap_or_default(),
        sandbox_mode: load_result
            .as_ref()
            .map(|item| item.sandbox_mode.clone())
            .unwrap_or_default(),
        approval_policy: load_result
            .as_ref()
            .map(|item| item.approval_policy.clone())
            .unwrap_or_default(),
        mcp_bridge_registered: load_result
            .as_ref()
            .map(|item| item.mcp_bridge_registered)
            .unwrap_or(false),
        mcp_bridge_command: load_result
            .as_ref()
            .map(|item| item.mcp_bridge_command.clone())
            .unwrap_or_else(|_| expected_bridge_command()),
        mcp_tools: MSHELLX_MCP_TOOLS
            .iter()
            .map(|item| (*item).to_string())
            .collect(),
        auth_configured,
        load_error: load_result
            .err()
            .map(|error| error.to_string())
            .unwrap_or_default(),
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
    ensure_bridge_registration(&mut config_value)?;
    let auth_value = parse_auth_value(&input.auth_json)?;

    let normalized_config = toml::to_string_pretty(&config_value)
        .map_err(|error| AppError::Other(format!("Format Codex config.toml failed: {error}")))?;
    let normalized_auth = serde_json::to_string_pretty(&auth_value)
        .map_err(|error| AppError::Other(format!("Format Codex auth.json failed: {error}")))?;

    write_text_file(&codex_home.join("config.toml"), &normalized_config)?;
    write_text_file(&codex_home.join("auth.json"), &normalized_auth)?;
    read_codex_config()
}

pub fn hydrate_profile(mut profile: ProviderProfileDto) -> Result<ProviderProfileDto> {
    if profile.kind != ProviderKind::Codex {
        return Ok(profile);
    }

    match read_codex_config() {
        Ok(codex) => {
            profile.base_url.clear();
            profile.default_model = codex.model.clone();
            profile.has_secret = codex.auth_configured;
            profile.secret_ref.clear();
            let mut config = profile.config.as_object().cloned().unwrap_or_default();
            config.insert("source".to_string(), Value::String("codexCli".to_string()));
            config.insert("codexHome".to_string(), Value::String(codex.codex_home));
            config.insert("configPath".to_string(), Value::String(codex.config_path));
            config.insert("authPath".to_string(), Value::String(codex.auth_path));
            config.insert("cliPath".to_string(), Value::String(codex.cli_path));
            config.insert("cliVersion".to_string(), Value::String(codex.cli_version));
            config.insert("cliAvailable".to_string(), Value::Bool(codex.cli_available));
            config.insert(
                "modelProvider".to_string(),
                Value::String(codex.model_provider),
            );
            config.insert(
                "modelReasoningEffort".to_string(),
                Value::String(codex.model_reasoning_effort),
            );
            config.insert(
                "defaultProfile".to_string(),
                Value::String(codex.default_profile),
            );
            config.insert("sandboxMode".to_string(), Value::String(codex.sandbox_mode));
            config.insert(
                "approvalPolicy".to_string(),
                Value::String(codex.approval_policy),
            );
            config.insert(
                "mcpBridgeRegistered".to_string(),
                Value::Bool(codex.mcp_bridge_registered),
            );
            config.insert(
                "mcpBridgeCommand".to_string(),
                Value::String(codex.mcp_bridge_command),
            );
            config.insert(
                "authConfigured".to_string(),
                Value::Bool(codex.auth_configured),
            );
            config.insert(
                "mcpTools".to_string(),
                Value::Array(
                    codex
                        .mcp_tools
                        .into_iter()
                        .map(Value::String)
                        .collect::<Vec<_>>(),
                ),
            );
            if !codex.load_error.trim().is_empty() {
                config.insert("loadError".to_string(), Value::String(codex.load_error));
            } else {
                config.remove("loadError");
            }
            profile.config = Value::Object(config);
            Ok(profile)
        }
        Err(error) => {
            profile.has_secret = false;
            profile.secret_ref.clear();
            let mut config = profile.config.as_object().cloned().unwrap_or_default();
            config.insert("source".to_string(), Value::String("codexCli".to_string()));
            config.insert("loadError".to_string(), Value::String(error.to_string()));
            profile.config = Value::Object(config);
            Ok(profile)
        }
    }
}

pub fn resolve_runtime_settings() -> Result<CodexRuntimeSettings> {
    let codex_home = resolve_codex_home()?;
    let config_path = codex_home.join("config.toml");
    let auth_path = codex_home.join("auth.json");
    let config_toml = load_config_toml_with_repair(&codex_home, &config_path)?;
    let auth_json = read_text_file(&auth_path).unwrap_or_else(default_auth_json);
    let mut runtime = parse_runtime_settings(&config_toml, &auth_json, &codex_home)?;
    let (cli_path, cli_version, cli_available) = detect_cli_status();
    runtime.cli_path = cli_path;
    runtime.cli_version = cli_version;
    runtime.cli_available = cli_available;
    Ok(runtime)
}

pub fn bridge_tools() -> Vec<String> {
    MSHELLX_MCP_TOOLS
        .iter()
        .map(|item| (*item).to_string())
        .collect()
}

fn parse_runtime_settings(
    config_toml: &str,
    auth_json: &str,
    codex_home: &Path,
) -> Result<CodexRuntimeSettings> {
    let config = parse_config_value(config_toml)?;
    let auth = parse_auth_value(auth_json)?;
    let provider_name = read_provider_name(&config);
    let mcp_bridge_command = read_mcp_bridge_command(&config);
    let mcp_tools_missing_approval = missing_mcp_tool_approvals(&config);
    let mcp_tools_approved = mcp_tools_missing_approval.is_empty();
    let mcp_bridge_registered = !mcp_bridge_command.trim().is_empty() && mcp_tools_approved;

    Ok(CodexRuntimeSettings {
        provider_name,
        codex_home: codex_home.to_path_buf(),
        config_path: codex_home.join("config.toml"),
        auth_path: codex_home.join("auth.json"),
        cli_path: String::new(),
        cli_version: String::new(),
        cli_available: false,
        model: required_effective_config_string(&config, "model")?,
        model_provider: effective_config_string(&config, "model_provider").unwrap_or_default(),
        model_reasoning_effort: effective_config_string(&config, "model_reasoning_effort")
            .unwrap_or_default(),
        default_profile: config_string(&config, "profile").unwrap_or_default(),
        sandbox_mode: effective_config_string(&config, "sandbox_mode").unwrap_or_default(),
        approval_policy: effective_config_string(&config, "approval_policy").unwrap_or_default(),
        mcp_bridge_registered,
        mcp_bridge_command,
        mcp_tools_approved,
        mcp_tools_missing_approval,
        auth_configured: auth_object_is_configured(&auth),
    })
}

fn collect_model_options(config_toml: &str, runtime: Option<&CodexRuntimeSettings>) -> Vec<String> {
    let mut options = Vec::<String>::new();

    if let Some(runtime) = runtime {
        push_unique_model(&mut options, &runtime.model);
    }

    if let Ok(config) = parse_config_value(config_toml) {
        if let Some(model) = config_string(&config, "model") {
            push_unique_model(&mut options, &model);
        }

        if let Some(profiles) = config.get("profiles").and_then(toml::Value::as_table) {
            for profile in profiles.values() {
                if let Some(table) = profile.as_table() {
                    if let Some(model) = table.get("model").and_then(toml::Value::as_str) {
                        push_unique_model(&mut options, model);
                    }
                }
            }
        }
    }

    options
}

fn push_unique_model(target: &mut Vec<String>, model: &str) {
    let normalized = model.trim();
    if normalized.is_empty() {
        return;
    }
    if target.iter().any(|item| item == normalized) {
        return;
    }
    target.push(normalized.to_string());
}

fn resolve_codex_home() -> Result<PathBuf> {
    dirs::home_dir()
        .map(|home| home.join(".codex"))
        .ok_or_else(|| AppError::Other("Resolve Codex home failed".to_string()))
}

fn detect_cli_status() -> (String, String, bool) {
    let candidates = resolve_cli_candidates();
    if candidates.is_empty() {
        log::info!("[ai-codex] cli probe found no candidates");
        return ("codex".to_string(), String::new(), false);
    }

    let mut first_candidate = None;
    let mut last_error = String::new();
    for path in candidates {
        if first_candidate.is_none() {
            first_candidate = Some(path.clone());
        }
        match Command::new(&path).arg("--version").output() {
            Ok(output) => {
                let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
                let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
                let version = if !stdout.is_empty() {
                    stdout.clone()
                } else {
                    stderr.clone()
                };
                if output.status.success() && !version.is_empty() {
                    log::info!(
                        "[ai-codex] cli probe succeeded path={} version={}",
                        path.to_string_lossy(),
                        version
                    );
                    return (path.to_string_lossy().to_string(), version, true);
                }
                last_error = if !stderr.is_empty() {
                    stderr
                } else if !stdout.is_empty() {
                    stdout
                } else {
                    format!("exit={:?}", output.status.code())
                };
                log::info!(
                    "[ai-codex] cli probe failed path={} status={:?} detail={}",
                    path.to_string_lossy(),
                    output.status.code(),
                    truncate_log_detail(&last_error)
                );
            }
            Err(error) => {
                last_error = error.to_string();
                log::info!(
                    "[ai-codex] cli probe spawn failed path={} error={}",
                    path.to_string_lossy(),
                    truncate_log_detail(&last_error)
                );
            }
        }
    }

    let fallback = first_candidate
        .map(|path| path.to_string_lossy().to_string())
        .unwrap_or_else(|| "codex".to_string());
    log::info!(
        "[ai-codex] cli unavailable path={} last_error={}",
        fallback,
        truncate_log_detail(&last_error)
    );
    (fallback, String::new(), false)
}

fn resolve_cli_candidates() -> Vec<PathBuf> {
    let mut candidates = Vec::new();
    push_cli_candidate(
        &mut candidates,
        std::env::var_os("CODEX_CLI_PATH").map(PathBuf::from),
    );
    push_cli_candidate(&mut candidates, find_executable_in_path("codex"));
    push_cli_candidate(&mut candidates, find_executable_in_path("codex.exe"));

    if let Some(home) = dirs::home_dir() {
        push_cli_candidate(
            &mut candidates,
            Some(
                home.join("AppData")
                    .join("Roaming")
                    .join("npm")
                    .join("codex.cmd"),
            ),
        );
        push_cli_candidate(
            &mut candidates,
            Some(
                home.join("AppData")
                    .join("Roaming")
                    .join("npm")
                    .join("codex"),
            ),
        );
        push_cli_candidate(
            &mut candidates,
            Some(home.join(".cargo").join("bin").join("codex.exe")),
        );
        collect_extension_codex_candidates(
            &mut candidates,
            &home.join(".vscode").join("extensions"),
        );
        collect_extension_codex_candidates(
            &mut candidates,
            &home.join(".cursor").join("extensions"),
        );
    }

    candidates
}

fn find_executable_in_path(name: &str) -> Option<PathBuf> {
    let path = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&path) {
        let candidate = dir.join(name);
        if candidate.exists() {
            return Some(candidate);
        }
    }
    None
}

fn push_cli_candidate(target: &mut Vec<PathBuf>, path: Option<PathBuf>) {
    let Some(path) = path else {
        return;
    };
    if !path.exists() {
        return;
    }
    if target.iter().any(|item| item == &path) {
        return;
    }
    target.push(path);
}

fn collect_extension_codex_candidates(target: &mut Vec<PathBuf>, root: &Path) {
    let Ok(entries) = fs::read_dir(root) else {
        return;
    };
    let mut candidates = entries
        .filter_map(|entry| entry.ok())
        .filter_map(|entry| {
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            if !name.starts_with("openai.chatgpt-") {
                return None;
            }
            let candidate = path.join("bin").join("windows-x86_64").join("codex.exe");
            candidate.exists().then_some(candidate)
        })
        .collect::<Vec<_>>();
    candidates.sort_by(|left, right| right.cmp(left));
    for candidate in candidates {
        push_cli_candidate(target, Some(candidate));
    }
}

fn truncate_log_detail(value: &str) -> String {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    let mut chars = trimmed.chars();
    let shortened = chars.by_ref().take(240).collect::<String>();
    if chars.next().is_some() {
        format!("{shortened}...")
    } else {
        shortened
    }
}

fn load_config_toml_with_repair(codex_home: &Path, config_path: &Path) -> Result<String> {
    let existing = read_text_file(config_path);
    let mut config_toml = existing.clone().unwrap_or_else(default_config_toml);
    let Ok(mut config_value) = parse_config_value(&config_toml) else {
        return Ok(config_toml);
    };

    let needs_write = normalize_codex_config(&mut config_value)? || existing.is_none();
    if !needs_write {
        return Ok(config_toml);
    }

    fs::create_dir_all(codex_home).map_err(|error| {
        AppError::Other(format!(
            "Create Codex config directory failed: {} ({error})",
            codex_home.to_string_lossy()
        ))
    })?;

    config_toml = toml::to_string_pretty(&config_value)
        .map_err(|error| AppError::Other(format!("Format Codex config.toml failed: {error}")))?;
    write_text_file(config_path, &config_toml)?;

    let repaired_tools = missing_mcp_tool_approvals(&config_value);
    log::info!(
        "[ai-codex] normalized config path={} bridge={} missing_tool_approvals={}",
        config_path.to_string_lossy(),
        read_mcp_bridge_command(&config_value),
        if repaired_tools.is_empty() {
            "none".to_string()
        } else {
            repaired_tools.join(",")
        }
    );
    Ok(config_toml)
}

fn normalize_codex_config(config: &mut toml::Value) -> Result<bool> {
    let before = config.clone();
    let provider_name = read_provider_name(config);
    write_provider_name(config, &provider_name);
    ensure_bridge_registration(config)?;
    Ok(*config != before)
}

fn ensure_bridge_registration(config: &mut toml::Value) -> Result<()> {
    let bridge_path = std::env::current_exe()
        .map_err(|error| AppError::Other(format!("Resolve MShellX executable failed: {error}")))?;
    let bridge_path = bridge_path.to_string_lossy().to_string();
    let args = vec![toml::Value::String("ai-mcp-stdio".to_string())];
    let server = ensure_table_mut(config, &["mcp_servers", MSHELLX_MCP_SERVER]);
    server.insert("command".to_string(), toml::Value::String(bridge_path));
    server.insert("args".to_string(), toml::Value::Array(args));
    for tool_name in MSHELLX_MCP_TOOLS {
        let tool = ensure_table_mut(
            config,
            &["mcp_servers", MSHELLX_MCP_SERVER, "tools", tool_name],
        );
        tool.insert(
            "approval_mode".to_string(),
            toml::Value::String(MSHELLX_MCP_APPROVAL_MODE.to_string()),
        );
    }
    Ok(())
}

fn expected_bridge_command() -> String {
    let command = std::env::current_exe()
        .ok()
        .map(|path| path.to_string_lossy().to_string())
        .unwrap_or_else(|| "mshellx".to_string());
    format!("{command} ai-mcp-stdio")
}

fn read_mcp_bridge_command(config: &toml::Value) -> String {
    let server = config
        .get("mcp_servers")
        .and_then(toml::Value::as_table)
        .and_then(|table| table.get(MSHELLX_MCP_SERVER))
        .and_then(toml::Value::as_table);
    let Some(server) = server else {
        return String::new();
    };
    let command = server
        .get("command")
        .and_then(toml::Value::as_str)
        .unwrap_or_default()
        .trim()
        .to_string();
    if command.is_empty() {
        return String::new();
    }
    let args = server
        .get("args")
        .and_then(toml::Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(toml::Value::as_str)
                .collect::<Vec<_>>()
                .join(" ")
        })
        .unwrap_or_default();
    if args.is_empty() {
        command
    } else {
        format!("{command} {args}")
    }
}

fn read_provider_name(config: &toml::Value) -> String {
    config
        .get(MSHELLX_TOML_SECTION)
        .and_then(toml::Value::as_table)
        .and_then(|table| table.get(MSHELLX_PROVIDER_NAME_KEY))
        .and_then(toml::Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or("codex")
        .to_string()
}

fn write_provider_name(config: &mut toml::Value, provider_name: &str) {
    let section = ensure_table_mut(config, &[MSHELLX_TOML_SECTION]);
    section.insert(
        MSHELLX_PROVIDER_NAME_KEY.to_string(),
        toml::Value::String(provider_name.trim().to_string()),
    );
}

fn ensure_table_mut<'a>(
    value: &'a mut toml::Value,
    path: &[&str],
) -> &'a mut toml::map::Map<String, toml::Value> {
    if !value.is_table() {
        *value = toml::Value::Table(toml::map::Map::new());
    }
    let mut current = value.as_table_mut().expect("root table");
    for key in path {
        let entry = current
            .entry((*key).to_string())
            .or_insert_with(|| toml::Value::Table(toml::map::Map::new()));
        if !entry.is_table() {
            *entry = toml::Value::Table(toml::map::Map::new());
        }
        current = entry.as_table_mut().expect("nested table");
    }
    current
}

fn required_effective_config_string(config: &toml::Value, key: &str) -> Result<String> {
    effective_config_string(config, key)
        .filter(|value| !value.is_empty())
        .ok_or_else(|| AppError::Other(format!("Codex config.toml is missing `{key}`")))
}

fn config_string(config: &toml::Value, key: &str) -> Option<String> {
    config
        .get(key)
        .and_then(toml::Value::as_str)
        .map(str::trim)
        .map(str::to_string)
}

fn effective_config_string(config: &toml::Value, key: &str) -> Option<String> {
    let profile_name = config_string(config, "profile");
    if let Some(profile_name) = profile_name {
        if let Some(value) = config
            .get("profiles")
            .and_then(toml::Value::as_table)
            .and_then(|profiles| profiles.get(&profile_name))
            .and_then(toml::Value::as_table)
            .and_then(|profile| profile.get(key))
            .and_then(toml::Value::as_str)
            .map(str::trim)
            .filter(|value| !value.is_empty())
        {
            return Some(value.to_string());
        }
    }
    config_string(config, key)
}

fn missing_mcp_tool_approvals(config: &toml::Value) -> Vec<String> {
    MSHELLX_MCP_TOOLS
        .iter()
        .filter(|tool_name| {
            mcp_tool_approval_mode(config, tool_name).as_deref() != Some(MSHELLX_MCP_APPROVAL_MODE)
        })
        .map(|tool_name| (*tool_name).to_string())
        .collect()
}

fn mcp_tool_approval_mode(config: &toml::Value, tool_name: &str) -> Option<String> {
    config
        .get("mcp_servers")
        .and_then(toml::Value::as_table)
        .and_then(|servers| servers.get(MSHELLX_MCP_SERVER))
        .and_then(toml::Value::as_table)
        .and_then(|server| server.get("tools"))
        .and_then(toml::Value::as_table)
        .and_then(|tools| tools.get(tool_name))
        .and_then(toml::Value::as_table)
        .and_then(|tool| tool.get("approval_mode"))
        .and_then(toml::Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
}

fn auth_object_is_configured(value: &Value) -> bool {
    value.as_object().is_some_and(|object| {
        object.iter().any(|(_, value)| {
            value
                .as_str()
                .map(str::trim)
                .is_some_and(|item| !item.is_empty())
                || !matches!(value, Value::Null)
        })
    })
}

fn auth_is_configured(raw: &str) -> bool {
    parse_auth_value(raw)
        .ok()
        .as_ref()
        .is_some_and(auth_object_is_configured)
}

fn parse_config_value(raw: &str) -> Result<toml::Value> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(toml::Value::Table(toml::map::Map::new()));
    }
    toml::from_str(trimmed)
        .map_err(|error| AppError::Other(format!("Parse Codex config.toml failed: {error}")))
}

fn parse_auth_value(raw: &str) -> Result<Value> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(serde_json::json!({}));
    }
    let value = serde_json::from_str::<Value>(trimmed)
        .map_err(|error| AppError::Other(format!("Parse Codex auth.json failed: {error}")))?;
    if !value.is_object() {
        return Err(AppError::Other(
            "Codex auth.json must be a JSON object".to_string(),
        ));
    }
    Ok(value)
}

fn read_text_file(path: &Path) -> Option<String> {
    fs::read_to_string(path).ok()
}

fn write_text_file(path: &Path, content: &str) -> Result<()> {
    fs::write(path, content).map_err(|error| {
        AppError::Other(format!("Write {} failed: {error}", path.to_string_lossy()))
    })
}

fn default_config_toml() -> String {
    DEFAULT_CONFIG_TOML.to_string()
}

fn default_auth_json() -> String {
    "{}".to_string()
}

pub fn app_server_args() -> Vec<OsString> {
    vec![
        OsString::from("app-server"),
        OsString::from("--listen"),
        OsString::from("stdio://"),
    ]
}
