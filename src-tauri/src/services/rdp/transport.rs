use crate::protocols::shared::desktop::{decide_transport_route, DesktopConnectionRequest};

pub(crate) fn route_kind(request: &DesktopConnectionRequest) -> &'static str {
    match decide_transport_route(request).route_kind.as_str() {
        "proxy" => "proxy",
        "relay" => "relay",
        "stun-turn" => "stun-turn",
        "quic" => "quic",
        _ => "tcp",
    }
}

pub(crate) fn route_label(request: &DesktopConnectionRequest) -> String {
    decide_transport_route(request).route_label
}
