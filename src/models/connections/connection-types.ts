export type ConnectionProtocol =
  | "ssh"
  | "mosh"
  | "telnet"
  | "rlogin"
  | "serial"
  | "rdp"
  | "vnc";

export type SshAuthMode = "password" | "privateKey" | "keyboardInteractive";
export type VncPictureQuality = "auto" | "lossless" | "high" | "balanced" | "low";
export type VncScalingMode = "fit" | "fill" | "actual" | "custom";
export type VncAdvancedOptionValue = string | number | boolean;

export interface VncAdvancedOptionEntry {
  value: VncAdvancedOptionValue;
  useAppPreference: boolean;
}

export type VncAdvancedOptions = Record<string, VncAdvancedOptionEntry>;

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
  vncSchemaVersion: 2;
  vncLabels: string[];
  vncViewOnly: boolean;
  vncSharedSession: boolean;
  vncFullscreen: boolean;
  vncMapClipboard: boolean;
  vncPictureQuality: VncPictureQuality;
  vncScalingMode: VncScalingMode;
  vncPreserveAspectRatio: boolean;
  vncKeyPassthrough: boolean;
  vncPreferredEncoding: "auto" | "tight" | "zrle" | "hextile" | "raw";
  vncColorLevel: "full" | "high" | "medium" | "low";
  vncCompressionLevel: number;
  vncQualityLevel: number;
  vncCursorMode: "remote" | "local" | "dot";
  vncTlsMode: "auto" | "off" | "require";
  vncTlsServerName: string;
  vncAuthMode:
    | "auto"
    | "vncPassword"
    | "userPass"
    | "none"
    | "sso"
    | "smartcard";
  vncEncryptionPolicy:
    | "serverChoice"
    | "alwaysMaximum"
    | "alwaysOn"
    | "preferOn"
    | "preferOff";
  vncAdvancedOptions: VncAdvancedOptions;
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
  vncSchemaVersion: 2;
  vncLabels: string[];
  vncViewOnly: boolean;
  vncSharedSession: boolean;
  vncFullscreen: boolean;
  vncMapClipboard: boolean;
  vncPictureQuality: VncPictureQuality;
  vncScalingMode: VncScalingMode;
  vncPreserveAspectRatio: boolean;
  vncKeyPassthrough: boolean;
  vncPreferredEncoding: "auto" | "tight" | "zrle" | "hextile" | "raw";
  vncColorLevel: "full" | "high" | "medium" | "low";
  vncCompressionLevel: number;
  vncQualityLevel: number;
  vncCursorMode: "remote" | "local" | "dot";
  vncTlsMode: "auto" | "off" | "require";
  vncTlsServerName: string;
  vncAuthMode:
    | "auto"
    | "vncPassword"
    | "userPass"
    | "none"
    | "sso"
    | "smartcard";
  vncEncryptionPolicy:
    | "serverChoice"
    | "alwaysMaximum"
    | "alwaysOn"
    | "preferOn"
    | "preferOff";
  vncAdvancedOptions: VncAdvancedOptions;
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
