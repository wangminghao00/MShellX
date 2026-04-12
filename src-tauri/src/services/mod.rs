//! Service layer - long-running processes, async I/O, state management.

pub mod connections;
pub mod mosh;
pub mod proxy;
pub mod rdp;
pub mod rlogin;
pub mod scheduler;
pub mod scripts;
pub mod serial;
pub mod ssh;
pub mod telnet;
pub mod terminal_encoding;
pub mod vnc;

pub use connections::ConnectionService;
pub use mosh::{MoshClient, MoshConnectionOptions};
pub use rdp::RdpClient;
pub use rlogin::{RloginClient, RloginConnectionOptions};
pub use scheduler::SchedulerService;
pub use serial::{SerialClient, SerialConnectionOptions};
pub use ssh::SshClient;
pub use telnet::{TelnetClient, TelnetConnectionOptions};
pub use vnc::{VncClient, VncTrustStore};
