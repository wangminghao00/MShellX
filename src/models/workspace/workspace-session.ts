export type WorkspaceTerminalProtocol =
  | "ssh"
  | "mosh"
  | "telnet"
  | "rlogin"
  | "serial";

export type WorkspaceRuntimeProtocol = WorkspaceTerminalProtocol;

export type WorkspaceSessionTerminalLike = {
  protocol?: WorkspaceRuntimeProtocol;
  workspaceSessionId?: string;
  terminalSessionId?: string;
  transferSessionId?: string;
};

export type WorkspaceSessionDescriptor = {
  workspaceSessionId: string;
  terminalSessionId: string;
  transferSessionId?: string | null;
  protocol: WorkspaceTerminalProtocol;
};

function isTerminalProtocol(
  protocol: WorkspaceRuntimeProtocol | undefined,
): protocol is WorkspaceTerminalProtocol {
  return (
    protocol === "ssh" ||
    protocol === "mosh" ||
    protocol === "telnet" ||
    protocol === "rlogin" ||
    protocol === "serial"
  );
}

export function getWorkspaceTerminalSessionId(
  terminal?: WorkspaceSessionTerminalLike | null,
): string | null {
  if (!terminal || !isTerminalProtocol(terminal.protocol)) {
    return null;
  }
  return terminal.terminalSessionId ?? null;
}

export function getWorkspaceTransferSessionId(
  terminal?: WorkspaceSessionTerminalLike | null,
): string | null {
  if (!terminal || !isTerminalProtocol(terminal.protocol)) {
    return null;
  }
  return terminal.transferSessionId ?? null;
}

export function getWorkspaceSessionId(
  terminal?: WorkspaceSessionTerminalLike | null,
): string | null {
  if (!terminal || !isTerminalProtocol(terminal.protocol)) {
    return null;
  }
  return terminal.workspaceSessionId ?? null;
}

export function getWorkspaceRuntimeSessionId(
  terminal?: WorkspaceSessionTerminalLike | null,
): string | null {
  return getWorkspaceTerminalSessionId(terminal);
}

export function getWorkspaceSessionDescriptor(
  terminal?: WorkspaceSessionTerminalLike | null,
): WorkspaceSessionDescriptor | null {
  if (!terminal || !terminal.protocol || !isTerminalProtocol(terminal.protocol)) {
    return null;
  }
  return terminal.workspaceSessionId && terminal.terminalSessionId
    ? {
        workspaceSessionId: terminal.workspaceSessionId,
        terminalSessionId: terminal.terminalSessionId,
        transferSessionId: terminal.transferSessionId ?? null,
        protocol: terminal.protocol,
      }
    : null;
}
