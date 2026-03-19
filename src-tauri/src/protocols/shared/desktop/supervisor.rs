use std::sync::Arc;

use dashmap::DashMap;

use crate::utils;

use super::{DesktopSessionHandle, DesktopWorkerHealthSnapshot, DesktopWorkerHello};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DesktopWorkerRuntimeKind {
    InProcess,
    ChildProcess,
}

impl DesktopWorkerRuntimeKind {
    pub fn label(&self) -> &'static str {
        match self {
            Self::InProcess => "in-process",
            Self::ChildProcess => "child-process",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DesktopSupervisorLease {
    pub session_id: String,
    pub worker_id: String,
    pub generation: u64,
    pub runtime: DesktopWorkerRuntimeKind,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DesktopSupervisorSnapshot {
    pub worker_id: Option<String>,
    pub generation: u64,
    pub runtime: Option<DesktopWorkerRuntimeKind>,
    pub last_heartbeat_at: Option<i64>,
    pub last_error: Option<String>,
}

#[derive(Debug, Default, Clone)]
pub struct DesktopSupervisor {
    sessions: Arc<DashMap<String, DesktopSupervisorState>>,
}

#[derive(Debug, Default, Clone)]
struct DesktopSupervisorState {
    current_worker_id: Option<String>,
    generation: u64,
    runtime: Option<DesktopWorkerRuntimeKind>,
    last_heartbeat_at: Option<i64>,
    last_error: Option<String>,
}

impl DesktopSupervisor {
    pub fn new() -> Self {
        Self::default()
    }

    pub async fn activate(
        &self,
        session_id: &str,
        session: &DesktopSessionHandle,
        runtime: DesktopWorkerRuntimeKind,
    ) -> DesktopSupervisorLease {
        let worker_id = utils::generate_id();
        let now = utils::unix_timestamp_ms() as i64;
        let generation = {
            let mut entry = self.sessions.entry(session_id.to_string()).or_default();
            entry.generation = entry.generation.saturating_add(1);
            entry.current_worker_id = Some(worker_id.clone());
            entry.runtime = Some(runtime);
            entry.last_heartbeat_at = Some(now);
            entry.last_error = None;
            entry.generation
        };

        session
            .update_worker_identity(worker_id.clone(), generation, runtime.label().to_string())
            .await;
        session.touch_worker_heartbeat(now).await;

        DesktopSupervisorLease {
            session_id: session_id.to_string(),
            worker_id,
            generation,
            runtime,
        }
    }

    pub async fn heartbeat(
        &self,
        lease: &DesktopSupervisorLease,
        session: &DesktopSessionHandle,
    ) -> bool {
        let now = utils::unix_timestamp_ms() as i64;
        let updated = if let Some(mut entry) = self.sessions.get_mut(&lease.session_id) {
            if entry.current_worker_id.as_deref() == Some(lease.worker_id.as_str()) {
                entry.last_heartbeat_at = Some(now);
                true
            } else {
                false
            }
        } else {
            false
        };

        if updated {
            session.touch_worker_heartbeat(now).await;
        }
        updated
    }

    pub async fn observe_worker_hello(
        &self,
        lease: &DesktopSupervisorLease,
        session: &DesktopSessionHandle,
        hello: &DesktopWorkerHello,
    ) -> bool {
        if hello.worker_id != lease.worker_id {
            return false;
        }
        self.heartbeat(lease, session).await
    }

    pub async fn observe_worker_health(
        &self,
        lease: &DesktopSupervisorLease,
        session: &DesktopSessionHandle,
        health: &DesktopWorkerHealthSnapshot,
    ) -> bool {
        let updated = self.heartbeat(lease, session).await;
        if updated {
            session
                .sync_worker_transport_metrics(
                    health.queue_depth,
                    health.dropped_frames,
                    health.restart_count,
                )
                .await;
        }
        updated
    }

    pub fn mark_error(&self, lease: &DesktopSupervisorLease, message: Option<String>) -> bool {
        if let Some(mut entry) = self.sessions.get_mut(&lease.session_id) {
            if entry.current_worker_id.as_deref() == Some(lease.worker_id.as_str()) {
                entry.last_error = message;
                return true;
            }
        }
        false
    }

    pub fn clear_current(&self, lease: &DesktopSupervisorLease) -> bool {
        if let Some(mut entry) = self.sessions.get_mut(&lease.session_id) {
            if entry.current_worker_id.as_deref() == Some(lease.worker_id.as_str()) {
                entry.current_worker_id = None;
                entry.runtime = None;
                return true;
            }
        }
        false
    }

    pub fn snapshot(&self, session_id: &str) -> Option<DesktopSupervisorSnapshot> {
        self.sessions
            .get(session_id)
            .map(|entry| DesktopSupervisorSnapshot {
                worker_id: entry.current_worker_id.clone(),
                generation: entry.generation,
                runtime: entry.runtime,
                last_heartbeat_at: entry.last_heartbeat_at,
                last_error: entry.last_error.clone(),
            })
    }
}

#[cfg(test)]
mod tests {
    use super::{DesktopSupervisor, DesktopWorkerRuntimeKind};
    use crate::protocols::shared::desktop::DesktopProtocol;
    use crate::protocols::shared::desktop::{
        DesktopCapabilities, DesktopConnectionState, DesktopPerformanceProfile,
        DesktopRendererInfo, DesktopSession, DesktopSessionHandle, DesktopSessionMetadata,
        DesktopSessionMetrics, DesktopTransportStats, DesktopWorkerHealthSnapshot,
        DesktopWorkerHello, DesktopWorkerState,
    };
    use crate::types::DesktopBandwidthMode;

    fn sample_session(session_id: &str) -> DesktopSessionHandle {
        DesktopSessionHandle::new(DesktopSession {
            metadata: DesktopSessionMetadata {
                session_id: session_id.to_string(),
                protocol: DesktopProtocol::Vnc,
                host: "127.0.0.1".to_string(),
                port: 5900,
                route_label: None,
                width: 1280,
                height: 720,
                fullscreen: false,
                display_paused: false,
                target_fps: 60,
                bandwidth_mode: DesktopBandwidthMode::Unlimited,
                bandwidth_limit_kib: 0,
                username: Some("viewer".to_string()),
                security: None,
            },
            state: DesktopConnectionState::Connected,
            capabilities: DesktopCapabilities {
                clipboard: true,
                resize: true,
                pointer_input: true,
                keyboard_input: true,
                local_drive_mapping: false,
                smart_acceleration: false,
            },
            metrics: DesktopSessionMetrics {
                started_at: 0,
                connected_at: Some(0),
                frame_count: 0,
                render_bytes: 0,
                last_frame_bytes: 0,
                average_frame_bytes: 0,
                average_fps: 0.0,
                reconnect_count: 0,
                error_count: 0,
            },
            profile: DesktopPerformanceProfile::Lan1080p60,
            renderer: DesktopRendererInfo::default(),
            worker_state: DesktopWorkerState::Running,
            transport: DesktopTransportStats {
                viewer_attached: true,
                ..DesktopTransportStats::default()
            },
            last_frame_seq: 0,
            last_frame_at: 0,
            last_error: None,
            clipboard_text: None,
        })
    }

    #[tokio::test]
    async fn activate_assigns_generation_and_updates_session_transport() {
        let supervisor = DesktopSupervisor::new();
        let session = sample_session("session-a");

        let first = supervisor
            .activate("session-a", &session, DesktopWorkerRuntimeKind::InProcess)
            .await;
        let second = supervisor
            .activate(
                "session-a",
                &session,
                DesktopWorkerRuntimeKind::ChildProcess,
            )
            .await;

        assert_eq!(first.generation, 1);
        assert_eq!(second.generation, 2);
        assert_ne!(first.worker_id, second.worker_id);

        let snapshot = session.snapshot().await;
        assert_eq!(snapshot.transport.worker_generation, 2);
        assert_eq!(
            snapshot.transport.worker_runtime.as_deref(),
            Some("child-process")
        );
    }

    #[tokio::test]
    async fn stale_leases_do_not_override_current_worker_state() {
        let supervisor = DesktopSupervisor::new();
        let session = sample_session("session-b");
        let first = supervisor
            .activate("session-b", &session, DesktopWorkerRuntimeKind::InProcess)
            .await;
        let second = supervisor
            .activate("session-b", &session, DesktopWorkerRuntimeKind::InProcess)
            .await;

        assert!(!supervisor.mark_error(&first, Some("stale".to_string())));
        assert!(supervisor.mark_error(&second, Some("current".to_string())));

        let snapshot = supervisor.snapshot("session-b").unwrap();
        assert_eq!(snapshot.last_error.as_deref(), Some("current"));
    }

    #[tokio::test]
    async fn heartbeat_and_clear_only_apply_to_current_worker() {
        let supervisor = DesktopSupervisor::new();
        let session = sample_session("session-c");
        let first = supervisor
            .activate("session-c", &session, DesktopWorkerRuntimeKind::InProcess)
            .await;
        let second = supervisor
            .activate("session-c", &session, DesktopWorkerRuntimeKind::InProcess)
            .await;

        assert!(!supervisor.heartbeat(&first, &session).await);
        assert!(supervisor.heartbeat(&second, &session).await);
        assert!(!supervisor.clear_current(&first));
        assert!(supervisor.clear_current(&second));

        let snapshot = supervisor.snapshot("session-c").unwrap();
        assert_eq!(snapshot.worker_id, None);
        assert_eq!(snapshot.runtime, None);
    }

    #[tokio::test]
    async fn hello_and_health_snapshots_update_live_transport_metrics() {
        let supervisor = DesktopSupervisor::new();
        let session = sample_session("session-d");
        let lease = supervisor
            .activate(
                "session-d",
                &session,
                DesktopWorkerRuntimeKind::ChildProcess,
            )
            .await;

        assert!(
            supervisor
                .observe_worker_hello(
                    &lease,
                    &session,
                    &DesktopWorkerHello {
                        worker_id: lease.worker_id.clone(),
                        protocol: "vnc".to_string(),
                        transport: "stdio-length-prefixed-json".to_string(),
                    },
                )
                .await
        );
        assert!(
            supervisor
                .observe_worker_health(
                    &lease,
                    &session,
                    &DesktopWorkerHealthSnapshot {
                        queue_depth: 6,
                        dropped_frames: 9,
                        restart_count: 2,
                    },
                )
                .await
        );

        let snapshot = session.snapshot().await;
        assert_eq!(snapshot.transport.queue_depth, 6);
        assert_eq!(snapshot.transport.backlog, 6);
        assert_eq!(snapshot.transport.dropped_frames, 9);
        assert_eq!(snapshot.transport.restart_count, 2);
        assert!(snapshot.transport.worker_heartbeat_at.is_some());
    }

    #[tokio::test]
    async fn stale_or_mismatched_worker_protocol_updates_are_rejected() {
        let supervisor = DesktopSupervisor::new();
        let session = sample_session("session-e");
        let first = supervisor
            .activate(
                "session-e",
                &session,
                DesktopWorkerRuntimeKind::ChildProcess,
            )
            .await;
        let _second = supervisor
            .activate(
                "session-e",
                &session,
                DesktopWorkerRuntimeKind::ChildProcess,
            )
            .await;

        assert!(
            !supervisor
                .observe_worker_hello(
                    &first,
                    &session,
                    &DesktopWorkerHello {
                        worker_id: first.worker_id.clone(),
                        protocol: "vnc".to_string(),
                        transport: "stdio-length-prefixed-json".to_string(),
                    },
                )
                .await
        );
        assert!(
            !supervisor
                .observe_worker_health(
                    &first,
                    &session,
                    &DesktopWorkerHealthSnapshot {
                        queue_depth: 4,
                        dropped_frames: 7,
                        restart_count: 1,
                    },
                )
                .await
        );

        let snapshot = session.snapshot().await;
        assert_eq!(snapshot.transport.queue_depth, 0);
        assert_eq!(snapshot.transport.dropped_frames, 0);
        assert_eq!(snapshot.transport.restart_count, 0);
    }
}
