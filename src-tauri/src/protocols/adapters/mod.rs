mod desktop;
mod ephemeral_exec;
mod ssh;
mod terminal;

pub use desktop::{RdpSessionAdapter, VncSessionAdapter};
pub use ephemeral_exec::SshEphemeralExecPort;
pub use ssh::SshSessionAdapter;
pub use terminal::{
    MoshSessionAdapter, RloginSessionAdapter, SerialSessionAdapter, TelnetSessionAdapter,
};
