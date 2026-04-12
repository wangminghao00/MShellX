use tokio::net::TcpStream;

use crate::errors::Result;
#[cfg(test)]
use crate::protocols::shared::desktop::build_transport_connect_notice;
use crate::protocols::shared::desktop::decide_transport_route;
use crate::services::proxy::connect_tcp_async;
#[cfg(test)]
use crate::services::proxy::{
    format_proxy_authority as shared_format_proxy_authority,
    socks5_reply_message as shared_socks5_reply_message,
};

use super::config::VncSessionRequest;

#[cfg(test)]
pub(super) fn connect_status_message(request: &VncSessionRequest) -> String {
    let decision = decide_transport_route(&request.connection);
    build_transport_connect_notice(&request.connection, &decision)
}

pub(super) fn route_label(request: &VncSessionRequest) -> String {
    decide_transport_route(&request.connection).route_label
}

pub(super) fn route_kind(request: &VncSessionRequest) -> String {
    decide_transport_route(&request.connection).route_kind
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
