//! Logging service module.

mod init;
mod logger;

pub use init::init_process_logger;
pub use logger::{LogEntry, LoggerService};
