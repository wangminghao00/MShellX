use std::sync::Arc;

use super::RuntimeSessionsApplicationService;
use crate::application::runtime_state;
use crate::core::runtime_session::{
    RuntimeSessionCapability, RuntimeSessionDescriptor, RuntimeSessionRegistration,
    RuntimeSessionType,
};
use crate::errors::Result;
use crate::protocols::adapters::{
    MoshSessionAdapter, ReconnectPolicy, RloginSessionAdapter, SerialSessionAdapter,
    SshSessionAdapter, TelnetSessionAdapter,
};

impl RuntimeSessionsApplicationService {
    pub(super) fn register_ssh(
        &self,
        connection_id: Option<&str>,
        display_name: &str,
        host: String,
        port: u16,
        session_id: String,
        reconnect_policy: ReconnectPolicy,
    ) -> Result<RuntimeSessionDescriptor> {
        let adapter = Arc::new(SshSessionAdapter::new(
            session_id.clone(),
            self.ssh.clone(),
            self.realtime.clone(),
            reconnect_policy,
        ));
        let descriptor = descriptor(
            session_id,
            RuntimeSessionType::Ssh,
            vec![
                RuntimeSessionCapability::TerminalIo,
                RuntimeSessionCapability::TerminalResize,
                RuntimeSessionCapability::RemoteExec,
                RuntimeSessionCapability::RemoteFs,
                RuntimeSessionCapability::PortForward,
            ],
            connection_id,
            display_name,
            Some(host),
            Some(port),
        );
        self.registry.register(RuntimeSessionRegistration {
            descriptor: descriptor.clone(),
            control: adapter.clone(),
            terminal: Some(adapter.clone()),
            remote_exec: Some(adapter.clone()),
            remote_fs: Some(adapter.clone()),
            port_forward: Some(adapter),
        })?;
        let _ = runtime_state::upsert_runtime_snapshot(&descriptor, "open", None);
        Ok(descriptor)
    }

    pub(super) fn register_mosh(
        &self,
        connection_id: Option<&str>,
        display_name: &str,
        host: String,
        port: u16,
        session_id: String,
        reconnect_policy: ReconnectPolicy,
    ) -> Result<RuntimeSessionDescriptor> {
        let adapter = Arc::new(MoshSessionAdapter::new(
            session_id.clone(),
            self.mosh.clone(),
            self.ssh.clone(),
            self.realtime.clone(),
            reconnect_policy,
        ));
        let descriptor = descriptor(
            session_id,
            RuntimeSessionType::Mosh,
            vec![
                RuntimeSessionCapability::TerminalIo,
                RuntimeSessionCapability::TerminalResize,
            ],
            connection_id,
            display_name,
            Some(host),
            Some(port),
        );
        self.registry.register(RuntimeSessionRegistration {
            descriptor: descriptor.clone(),
            control: adapter.clone(),
            terminal: Some(adapter),
            remote_exec: None,
            remote_fs: None,
            port_forward: None,
        })?;
        let _ = runtime_state::upsert_runtime_snapshot(&descriptor, "open", None);
        Ok(descriptor)
    }

    pub(super) fn register_telnet(
        &self,
        connection_id: Option<&str>,
        display_name: &str,
        host: String,
        port: u16,
        session_id: String,
        reconnect_policy: ReconnectPolicy,
    ) -> Result<RuntimeSessionDescriptor> {
        let adapter = Arc::new(TelnetSessionAdapter::new(
            session_id.clone(),
            self.telnet.clone(),
            self.realtime.clone(),
            reconnect_policy,
        ));
        let descriptor = descriptor(
            session_id,
            RuntimeSessionType::Telnet,
            vec![
                RuntimeSessionCapability::TerminalIo,
                RuntimeSessionCapability::TerminalResize,
            ],
            connection_id,
            display_name,
            Some(host),
            Some(port),
        );
        self.registry.register(RuntimeSessionRegistration {
            descriptor: descriptor.clone(),
            control: adapter.clone(),
            terminal: Some(adapter),
            remote_exec: None,
            remote_fs: None,
            port_forward: None,
        })?;
        let _ = runtime_state::upsert_runtime_snapshot(&descriptor, "open", None);
        Ok(descriptor)
    }

    pub(super) fn register_rlogin(
        &self,
        connection_id: Option<&str>,
        display_name: &str,
        host: String,
        port: u16,
        session_id: String,
        reconnect_policy: ReconnectPolicy,
    ) -> Result<RuntimeSessionDescriptor> {
        let adapter = Arc::new(RloginSessionAdapter::new(
            session_id.clone(),
            self.rlogin.clone(),
            self.realtime.clone(),
            reconnect_policy,
        ));
        let descriptor = descriptor(
            session_id,
            RuntimeSessionType::Rlogin,
            vec![
                RuntimeSessionCapability::TerminalIo,
                RuntimeSessionCapability::TerminalResize,
            ],
            connection_id,
            display_name,
            Some(host),
            Some(port),
        );
        self.registry.register(RuntimeSessionRegistration {
            descriptor: descriptor.clone(),
            control: adapter.clone(),
            terminal: Some(adapter),
            remote_exec: None,
            remote_fs: None,
            port_forward: None,
        })?;
        let _ = runtime_state::upsert_runtime_snapshot(&descriptor, "open", None);
        Ok(descriptor)
    }

    pub(super) fn register_serial(
        &self,
        connection_id: Option<&str>,
        display_name: &str,
        host: String,
        session_id: String,
        reconnect_policy: ReconnectPolicy,
    ) -> Result<RuntimeSessionDescriptor> {
        let adapter = Arc::new(SerialSessionAdapter::new(
            session_id.clone(),
            self.serial.clone(),
            self.realtime.clone(),
            reconnect_policy,
        ));
        let descriptor = descriptor(
            session_id,
            RuntimeSessionType::Serial,
            vec![RuntimeSessionCapability::TerminalIo],
            connection_id,
            display_name,
            Some(host),
            None,
        );
        self.registry.register(RuntimeSessionRegistration {
            descriptor: descriptor.clone(),
            control: adapter.clone(),
            terminal: Some(adapter),
            remote_exec: None,
            remote_fs: None,
            port_forward: None,
        })?;
        let _ = runtime_state::upsert_runtime_snapshot(&descriptor, "open", None);
        Ok(descriptor)
    }
}

fn descriptor(
    session_id: String,
    session_type: RuntimeSessionType,
    capabilities: Vec<RuntimeSessionCapability>,
    connection_id: Option<&str>,
    display_name: &str,
    host: Option<String>,
    port: Option<u16>,
) -> RuntimeSessionDescriptor {
    descriptor_owned(
        session_id,
        session_type,
        capabilities,
        connection_id.map(str::to_string),
        display_name.to_string(),
        host,
        port,
    )
}

fn descriptor_owned(
    session_id: String,
    session_type: RuntimeSessionType,
    capabilities: Vec<RuntimeSessionCapability>,
    connection_id: Option<String>,
    display_name: String,
    host: Option<String>,
    port: Option<u16>,
) -> RuntimeSessionDescriptor {
    RuntimeSessionDescriptor {
        session_id,
        session_type,
        capabilities,
        connection_id,
        host,
        port,
        display_name,
    }
}
