use tauri::AppHandle;
use tokio::time::sleep;

use crate::protocols::shared::desktop::{
    runtime_error_args, DesktopConnectionState, DesktopFailureKind, DesktopRecoveryAction,
    DesktopSessionHandle, RuntimeErrorV3,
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
            let reconnect_message_key = "desktop.status.vncAutoReconnectRetry".to_string();
            let reconnect_message_args = runtime_error_args(&[
                ("sessionId", session_id.clone()),
                ("attempt", (attempt_index + 1).to_string()),
                ("total", reconnect_budget.len().to_string()),
                ("delaySeconds", delay.as_secs().to_string()),
            ]);
            let _ = client
                .push_viewer_runtime_state_with_args(
                    &session_id,
                    Some(reconnect_message_key.clone()),
                    Some(reconnect_message_args.clone()),
                )
                .await;
            let _ = client
                .push_viewer_status_with_args(
                    &session_id,
                    Some(reconnect_message_key),
                    Some(reconnect_message_args),
                )
                .await;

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
                    let runtime_error = RuntimeErrorV3::new(
                        "VNC_RECONNECT_AUTH_FAILED",
                        "desktop.error.vncReconnectAuthFailed",
                        runtime_error_args(&[
                            ("sessionId", session_id.clone()),
                            ("detail", "reconnect-auth-failed".to_string()),
                        ]),
                        false,
                        DesktopFailureKind::Auth,
                        DesktopRecoveryAction::PromptPassword,
                    );
                    session.update_runtime_error(Some(runtime_error.clone())).await;
                    let _ = client
                        .push_viewer_runtime_state_with_args(
                            &session_id,
                            Some(runtime_error.message_key.clone()),
                            Some(runtime_error.args.clone()),
                        )
                        .await;
                    let _ = client
                        .push_viewer_status_with_args(
                            &session_id,
                            Some(runtime_error.message_key),
                            Some(runtime_error.args),
                        )
                        .await;
                    return;
                }
                Ok(VncStartOutcome::Failed {
                    kind: DesktopFailureKind::Trust,
                    ..
                }) => {
                    let runtime_error = RuntimeErrorV3::new(
                        "VNC_RECONNECT_TRUST_REQUIRED",
                        "desktop.error.vncReconnectTrustRequired",
                        runtime_error_args(&[
                            ("sessionId", session_id.clone()),
                            ("detail", "reconnect-trust-required".to_string()),
                        ]),
                        false,
                        DesktopFailureKind::Trust,
                        DesktopRecoveryAction::ApproveFingerprint,
                    );
                    session.update_runtime_error(Some(runtime_error.clone())).await;
                    let _ = client
                        .push_viewer_runtime_state_with_args(
                            &session_id,
                            Some(runtime_error.message_key.clone()),
                            Some(runtime_error.args.clone()),
                        )
                        .await;
                    let _ = client
                        .push_viewer_status_with_args(
                            &session_id,
                            Some(runtime_error.message_key),
                            Some(runtime_error.args),
                        )
                        .await;
                    return;
                }
                Ok(VncStartOutcome::Failed {
                    kind: DesktopFailureKind::Protocol,
                    ..
                }) => return,
                Err(error) => {
                    let message = error.to_string();
                    let runtime_error = RuntimeErrorV3::new(
                        "VNC_RECONNECT_ATTEMPT_FAILED",
                        "desktop.error.vncReconnectAttemptFailed",
                        runtime_error_args(&[
                            ("sessionId", session_id.clone()),
                            ("detail", message.clone()),
                        ]),
                        true,
                        DesktopFailureKind::Transport,
                        DesktopRecoveryAction::ManualRetry,
                    );
                    session
                        .update_state(
                            DesktopConnectionState::Reconnecting,
                            Some(runtime_error.message_key.clone()),
                        )
                        .await;
                    session.update_runtime_error(Some(runtime_error.clone())).await;
                    let _ = client
                        .push_viewer_runtime_state_with_args(
                            &session_id,
                            Some(runtime_error.message_key.clone()),
                            Some(runtime_error.args.clone()),
                        )
                        .await;
                    let _ = client
                        .push_viewer_status_with_args(
                            &session_id,
                            Some(runtime_error.message_key),
                            Some(runtime_error.args),
                        )
                        .await;
                }
            }
        }

        if client.requests.get(&session_id).is_none() || client.runtime.get(&session_id).is_some() {
            return;
        }

        let runtime_error = RuntimeErrorV3::new(
            "VNC_AUTO_RECONNECT_EXHAUSTED",
            "desktop.error.vncAutoReconnectExhausted",
            runtime_error_args(&[
                ("sessionId", session_id.clone()),
                ("attempts", reconnect_budget.len().to_string()),
                ("detail", "auto-reconnect-exhausted".to_string()),
            ]),
            false,
            DesktopFailureKind::Transport,
            DesktopRecoveryAction::ManualRetry,
        );
        session
            .update_state(
                DesktopConnectionState::Error,
                Some(runtime_error.message_key.clone()),
            )
            .await;
        session.update_runtime_error(Some(runtime_error.clone())).await;
        let _ = client
            .push_viewer_runtime_state_with_args(
                &session_id,
                Some(runtime_error.message_key.clone()),
                Some(runtime_error.args.clone()),
            )
            .await;
        let _ = client
            .push_viewer_status_with_args(
                &session_id,
                Some(runtime_error.message_key),
                Some(runtime_error.args),
            )
            .await;
    });
}
