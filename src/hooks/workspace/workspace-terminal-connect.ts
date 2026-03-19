import type { SSHConnectionOptions } from "@hooks/runtime/use-ssh";
import type { ConnectionConfigNode } from "@models/connections/connection-types";
import type { TerminalConnectRequest } from "@models/runtime/runtime-types";

type TerminalViewport = {
  rows: number;
  cols: number;
};

export function buildWorkspaceSshConnectOptions(
  connection: ConnectionConfigNode,
  viewport: TerminalViewport,
): SSHConnectionOptions {
  return {
    protocol: connection.protocol as "ssh" | "mosh",
    host: connection.host,
    port: connection.port,
    username: connection.username,
    sshAuthMode: connection.sshAuthMode,
    password:
      connection.password && connection.password.trim()
        ? connection.password
        : undefined,
    privateKey:
      connection.privateKey && connection.privateKey.trim()
        ? connection.privateKey
        : undefined,
    privateKeyPassphrase:
      connection.privateKeyPassphrase && connection.privateKeyPassphrase.trim()
        ? connection.privateKeyPassphrase
        : undefined,
    keepaliveSeconds: connection.sshKeepaliveSeconds,
    terminalEncoding: connection.terminalEncoding,
    terminalType: connection.terminalType,
    startupCommand: connection.startupCommand,
    proxyType: connection.protocol === "ssh" ? connection.proxyType : undefined,
    proxyHost: connection.protocol === "ssh" ? connection.proxyHost : undefined,
    proxyPort: connection.protocol === "ssh" ? connection.proxyPort : undefined,
    proxyUsername:
      connection.protocol === "ssh" ? connection.proxyUsername : undefined,
    proxyPassword:
      connection.protocol === "ssh" ? connection.proxyPassword : undefined,
    sshStrictHostKey: connection.sshStrictHostKey,
    moshSshPort:
      connection.protocol === "mosh" ? connection.moshSshPort : undefined,
    moshPredictMode:
      connection.protocol === "mosh" ? connection.moshPredictMode : undefined,
    moshServerCommand:
      connection.protocol === "mosh" ? connection.moshServerCommand : undefined,
    moshUdpPortRange:
      connection.protocol === "mosh" ? connection.moshUdpPortRange : undefined,
    initialRows: viewport.rows,
    initialCols: viewport.cols,
  };
}

export function buildWorkspaceLegacyTerminalRequest(
  connection: ConnectionConfigNode,
): TerminalConnectRequest {
  return {
    protocol: connection.protocol as "telnet" | "rlogin" | "serial",
    host: connection.host,
    port: connection.port,
    username: connection.username || null,
    proxyType: connection.protocol === "serial" ? null : connection.proxyType,
    proxyHost: connection.protocol === "serial" ? null : connection.proxyHost,
    proxyPort: connection.protocol === "serial" ? null : connection.proxyPort,
    proxyUsername:
      connection.protocol === "serial" ? null : connection.proxyUsername,
    proxyPassword:
      connection.protocol === "serial" ? null : connection.proxyPassword,
  };
}
