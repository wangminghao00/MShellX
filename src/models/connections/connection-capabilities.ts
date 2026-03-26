import type { ConnectionProtocol } from "./connection-types";

export type ConnectionCapability =
  | "terminal"
  | "desktop"
  | "remoteExec"
  | "remoteFs"
  | "portForward"
  | "strictRemoteIdentity"
  | "proxy"
  | "retry"
  | "keepalive";

const CAPABILITY_MATRIX: Record<ConnectionProtocol, ConnectionCapability[]> = {
  ssh: [
    "terminal",
    "remoteExec",
    "remoteFs",
    "portForward",
    "strictRemoteIdentity",
    "retry",
    "keepalive",
  ],
  mosh: ["terminal", "strictRemoteIdentity", "retry", "keepalive"],
  telnet: ["terminal", "retry", "keepalive"],
  rlogin: ["terminal", "retry", "keepalive"],
  serial: ["terminal"],
  rdp: ["desktop", "proxy", "strictRemoteIdentity", "retry", "keepalive"],
  vnc: ["desktop", "proxy", "strictRemoteIdentity", "retry", "keepalive"],
  webrtc: ["desktop", "proxy", "retry", "keepalive"],
};

export function resolveProtocolCapabilities(protocol: ConnectionProtocol): ConnectionCapability[] {
  return CAPABILITY_MATRIX[protocol];
}

export function supportsCapability(
  protocol: ConnectionProtocol,
  capability: ConnectionCapability,
): boolean {
  return CAPABILITY_MATRIX[protocol].includes(capability);
}
