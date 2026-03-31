mod frame;
mod models;
mod options;
mod ring;
mod session;
mod slots;
mod supervisor;

pub use self::frame::{
    DesktopFramePatchRecordV2, DesktopFramePatchRef, DesktopFrameRecordKindV2,
    DesktopFrameRecordRef, DesktopFrameRecordV2, DESKTOP_FRAME_RECORD_VERSION,
};
pub use self::models::{
    DesktopCapabilities, DesktopChannelState, DesktopConnectionRequest, DesktopConnectionState,
    DesktopCompanionChatMessage, DesktopCompanionSharedFile, DesktopCompanionState,
    DesktopCompanionToolState,
    DesktopCursorMetadata, DesktopEndpointTarget, DesktopEventPayload, DesktopFailureKind,
    DesktopFramePatch, DesktopPerformanceProfile, DesktopProtocol, DesktopRecoveryAction,
    DesktopRemoteResizeMode,
    DesktopRendererInfo, DesktopRouteState, DesktopSecurityMetadata, DesktopSessionMetadata,
    DesktopSessionMetadataDelta,
    DesktopSessionMetrics, DesktopSessionSnapshot, DesktopTransportStats,
    DesktopViewerPressureState,
    DesktopViewerControlEventV2, DesktopViewerControlKind, DesktopWorkerState,
};
pub use self::options::{
    DesktopDisplaySize, DesktopProxyOptions, DesktopProxyType, RdpConnectOptions, VncAuthMode,
    VncColorLevel, VncConnectOptions, VncCursorMode, VncEncryptionPolicy, VncLaunchWindowMode,
    VncPreferredEncoding, VncScalingMode, VncTlsMode, DEFAULT_DESKTOP_HEIGHT,
    DEFAULT_DESKTOP_WIDTH,
};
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
pub use crate::types::DesktopBandwidthMode;
