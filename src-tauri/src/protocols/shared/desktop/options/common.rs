pub const DEFAULT_DESKTOP_WIDTH: u16 = 1440;
pub const DEFAULT_DESKTOP_HEIGHT: u16 = 900;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DesktopDisplaySize {
    pub width: u16,
    pub height: u16,
}

impl DesktopDisplaySize {
    pub fn new(width: u16, height: u16) -> Self {
        Self { width, height }
    }
}

pub(super) fn non_empty_secret(value: &str) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

pub(super) fn normalize_nat_mode(value: &str) -> String {
    match value.trim().to_ascii_lowercase().as_str() {
        "stun-turn" => "stun-turn".to_string(),
        "relay" => "relay".to_string(),
        _ => "off".to_string(),
    }
}

pub(super) fn parse_endpoint_list(value: &str) -> Vec<String> {
    value
        .split([',', ';', '\n', '\r'])
        .map(str::trim)
        .filter(|entry| !entry.is_empty())
        .map(str::to_string)
        .collect()
}

pub(super) fn parse_backup_targets(
    value: &str,
    default_port: u16,
) -> Vec<crate::protocols::shared::desktop::DesktopEndpointTarget> {
    let mut targets: Vec<crate::protocols::shared::desktop::DesktopEndpointTarget> = Vec::new();
    for entry in value
        .split([',', ';', '\n', '\r'])
        .map(str::trim)
        .filter(|entry| !entry.is_empty())
    {
        let parsed = if let Some(stripped) = entry.strip_prefix('[') {
            if let Some((host, port)) = stripped.split_once("]:") {
                port.parse::<u16>().ok().map(|parsed_port| {
                    crate::protocols::shared::desktop::DesktopEndpointTarget {
                        host: host.trim().to_string(),
                        port: parsed_port,
                    }
                })
            } else {
                Some(crate::protocols::shared::desktop::DesktopEndpointTarget {
                    host: stripped.trim_end_matches(']').trim().to_string(),
                    port: default_port,
                })
            }
        } else if let Some((host, port)) = entry.rsplit_once(':') {
            if port.chars().all(|char| char.is_ascii_digit()) {
                port.parse::<u16>().ok().map(|parsed_port| {
                    crate::protocols::shared::desktop::DesktopEndpointTarget {
                        host: host.trim().to_string(),
                        port: parsed_port,
                    }
                })
            } else {
                Some(crate::protocols::shared::desktop::DesktopEndpointTarget {
                    host: entry.to_string(),
                    port: default_port,
                })
            }
        } else {
            Some(crate::protocols::shared::desktop::DesktopEndpointTarget {
                host: entry.to_string(),
                port: default_port,
            })
        };

        if let Some(target) = parsed {
            if target.host.is_empty()
                || targets.iter().any(|candidate| {
                    candidate.host.eq_ignore_ascii_case(&target.host)
                        && candidate.port == target.port
                })
            {
                continue;
            }
            targets.push(target);
        }
    }
    targets
}

pub(super) fn parse_transport_priority(value: &str) -> Vec<String> {
    let mut next = Vec::new();
    for token in value
        .split([',', ';', '|', '\n', '\r'])
        .map(|item| item.trim().to_ascii_lowercase())
    {
        if token.is_empty() {
            continue;
        }
        if !matches!(token.as_str(), "tcp" | "quic" | "relay") {
            continue;
        }
        if !next.contains(&token) {
            next.push(token);
        }
    }
    if next.is_empty() {
        vec!["tcp".to_string(), "quic".to_string(), "relay".to_string()]
    } else {
        next
    }
}

pub(super) fn parse_display_size(value: &str) -> DesktopDisplaySize {
    let parts = value.split('x').collect::<Vec<_>>();
    let width = parts
        .first()
        .and_then(|item| item.trim().parse::<u16>().ok())
        .unwrap_or(DEFAULT_DESKTOP_WIDTH);
    let height = parts
        .get(1)
        .and_then(|item| item.trim().parse::<u16>().ok())
        .unwrap_or(DEFAULT_DESKTOP_HEIGHT);
    DesktopDisplaySize::new(width, height)
}
