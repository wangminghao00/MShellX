import type {
  ConnectionConfigDraft,
  ConnectionNode,
  ConnectionProtocol,
  ConnectionTreeExportPayload,
  WorkspaceConnectionTreeNode,
} from "@models/connections/connection-types";
import type { ProtocolCapabilityRegistry } from "@models/connections/connection-capabilities";
import type {
  ConnectionProfile,
  ProfileSecretPayload,
  ProtocolExtension,
} from "@models/connections/connection-profile";
import { createDefaultVncConfig, normalizeVncConfig } from "@models/connections/vnc-params";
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

export interface SerialPortItem {
  path: string;
  displayName: string;
  portType: "usb" | "bluetooth" | "pci" | "unknown";
}

export function listConnections() {
  return tauriInvoke<ConnectionNode[]>("connections_list");
}

export function getConnectionCapabilityRegistry() {
  return tauriInvoke<ProtocolCapabilityRegistry>("capabilities_get_registry");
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

export function listSerialPorts() {
  return tauriInvoke<SerialPortItem[]>("connections_list_serial_ports");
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
  const extension: ProtocolExtension | null = (() => {
    switch (draft.protocol) {
      case "ssh":
        return null;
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
        return null;
      case "vnc":
        return null;
      case "telnet":
        return { protocol: "telnet", legacyLoginMode: draft.legacyLoginMode };
      case "rlogin":
        return { protocol: "rlogin", legacyLoginMode: draft.legacyLoginMode };
      default:
        return null;
    }
  })();

  const vnc =
    draft.protocol === "vnc"
      ? normalizeVncConfig(draft.vnc)
      : createDefaultVncConfig();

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
        username: draft.protocol === "vnc" ? "" : draft.username,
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
        maxAttempts: draft.retryMaxAttempts,
        backoffBaseMs: draft.retryBackoffBaseMs,
        backoffMaxMs: draft.retryBackoffMaxMs,
      },
      jitterRatio: draft.retryJitterRatio,
      routeProbeTimeoutMs: draft.routeProbeTimeoutMs,
      routeHealthWindowMs: draft.routeHealthWindowMs,
      transportPriority: "tcp",
      quicEnabled: false,
      natMode: "off",
      stunServers: "",
      turnServers: "",
      relayEndpoint: "",
    },
    security: {
      strictRemoteIdentity: draft.sshStrictHostKey,
      tlsMode: "auto",
      tlsServerName: "",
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
    tunnel: {
      enabled: draft.tunnelEnabled,
      host: draft.tunnelHost,
      port: draft.tunnelPort,
    },
    extension,
    rdp:
      draft.protocol === "rdp"
        ? {
            endpoint: {
              domain: draft.rdp.domain,
              adminMode: draft.rdp.adminMode,
              backupTargets: draft.rdp.backupTargets,
            },
            security: {
              securityMode: draft.rdp.securityMode,
              legacyRdpSecurityEnabled: draft.rdp.legacyRdpSecurityEnabled,
              tlsValidation: draft.rdp.tlsValidation,
            },
            display: {
              resolution: draft.rdp.resolution,
              fullscreen: draft.rdp.fullscreen,
              dynamicResize: draft.rdp.dynamicResize,
              colorDepth: draft.rdp.colorDepth,
            },
            graphics: {
              smartAcceleration: draft.rdp.smartAcceleration,
              targetFps: draft.rdp.targetFps,
            },
            channels: {
              clipboard: draft.rdp.mapClipboard,
              driveRedirect: draft.rdp.localDrives,
              printerRedirect: draft.rdp.printerRedirect,
              audioOut:
                draft.rdp.audioMode === "local"
                  ? "remotePlayback"
                  : draft.rdp.audioMode === "mute"
                    ? "mute"
                    : "localPlayback",
            },
            highAvailability: {
              autoReconnect: draft.rdp.autoReconnect,
              connectTimeoutMs: draft.rdp.connectTimeoutMs,
              healthCheckMs: draft.rdp.healthCheckMs,
            },
          }
        : null,
    vnc,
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
    password:
      draft.protocol === "vnc"
        ? toField(String(draft.vnc.params.Password ?? ""))
        : toField(draft.password),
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

export function importConnections(payload: ConnectionTreeExportPayload) {
  return tauriInvoke<ConnectionNode[]>("connections_import", {
    request: payload,
  });
}
