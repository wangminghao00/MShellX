use serde::Deserialize;

use crate::errors::{AppError, Result};
use crate::types::ProcessInfo;

pub(crate) fn parse_remote_process_list(raw: &str) -> Result<Vec<ProcessInfo>> {
    let mut processes = raw
        .lines()
        .filter_map(|line| {
            let columns = line.split_whitespace().collect::<Vec<_>>();
            if columns.len() < 6 {
                return None;
            }
            let name = columns.get(4)?.to_string();
            let command = columns[5..].join(" ");
            Some(ProcessInfo {
                pid: columns.first()?.parse::<u32>().ok()?,
                cpu_usage: columns.get(1)?.parse::<f32>().ok()?,
                memory: columns.get(2)?.parse::<u64>().ok()?.saturating_mul(1024),
                status: columns.get(3)?.to_string(),
                name: name.clone(),
                command: if command.is_empty() { name } else { command },
                ports: Vec::new(),
            })
        })
        .collect::<Vec<_>>();

    if processes.is_empty() && !raw.trim().is_empty() {
        return Err(AppError::Other(
            "Failed to parse remote process list".into(),
        ));
    }

    processes.sort_by(|left, right| {
        right
            .cpu_usage
            .partial_cmp(&left.cpu_usage)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    Ok(processes)
}

pub(crate) fn parse_remote_process_ports(raw: &str) -> std::collections::HashMap<u32, Vec<u16>> {
    let mut map: std::collections::HashMap<u32, Vec<u16>> = std::collections::HashMap::new();
    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with("State") {
            continue;
        }
        let columns = trimmed.split_whitespace().collect::<Vec<_>>();
        if columns.len() < 4 {
            continue;
        }
        let local = columns[3];
        let port = local.rsplit(':').next().and_then(|value| {
            if value == "*" {
                None
            } else {
                value.parse::<u16>().ok()
            }
        });
        let Some(port) = port else {
            continue;
        };

        let mut rest = trimmed;
        while let Some(idx) = rest.find("pid=") {
            rest = &rest[idx + 4..];
            let pid_str = rest
                .chars()
                .take_while(|ch| ch.is_ascii_digit())
                .collect::<String>();
            if pid_str.is_empty() {
                continue;
            }
            if let Ok(pid) = pid_str.parse::<u32>() {
                let entry = map.entry(pid).or_default();
                if !entry.contains(&port) {
                    entry.push(port);
                }
            }
        }
    }
    map
}

pub(crate) fn parse_remote_process_list_windows(raw: &str) -> Result<Vec<ProcessInfo>> {
    if raw.trim().is_empty() {
        return Ok(Vec::new());
    }

    let records = parse_json_sequence::<WindowsProcessInfo>(raw)?;
    let mut processes = records
        .into_iter()
        .map(|record| ProcessInfo {
            pid: record.pid,
            cpu_usage: record.cpu_usage,
            memory: record.memory,
            status: if record.status.trim().is_empty() {
                "running".to_string()
            } else {
                record.status
            },
            name: record.name.clone(),
            command: if record.command.trim().is_empty() {
                record.name
            } else {
                record.command
            },
            ports: record.ports,
        })
        .collect::<Vec<_>>();

    processes.sort_by(|left, right| {
        right
            .cpu_usage
            .partial_cmp(&left.cpu_usage)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| right.memory.cmp(&left.memory))
            .then_with(|| left.pid.cmp(&right.pid))
    });

    Ok(processes)
}

pub(crate) fn parse_remote_process_ports_windows(
    raw: &str,
) -> std::collections::HashMap<u32, Vec<u16>> {
    if raw.trim().is_empty() {
        return std::collections::HashMap::new();
    }

    parse_json_sequence::<WindowsProcessPorts>(raw)
        .map(|records| {
            records
                .into_iter()
                .map(|record| (record.pid, record.ports))
                .collect()
        })
        .unwrap_or_default()
}

fn parse_json_sequence<T>(raw: &str) -> Result<Vec<T>>
where
    T: for<'de> Deserialize<'de>,
{
    let value = serde_json::from_str::<serde_json::Value>(raw.trim())
        .map_err(|error| AppError::Other(format!("Parse remote JSON payload failed: {error}")))?;
    if value.is_null() {
        return Ok(Vec::new());
    }
    if value.is_array() {
        serde_json::from_value(value)
            .map_err(|error| AppError::Other(format!("Decode remote JSON array failed: {error}")))
    } else {
        serde_json::from_value(value)
            .map(|record| vec![record])
            .map_err(|error| AppError::Other(format!("Decode remote JSON record failed: {error}")))
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct WindowsProcessInfo {
    pid: u32,
    #[serde(default)]
    cpu_usage: f32,
    #[serde(default)]
    memory: u64,
    #[serde(default)]
    status: String,
    #[serde(default)]
    name: String,
    #[serde(default)]
    command: String,
    #[serde(default)]
    ports: Vec<u16>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct WindowsProcessPorts {
    pid: u32,
    #[serde(default)]
    ports: Vec<u16>,
}

#[cfg(test)]
mod tests {
    use super::{parse_remote_process_list_windows, parse_remote_process_ports_windows};

    #[test]
    fn parses_windows_process_list_json() {
        let raw = r#"[{"pid":42,"cpuUsage":12.5,"memory":4096,"status":"running","name":"powershell","command":"powershell","ports":[]}]"#;

        let processes = parse_remote_process_list_windows(raw).expect("windows process list");

        assert_eq!(processes.len(), 1);
        assert_eq!(processes[0].pid, 42);
        assert_eq!(processes[0].cpu_usage, 12.5);
        assert_eq!(processes[0].memory, 4096);
    }

    #[test]
    fn parses_windows_process_ports_json() {
        let raw = r#"[{"pid":42,"ports":[22,3389]}]"#;

        let ports = parse_remote_process_ports_windows(raw);

        assert_eq!(ports.get(&42), Some(&vec![22, 3389]));
    }
}
