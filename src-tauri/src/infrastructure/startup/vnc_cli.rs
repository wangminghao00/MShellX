use std::ffi::OsString;

use des::cipher::{Block, BlockCipherDecrypt, KeyInit};
use des::Des;

use crate::protocols::shared::desktop::{
    VncAuthMode, VncConnectOptions, VncEncryptionPolicy, VncPreferredEncoding,
};
use crate::types::StartupVncViewerCliRequestDto;

#[derive(Debug, Clone)]
pub struct StartupVncViewerCliRequest {
    pub connection_id: String,
    pub display_name: String,
    pub options: VncConnectOptions,
}

impl StartupVncViewerCliRequest {
    pub fn from_process_args() -> Option<Self> {
        parse_startup_vnc_cli_request(std::env::args_os().collect())
    }

    pub fn to_dto(&self) -> StartupVncViewerCliRequestDto {
        StartupVncViewerCliRequestDto {
            connection_id: self.connection_id.clone(),
            display_name: self.display_name.clone(),
            host: self.options.host.clone(),
            port: self.options.port,
            tls_server_name: self.options.tls_server_name.clone(),
            fullscreen: self.options.fullscreen,
            view_only: self.options.view_only,
            shared_session: self.options.shared_session,
            preferred_encoding: self.options.preferred_encoding.label().to_string(),
            quality_level: self.options.quality_level,
            compression_level: self.options.compression_level,
        }
    }
}

const VNC_PASSWORD_OBFUSCATION_KEY: [u8; 8] = [23, 82, 107, 6, 35, 78, 88, 7];

fn parse_startup_vnc_cli_request(args: Vec<OsString>) -> Option<StartupVncViewerCliRequest> {
    if args.len() <= 1 {
        return None;
    }

    let raw_args = args
        .into_iter()
        .skip(1)
        .map(|value| value.to_string_lossy().trim().to_string())
        .filter(|value| !value.is_empty())
        .collect::<Vec<_>>();
    if raw_args.is_empty() {
        return None;
    }

    let mut fullscreen = false;
    let mut shared_session = false;
    let mut view_only = false;
    let mut quality_level = 6_u8;
    let mut compression_level = 6_u8;
    let mut preferred_encoding = VncPreferredEncoding::Auto;
    let mut password: Option<String> = None;
    let mut tls_server_name: Option<String> = None;
    let mut target: Option<String> = None;

    let mut index = 0;
    while index < raw_args.len() {
        let current = raw_args[index].trim();
        match current.to_ascii_lowercase().as_str() {
            "-fullscreen" => fullscreen = true,
            "-shared" => shared_session = true,
            "-viewonly" => view_only = true,
            "-quality" => {
                let value = raw_args.get(index + 1)?;
                quality_level = parse_cli_level(value, 6);
                index += 1;
            }
            "-compresslevel" => {
                let value = raw_args.get(index + 1)?;
                compression_level = parse_cli_level(value, 6);
                index += 1;
            }
            "-encodings" => {
                let value = raw_args.get(index + 1)?;
                preferred_encoding = parse_cli_encodings(value);
                index += 1;
            }
            "-passwd" => {
                let value = raw_args.get(index + 1)?;
                password = read_password_file(value);
                index += 1;
            }
            "-tlsservername" | "-servername" => {
                let value = raw_args.get(index + 1)?;
                tls_server_name = non_empty(value);
                index += 1;
            }
            _ if current.starts_with('-') => {}
            _ => {
                target = Some(current.to_string());
            }
        }
        index += 1;
    }

    let target = target?;
    let (host, port) = parse_cli_target(&target)?;
    let display_name = format!("CLI VNC {}", host);

    Some(StartupVncViewerCliRequest {
        connection_id: format!("cli-vnc:{}:{}", host.to_ascii_lowercase(), port),
        display_name,
        options: VncConnectOptions {
            host,
            port,
            username: None,
            password,
            proxy: None,
            display: crate::protocols::shared::desktop::DesktopDisplaySize::new(
                crate::protocols::shared::desktop::DEFAULT_DESKTOP_WIDTH,
                crate::protocols::shared::desktop::DEFAULT_DESKTOP_HEIGHT,
            ),
            fullscreen,
            clipboard: !view_only,
            view_only,
            shared_session,
            preferred_encoding,
            color_level: crate::protocols::shared::desktop::VncColorLevel::Full,
            compression_level,
            quality_level,
            cursor_mode: crate::protocols::shared::desktop::VncCursorMode::Remote,
            auth_mode: VncAuthMode::Auto,
            encryption_policy: VncEncryptionPolicy::ServerChoice,
            tls_mode: crate::protocols::shared::desktop::VncTlsMode::Auto,
            tls_server_name,
            transport_priority: vec!["tcp".to_string(), "quic".to_string(), "relay".to_string()],
            quic_enabled: false,
            nat_mode: "off".to_string(),
            stun_servers: Vec::new(),
            turn_servers: Vec::new(),
            relay_endpoint: None,
            relay_token: None,
        },
    })
}

