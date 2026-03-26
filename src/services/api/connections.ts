import type {
  ConnectionConfigDraft,
  ConnectionNode,
  ConnectionProtocol,
  ConnectionTreeExportPayload,
  WorkspaceConnectionTreeNode,
} from "@models/connections/connection-types";
import type {
  ConnectionProfile,
  ProfileSecretPayload,
  ProtocolExtension,
} from "@models/connections/connection-profile";
import { ensureApiValue, tauriInvoke } from "@services/client/tauri-client";

export interface RecentConnectionItem {
  id: string;
  name: string;
  protocol: ConnectionProtocol;
  host: string;
  port: number;
  username: string;
  updatedAt: number;
}

export function listConnections() {
  return tauriInvoke<ConnectionNode[]>("connections_list");
}

export function getConnection(id: string) {
  return tauriInvoke<ConnectionNode>("connections_get", { id });
}

export function listConnectionProfiles() {
  return tauriInvoke<ConnectionProfile[]>("connections_list_profiles");
}

export function getConnectionProfile(id: string) {
  return tauriInvoke<ConnectionProfile>("connections_get_profile", { id });
}

export function getConnectionTree() {
  return tauriInvoke<WorkspaceConnectionTreeNode[]>("connections_tree");
}

export function listRecentConnections() {
  return tauriInvoke<RecentConnectionItem[]>("connections_list_recent");
}

export function recordConnectionHistory(connectionId: string) {
  return tauriInvoke<RecentConnectionItem>("connections_record_history", { connectionId });
}

export function deleteConnectionHistory(connectionId: string) {
  return tauriInvoke("connections_delete_history", { connectionId });
}

export function clearConnectionHistory() {
  return tauriInvoke("connections_clear_history");
}

export function exportConnections() {
  return tauriInvoke<ConnectionTreeExportPayload>("connections_export");
}

export function createConnectionFolder(input: { parentId: string | null; name: string }) {
  return tauriInvoke<ConnectionNode>("connections_create_folder", { request: input });
}

export function updateConnectionFolder(id: string, input: { name: string }) {
  return tauriInvoke<ConnectionNode>("connections_update_folder", { id, request: input });
}

function draftToProfile(draft: ConnectionConfigDraft, nodeId = ""): ConnectionProfile {
  const extension: ProtocolExtension = (() => {
    switch (draft.protocol) {
      case "ssh":
        return {
          protocol: "ssh",
          agentForward: draft.sshAgentForward,
          compression: draft.sshCompression,
          x11Forward: draft.sshX11Forward,
        };
      case "mosh":
        return {
          protocol: "mosh",
          sshPort: draft.moshSshPort,
          predictMode: draft.moshPredictMode,
          serverCommand: draft.moshServerCommand,
          udpPortRange: draft.moshUdpPortRange,
        };
      case "serial":
        return {
          protocol: "serial",
          dataBits: draft.serialDataBits,
          stopBits: draft.serialStopBits,
          parity: draft.serialParity,
          flowControl: draft.serialFlowControl,
          localEcho: draft.serialLocalEcho,
          rtsOnConnect: draft.serialRtsOnConnect,
          dtrOnConnect: draft.serialDtrOnConnect,
        };
      case "rdp":
        return {
          protocol: "rdp",
          resolution: draft.rdpResolution,
          fullscreen: draft.rdpFullscreen,
          mapClipboard: draft.rdpMapClipboard,
          localDrives: draft.rdpLocalDrives,
          smartAcceleration: draft.rdpSmartAcceleration,
          domain: draft.rdpDomain,
          colorDepth: draft.rdpColorDepth,
          audioMode: draft.rdpAudioMode,
          adminMode: draft.rdpAdminMode,
        };
      case "vnc":
        return {
          protocol: "vnc",
          labels: draft.vncLabels,
          authMode: draft.vncAuthMode,
          securityPolicy: draft.vncSecurityPolicy,
          launchWindowMode: draft.vncLaunchWindowMode,
          scalingMode: draft.vncScalingMode,
          scalePercent: draft.vncScalePercent,
          preserveAspectRatio: draft.vncPreserveAspectRatio,
          keyPassthrough: draft.vncKeyPassthrough,
          cursorMode: draft.vncCursorMode,
          sessionPreset: draft.vncSessionPreset,
          targetFps: draft.vncTargetFps,
          bandwidthMode: draft.vncBandwidthMode,
          bandwidthLimitKib: draft.vncBandwidthLimitKib,
          preferredEncoding: draft.vncPreferredEncoding,
          colorLevel: draft.vncColorLevel,
          compressionLevel: draft.vncCompressionLevel,
          qualityLevel: draft.vncQualityLevel,
          viewOnly: draft.vncViewOnly,
          sharedSession: draft.vncSharedSession,
          mapClipboard: draft.vncMapClipboard,
          tlsServerName: draft.vncTlsServerName,
        };
      case "telnet":
        return { protocol: "telnet" };
      case "rlogin":
        return { protocol: "rlogin" };
      default:
        return { protocol: "telnet" };
    }
  })();

  const now = Date.now();
  return {
    profileId: "",
    nodeId,
    name: draft.name,
    parentId: null,
    protocol: draft.protocol,
    common: {
      endpoint: {
        host: draft.host,
        port: draft.port,
        username: draft.username,
      },
      remark: draft.remark,
    },
    transport: {
      proxyType: draft.proxyType,
      proxyHost: draft.proxyHost,
      proxyPort: draft.proxyPort,
      proxyUsername: draft.proxyUsername,
      keepaliveSeconds: draft.sshKeepaliveSeconds,
      retry: {
        maxAttempts: 3,
        backoffBaseMs: 500,
        backoffMaxMs: 5000,
      },
      transportPriority: "tcp,quic,relay",
      quicEnabled: false,
      natMode: "off",
      stunServers: "",
      turnServers: "",
      relayEndpoint: "",
    },
    security: {
      strictRemoteIdentity: draft.sshStrictHostKey,
      tlsMode:
        draft.protocol === "vnc"
          ? draft.vncSecurityPolicy === "requireX509"
            ? "require"
            : draft.vncSecurityPolicy === "preferUnencrypted"
              ? "off"
              : "auto"
          : "auto",
      tlsServerName: draft.vncTlsServerName,
    },
    terminal: {
      terminalEncoding: draft.terminalEncoding,
      terminalType: draft.terminalType,
      startupCommand: draft.startupCommand,
    },
    auth: {
      authMode: draft.sshAuthMode,
      passwordSecretRef: null,
      privateKeySecretRef: null,
      privateKeyPassphraseSecretRef: null,
    },
    secretRefs: {
      proxyPasswordSecretRef: null,
      relayTokenSecretRef: null,
    },
    extension,
    createdAt: now,
    updatedAt: now,
  };
}

