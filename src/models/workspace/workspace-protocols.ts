import type { ConnectionProtocol } from "@models/connections/connection-types";
import type {
  WorkspaceRuntimeProtocol,
  WorkspaceTerminalProtocol,
} from "@models/workspace/workspace-session";

export type WorkspaceSessionType = "terminal";

export type WorkspaceProtocolCapability =
  | "sshConnect"
  | "workingDirectory"
  | "fileTransfer"
  | "monitor";

export type WorkspaceProtocolProfile = {
  sessionType: WorkspaceSessionType;
  capabilities: readonly WorkspaceProtocolCapability[];
};

const WORKSPACE_PROTOCOL_PROFILES: Record<
  WorkspaceRuntimeProtocol,
  WorkspaceProtocolProfile
> = {
  ssh: {
    sessionType: "terminal",
    capabilities: ["sshConnect", "workingDirectory", "fileTransfer", "monitor"],
  },
  mosh: {
    sessionType: "terminal",
    capabilities: ["sshConnect"],
  },
  telnet: {
    sessionType: "terminal",
    capabilities: [],
  },
  rlogin: {
    sessionType: "terminal",
    capabilities: [],
  },
  serial: {
    sessionType: "terminal",
    capabilities: [],
  },
};

export const WORKSPACE_TERMINAL_PROTOCOLS = [
  "ssh",
  "mosh",
  "telnet",
  "rlogin",
  "serial",
] as const;

export const WORKSPACE_SUPPORTED_PROTOCOLS = [...WORKSPACE_TERMINAL_PROTOCOLS] as const;

export function getWorkspaceProtocolProfile(
  protocol?: ConnectionProtocol | WorkspaceRuntimeProtocol | null,
): WorkspaceProtocolProfile | null {
  if (!protocol) {
    return null;
  }
  return WORKSPACE_PROTOCOL_PROFILES[protocol as WorkspaceRuntimeProtocol] ?? null;
}

export function hasWorkspaceProtocolCapability(
  protocol: ConnectionProtocol | WorkspaceRuntimeProtocol | null | undefined,
  capability: WorkspaceProtocolCapability,
): boolean {
  return getWorkspaceProtocolProfile(protocol)?.capabilities.includes(capability) ?? false;
}

export function isTerminalProtocol(
  protocol?: ConnectionProtocol | WorkspaceRuntimeProtocol | null,
): protocol is WorkspaceTerminalProtocol {
  return getWorkspaceProtocolProfile(protocol)?.sessionType === "terminal";
}
