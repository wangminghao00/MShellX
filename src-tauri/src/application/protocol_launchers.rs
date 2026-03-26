use crate::types::ConnectionProtocol;

use super::OpenSessionKind;

pub(crate) fn supports_request(kind: OpenSessionKind, protocol: ConnectionProtocol) -> bool {
    matches!(
        (kind, protocol),
        (OpenSessionKind::Terminal, ConnectionProtocol::Ssh)
            | (OpenSessionKind::Terminal, ConnectionProtocol::Mosh)
            | (OpenSessionKind::Terminal, ConnectionProtocol::Telnet)
            | (OpenSessionKind::Terminal, ConnectionProtocol::Rlogin)
            | (OpenSessionKind::Terminal, ConnectionProtocol::Serial)
    )
}

pub(crate) fn launcher_name(kind: OpenSessionKind, protocol: ConnectionProtocol) -> &'static str {
    match (kind, protocol) {
        (OpenSessionKind::Terminal, ConnectionProtocol::Ssh) => "ssh-terminal-launcher",
        (OpenSessionKind::Terminal, ConnectionProtocol::Mosh) => "mosh-terminal-launcher",
        (OpenSessionKind::Terminal, ConnectionProtocol::Telnet) => "telnet-terminal-launcher",
        (OpenSessionKind::Terminal, ConnectionProtocol::Rlogin) => "rlogin-terminal-launcher",
        (OpenSessionKind::Terminal, ConnectionProtocol::Serial) => "serial-terminal-launcher",
        _ => "unsupported-launcher",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn capability_matrix_covers_supported_pairs() {
        assert!(supports_request(
            OpenSessionKind::Terminal,
            ConnectionProtocol::Ssh
        ));
        assert!(supports_request(
            OpenSessionKind::Terminal,
            ConnectionProtocol::Mosh
        ));
        assert!(supports_request(
            OpenSessionKind::Terminal,
            ConnectionProtocol::Telnet
        ));
        assert!(supports_request(
            OpenSessionKind::Terminal,
            ConnectionProtocol::Rlogin
        ));
        assert!(supports_request(
            OpenSessionKind::Terminal,
            ConnectionProtocol::Serial
        ));
    }

    #[test]
    fn capability_matrix_rejects_unsupported_pairs() {
        assert!(!supports_request(
            OpenSessionKind::Terminal,
            ConnectionProtocol::Rdp
        ));
    }
}
