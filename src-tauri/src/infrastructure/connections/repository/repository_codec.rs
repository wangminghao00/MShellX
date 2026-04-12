use crate::types::{ConnectionNodeKind, ConnectionProtocol, LegacyLoginMode, SshAuthMode};

pub(super) fn int_to_bool(value: i64) -> bool {
    value != 0
}

pub(super) fn protocol_to_str(value: ConnectionProtocol) -> &'static str {
    match value {
        ConnectionProtocol::Ssh => "ssh",
        ConnectionProtocol::Mosh => "mosh",
        ConnectionProtocol::Telnet => "telnet",
        ConnectionProtocol::Rlogin => "rlogin",
        ConnectionProtocol::Serial => "serial",
        ConnectionProtocol::Rdp => "rdp",
        ConnectionProtocol::Vnc => "vnc",
    }
}

pub(super) fn protocol_from_str(value: &str) -> rusqlite::Result<ConnectionProtocol> {
    match value {
        "ssh" => Ok(ConnectionProtocol::Ssh),
        "mosh" => Ok(ConnectionProtocol::Mosh),
        "telnet" => Ok(ConnectionProtocol::Telnet),
        "rlogin" => Ok(ConnectionProtocol::Rlogin),
        "serial" => Ok(ConnectionProtocol::Serial),
        "rdp" => Ok(ConnectionProtocol::Rdp),
        "vnc" => Ok(ConnectionProtocol::Vnc),
        other => conversion_failure("protocol", other),
    }
}

pub(super) fn ssh_auth_mode_from_str(value: &str) -> rusqlite::Result<SshAuthMode> {
    match value {
        "password" => Ok(SshAuthMode::Password),
        "privateKey" => Ok(SshAuthMode::PrivateKey),
        "keyboardInteractive" => Ok(SshAuthMode::KeyboardInteractive),
        other => conversion_failure("ssh_auth_mode", other),
    }
}

pub(super) fn node_kind_from_str(value: &str) -> rusqlite::Result<ConnectionNodeKind> {
    match value {
        "folder" => Ok(ConnectionNodeKind::Folder),
        "config" => Ok(ConnectionNodeKind::Config),
        other => conversion_failure("node kind", other),
    }
}

pub(super) fn legacy_login_mode_from_str(value: &str) -> rusqlite::Result<LegacyLoginMode> {
    match value {
        "interactive" => Ok(LegacyLoginMode::Interactive),
        "autoPrompt" => Ok(LegacyLoginMode::AutoPrompt),
        other => conversion_failure("legacy login mode", other),
    }
}

fn conversion_failure<T>(field: &str, value: &str) -> rusqlite::Result<T> {
    Err(rusqlite::Error::FromSqlConversionFailure(
        0,
        rusqlite::types::Type::Text,
        Box::new(std::io::Error::new(
            std::io::ErrorKind::InvalidData,
            format!("Invalid {field}: {value}"),
        )),
    ))
}
