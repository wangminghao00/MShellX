use tokio::net::TcpStream;

use crate::errors::Result;
use crate::services::proxy::connect_tcp_async;
#[cfg(test)]
use crate::services::proxy::{
    format_proxy_authority as shared_format_proxy_authority,
    socks5_reply_message as shared_socks5_reply_message,
};

use super::config::VncSessionRequest;

pub(super) fn connect_status_message(request: &VncSessionRequest) -> String {
    if let Some(proxy) = &request.proxy {
        format!(
            "Connecting to {}:{} via {} proxy {}:{}",
            request.connection.host,
            request.connection.port,
            proxy.proxy_type.label(),
            proxy.host,
            proxy.port
        )
    } else if request.connection.nat_mode == "relay" {
        if let Some(endpoint) = request.connection.relay_endpoint.as_ref() {
            format!(
                "Connecting to {}:{} via relay {}",
                request.connection.host, request.connection.port, endpoint
            )
        } else {
            format!(
                "Connecting to {}:{} via relay",
                request.connection.host, request.connection.port
            )
        }
    } else if request.connection.nat_mode == "stun-turn" {
        format!(
            "Connecting to {}:{} via STUN/TURN policy",
            request.connection.host, request.connection.port
        )
    } else if request.connection.quic_enabled {
        format!(
            "Connecting to {}:{} with QUIC preference (TCP fallback)",
            request.connection.host, request.connection.port
        )
    } else {
        format!(
            "Connecting to {}:{}",
            request.connection.host, request.connection.port
        )
    }
}

pub(super) fn route_label(request: &VncSessionRequest) -> String {
    request
        .proxy
        .as_ref()
        .map(|proxy| {
            format!(
                "{} proxy {}:{}",
                proxy.proxy_type.label(),
                proxy.host,
                proxy.port
            )
        })
        .unwrap_or_else(|| match route_kind(request).as_str() {
            "relay" => request
                .connection
                .relay_endpoint
                .as_ref()
                .map(|endpoint| format!("relay {endpoint}"))
                .unwrap_or_else(|| "relay".to_string()),
            "stun-turn" => "stun-turn".to_string(),
            "quic" => "quic-preferred".to_string(),
            _ => "direct tcp".to_string(),
        })
}

pub(super) fn route_kind(request: &VncSessionRequest) -> String {
    if request.proxy.is_some() {
        return "proxy".to_string();
    }

    for candidate in &request.connection.transport_priority {
        if candidate == "quic" && request.connection.quic_enabled {
            return "quic".to_string();
        }
        if candidate == "relay" && request.connection.nat_mode == "relay" {
            return "relay".to_string();
        }
        if candidate == "tcp" {
            return "tcp".to_string();
        }
    }

    if request.connection.nat_mode == "stun-turn" {
        "stun-turn".to_string()
    } else {
        "tcp".to_string()
    }
}

pub(super) async fn connect_vnc_transport(request: &VncSessionRequest) -> Result<TcpStream> {
    connect_tcp_async(
        &request.connection.host,
        request.connection.port,
        request.proxy.as_ref(),
        request.policy.connect_timeout,
    )
    .await
}

#[cfg(test)]
pub(super) fn format_proxy_authority(target_host: &str, target_port: u16) -> String {
    shared_format_proxy_authority(target_host, target_port)
}

#[cfg(test)]
pub(super) fn socks5_reply_message(code: u8) -> &'static str {
    shared_socks5_reply_message(code)
}