function draftToSecretPayload(
  draft: ConnectionConfigDraft,
  preserveExisting: boolean,
): ProfileSecretPayload {
  const toField = (value: string) => {
    if (!preserveExisting) {
      return value;
    }
    return value.trim().length === 0 ? undefined : value;
  };

  return {
    password: toField(draft.password),
    privateKey: toField(draft.privateKey),
    privateKeyPassphrase: toField(draft.privateKeyPassphrase),
    proxyPassword: toField(draft.proxyPassword),
    relayToken: undefined,
  };
}

export async function createConnectionConfig(parentId: string | null, draft: ConnectionConfigDraft) {
  const profile = draftToProfile(draft);
  const created = ensureApiValue(await tauriInvoke<ConnectionProfile>("connections_create_profile", {
    request: {
      parentId,
      profile,
      secretPayload: draftToSecretPayload(draft, false),
    },
  }));
  return getConnection(created.nodeId);
}

export async function updateConnectionConfig(id: string, draft: ConnectionConfigDraft) {
  const existing = ensureApiValue(await getConnectionProfile(id));
  const profile = draftToProfile(draft, id);
  profile.profileId = existing.profileId;
  profile.parentId = existing.parentId ?? null;
  profile.auth.passwordSecretRef = existing.auth.passwordSecretRef ?? null;
  profile.auth.privateKeySecretRef = existing.auth.privateKeySecretRef ?? null;
  profile.auth.privateKeyPassphraseSecretRef =
    existing.auth.privateKeyPassphraseSecretRef ?? null;
  profile.secretRefs.proxyPasswordSecretRef =
    existing.secretRefs.proxyPasswordSecretRef ?? null;
  profile.secretRefs.relayTokenSecretRef = existing.secretRefs.relayTokenSecretRef ?? null;
  profile.createdAt = existing.createdAt;

  const updated = ensureApiValue(await tauriInvoke<ConnectionProfile>("connections_update_profile", {
    id,
    request: {
      profile,
      secretPayload: draftToSecretPayload(draft, true),
    },
  }));
  return getConnection(updated.nodeId);
}

export function deleteConnection(id: string) {
  return tauriInvoke("connections_delete", { id });
}

export function importConnections(nodes: ConnectionNode[]) {
  return tauriInvoke<ConnectionNode[]>("connections_import", {
    request: { nodes },
  });
}