fn parse_cli_target(value: &str) -> Option<(String, u16)> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return None;
    }

    if let Some(rest) = trimmed.strip_prefix('[') {
        let (host, port_part) = rest.split_once("]:")?;
        return Some((
            host.trim().to_string(),
            port_part
                .trim()
                .parse::<u16>()
                .ok()
                .filter(|port| *port > 0)?,
        ));
    }

    if trimmed.matches(':').count() == 1 {
        let (host, port_part) = trimmed.split_once(':')?;
        if let Ok(port) = port_part.trim().parse::<u16>() {
            return Some((host.trim().to_string(), port));
        }
    }

    Some((trimmed.to_string(), 5900))
}

fn parse_cli_level(value: &str, fallback: u8) -> u8 {
    value
        .trim()
        .parse::<u8>()
        .ok()
        .unwrap_or(fallback)
        .clamp(0, 9)
}

fn parse_cli_encodings(value: &str) -> VncPreferredEncoding {
    for item in value
        .split(|char| [',', ';', ':', ' '].contains(&char))
        .map(str::trim)
        .filter(|item| !item.is_empty())
    {
        match item.to_ascii_lowercase().as_str() {
            "tight" => return VncPreferredEncoding::Tight,
            "zrle" => return VncPreferredEncoding::Zrle,
            "hextile" => return VncPreferredEncoding::Hextile,
            "raw" => return VncPreferredEncoding::Raw,
            _ => {}
        }
    }
    VncPreferredEncoding::Auto
}

fn read_password_file(path: &str) -> Option<String> {
    let bytes = std::fs::read(path).ok()?;
    parse_password_file_bytes(&bytes)
}

fn parse_password_file_bytes(bytes: &[u8]) -> Option<String> {
    parse_vncpasswd_obfuscated_bytes(bytes).or_else(|| parse_plaintext_password_bytes(bytes))
}

fn parse_vncpasswd_obfuscated_bytes(bytes: &[u8]) -> Option<String> {
    if bytes.len() != 8 && bytes.len() != 16 {
        return None;
    }

    let first_block = bytes.get(..8)?;
    let looks_binary = bytes.len() == 16
        || first_block
            .iter()
            .any(|byte| *byte == 0 || (!byte.is_ascii_graphic() && !byte.is_ascii_whitespace()));
    if !looks_binary {
        return None;
    }

    let cipher = Des::new_from_slice(&VNC_PASSWORD_OBFUSCATION_KEY).ok()?;
    let mut block = Block::<Des>::default();
    block.copy_from_slice(first_block);
    cipher.decrypt_block(&mut block);

    let end = block
        .iter()
        .position(|byte| *byte == 0)
        .unwrap_or(block.len());
    if end == 0 {
        return None;
    }

    let password = &block[..end];
    if !password
        .iter()
        .all(|byte| byte.is_ascii_graphic() || *byte == b' ')
    {
        return None;
    }

    String::from_utf8(password.to_vec()).ok()
}

fn parse_plaintext_password_bytes(bytes: &[u8]) -> Option<String> {
    let content = String::from_utf8(bytes.to_vec()).ok()?;
    content
        .lines()
        .find_map(non_empty)
        .or_else(|| non_empty(content.trim()))
}

fn non_empty(value: &str) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}
