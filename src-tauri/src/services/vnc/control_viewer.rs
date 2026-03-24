use crate::errors::{AppError, Result};
use crate::protocols::shared::desktop::{DesktopViewerControlEventV2, DesktopWorkerEnvelope};

use super::VncClient;

impl VncClient {
    pub(crate) async fn push_viewer_status(
        &self,
        session_id: &str,
        message: Option<String>,
    ) -> Result<()> {
        let snapshot = self.sessions.get(session_id)?.snapshot().await;
        self.viewers.send_control(
            session_id,
            DesktopViewerControlEventV2::status(snapshot, message),
        )
    }

    pub(crate) async fn push_viewer_clipboard(
        &self,
        session_id: &str,
        text: Option<String>,
    ) -> Result<()> {
        let snapshot = self.sessions.get(session_id)?.snapshot().await;
        self.viewers.send_control(
            session_id,
            DesktopViewerControlEventV2::clipboard(snapshot, text),
        )
    }

    pub(crate) async fn push_viewer_bell(
        &self,
        session_id: &str,
        message: Option<String>,
    ) -> Result<()> {
        let snapshot = self.sessions.get(session_id)?.snapshot().await;
        self.viewers.send_control(
            session_id,
            DesktopViewerControlEventV2::bell(snapshot, message),
        )
    }

    pub(crate) async fn push_viewer_trust(&self, session_id: &str) -> Result<()> {
        let snapshot = self.sessions.get(session_id)?.snapshot().await;
        self.viewers
            .send_control(session_id, DesktopViewerControlEventV2::trust(snapshot))
    }

    pub(crate) async fn push_viewer_metrics(&self, session_id: &str) -> Result<()> {
        let snapshot = self.sessions.get(session_id)?.snapshot().await;
        self.viewers
            .send_control(session_id, DesktopViewerControlEventV2::metrics(snapshot))
    }

    pub(crate) async fn push_viewer_worker_state(
        &self,
        session_id: &str,
        message: Option<String>,
    ) -> Result<()> {
        let snapshot = self.sessions.get(session_id)?.snapshot().await;
        self.viewers.send_control(
            session_id,
            DesktopViewerControlEventV2::worker_state(snapshot, message),
        )
    }

    pub(crate) fn send_worker_envelope(
        &self,
        session_id: &str,
        envelope: DesktopWorkerEnvelope,
    ) -> Result<()> {
        let state = self
            .runtime
            .get(session_id)
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        state
            .worker_tx
            .send(envelope)
            .map_err(|_| AppError::Other("VNC worker control channel closed".to_string()))
    }
}
