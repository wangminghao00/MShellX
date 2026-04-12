import type { ConnectionProtocol } from "@models/connections/connection-types";
import type { SshAuthMode } from "@models/connections/connection-types";
import type { LegacyLoginMode } from "@models/connections/connection-types";

export type RuntimeSessionType =
  | "ssh"
  | "mosh"
  | "telnet"
  | "rlogin"
  | "serial";

export type RuntimeSessionCapability =
  | "terminalIo"
  | "terminalResize"
  | "remoteExec"
  | "remoteFs"
  | "portForward";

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
  legacyLoginMode?: LegacyLoginMode | null;
  serialDataBits?: 5 | 6 | 7 | 8 | null;
  serialBaudRate?: number | null;
  serialStopBits?: "1" | "1.5" | "2" | null;
  serialParity?: "none" | "odd" | "even" | "mark" | "space" | null;
  serialFlowControl?: "none" | "xon-xoff" | "rts-cts" | "dsr-dtr" | null;
  serialLocalEcho?: boolean | null;
  serialRtsOnConnect?: boolean | null;
  serialDtrOnConnect?: boolean | null;
};

export type OpenSessionRequest = { kind: "terminal" } & TerminalConnectRequest;
