mod common;
mod proxy;
mod rdp;
#[cfg(test)]
mod tests;
mod vnc;

pub use self::common::{DesktopDisplaySize, DEFAULT_DESKTOP_HEIGHT, DEFAULT_DESKTOP_WIDTH};
pub use self::proxy::{
    parse_proxy_auto_config, proxy_options_from_connection, proxy_options_from_fields,
    DesktopProxyOptions, DesktopProxyType,
};
pub use self::rdp::RdpConnectOptions;
pub use self::vnc::{
    VncAuthMode, VncColorLevel, VncConnectOptions, VncCursorMode, VncEncryptionPolicy,
    VncLaunchWindowMode, VncPreferredEncoding, VncScalingMode, VncTlsMode,
};
