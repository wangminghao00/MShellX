use std::sync::Arc;

use crate::core::runtime_session::{
    PortForwardDirection, PortForwardPort, PortForwardRequest, RuntimeSessionRegistry,
};
use crate::errors::{AppError, Result};
use crate::services::ssh::PortForwardInfo;

#[derive(Clone)]
pub struct PortForwardsApplicationService {
    registry: RuntimeSessionRegistry,
}

impl PortForwardsApplicationService {
    #[must_use]
    pub fn new(registry: RuntimeSessionRegistry) -> Self {
        Self { registry }
    }

    pub async fn start_local(
        &self,
        session_id: &str,
        request: PortForwardRequest,
    ) -> Result<PortForwardInfo> {
        self.registry
            .port_forward(session_id)?
            .start_local(request)
            .await
    }

    pub async fn start_remote(
        &self,
        session_id: &str,
        request: PortForwardRequest,
    ) -> Result<PortForwardInfo> {
        self.registry
            .port_forward(session_id)?
            .start_remote(request)
            .await
    }

    pub async fn replace(
        &self,
        session_id: &str,
        forward_id: &str,
        direction: PortForwardDirection,
        request: PortForwardRequest,
    ) -> Result<PortForwardInfo> {
        replace_on_port_forward(
            self.registry.port_forward(session_id)?,
            forward_id,
            direction,
            request,
        )
        .await
    }

    pub async fn stop(&self, session_id: &str, forward_id: &str) -> Result<()> {
        self.registry
            .port_forward(session_id)?
            .stop(forward_id)
            .await
    }

    pub async fn list(&self, session_id: &str) -> Result<Vec<PortForwardInfo>> {
        self.registry.port_forward(session_id)?.list().await
    }
}

async fn replace_on_port_forward(
    port_forward: Arc<dyn PortForwardPort>,
    forward_id: &str,
    direction: PortForwardDirection,
    request: PortForwardRequest,
) -> Result<PortForwardInfo> {
    let current = port_forward
        .list()
        .await?
        .into_iter()
        .find(|item| item.id == forward_id)
        .ok_or_else(|| AppError::Other(format!("Port forward not found: {forward_id}")))?;
    let original_direction = parse_direction(&current.direction)?;
    let original_request = PortForwardRequest {
        local_host: current.local_host.clone(),
        local_port: current.local_port,
        remote_host: current.remote_host.clone(),
        remote_port: current.remote_port,
    };

    port_forward.stop(forward_id).await?;

    match start_with_direction(port_forward.clone(), direction, request).await {
        Ok(next) => Ok(next),
        Err(replace_error) => match start_with_direction(
            port_forward,
            original_direction,
            original_request,
        )
        .await
        {
            Ok(_) => Err(AppError::Other(format!(
                "Replace port forward failed: {replace_error}"
            ))),
            Err(rollback_error) => Err(AppError::Other(format!(
                "Replace port forward failed: {replace_error}; rollback also failed: {rollback_error}"
            ))),
        },
    }
}

async fn start_with_direction(
    port_forward: Arc<dyn PortForwardPort>,
    direction: PortForwardDirection,
    request: PortForwardRequest,
) -> Result<PortForwardInfo> {
    match direction {
        PortForwardDirection::Local => port_forward.start_local(request).await,
        PortForwardDirection::Remote => port_forward.start_remote(request).await,
    }
}

fn parse_direction(value: &str) -> Result<PortForwardDirection> {
    match value {
        "local" => Ok(PortForwardDirection::Local),
        "remote" => Ok(PortForwardDirection::Remote),
        other => Err(AppError::Other(format!(
            "Unsupported port forward direction: {other}"
        ))),
    }
}

#[cfg(test)]
mod tests {
    use std::collections::VecDeque;
    use std::sync::Arc;

    use async_trait::async_trait;
    use tokio::sync::Mutex;

    use super::replace_on_port_forward;
    use crate::core::runtime_session::{
        PortForwardDirection, PortForwardPort, PortForwardRequest,
    };
    use crate::errors::{AppError, Result};
    use crate::services::ssh::PortForwardInfo;

    struct FakePortForwardPort {
        list_result: Mutex<Vec<PortForwardInfo>>,
        local_results: Mutex<VecDeque<Result<PortForwardInfo>>>,
        remote_results: Mutex<VecDeque<Result<PortForwardInfo>>>,
        stop_results: Mutex<VecDeque<Result<()>>>,
        calls: Mutex<Vec<String>>,
    }

    impl FakePortForwardPort {
        fn new(
            list_result: Vec<PortForwardInfo>,
            local_results: VecDeque<Result<PortForwardInfo>>,
            remote_results: VecDeque<Result<PortForwardInfo>>,
            stop_results: VecDeque<Result<()>>,
        ) -> Self {
            Self {
                list_result: Mutex::new(list_result),
                local_results: Mutex::new(local_results),
                remote_results: Mutex::new(remote_results),
                stop_results: Mutex::new(stop_results),
                calls: Mutex::new(Vec::new()),
            }
        }
    }

