use std::collections::BTreeMap;

use crate::errors::Result;
use crate::protocols::shared::desktop::{DesktopCompanionState, DesktopViewerControlEventV2};

use super::VncClient;

impl VncClient {
    pub(crate) async fn push_viewer_status(
        &self,
        session_id: &str,
        message: Option<String>,
    ) -> Result<()> {
        self.push_viewer_status_with_args(session_id, message, None)
            .await
    }

    pub(crate) async fn push_viewer_status_with_args(
        &self,
        session_id: &str,
        message: Option<String>,
        message_args: Option<BTreeMap<String, String>>,
    ) -> Result<()> {
        let snapshot = self.sessions.get(session_id)?.snapshot().await;
        self.viewers.send_control(
            session_id,
            DesktopViewerControlEventV2::status_with_args(snapshot, message, message_args),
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

    pub(crate) async fn push_viewer_runtime_state(
        &self,
        session_id: &str,
        message: Option<String>,
    ) -> Result<()> {
        self.push_viewer_runtime_state_with_args(session_id, message, None)
            .await
    }

    pub(crate) async fn push_viewer_runtime_state_with_args(
        &self,
        session_id: &str,
        message: Option<String>,
        message_args: Option<BTreeMap<String, String>>,
    ) -> Result<()> {
        let snapshot = self.sessions.get(session_id)?.snapshot().await;
        self.viewers.send_control(
            session_id,
            DesktopViewerControlEventV2::worker_state_with_args(snapshot, message, message_args),
        )
    }

    pub(crate) async fn push_viewer_companion(
        &self,
        session_id: &str,
        companion: DesktopCompanionState,
    ) -> Result<()> {
        let mut snapshot = self.sessions.get(session_id)?.snapshot().await;
        snapshot.companion = companion.clone();
        self.viewers
            .send_control(session_id, DesktopViewerControlEventV2::companion(snapshot))
    }
}
