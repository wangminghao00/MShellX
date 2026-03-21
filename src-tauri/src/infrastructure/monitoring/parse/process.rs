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
