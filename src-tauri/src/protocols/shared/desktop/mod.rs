mod frame;
mod models;
mod options;
mod route_engine;
mod retry_policy;
mod runtime_error;
mod ring;
mod session;
mod slots;
mod supervisor;
mod transport_support;

pub use self::frame::{
    DesktopFramePatchRecordV2, DesktopFramePatchRef, DesktopFrameRecordKindV2,
    DesktopFrameRecordRef, DesktopFrameRecordV2, DESKTOP_FRAME_RECORD_VERSION,
};
pub use self::models::{
    DesktopCapabilities, DesktopChannelState, DesktopCompanionChatMessage,
    DesktopCompanionSharedFile, DesktopCompanionState, DesktopCompanionToolState,
    DesktopConnectionRequest, DesktopConnectionState, DesktopCursorMetadata, DesktopEndpointTarget,
    DesktopEventPayload, DesktopFailureKind, DesktopFramePatch, DesktopPerformanceProfile,
    DesktopProtocol, DesktopRecoveryAction, DesktopRemoteResizeMode, DesktopRendererInfo,
    DesktopRouteState, DesktopSecurityMetadata, DesktopSessionMetadata,
    DesktopSessionMetadataDelta, DesktopSessionMetrics, DesktopSessionSnapshot,
    DesktopTransportStats, DesktopViewerControlEventV2, DesktopViewerControlKind,
    DesktopViewerPressureState, DesktopWorkerState,
};
pub use self::options::{
    parse_proxy_auto_config, proxy_options_from_connection, proxy_options_from_fields,
    DesktopDisplaySize, DesktopProxyOptions, DesktopProxyType, RdpConnectOptions, VncAuthMode,
    VncColorLevel, VncConnectOptions, VncCursorMode, VncEncryptionPolicy, VncLaunchWindowMode,
    VncPreferredEncoding, VncScalingMode, VncTlsMode, DEFAULT_DESKTOP_HEIGHT,
    DEFAULT_DESKTOP_WIDTH,
};
pub use self::route_engine::{
    build_transport_connect_notice, decide_transport_route, decide_transport_route_for_target,
    TransportRouteDecision,
};
pub use self::retry_policy::build_retry_backoff;
pub use self::runtime_error::{runtime_error_args, RuntimeErrorV3};
pub use self::ring::{
    DesktopFrameData, DesktopFrameRing, DesktopFrameRingEntry, DesktopFrameRingEntryDescriptor,
    DesktopFrameRingStats,
};
pub use self::session::{
    DesktopSession, DesktopSessionHandle, DesktopSessionRegistry, DesktopViewerPressureTransition,
};
pub use self::slots::{
    DesktopFrameSlotDescriptor, DesktopFrameSlotError, DesktopFrameSlotLease, DesktopFrameSlotPool,
};
pub use self::supervisor::{
    DesktopSupervisor, DesktopSupervisorLease, DesktopSupervisorSnapshot, DesktopWorkerRuntimeKind,
};
pub use self::transport_support::validate_desktop_transport_support;
pub use crate::types::DesktopBandwidthMode;
