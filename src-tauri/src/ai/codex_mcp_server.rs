use std::io::{self, BufRead, BufReader, Write};

use serde_json::{json, Value};

use crate::ai::agent_tools::AgentTools;
use crate::api::response::ApiLocale;
use crate::daemon::DaemonClient;
use crate::errors::{AppError, Result};

pub const CODEX_MCP_SERVER_MODE_FLAG: &str = "--codex-mcp-server";
const MCP_PROTOCOL_VERSION: &str = "2025-03-26";

pub fn maybe_run_codex_mcp_server_from_env() -> Option<i32> {
    if !std::env::args()
        .skip(1)
        .any(|arg| arg == CODEX_MCP_SERVER_MODE_FLAG)
    {
        return None;
    }

    Some(match run_mcp_server_main() {
        Ok(()) => 0,
        Err(error) => {
            eprintln!("[mshellx:codex-mcp] {error}");
            1
        }
    })
}

fn run_mcp_server_main() -> Result<()> {
    let run_id = std::env::args()
        .skip_while(|arg| arg != CODEX_MCP_SERVER_MODE_FLAG)
        .nth(1)
        .filter(|value| !value.trim().is_empty())
        .ok_or_else(|| AppError::Other("Missing Codex MCP run id".to_string()))?;
    let client = DaemonClient::new()?;

    let stdin = io::stdin();
    let stdout = io::stdout();
    let mut reader = BufReader::new(stdin.lock());
    let mut writer = stdout.lock();

    while let Some(message) = read_mcp_message(&mut reader)? {
        let Some(object) = message.as_object() else {
            continue;
        };
        let method = object
            .get("method")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string();
        let id = object.get("id").cloned();
        let params = object.get("params").cloned().unwrap_or(Value::Null);

        match handle_mcp_request(&client, &run_id, &method, params) {
            Ok(Some(result)) => {
                if let Some(id) = id {
                    write_mcp_message(
                        &mut writer,
                        &json!({
                            "jsonrpc": "2.0",
                            "id": id,
                            "result": result,
                        }),
                    )?;
                }
            }
            Ok(None) => {}
            Err(error) => {
                if let Some(id) = id {
                    write_mcp_message(
                        &mut writer,
                        &json!({
                            "jsonrpc": "2.0",
                            "id": id,
                            "error": {
                                "code": -32000,
                                "message": error.to_string(),
                            }
                        }),
                    )?;
                }
            }
        }
    }

    Ok(())
}

fn handle_mcp_request(
    client: &DaemonClient,
    run_id: &str,
    method: &str,
    params: Value,
) -> Result<Option<Value>> {
    match method {
        "initialize" => {
            let protocol_version = params["protocolVersion"]
                .as_str()
                .filter(|value| !value.trim().is_empty())
                .unwrap_or(MCP_PROTOCOL_VERSION);
            Ok(Some(json!({
                "protocolVersion": protocol_version,
                "capabilities": {
                    "tools": {
                        "listChanged": false
                    }
                },
                "serverInfo": {
                    "name": "mshellx",
                    "version": env!("CARGO_PKG_VERSION")
                }
            })))
        }
        "notifications/initialized" => Ok(None),
        "ping" => Ok(Some(json!({}))),
        "resources/list" => Ok(Some(json!({ "resources": [] }))),
        "tools/list" => Ok(Some(json!({
            "tools": AgentTools::definitions()
                .into_iter()
                .map(|tool| {
                    json!({
                        "name": tool.name,
                        "description": tool.description,
                        "inputSchema": tool.input_schema,
                    })
                })
                .collect::<Vec<_>>()
        }))),
        "tools/call" => {
            let name = params["name"]
                .as_str()
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .ok_or_else(|| AppError::InvalidArgumentRequired("name"))?;
            let arguments = params.get("arguments").cloned().unwrap_or(Value::Object(Default::default()));
            let response = client.invoke::<Value, _>(
                ApiLocale::ZhCn,
                "ai_codex_tool_invoke",
                json!({
                    "runId": run_id,
                    "toolName": name,
                    "args": arguments,
                }),
            )?;
            let (text, is_error) = if response.is_success() {
                (
                    stringify_tool_result(response.data.value),
                    false,
                )
            } else {
                (response.msg, true)
            };
            Ok(Some(json!({
                "content": [
                    {
                        "type": "text",
                        "text": text,
                    }
                ],
                "isError": is_error,
            })))
        }
        _ => Err(AppError::Other(format!("Unsupported MCP method: {method}"))),
    }
}

fn stringify_tool_result(data: Option<Value>) -> String {
    match data {
        Some(Value::String(text)) => text,
        Some(value) => serde_json::to_string_pretty(&value).unwrap_or_else(|_| value.to_string()),
        None => "{}".to_string(),
    }
}

fn read_mcp_message(reader: &mut impl BufRead) -> Result<Option<Value>> {
    let mut content_length = None;
    let mut line = String::new();

    loop {
        line.clear();
        let read = reader
            .read_line(&mut line)
            .map_err(|error| AppError::Other(format!("Read MCP header failed: {error}")))?;
        if read == 0 {
            return Ok(None);
        }
        let trimmed = line.trim_end_matches(['\r', '\n']);
        if trimmed.is_empty() {
            break;
        }
        if let Some(value) = trimmed.strip_prefix("Content-Length:") {
            content_length = Some(value.trim().parse::<usize>().map_err(|error| {
                AppError::InvalidPayload(format!("Parse MCP content length failed: {error}"))
            })?);
        }
    }

    let length = content_length
        .ok_or_else(|| AppError::InvalidPayload("Missing MCP Content-Length header".to_string()))?;
    let mut payload = vec![0_u8; length];
    reader
        .read_exact(&mut payload)
        .map_err(|error| AppError::Other(format!("Read MCP payload failed: {error}")))?;
    serde_json::from_slice::<Value>(&payload)
        .map(Some)
        .map_err(|error| AppError::InvalidPayload(format!("Decode MCP payload failed: {error}")))
}

fn write_mcp_message(writer: &mut impl Write, value: &Value) -> Result<()> {
    let payload = serde_json::to_vec(value)
        .map_err(|error| AppError::Serialization(format!("Encode MCP message failed: {error}")))?;
    write!(writer, "Content-Length: {}\r\n\r\n", payload.len())
        .map_err(|error| AppError::Other(format!("Write MCP header failed: {error}")))?;
    writer
        .write_all(&payload)
        .map_err(|error| AppError::Other(format!("Write MCP payload failed: {error}")))?;
    writer
        .flush()
        .map_err(|error| AppError::Other(format!("Flush MCP payload failed: {error}")))?;
    Ok(())
}
