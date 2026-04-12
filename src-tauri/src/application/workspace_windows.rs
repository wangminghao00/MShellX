use std::sync::Arc;
use std::time::{Duration, Instant};

use dashmap::DashMap;

use crate::errors::{AppError, Result};
use crate::types::{
    TransferTerminalTabIntentPayloadDto, WorkspaceWindowIntentCreateRequest,
    WorkspaceWindowIntentCreateResultDto, WorkspaceWindowIntentKind,
    WorkspaceWindowIntentRecordDto, WorkspaceWindowIntentStatus,
};

const PENDING_INTENT_TTL: Duration = Duration::from_secs(45);
const CLAIMED_INTENT_TTL: Duration = Duration::from_secs(90);
const FINALIZED_INTENT_RETENTION: Duration = Duration::from_secs(120);

#[derive(Clone)]
pub struct WorkspaceWindowsApplicationService {
    intents: Arc<DashMap<String, WorkspaceWindowIntentEntry>>,
}

#[derive(Debug, Clone)]
struct WorkspaceWindowIntentEntry {
    record: WorkspaceWindowIntentRecordDto,
    deadline: Instant,
    finalized_at: Option<Instant>,
}

impl WorkspaceWindowsApplicationService {
    #[must_use]
    pub fn new() -> Self {
        Self {
            intents: Arc::new(DashMap::new()),
        }
    }

    pub fn create_intent(
        &self,
        source_window_id: String,
        request: WorkspaceWindowIntentCreateRequest,
    ) -> Result<WorkspaceWindowIntentCreateResultDto> {
        if !request.payload.is_object() {
            return Err(AppError::InvalidPayload(
                "workspace window intent payload must be an object".to_string(),
            ));
        }
        validate_workspace_intent_payload(request.kind, &request.payload)?;

        let now = now_ms();
        let intent_id = crate::utils::generate_id();
        let record = WorkspaceWindowIntentRecordDto {
            intent_id: intent_id.clone(),
            kind: request.kind,
            status: WorkspaceWindowIntentStatus::Pending,
            payload: request.payload,
            source_window_id: Some(source_window_id),
            target_window_id: None,
            preferred_title: request.preferred_title,
            reason: None,
            created_at: now,
            updated_at: now,
            expires_at: now + ttl_ms(PENDING_INTENT_TTL),
        };

        self.intents.insert(
            intent_id.clone(),
            WorkspaceWindowIntentEntry {
                record,
                deadline: Instant::now() + PENDING_INTENT_TTL,
                finalized_at: None,
            },
        );

        Ok(WorkspaceWindowIntentCreateResultDto { intent_id })
    }

    pub fn claim_intent(
        &self,
        intent_id: &str,
        target_window_id: String,
    ) -> Result<WorkspaceWindowIntentRecordDto> {
        let mut entry = self.entry(intent_id)?;
        Self::expire_if_needed(&mut entry);

        match entry.record.status {
            WorkspaceWindowIntentStatus::Pending => {
                entry.record.status = WorkspaceWindowIntentStatus::Claimed;
                entry.record.target_window_id = Some(target_window_id);
                entry.record.updated_at = now_ms();
                entry.record.expires_at = entry.record.updated_at + ttl_ms(CLAIMED_INTENT_TTL);
                entry.deadline = Instant::now() + CLAIMED_INTENT_TTL;
                Ok(entry.record.clone())
            }
            WorkspaceWindowIntentStatus::Claimed => {
                if entry.record.target_window_id.as_deref() == Some(target_window_id.as_str()) {
                    Ok(entry.record.clone())
                } else {
                    Err(AppError::Other(format!(
                        "Workspace window intent already claimed: {intent_id}"
                    )))
                }
            }
            WorkspaceWindowIntentStatus::Committed | WorkspaceWindowIntentStatus::Aborted => {
                Ok(entry.record.clone())
            }
        }
    }

    pub fn commit_intent(
        &self,
        intent_id: &str,
        target_window_id: &str,
    ) -> Result<WorkspaceWindowIntentRecordDto> {
        let mut entry = self.entry(intent_id)?;
        Self::expire_if_needed(&mut entry);

        if entry.record.status == WorkspaceWindowIntentStatus::Committed {
            return Ok(entry.record.clone());
        }

        if entry.record.status != WorkspaceWindowIntentStatus::Claimed
            || entry.record.target_window_id.as_deref() != Some(target_window_id)
        {
            return Err(AppError::Other(format!(
                "Workspace window intent cannot be committed: {intent_id}"
            )));
        }

        entry.record.status = WorkspaceWindowIntentStatus::Committed;
        entry.record.reason = None;
        entry.record.updated_at = now_ms();
        entry.finalized_at = Some(Instant::now());
        Ok(entry.record.clone())
    }

    pub fn abort_intent(
        &self,
        intent_id: &str,
        reason: Option<String>,
    ) -> Result<WorkspaceWindowIntentRecordDto> {
        let mut entry = self.entry(intent_id)?;
        Self::expire_if_needed(&mut entry);

        if entry.record.status == WorkspaceWindowIntentStatus::Committed {
            return Ok(entry.record.clone());
        }

        entry.record.status = WorkspaceWindowIntentStatus::Aborted;
        entry.record.reason = reason.filter(|value| !value.trim().is_empty());
        entry.record.updated_at = now_ms();
        entry.finalized_at = Some(Instant::now());
        Ok(entry.record.clone())
    }

