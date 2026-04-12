import type { VncConfig } from "./vnc-params";
import type { ConnectionProfile } from "./connection-profile";

export type ConnectionProtocol =
  | "ssh"
  | "mosh"
  | "telnet"
  | "rlogin"
  | "serial"
  | "rdp"
  | "vnc";

export type SshAuthMode = "password" | "privateKey" | "keyboardInteractive";
export type LegacyLoginMode = "interactive" | "autoPrompt";
export type VncScalingMode = "fit" | "fill" | "actual" | "custom";
export type VncLaunchWindowMode = "normal" | "maximized";
export type VncCursorMode = "remote" | "local" | "dot";

export type ConnectionNodeKind = "folder" | "config";

export interface ConnectionNodeBase {
  id: string;
  kind: ConnectionNodeKind;
  parentId: string | null;
  name: string;
  createdAt: number;
  updatedAt: number;
}

export interface ConnectionFolderNode extends ConnectionNodeBase {
  kind: "folder";
}

export interface ConnectionConfigNode extends ConnectionNodeBase {
  kind: "config";
  protocol: ConnectionProtocol;
  host: string;
  port: number;
  remark: string;
  sshAuthMode: SshAuthMode;
  username: string;
  password: string;
  privateKey: string;
  privateKeyPassphrase: string;
  terminalEncoding: string;
  terminalType: string;
  startupCommand: string;
  proxyType: "none" | "http" | "socks5";
  proxyHost: string;
  proxyPort: number;
  proxyUsername: string;
  proxyPassword: string;
  retryMaxAttempts: number;
  retryBackoffBaseMs: number;
  retryBackoffMaxMs: number;
  retryJitterRatio: number;
  routeProbeTimeoutMs: number;
  routeHealthWindowMs: number;
  tunnelEnabled: boolean;
  tunnelHost: string;
  tunnelPort: number;
  rdpResolution: string;
  rdpFullscreen: boolean;
  rdpMapClipboard: boolean;
  rdpLocalDrives: boolean;
  rdpSmartAcceleration: boolean;
  sshAgentForward: boolean;
  sshCompression: boolean;
  sshStrictHostKey: boolean;
  sshX11Forward: boolean;
  sshKeepaliveSeconds: number;
  moshSshPort: number;
  moshPredictMode: "adaptive" | "always" | "never";
  moshServerCommand: string;
  moshUdpPortRange: string;
  legacyLoginMode: LegacyLoginMode;
  serialDataBits: 5 | 6 | 7 | 8;
  serialStopBits: "1" | "1.5" | "2";
  serialParity: "none" | "odd" | "even" | "mark" | "space";
  serialFlowControl: "none" | "xon-xoff" | "rts-cts" | "dsr-dtr";
  serialLocalEcho: boolean;
  serialRtsOnConnect: boolean;
  serialDtrOnConnect: boolean;
  rdpDomain: string;
  rdpColorDepth: "16" | "24" | "32";
  rdpAudioMode: "redirect" | "local" | "mute";
  rdpAdminMode: boolean;
  vnc: VncConfig;
}

export type ConnectionNode = ConnectionFolderNode | ConnectionConfigNode;

export interface ConnectionConfigDraft {
  name: string;
  protocol: ConnectionProtocol;
  host: string;
  port: number;
  remark: string;
  sshAuthMode: SshAuthMode;
  username: string;
  password: string;
  privateKey: string;
  privateKeyPassphrase: string;
  terminalEncoding: string;
  terminalType: string;
  startupCommand: string;
  proxyType: "none" | "http" | "socks5";
  proxyHost: string;
  proxyPort: number;
  proxyUsername: string;
  proxyPassword: string;
  retryMaxAttempts: number;
  retryBackoffBaseMs: number;
  retryBackoffMaxMs: number;
  retryJitterRatio: number;
  routeProbeTimeoutMs: number;
  routeHealthWindowMs: number;
  tunnelEnabled: boolean;
  tunnelHost: string;
  tunnelPort: number;
  sshAgentForward: boolean;
  sshCompression: boolean;
  sshStrictHostKey: boolean;
  sshX11Forward: boolean;
  sshKeepaliveSeconds: number;
  moshSshPort: number;
  moshPredictMode: "adaptive" | "always" | "never";
  moshServerCommand: string;
  moshUdpPortRange: string;
  legacyLoginMode: LegacyLoginMode;
  serialDataBits: 5 | 6 | 7 | 8;
  serialStopBits: "1" | "1.5" | "2";
  serialParity: "none" | "odd" | "even" | "mark" | "space";
  serialFlowControl: "none" | "xon-xoff" | "rts-cts" | "dsr-dtr";
  serialLocalEcho: boolean;
  serialRtsOnConnect: boolean;
  serialDtrOnConnect: boolean;
  rdp: {
    securityMode: "autoSecure";
    legacyRdpSecurityEnabled: boolean;
    tlsValidation: "systemOrTrustStore" | "insecureNoValidation";
    resolution: string;
    fullscreen: boolean;
    dynamicResize: boolean;
    mapClipboard: boolean;
    localDrives: boolean;
    printerRedirect: boolean;
    smartAcceleration: boolean;
    targetFps: number;
    domain: string;
    backupTargets: string;
    colorDepth: "16" | "24" | "32";
    audioMode: "redirect" | "local" | "mute";
    adminMode: boolean;
    autoReconnect: boolean;
    connectTimeoutMs: number;
    healthCheckMs: number;
  };
  vnc: VncConfig;
}

export interface ConnectionTreeExportPayload {
  version: 3;
  exportedAt: number;
  nodes: ConnectionNode[];
  profiles: ConnectionProfile[];
}

export interface WorkspaceConnectionTreeNode {
  id: string;
  name: string;
  kind: "folder" | "config";
  protocol?: ConnectionProtocol;
  host?: string;
  port?: number;
  username?: string;
  children: WorkspaceConnectionTreeNode[];
}

export interface ConnectionTreeRow {
  node: ConnectionNode;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
}

export type ConnectionContextAction =
  | "addNode"
  | "addConfig"
  | "edit"
  | "delete"
  | "copyConfig"
  | "pasteConfig";
