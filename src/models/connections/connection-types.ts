export type ConnectionProtocol =
  | "ssh"
  | "mosh"
  | "telnet"
  | "rlogin"
  | "serial"
  | "rdp"
  | "vnc";

export type SshAuthMode = "password" | "privateKey" | "keyboardInteractive";
export type VncScalingMode = "fit" | "fill" | "actual" | "custom";
export type VncAuthMode =
  | "auto"
  | "none"
  | "vncPassword"
  | "userPass"
  | "realvncRa2"
  | "realvncRa2ne"
  | "ultraMsLogonII"
  | "appleArd";
export type VncSecurityPolicy =
  | "serverChoice"
  | "preferEncrypted"
  | "requireEncrypted"
  | "requireX509"
  | "preferUnencrypted";
export type VncLaunchWindowMode = "normal" | "maximized";
export type VncSessionPreset = "lan1080p60" | "qhd60" | "wanBalanced" | "custom";
export type VncBandwidthMode = "auto" | "manual" | "unlimited";
export type VncPreferredEncoding = "auto" | "tight" | "zrle" | "hextile" | "raw";
export type VncColorLevel = "full" | "high" | "medium" | "low";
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
  vncLabels: string[];
  vncAuthMode: VncAuthMode;
  vncSecurityPolicy: VncSecurityPolicy;
  vncLaunchWindowMode: VncLaunchWindowMode;
  vncScalingMode: VncScalingMode;
  vncScalePercent: number;
  vncPreserveAspectRatio: boolean;
  vncKeyPassthrough: boolean;
  vncCursorMode: VncCursorMode;
  vncSessionPreset: VncSessionPreset;
  vncTargetFps: number;
  vncBandwidthMode: VncBandwidthMode;
  vncBandwidthLimitKib: number;
  vncPreferredEncoding: VncPreferredEncoding;
  vncColorLevel: VncColorLevel;
  vncCompressionLevel: number;
  vncQualityLevel: number;
  vncViewOnly: boolean;
  vncSharedSession: boolean;
  vncMapClipboard: boolean;
  vncTlsServerName: string;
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
  vncLabels: string[];
  vncAuthMode: VncAuthMode;
  vncSecurityPolicy: VncSecurityPolicy;
  vncLaunchWindowMode: VncLaunchWindowMode;
  vncScalingMode: VncScalingMode;
  vncScalePercent: number;
  vncPreserveAspectRatio: boolean;
  vncKeyPassthrough: boolean;
  vncCursorMode: VncCursorMode;
  vncSessionPreset: VncSessionPreset;
  vncTargetFps: number;
  vncBandwidthMode: VncBandwidthMode;
  vncBandwidthLimitKib: number;
  vncPreferredEncoding: VncPreferredEncoding;
  vncColorLevel: VncColorLevel;
  vncCompressionLevel: number;
  vncQualityLevel: number;
  vncViewOnly: boolean;
  vncSharedSession: boolean;
  vncMapClipboard: boolean;
  vncTlsServerName: string;
}

export interface ConnectionTreeExportPayload {
  version: 1;
  exportedAt: number;
  nodes: ConnectionNode[];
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
