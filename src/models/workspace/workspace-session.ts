export type WorkspaceTerminalProtocol =
  | "ssh"
  | "mosh"
  | "telnet"
  | "rlogin"
  | "serial";

export type WorkspaceRuntimeProtocol = WorkspaceTerminalProtocol;

export type WorkspaceSessionTerminalLike = {
  protocol?: WorkspaceRuntimeProtocol;
  terminalSessionId?: string;
};

export type WorkspaceSessionDescriptor = {
  sessionId: string;
  sessionType: "terminal";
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
  return terminal.terminalSessionId
    ? {
        sessionId: terminal.terminalSessionId,
        sessionType: "terminal",
        protocol: terminal.protocol,
      }
    : null;
}
