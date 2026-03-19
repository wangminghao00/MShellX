use std::time::Duration;

use tokio::io::{AsyncReadExt, AsyncWriteExt};

use crate::errors::{AppError, Result};
use crate::protocols::shared::desktop::DesktopProxyOptions;
use crate::services::proxy::connect_tcp_async;

const RDP_NEG_REQ_TYPE: u8 = 0x01;
const RDP_NEG_RSP_TYPE: u8 = 0x02;
const RDP_NEG_FAILURE_TYPE: u8 = 0x03;

const PROTOCOL_SSL: u32 = 0x0000_0001;
const PROTOCOL_HYBRID: u32 = 0x0000_0002;
const PROTOCOL_HYBRID_EX: u32 = 0x0000_0008;

#[derive(Debug, Clone)]
pub struct RdpProbeResult {
    pub security_protocol: String,
    pub supports_tls: bool,
    pub supports_nla: bool,
    pub round_trip_ms: f64,
}

pub async fn probe_rdp(
    host: &str,
    port: u16,
    proxy: Option<&DesktopProxyOptions>,
    timeout: Duration,
) -> Result<RdpProbeResult> {
    let started = std::time::Instant::now();
    let mut stream = connect_tcp_async(host, port, proxy, timeout).await?;

    let requested_protocols = PROTOCOL_SSL | PROTOCOL_HYBRID | PROTOCOL_HYBRID_EX;
    let request = build_negotiation_request(requested_protocols);
    stream.write_all(&request).await.map_err(|error| {
        AppError::Other(format!("Write RDP negotiation request failed: {error}"))
    })?;

    let mut header = [0_u8; 4];
    stream
        .read_exact(&mut header)
        .await
        .map_err(|error| AppError::Other(format!("Read RDP TPKT header failed: {error}")))?;
    if header[0] != 0x03 {
        return Err(AppError::Other(format!(
            "Unexpected RDP TPKT version: {}",
            header[0]
        )));
    }

    let length = u16::from_be_bytes([header[2], header[3]]) as usize;
    if length < 4 {
        return Err(AppError::Other("Invalid RDP packet length".to_string()));
    }

    let mut body = vec![0_u8; length - 4];
    stream
        .read_exact(&mut body)
        .await
        .map_err(|error| AppError::Other(format!("Read RDP negotiation body failed: {error}")))?;

    let mut result = parse_negotiation_response(&body)?;
    result.round_trip_ms = started.elapsed().as_secs_f64() * 1000.0;
    Ok(result)
}

fn build_negotiation_request(protocols: u32) -> Vec<u8> {
    let mut request = vec![
        0x03,
        0x00,
        0x00,
        0x13,
        0x0e,
        0xe0,
        0x00,
        0x00,
        0x00,
        0x00,
        0x00,
        RDP_NEG_REQ_TYPE,
        0x00,
        0x08,
        0x00,
    ];
    request.extend_from_slice(&protocols.to_le_bytes());
    request
}

fn parse_negotiation_response(body: &[u8]) -> Result<RdpProbeResult> {
    if body.len() < 7 {
        return Err(AppError::Other(
            "RDP server did not return a complete X.224 response".to_string(),
        ));
    }

    if body[0] != 0x0e && body[0] != 0x0d {
        return Err(AppError::Other(
            "RDP server did not return an X.224 negotiation response".to_string(),
        ));
    }

    if body.len() == 7 {
        return Ok(RdpProbeResult {
            security_protocol: "RDP Security".to_string(),
            supports_tls: false,
            supports_nla: false,
            round_trip_ms: 0.0,
        });
    }

    let negotiation = &body[7..];
    if negotiation.len() < 8 {
        return Err(AppError::Other(
            "RDP negotiation payload was truncated".to_string(),
        ));
    }

    match negotiation[0] {
        RDP_NEG_RSP_TYPE => {
            let selected = u32::from_le_bytes([
                negotiation[4],
                negotiation[5],
                negotiation[6],
                negotiation[7],
            ]);
            Ok(RdpProbeResult {
                security_protocol: selected_protocol_label(selected),
                supports_tls: (selected & PROTOCOL_SSL) != 0,
                supports_nla: (selected & PROTOCOL_HYBRID) != 0,
                round_trip_ms: 0.0,
            })
        }
        RDP_NEG_FAILURE_TYPE => {
            let code = u32::from_le_bytes([
                negotiation[4],
                negotiation[5],
                negotiation[6],
                negotiation[7],
            ]);
            Err(AppError::Other(format!(
                "RDP negotiation failed: {}",
                failure_label(code)
            )))
        }
        other => Err(AppError::Other(format!(
            "Unsupported RDP negotiation response type: {other}"
        ))),
    }
}

fn selected_protocol_label(protocol: u32) -> String {
    if (protocol & PROTOCOL_HYBRID_EX) != 0 {
        "CredSSP with Early User Auth".to_string()
    } else if (protocol & PROTOCOL_HYBRID) != 0 {
        "CredSSP / NLA".to_string()
    } else if (protocol & PROTOCOL_SSL) != 0 {
        "TLS".to_string()
    } else {
        "RDP Security".to_string()
    }
}

fn failure_label(code: u32) -> &'static str {
    match code {
        1 => "SSL required by server",
        2 => "SSL not allowed by server",
        3 => "SSL certificate not on server",
        4 => "Inconsistent security flags",
        5 => "Hybrid / NLA required by server",
        6 => "SSL with user auth required by server",
        _ => "unknown negotiation failure",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_negotiated_nla_response() {
        let body = [
            0x0e, 0xd0, 0x00, 0x00, 0x12, 0x34, 0x00, 0x02, 0x00, 0x08, 0x00, 0x02, 0x00, 0x00,
            0x00,
        ];

        let result = parse_negotiation_response(&body).unwrap();

        assert_eq!(result.security_protocol, "CredSSP / NLA");
        assert!(!result.supports_tls);
        assert!(result.supports_nla);
    }

    #[test]
    fn reports_negotiation_failure_reason() {
        let body = [
            0x0e, 0xd0, 0x00, 0x00, 0x12, 0x34, 0x00, 0x03, 0x00, 0x08, 0x00, 0x05, 0x00, 0x00,
            0x00,
        ];

        let error = parse_negotiation_response(&body).unwrap_err().to_string();

        assert!(error.contains("Hybrid / NLA required by server"));
    }
}