    #[async_trait]
    impl PortForwardPort for FakePortForwardPort {
        async fn start_local(&self, request: PortForwardRequest) -> Result<PortForwardInfo> {
            self.calls
                .lock()
                .await
                .push(format!("start_local:{}:{}", request.local_host, request.local_port));
            self.local_results
                .lock()
                .await
                .pop_front()
                .unwrap_or_else(|| Err(AppError::Other("missing local result".to_string())))
        }

        async fn start_remote(&self, request: PortForwardRequest) -> Result<PortForwardInfo> {
            self.calls
                .lock()
                .await
                .push(format!("start_remote:{}:{}", request.remote_host, request.remote_port));
            self.remote_results
                .lock()
                .await
                .pop_front()
                .unwrap_or_else(|| Err(AppError::Other("missing remote result".to_string())))
        }

        async fn stop(&self, forward_id: &str) -> Result<()> {
            self.calls
                .lock()
                .await
                .push(format!("stop:{forward_id}"));
            self.stop_results
                .lock()
                .await
                .pop_front()
                .unwrap_or_else(|| Err(AppError::Other("missing stop result".to_string())))
        }

        async fn list(&self) -> Result<Vec<PortForwardInfo>> {
            self.calls.lock().await.push("list".to_string());
            Ok(self.list_result.lock().await.clone())
        }
    }

    fn sample_forward(direction: &str) -> PortForwardInfo {
        PortForwardInfo {
            id: "forward-1".to_string(),
            session_id: "session-1".to_string(),
            direction: direction.to_string(),
            local_host: "127.0.0.1".to_string(),
            local_port: 3307,
            remote_host: "db.internal".to_string(),
            remote_port: 3306,
        }
    }

    #[tokio::test]
    async fn replace_uses_requested_direction_branch() {
        let fake = Arc::new(FakePortForwardPort::new(
            vec![sample_forward("local")],
            VecDeque::new(),
            VecDeque::from(vec![Ok(PortForwardInfo {
                id: "forward-2".to_string(),
                session_id: "session-1".to_string(),
                direction: "remote".to_string(),
                local_host: "127.0.0.1".to_string(),
                local_port: 8080,
                remote_host: "0.0.0.0".to_string(),
                remote_port: 8081,
            })]),
            VecDeque::from(vec![Ok(())]),
        ));

        let result = replace_on_port_forward(
            fake.clone(),
            "forward-1",
            PortForwardDirection::Remote,
            PortForwardRequest {
                local_host: "127.0.0.1".to_string(),
                local_port: 8080,
                remote_host: "0.0.0.0".to_string(),
                remote_port: 8081,
            },
        )
        .await
        .expect("replace should succeed");

        assert_eq!(result.id, "forward-2");
        assert_eq!(
            fake.calls.lock().await.clone(),
            vec![
                "list".to_string(),
                "stop:forward-1".to_string(),
                "start_remote:0.0.0.0:8081".to_string(),
            ],
        );
    }

    #[tokio::test]
    async fn replace_rolls_back_with_original_direction_when_replacement_fails() {
        let fake = Arc::new(FakePortForwardPort::new(
            vec![sample_forward("local")],
            VecDeque::from(vec![Ok(sample_forward("local"))]),
            VecDeque::from(vec![Err(AppError::Other(
                "replace remote failed".to_string(),
            ))]),
            VecDeque::from(vec![Ok(())]),
        ));

        let error = replace_on_port_forward(
            fake.clone(),
            "forward-1",
            PortForwardDirection::Remote,
            PortForwardRequest {
                local_host: "127.0.0.1".to_string(),
                local_port: 9000,
                remote_host: "0.0.0.0".to_string(),
                remote_port: 9001,
            },
        )
        .await
        .expect_err("replace should fail and roll back");

        assert!(error.to_string().contains("Replace port forward failed"));
        assert_eq!(
            fake.calls.lock().await.clone(),
            vec![
                "list".to_string(),
                "stop:forward-1".to_string(),
                "start_remote:0.0.0.0:9001".to_string(),
                "start_local:127.0.0.1:3307".to_string(),
            ],
        );
    }

    #[tokio::test]
    async fn replace_reports_when_rollback_also_fails() {
        let fake = Arc::new(FakePortForwardPort::new(
            vec![sample_forward("local")],
            VecDeque::from(vec![Err(AppError::Other(
                "rollback local failed".to_string(),
            ))]),
            VecDeque::from(vec![Err(AppError::Other(
                "replace remote failed".to_string(),
            ))]),
            VecDeque::from(vec![Ok(())]),
        ));

        let error = replace_on_port_forward(
            fake,
            "forward-1",
            PortForwardDirection::Remote,
            PortForwardRequest {
                local_host: "127.0.0.1".to_string(),
                local_port: 9100,
                remote_host: "0.0.0.0".to_string(),
                remote_port: 9101,
            },
        )
        .await
        .expect_err("replace should report rollback failure");

        assert!(error.to_string().contains("rollback also failed"));
    }
}
