mod backend_registry;
mod companion;
mod descriptor;
mod session_directory;
mod window_operations;

pub use self::backend_registry::DesktopBackendRegistry;
pub use self::companion::{DesktopCompanionFileSeed, DesktopCompanionStore};
pub use self::session_directory::{DesktopSessionDirectory, DesktopSessionRecord};
pub use self::window_operations::DesktopWindowOperationRegistry;
