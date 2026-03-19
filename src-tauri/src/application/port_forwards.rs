use crate::core::runtime_session::{PortForwardRequest, RuntimeSessionRegistry};
use crate::errors::Result;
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
