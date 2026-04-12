#[cfg(test)]
mod tests {
    use super::super::{
        current_thread_session_binding_version, parse_reconnect_fraction, render_initial_turn_input,
        should_retry_without_resume, stale_thread_session_reason,
    };
    use crate::ai::models::{
        LlmMessage, PageContextSnapshotDto, ProviderChatRequest, ProviderKind,
        ProviderThreadSessionDto,
    };
    use crate::errors::AppError;
    use serde_json::json;

    #[test]
    fn reconnect_fraction_parses_ratio_token() {
        assert_eq!(
            parse_reconnect_fraction("Reconnecting... 1/5 (unexpected status 404)"),
            Some((1, 5))
        );
    }

    #[test]
    fn reconnect_fraction_returns_none_without_ratio() {
        assert_eq!(
            parse_reconnect_fraction("Reconnecting to provider without counter"),
            None
        );
    }

    #[test]
    fn retry_without_resume_when_rollout_missing() {
        let error = AppError::Other(
            "Codex execution failed (exit=1): Error: thread/resume failed: no rollout found"
                .to_string(),
        );
        assert!(should_retry_without_resume(
            Some("090bda20-1847-4d2d-aac6-760128c9b7e8"),
            &error
        ));
    }

    #[test]
    fn no_retry_without_resume_when_session_not_bound() {
        let error = AppError::Other(
            "Codex execution failed (exit=1): Error: thread/resume failed: no rollout found"
                .to_string(),
        );
        assert!(!should_retry_without_resume(None, &error));
    }

    #[test]
    fn codex_turn_input_contains_latest_user_message() {
        let input = render_initial_turn_input(&request_with_latest_user("中文回答"));
        assert_eq!(input, "中文回答");
    }

    #[test]
    fn stale_thread_session_when_binding_version_changes() {
        let session = ProviderThreadSessionDto {
            thread_id: "thread-1".to_string(),
            provider_id: "provider-1".to_string(),
            provider_kind: ProviderKind::Codex,
            session_id: "session-1".to_string(),
            workspace_root: "D:/code/r_code/mshellx".to_string(),
            config_hash: "hash-1".to_string(),
            metadata: json!({ "threadSessionBindingVersion": "legacy" }),
            updated_at: 0,
        };
        assert_eq!(
            stale_thread_session_reason(&session, "D:/code/r_code/mshellx", "hash-1"),
            Some("binding_version_mismatch")
        );
    }

    #[test]
    fn current_binding_version_is_native_direct_v2() {
        assert_eq!(
            current_thread_session_binding_version(),
            "2026-04-08-native-direct-v2"
        );
    }

    fn sample_page_context() -> PageContextSnapshotDto {
        PageContextSnapshotDto {
            page_id: "workspace".to_string(),
            page_path: "/workspace".to_string(),
            page_title: "Workspace".to_string(),
            summary: "Current workspace page".to_string(),
            active_session_id: Some("session-1".to_string()),
            selected_entity: json!({}),
            active_target: json!({}),
            available_actions: Vec::new(),
            context_version: "ctx-1".to_string(),
            data: json!({}),
        }
    }

    fn request_with_latest_user(message: &str) -> ProviderChatRequest {
        ProviderChatRequest {
            run_id: "run-1".to_string(),
            thread_id: Some("thread-1".to_string()),
            provider_id: "provider-1".to_string(),
            model: "gpt-5-codex".to_string(),
            reasoning_effort: "high".to_string(),
            prompt: "Role: task-focused assistant for MShellX users.".to_string(),
            messages: vec![LlmMessage {
                role: "user".to_string(),
                content: message.to_string(),
                tool_calls: Vec::new(),
                tool_call_id: None,
                tool_name: None,
                is_error: false,
            }],
            page_context: sample_page_context(),
            page_switched: None,
            tool_schema: Vec::new(),
            timeout_ms: 60_000,
        }
    }
}
