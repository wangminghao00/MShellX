import type { ConnectionProtocol } from "@models/connections/connection-types";
import type { SshAuthMode } from "@models/connections/connection-types";

export type RuntimeSessionType =
  | "ssh"
  | "mosh"
  | "telnet"
  | "rlogin"
  | "serial"
  | "rdp"
  | "vnc";

export type RuntimeSessionCapability =
  | "terminalIo"
  | "terminalResize"
  | "remoteExec"
  | "remoteFs"
  | "portForward"
  | "desktopControl"
  | "desktopSecurity";

export type RuntimeSessionDescriptor = {
  sessionId: string;
  type: RuntimeSessionType;
  capabilities: RuntimeSessionCapability[];
  connectionId?: string | null;
  host?: string | null;
  port?: number | null;
  displayName: string;
};

export type RuntimeSessionState =
  | "connecting"
  | "ready"
  | "degraded"
  | "connected"
  | "reconnecting"
  | "disconnected"
  | "error";

export type ShellEventPayload = {
  seq: number;
  sessionId: string;
  kind: "output" | "error" | "status";
  data: string;
};

export type TerminalEventSnapshot = {
  events: ShellEventPayload[];
};

export type RuntimeDesktopPreferences = {
  profile?: "lan1080p60" | "qhd60" | "wanBalanced" | null;
  targetFps?: number | null;
};

export type TerminalConnectRequest = {
  protocol: Extract<ConnectionProtocol, "ssh" | "mosh" | "telnet" | "rlogin" | "serial">;
  host: string;
  port: number;
  username?: string | null;
  sshAuthMode?: SshAuthMode | null;
  password?: string | null;
  keyPath?: string | null;
  privateKey?: string | null;
  privateKeyPassphrase?: string | null;
  keepaliveSeconds?: number | null;
  initialRows?: number | null;
  initialCols?: number | null;
  terminalEncoding?: string | null;
  terminalType?: string | null;
  startupCommand?: string | null;
  proxyType?: "none" | "http" | "socks5" | null;
  proxyHost?: string | null;
  proxyPort?: number | null;
  proxyUsername?: string | null;
  proxyPassword?: string | null;
  sshStrictHostKey?: boolean | null;
  moshSshPort?: number | null;
  moshPredictMode?: "adaptive" | "always" | "never" | null;
  moshServerCommand?: string | null;
  moshUdpPortRange?: string | null;
};

export type DesktopConnectRequest = {
  protocol: Extract<ConnectionProtocol, "rdp" | "vnc">;
  host: string;
  port: number;
  username?: string | null;
  password?: string | null;
  width?: number | null;
  height?: number | null;
  fullscreen?: boolean | null;
  clipboard?: boolean | null;
  localDriveMapping?: boolean | null;
  smartAcceleration?: boolean | null;
  viewOnly?: boolean | null;
  sharedSession?: boolean | null;
  preferredEncoding?: string | null;
  colorLevel?: string | null;
  compressionLevel?: number | null;
  qualityLevel?: number | null;
  cursorMode?: string | null;
  tlsMode?: string | null;
  tlsServerName?: string | null;
  vncAuthMode?:
    | "auto"
    | "vncPassword"
    | "userPass"
    | "none"
    | "sso"
    | "smartcard"
    | null;
  vncEncryptionPolicy?:
    | "serverChoice"
    | "alwaysMaximum"
    | "alwaysOn"
    | "preferOn"
    | "preferOff"
    | null;
  proxyType?: string | null;
  proxyHost?: string | null;
  proxyPort?: number | null;
  proxyUsername?: string | null;
  proxyPassword?: string | null;
  transportPriority?: string | null;
  quicEnabled?: boolean | null;
  natMode?: "off" | "stun-turn" | "relay" | null;
  stunServers?: string | null;
  turnServers?: string | null;
  relayEndpoint?: string | null;
  relayToken?: string | null;
};

export type OpenSessionRequest = (
  | ({ kind: "terminal" } & TerminalConnectRequest)
  | ({ kind: "desktop" } & DesktopConnectRequest)
);

export type StartupVncViewerCliRequest = {
  connectionId: string;
  displayName: string;
  host: string;
  port: number;
  tlsServerName?: string | null;
  fullscreen: boolean;
  viewOnly: boolean;
  sharedSession: boolean;
  preferredEncoding: string;
  qualityLevel: number;
  compressionLevel: number;
};

export type StartupVncViewerCliLaunchResult = {
  connectionId: string;
  displayName: string;
  host: string;
  port: number;
  tlsServerName?: string | null;
  runtimeSessionId: string;
  message: string;
};
