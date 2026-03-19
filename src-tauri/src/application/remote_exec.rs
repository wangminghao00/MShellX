use crate::core::runtime_session::RemoteExecResult;
use crate::core::runtime_session::RuntimeSessionRegistry;
use crate::errors::Result;

#[derive(Clone)]
pub struct RemoteExecApplicationService {
    registry: RuntimeSessionRegistry,
}

impl RemoteExecApplicationService {
    #[must_use]
    pub fn new(registry: RuntimeSessionRegistry) -> Self {
        Self { registry }
    }

    pub async fn run(&self, session_id: &str, command: &str) -> Result<RemoteExecResult> {
        self.registry
            .remote_exec(session_id)?
            .exec_with_status(command)
            .await
    }
}