    pub fn get_intent(&self, intent_id: &str) -> Result<WorkspaceWindowIntentRecordDto> {
        let mut entry = self.entry(intent_id)?;
        Self::expire_if_needed(&mut entry);
        Ok(entry.record.clone())
    }

    pub fn reap_expired(&self) {
        let now = Instant::now();
        let keys = self
            .intents
            .iter()
            .filter_map(|entry| {
                let remove_finalized = entry
                    .value()
                    .finalized_at
                    .map(|finalized_at| {
                        now.duration_since(finalized_at) >= FINALIZED_INTENT_RETENTION
                    })
                    .unwrap_or(false);
                if remove_finalized {
                    return Some(entry.key().clone());
                }
                if entry.value().finalized_at.is_none() && entry.value().deadline <= now {
                    return Some(entry.key().clone());
                }
                None
            })
            .collect::<Vec<_>>();

        for key in keys {
            if let Some(mut entry) = self.intents.get_mut(&key) {
                if entry.finalized_at.is_none() {
                    entry.record.status = WorkspaceWindowIntentStatus::Aborted;
                    entry.record.reason = Some("Workspace window intent expired".to_string());
                    entry.record.updated_at = now_ms();
                    entry.finalized_at = Some(Instant::now());
                    continue;
                }
            }
            self.intents.remove(&key);
        }
    }

    fn entry(
        &self,
        intent_id: &str,
    ) -> Result<dashmap::mapref::one::RefMut<'_, String, WorkspaceWindowIntentEntry>> {
        self.intents.get_mut(intent_id).ok_or_else(|| {
            AppError::Other(format!("Workspace window intent not found: {intent_id}"))
        })
    }

    fn expire_if_needed(entry: &mut WorkspaceWindowIntentEntry) {
        if entry.finalized_at.is_some() || entry.deadline > Instant::now() {
            return;
        }

        entry.record.status = WorkspaceWindowIntentStatus::Aborted;
        entry.record.reason = Some("Workspace window intent expired".to_string());
        entry.record.updated_at = now_ms();
        entry.finalized_at = Some(Instant::now());
    }
}

fn now_ms() -> i64 {
    crate::utils::unix_timestamp_ms().min(i64::MAX as u64) as i64
}

fn ttl_ms(duration: Duration) -> i64 {
    duration.as_millis().min(i64::MAX as u128) as i64
}

fn validate_workspace_intent_payload(
    kind: WorkspaceWindowIntentKind,
    payload: &serde_json::Value,
) -> Result<()> {
    match kind {
        WorkspaceWindowIntentKind::TransferTerminalTab => {
            serde_json::from_value::<TransferTerminalTabIntentPayloadDto>(payload.clone())
                .map_err(|error| {
                    AppError::InvalidPayload(format!(
                        "invalid transferTerminalTab payload: {error}"
                    ))
                })?;
            Ok(())
        }
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::validate_workspace_intent_payload;
    use crate::errors::AppErrorKind;
    use crate::types::WorkspaceWindowIntentKind;

    #[test]
    fn contract_workspace_window_intent_payload_allows_close_failed_status() {
        let payload = json!({
            "tab": {
                "id": 9,
                "nodeId": "node-9",
                "nodeName": "api",
                "nodeIp": "10.0.0.9",
                "kind": "terminal",
                "workspaceSessionId": "ws-9",
                "terminalSessionId": "term-9",
                "transferSessionId": "xfer-9",
                "status": "close_failed",
                "errorMessage": "Session close failed"
            },
            "wasActive": true
        });

        let result = validate_workspace_intent_payload(
            WorkspaceWindowIntentKind::TransferTerminalTab,
            &payload,
        );

        assert!(
            result.is_ok(),
            "payload with close_failed should be accepted"
        );
    }

    #[test]
    fn contract_workspace_window_intent_payload_rejects_unknown_status() {
        let payload = json!({
            "tab": {
                "id": 10,
                "nodeId": "node-10",
                "nodeName": "db",
                "nodeIp": "10.0.0.10",
                "kind": "terminal",
                "workspaceSessionId": "ws-10",
                "terminalSessionId": "term-10",
                "transferSessionId": "xfer-10",
                "status": "closing_failed_typo"
            },
            "wasActive": false
        });

        let result = validate_workspace_intent_payload(
            WorkspaceWindowIntentKind::TransferTerminalTab,
            &payload,
        );

        let error = result.expect_err("payload with unknown status should be rejected");
        assert!(
            matches!(error.kind(), AppErrorKind::InvalidPayload { .. }),
            "expected invalid payload kind, got: {:?}",
            error.kind()
        );
        assert!(
            error
                .to_string()
                .contains("invalid transferTerminalTab payload"),
            "unexpected invalid payload message: {error}"
        );
    }
}
