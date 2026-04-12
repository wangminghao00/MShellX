use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use super::{DesktopConnectionRequest, DesktopProxyOptions};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TransportRouteDecision {
    pub route_kind: String,
    pub route_label: String,
    pub message_key: String,
    pub message_args: BTreeMap<String, String>,
}

pub fn decide_transport_route(request: &DesktopConnectionRequest) -> TransportRouteDecision {
    if let Some(proxy) = request.proxy.as_ref() {
        return TransportRouteDecision {
            route_kind: "proxy".to_string(),
            route_label: format_proxy_label(proxy),
            message_key: "desktop.route.connectingProxy".to_string(),
            message_args: route_message_args(request),
        };
    }

    let route_kind = decide_primary_route_kind(request).to_string();
    let route_label = match route_kind.as_str() {
        "relay" => request
            .relay_endpoint
            .as_ref()
            .map(|endpoint| format!("relay {endpoint}"))
            .unwrap_or_else(|| "relay".to_string()),
        "stun-turn" => "stun-turn".to_string(),
        "quic" => "quic-preferred".to_string(),
        _ => "direct tcp".to_string(),
    };
    TransportRouteDecision {
        message_key: route_message_key(&route_kind).to_string(),
        message_args: route_message_args(request),
        route_kind,
        route_label,
    }
}

pub fn decide_transport_route_for_target(
    request: &DesktopConnectionRequest,
    host: &str,
    port: u16,
    primary_target: bool,
) -> TransportRouteDecision {
    if primary_target {
        return decide_transport_route(request);
    }

    let base = decide_transport_route(request);
    let label = if base.route_kind == "proxy" {
        format!("backup {host}:{port} via {}", base.route_label)
    } else {
        format!("backup {host}:{port}")
    };
    let mut args = base.message_args;
    args.insert("targetHost".to_string(), host.to_string());
    args.insert("targetPort".to_string(), port.to_string());
    TransportRouteDecision {
        route_kind: "backup-target".to_string(),
        route_label: label,
        message_key: "desktop.route.connectingBackup".to_string(),
        message_args: args,
    }
}

pub fn build_transport_connect_notice(
    request: &DesktopConnectionRequest,
    decision: &TransportRouteDecision,
) -> String {
    if let Some(proxy) = request.proxy.as_ref() {
        return format!(
            "Connecting to {}:{} via {}",
            request.host,
            request.port,
            format_proxy_label(proxy)
        );
    }

    match decision.route_kind.as_str() {
        "relay" => request
            .relay_endpoint
            .as_ref()
            .map(|endpoint| {
                format!(
                    "Connecting to {}:{} via relay {}",
                    request.host, request.port, endpoint
                )
            })
            .unwrap_or_else(|| format!("Connecting to {}:{} via relay", request.host, request.port)),
        "stun-turn" => format!(
            "Connecting to {}:{} via STUN/TURN policy",
            request.host, request.port
        ),
        "quic" => format!(
            "Connecting to {}:{} with QUIC preference (TCP fallback)",
            request.host, request.port
        ),
        "backup-target" => format!(
            "Connecting to backup target {}:{} via {}",
            request.host, request.port, decision.route_label
        ),
        _ => format!("Connecting to {}:{}", request.host, request.port),
    }
}

fn decide_primary_route_kind(request: &DesktopConnectionRequest) -> &'static str {
    if request.nat_mode == "relay" {
        return "relay";
    }
    if request.nat_mode == "stun-turn" {
        return "stun-turn";
    }

    for candidate in &request.transport_priority {
        if candidate == "quic" && request.quic_enabled {
            return "quic";
        }
        if candidate == "tcp" {
            return "tcp";
        }
    }
    "tcp"
}

fn route_message_key(route_kind: &str) -> &'static str {
    match route_kind {
        "proxy" => "desktop.route.connectingProxy",
        "relay" => "desktop.route.connectingRelay",
        "stun-turn" => "desktop.route.connectingStunTurn",
        "quic" => "desktop.route.connectingQuicPreferred",
        _ => "desktop.route.connectingTcp",
    }
}

fn route_message_args(request: &DesktopConnectionRequest) -> BTreeMap<String, String> {
    let mut args = BTreeMap::new();
    args.insert("host".to_string(), request.host.clone());
    args.insert("port".to_string(), request.port.to_string());
    args
}

