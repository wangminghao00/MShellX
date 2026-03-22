//! Service layer - long-running processes, async I/O, state management.

pub mod connections;
pub mod mosh;
pub mod proxy;
pub mod rdp;
pub mod rlogin;
pub mod scheduler;
pub mod settings;
pub mod scripts;
pub mod serial;
pub mod ssh;
pub mod telnet;
pub mod vnc;

pub use connections::ConnectionService;
pub use mosh::{MoshClient, MoshConnectionOptions};
pub use rdp::RdpClient;
pub use rlogin::RloginClient;
pub use scheduler::SchedulerService;
pub use settings::SettingsService;
pub use scripts::ScriptService;
pub use serial::SerialClient;
pub use ssh::SshClient;
pub use telnet::TelnetClient;
pub use vnc::{VncClient, VncCustomCaCertificateRecord, VncTrustApprovalRecord, VncTrustStore};



