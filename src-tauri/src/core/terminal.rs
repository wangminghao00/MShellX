use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalEventPayload {
    pub seq: u64,
    pub session_id: String,
    pub kind: &'static str,
    pub data: String,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalEventSnapshot {
    pub events: Vec<TerminalEventPayload>,
}
