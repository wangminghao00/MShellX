import { tauriInvoke } from "@services/client/tauri-client";

export type RemoteExecResult = {
  stdout: string;
  stderr: string;
  combined: string;
  exitCode?: number | null;
  signal?: string | null;
};

export function runRemoteCommand(sessionId: string, command: string) {
  return tauriInvoke<RemoteExecResult>("remote_exec_run", { sessionId, command });
}

