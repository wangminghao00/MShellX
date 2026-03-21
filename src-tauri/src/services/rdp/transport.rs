use crate::protocols::shared::desktop::DesktopConnectionRequest;

pub(crate) fn connect_status_message(request: &DesktopConnectionRequest) -> String {
    if let Some(proxy) = &request.proxy {
        return format!(
            "Connecting to {}:{} via {} proxy {}:{}",
            request.host,
            request.port,
            proxy.proxy_type.label(),
            proxy.host,
            proxy.port
        );
    }

    if request.nat_mode == "relay" {
        if let Some(endpoint) = request.relay_endpoint.as_ref() {
            return format!(
                "Connecting to {}:{} via relay {}",
                request.host, request.port, endpoint
            );
        }
        return format!("Connecting to {}:{} via relay", request.host, request.port);
    }

    if request.nat_mode == "stun-turn" {
        return format!(
            "Connecting to {}:{} via STUN/TURN policy",
            request.host, request.port
        );
    }

    if request.quic_enabled {
        return format!(
            "Connecting to {}:{} with QUIC preference (TCP fallback)",
            request.host, request.port
        );
    }

    format!("Connecting to {}:{}", request.host, request.port)
}

pub(crate) fn route_kind(request: &DesktopConnectionRequest) -> &'static str {
    if request.proxy.is_some() {
        return "proxy";
    }

    for candidate in &request.transport_priority {
        if candidate == "quic" && request.quic_enabled {
            return "quic";
        }
        if candidate == "relay" && request.nat_mode == "relay" {
            return "relay";
        }
        if candidate == "tcp" {
            return "tcp";
        }
    }

    if request.nat_mode == "stun-turn" {
        "stun-turn"
    } else {
        "tcp"
    }
}

pub(crate) fn route_label(request: &DesktopConnectionRequest) -> String {
    match route_kind(request) {
        "proxy" => request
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
            .unwrap_or_else(|| "proxy".to_string()),
        "relay" => request
            .relay_endpoint
            .as_ref()
            .map(|endpoint| format!("relay {endpoint}"))
            .unwrap_or_else(|| "relay".to_string()),
        "stun-turn" => "stun-turn".to_string(),
        "quic" => "quic-preferred".to_string(),
        _ => "direct tcp".to_string(),
    }
}
