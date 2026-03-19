export type WorkspaceTerminalProtocol =
  | "ssh"
  | "mosh"
  | "telnet"
  | "rlogin"
  | "serial";

export type WorkspaceDesktopProtocol = "rdp" | "vnc";

export type WorkspaceRuntimeProtocol =
  | WorkspaceTerminalProtocol
  | WorkspaceDesktopProtocol;

export type WorkspaceSessionTerminalLike = {
  protocol?: WorkspaceRuntimeProtocol;
  terminalSessionId?: string;
  runtimeSessionId?: string;
};

export type WorkspaceSessionDescriptor = {
  sessionId: string;
  sessionType: "terminal" | "desktop";
  protocol: WorkspaceRuntimeProtocol;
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

function isDesktopProtocol(
  protocol: WorkspaceRuntimeProtocol | undefined,
): protocol is WorkspaceDesktopProtocol {
  return protocol === "rdp" || protocol === "vnc";
}

export function getWorkspaceTerminalSessionId(
  terminal?: WorkspaceSessionTerminalLike | null,
): string | null {
  if (!terminal || !isTerminalProtocol(terminal.protocol)) {
    return null;
  }
  return terminal.terminalSessionId ?? null;
}

export function getWorkspaceDesktopSessionId(
  terminal?: WorkspaceSessionTerminalLike | null,
): string | null {
  if (!terminal || !isDesktopProtocol(terminal.protocol)) {
    return null;
  }
  return terminal.runtimeSessionId ?? null;
}

export function getWorkspaceRuntimeSessionId(
  terminal?: WorkspaceSessionTerminalLike | null,
): string | null {
  return getWorkspaceSessionDescriptor(terminal)?.sessionId ?? null;
}

export function getWorkspaceSessionDescriptor(
  terminal?: WorkspaceSessionTerminalLike | null,
): WorkspaceSessionDescriptor | null {
  if (!terminal || !terminal.protocol) {
    return null;
  }
  if (isTerminalProtocol(terminal.protocol)) {
    return terminal.terminalSessionId
      ? {
          sessionId: terminal.terminalSessionId,
          sessionType: "terminal",
          protocol: terminal.protocol,
        }
      : null;
  }
  if (isDesktopProtocol(terminal.protocol)) {
    return terminal.runtimeSessionId
      ? {
          sessionId: terminal.runtimeSessionId,
          sessionType: "desktop",
          protocol: terminal.protocol,
        }
      : null;
  }
  return null;
}
