use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use super::{DesktopFailureKind, DesktopRecoveryAction};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeErrorV3 {
    pub code: String,
    pub message_key: String,
    #[serde(default)]
    pub args: BTreeMap<String, String>,
    pub retryable: bool,
    pub failure_kind: DesktopFailureKind,
    pub recovery_action: DesktopRecoveryAction,
}

impl RuntimeErrorV3 {
    #[must_use]
    pub fn new(
        code: impl Into<String>,
        message_key: impl Into<String>,
        args: BTreeMap<String, String>,
        retryable: bool,
        failure_kind: DesktopFailureKind,
        recovery_action: DesktopRecoveryAction,
    ) -> Self {
        Self {
            code: code.into(),
            message_key: message_key.into(),
            args,
            retryable,
            failure_kind,
            recovery_action,
        }
    }

    #[must_use]
    pub fn transport(
        code: impl Into<String>,
        message_key: impl Into<String>,
        args: BTreeMap<String, String>,
        retryable: bool,
    ) -> Self {
        Self::new(
            code,
            message_key,
            args,
            retryable,
            DesktopFailureKind::Transport,
            if retryable {
                DesktopRecoveryAction::ManualRetry
            } else {
                DesktopRecoveryAction::None
            },
        )
    }
}

#[must_use]
pub fn runtime_error_args(pairs: &[(&str, String)]) -> BTreeMap<String, String> {
    pairs
        .iter()
        .map(|(key, value)| ((*key).to_string(), value.clone()))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::{runtime_error_args, RuntimeErrorV3};
    use crate::protocols::shared::desktop::{DesktopFailureKind, DesktopRecoveryAction};

    #[test]
    fn runtime_error_serializes_message_key_and_args_stably() {
        let error = RuntimeErrorV3::new(
            "RDP_HEALTH_TIMEOUT",
            "desktop.error.rdpHealthCheckFailed",
            runtime_error_args(&[
                ("host", "rdp.example.test".to_string()),
                ("port", "3389".to_string()),
            ]),
            true,
            DesktopFailureKind::Transport,
            DesktopRecoveryAction::ManualRetry,
        );

        let encoded = serde_json::to_value(&error).expect("encode runtime error");
        assert_eq!(encoded["code"], "RDP_HEALTH_TIMEOUT");
        assert_eq!(
            encoded["messageKey"],
            "desktop.error.rdpHealthCheckFailed"
        );
        assert_eq!(encoded["args"]["host"], "rdp.example.test");
        assert_eq!(encoded["retryable"], true);
    }
}
