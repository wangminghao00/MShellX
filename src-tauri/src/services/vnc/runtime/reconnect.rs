use tauri::AppHandle;
use tokio::time::sleep;

use crate::protocols::shared::desktop::{
    DesktopConnectionState, DesktopEventData, DesktopEventPublisher, DesktopFailureKind,
    DesktopProtocol, DesktopSessionHandle,
};

use super::super::config::VncSessionRequest;
use super::super::{VncClient, VncStartOutcome};

pub(crate) fn schedule_auto_reconnect(
    client: VncClient,
    app: AppHandle,
    session_id: String,
    session: DesktopSessionHandle,
    request: VncSessionRequest,
) {
    tokio::spawn(async move {
        let publisher = DesktopEventPublisher::new(app.clone());
        let reconnect_budget = request.policy.reconnect_backoff.clone();

        for (attempt_index, delay) in reconnect_budget.iter().enumerate() {
            if client.requests.get(&session_id).is_none()
                || client.runtime.get(&session_id).is_some()
            {
                return;
            }

            session.mark_reconnect_attempt().await;
            session
                .update_state(DesktopConnectionState::Reconnecting, None)
                .await;
            let reconnect_message = format!(
                "VNC reconnect retry {}/{} in {}s",
                attempt_index + 1,
                reconnect_budget.len(),
                delay.as_secs()
            );
            let _ = client
                .push_viewer_runtime_state(&session_id, Some(reconnect_message.clone()))
                .await;
            let _ = client
                .push_viewer_status(&session_id, Some(reconnect_message.clone()))
                .await;
            publisher.emit(
                &session_id,
                DesktopProtocol::Vnc,
                "status",
                Some(DesktopConnectionState::Reconnecting),
                DesktopEventData {
                    message: Some(reconnect_message),
                    capabilities: Some(request.desktop_capabilities()),
                    ..DesktopEventData::default()
                },
            );

            sleep(*delay).await;

            if client.requests.get(&session_id).is_none()
                || client.runtime.get(&session_id).is_some()
            {
                return;
            }

            match client
                .start_session(&app, session_id.clone(), session.clone(), request.clone())
                .await
            {
                Ok(VncStartOutcome::Connected) if client.runtime.get(&session_id).is_some() => {
                    return
                }
                Ok(VncStartOutcome::Connected) => {}
                Ok(VncStartOutcome::Failed {
                    kind: DesktopFailureKind::Transport,
                    ..
                }) => {}
                Ok(VncStartOutcome::Failed {
                    kind: DesktopFailureKind::Auth,
                    ..
                }) => {
                    let message = "VNC reconnect skipped after authentication failure".to_string();
                    let _ = client
                        .push_viewer_runtime_state(&session_id, Some(message.clone()))
                        .await;
                    let _ = client
                        .push_viewer_status(&session_id, Some(message.clone()))
                        .await;
                    publisher.emit(
                        &session_id,
                        DesktopProtocol::Vnc,
                        "status",
                        Some(DesktopConnectionState::Error),
                        DesktopEventData {
                            message: Some(message),
                            capabilities: Some(request.desktop_capabilities()),
                            ..DesktopEventData::default()
                        },
                    );
                    return;
                }
                Ok(VncStartOutcome::Failed {
                    kind: DesktopFailureKind::Trust,
                    ..
                }) => {
                    let message = "VNC trust approval required before reconnect".to_string();
                    let _ = client
                        .push_viewer_runtime_state(&session_id, Some(message.clone()))
                        .await;
                    let _ = client
                        .push_viewer_status(&session_id, Some(message.clone()))
                        .await;
                    publisher.emit(
                        &session_id,
                        DesktopProtocol::Vnc,
                        "status",
                        Some(DesktopConnectionState::Error),
                        DesktopEventData {
                            message: Some(message),
                            capabilities: Some(request.desktop_capabilities()),
                            ..DesktopEventData::default()
                        },
                    );
                    return;
                }
                Ok(VncStartOutcome::Failed {
                    kind: DesktopFailureKind::Protocol,
                    ..
                }) => return,
                Err(error) => {
                    let message = error.to_string();
                    session
                        .update_state(DesktopConnectionState::Reconnecting, Some(message.clone()))
                        .await;
                    let _ = client
                        .push_viewer_runtime_state(
                            &session_id,
                            Some(format!("Reconnect attempt failed: {message}")),
                        )
                        .await;
                    let _ = client
                        .push_viewer_status(
                            &session_id,
                            Some(format!("Reconnect attempt failed: {message}")),
                        )
                        .await;
                    publisher.emit(
                        &session_id,
                        DesktopProtocol::Vnc,
                        "status",
                        Some(DesktopConnectionState::Reconnecting),
                        DesktopEventData {
                            message: Some(format!("Reconnect attempt failed: {message}")),
                            capabilities: Some(request.desktop_capabilities()),
                            ..DesktopEventData::default()
                        },
                    );
                }
            }
        }

        if client.requests.get(&session_id).is_none() || client.runtime.get(&session_id).is_some() {
            return;
        }

        let message = format!(
            "VNC automatic reconnect exhausted after {} attempts",
            reconnect_budget.len()
        );
        session
            .update_state(DesktopConnectionState::Error, Some(message.clone()))
            .await;
        let _ = client
            .push_viewer_runtime_state(&session_id, Some(message.clone()))
            .await;
        let _ = client
            .push_viewer_status(&session_id, Some(message.clone()))
            .await;
        publisher.emit(
            &session_id,
            DesktopProtocol::Vnc,
            "error",
            Some(DesktopConnectionState::Error),
            DesktopEventData {
                message: Some(message),
                capabilities: Some(request.desktop_capabilities()),
                ..DesktopEventData::default()
            },
        );
    });
}