fn format_proxy_label(proxy: &DesktopProxyOptions) -> String {
    format!("{} proxy {}:{}", proxy.proxy_type.label(), proxy.host, proxy.port)
}

#[cfg(test)]
mod tests {
    use super::{
        build_transport_connect_notice, decide_transport_route, decide_transport_route_for_target,
    };
    use crate::protocols::shared::desktop::{
        DesktopBandwidthMode, DesktopConnectionRequest, DesktopPerformanceProfile,
    };

    fn sample_request() -> DesktopConnectionRequest {
        DesktopConnectionRequest {
            host: "rdp.example.test".to_string(),
            port: 3389,
            username: Some("demo".to_string()),
            password: Some("secret".to_string()),
            proxy: None,
            strict_remote_identity: false,
            tls_server_name: Some("rdp.example.test".to_string()),
            tls_validation: "insecureNoValidation".to_string(),
            width: 1280,
            height: 720,
            fullscreen: false,
            target_fps: 30,
            dynamic_resize: true,
            bandwidth_mode: DesktopBandwidthMode::Unlimited,
            bandwidth_limit_kib: 0,
            profile: DesktopPerformanceProfile::WanBalanced,
            clipboard: true,
            local_drive_mapping: false,
            printer_redirect: false,
            smart_acceleration: false,
            rdp_domain: None,
            rdp_color_depth: "32".to_string(),
            rdp_audio_mode: "redirect".to_string(),
            rdp_admin_mode: false,
            auto_reconnect: true,
            retry_max_attempts: 3,
            retry_backoff_base_ms: 500,
            retry_backoff_max_ms: 5000,
            retry_jitter_ratio: 0.15,
            connect_timeout_ms: 8000,
            health_check_ms: 5000,
            backup_targets: vec![],
            transport_priority: vec!["tcp".to_string()],
            quic_enabled: false,
            nat_mode: "off".to_string(),
            stun_servers: vec![],
            turn_servers: vec![],
            relay_endpoint: None,
            relay_token: None,
        }
    }

    #[test]
    fn route_defaults_to_tcp_when_no_special_transport_enabled() {
        let decision = decide_transport_route(&sample_request());
        assert_eq!(decision.route_kind, "tcp");
        assert_eq!(decision.route_label, "direct tcp");
        assert_eq!(decision.message_key, "desktop.route.connectingTcp");
    }

    #[test]
    fn route_selects_relay_when_nat_mode_requires_it() {
        let mut request = sample_request();
        request.nat_mode = "relay".to_string();
        request.relay_endpoint = Some("relay://relay-a.example.test:19090".to_string());
        let decision = decide_transport_route(&request);
        assert_eq!(decision.route_kind, "relay");
        assert!(decision.route_label.contains("relay-a.example.test"));
        assert_eq!(decision.message_key, "desktop.route.connectingRelay");
    }

    #[test]
    fn route_selects_quic_when_enabled_and_prioritized() {
        let mut request = sample_request();
        request.transport_priority = vec!["quic".to_string(), "tcp".to_string()];
        request.quic_enabled = true;

        let decision = decide_transport_route(&request);

        assert_eq!(decision.route_kind, "quic");
        assert_eq!(decision.route_label, "quic-preferred");
        assert_eq!(decision.message_key, "desktop.route.connectingQuicPreferred");
    }

    #[test]
    fn backup_route_adds_backup_route_kind_and_target_args() {
        let request = sample_request();
        let decision =
            decide_transport_route_for_target(&request, "rdp-backup.example.test", 3390, false);
        assert_eq!(decision.route_kind, "backup-target");
        assert!(decision.route_label.contains("rdp-backup.example.test:3390"));
        assert_eq!(decision.message_key, "desktop.route.connectingBackup");
        assert_eq!(
            decision.message_args.get("targetHost").map(String::as_str),
            Some("rdp-backup.example.test")
        );
    }

    #[test]
    fn connect_notice_uses_decision_kind() {
        let request = sample_request();
        let decision = decide_transport_route(&request);
        let notice = build_transport_connect_notice(&request, &decision);
        assert_eq!(notice, "Connecting to rdp.example.test:3389");
    }
}
