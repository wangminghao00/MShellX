"use client";

import { useCallback, useState } from "react";
import {
  listPortForwards,
  replacePortForward,
  startLocalPortForward,
  startRemotePortForward,
  stopPortForward,
  type PortForwardReplaceRequest,
  type PortForwardInfo,
} from "@services/api/port-forwards";
import { runRemoteCommand, type RemoteExecResult } from "@services/api/remote-exec";
import { ensureApiArray, ensureApiSuccess, ensureApiValue } from "@services/client/tauri-client";
import type { SshAuthMode } from "@models/connections/connection-types";

export interface SSHConnectionOptions {
  protocol?: "ssh" | "mosh";
  host: string;
  port?: number;
  username: string;
  sshAuthMode?: SshAuthMode;
  password?: string;
  keyPath?: string;
  privateKey?: string;
  privateKeyPassphrase?: string;
  keepaliveSeconds?: number;
  initialRows?: number;
  initialCols?: number;
  terminalEncoding?: string;
  terminalType?: string;
  startupCommand?: string;
  proxyType?: "none" | "http" | "socks5";
  proxyHost?: string;
  proxyPort?: number;
  proxyUsername?: string;
  proxyPassword?: string;
  sshStrictHostKey?: boolean;
  moshSshPort?: number;
  moshPredictMode?: "adaptive" | "always" | "never";
  moshServerCommand?: string;
  moshUdpPortRange?: string;
}

export interface LocalPortForwardOptions {
  sessionId: string;
  localHost: string;
  localPort: number;
  remoteHost: string;
  remotePort: number;
}

export interface RemotePortForwardOptions {
  sessionId: string;
  remoteHost: string;
  remotePort: number;
  localHost: string;
  localPort: number;
}

export type { PortForwardInfo };

export function useSSH() {
  const [error, setError] = useState<string | null>(null);
  const [forwards, setForwards] = useState<PortForwardInfo[]>([]);
  const [forwarding, setForwarding] = useState(false);

  const withError = useCallback(async <T,>(runner: () => Promise<T>) => {
    try {
      setError(null);
      return await runner();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setError(message);
      throw e;
    }
  }, []);

  const exec = useCallback(async (sessionId: string, command: string): Promise<RemoteExecResult> => {
    return ensureApiValue(await runRemoteCommand(sessionId, command));
  }, []);

  const startLocalForward = useCallback(
    async (options: LocalPortForwardOptions) => {
      setForwarding(true);
      try {
        const response = await withError(() => startLocalPortForward(options));
        const forward = ensureApiValue(response);
        setForwards((prev) => [forward, ...prev.filter((item) => item.id !== forward.id)]);
        return forward;
      } finally {
        setForwarding(false);
      }
    },
    [withError],
  );

  const stopForward = useCallback(
    async (sessionId: string, forwardId: string) => {
      setForwarding(true);
      try {
        const response = await withError(() => stopPortForward({ sessionId, forwardId }));
        ensureApiSuccess(response);
        setForwards((prev) => prev.filter((item) => item.id !== forwardId));
      } finally {
        setForwarding(false);
      }
    },
    [withError],
  );

  const refreshForwards = useCallback(
    async (sessionId?: string) => {
      if (!sessionId) {
        setForwards([]);
        return [];
      }
      setForwarding(true);
      try {
        const result = await withError(() => listPortForwards(sessionId));
        const rows = ensureApiArray(result);
        setForwards(rows);
        return rows;
      } finally {
        setForwarding(false);
      }
    },
    [withError],
  );

  const startRemoteForward = useCallback(
    async (options: RemotePortForwardOptions) => {
      setForwarding(true);
      try {
        const response = await withError(() => startRemotePortForward(options));
        const forward = ensureApiValue(response);
        setForwards((prev) => [forward, ...prev.filter((item) => item.id !== forward.id)]);
        return forward;
      } finally {
        setForwarding(false);
      }
    },
    [withError],
  );

  const replaceForward = useCallback(
    async (options: PortForwardReplaceRequest) => {
      setForwarding(true);
      try {
        const response = await withError(() => replacePortForward(options));
        const forward = ensureApiValue(response);
        setForwards((prev) => [
          forward,
          ...prev.filter(
            (item) =>
              item.id !== options.forwardId && item.id !== forward.id,
          ),
        ]);
        return forward;
      } finally {
        setForwarding(false);
      }
    },
    [withError],
  );

  return {
    exec,
    startLocalForward,
    stopForward,
    refreshForwards,
    startRemoteForward,
    replaceForward,
    forwards,
    forwarding,
    error,
  };
}
