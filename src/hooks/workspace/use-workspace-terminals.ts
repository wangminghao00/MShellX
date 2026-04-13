"use client";
import {
  useCallback, useEffect, useMemo, useRef,
} from "react";
import { toast } from "@components/ui/notify";
import { useSSH } from "@hooks/runtime/use-ssh";
import { humanizeConnectionError } from "@models/runtime/runtime-connect-errors";
import {
  ensureApiSuccess,
  ensureApiValue,
  isApiSuccess,
} from "@services/client/tauri-client";
import { parseUnknownSshHostKeyError } from "@models/runtime/ssh-host-key-errors";
import type { WorkspaceTerminalTab } from "@models/workspace/workspace-model";
import { normalizeWorkspaceRemotePath } from "@models/workspace/workspace-page-model";
import {
  hasWorkspaceProtocolCapability,
  isTerminalProtocol,
} from "@models/workspace/workspace-protocols";
import { useTerminal } from "@hooks/terminal/use-terminal";
import { configDraftFromNode } from "@models/connections/connection-tree";
import { useWorkspaceStore } from "@stores/workspace/use-workspace-store";
import { useWorkspaceLaunchStore } from "@stores/workspace/use-workspace-launch-store";
import {
  getWorkspaceSessionId,
  getWorkspaceTerminalSessionId,
} from "@models/workspace/workspace-session";
import { useAppDialog } from "@hooks/app/use-app-dialog";
import {
  type WorkspaceSessionDescriptor,
  openWorkspaceSession,
} from "@services/api/workspace-sessions";
import type { ConnectionProtocol } from "@models/connections/connection-types";
import {
  createLauncherTabState,
  ensureTerminalState,
} from "./workspace-terminal-tab-helpers";

type TerminalTab = WorkspaceTerminalTab;

type UseWorkspaceTerminalsArgs = {
  isEnglish: boolean;
  t: (key: string, params?: Record<string, string | number>) => string;
};

const SSH_AUTH_FAILURE_CODES = new Set([8001, 8002]);
const SSH_AUTH_FAILURE_MARKERS = [
  "ssh authentication failed",
  "ssh 认证失败",
  "ssh 驗證失敗",
  "authentication failed",
  "auth failed",
  "password authentication failed",
  "permission denied",
  "认证失败",
  "驗證失敗",
] as const;

type ApiError = Error & { code?: number };
type PasswordRetryResult = {
  password: string;
  remember: boolean;
};

function createApiError(code: number, message: string) {
  const error: ApiError = new Error(message || `API error ${code}`);
  error.code = code;
  return error;
}

function supportsSshPasswordRetry(
  protocol: ConnectionProtocol,
  authMode: "password" | "privateKey" | "keyboardInteractive",
) {
  return (protocol === "ssh" || protocol === "mosh") && authMode !== "privateKey";
}

function isSshAuthenticationFailure(error: unknown) {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = Number((error as { code?: unknown }).code);
    if (SSH_AUTH_FAILURE_CODES.has(code)) {
      return true;
    }
  }
  const message = error instanceof Error ? error.message : String(error ?? "");
  const normalized = message.trim().toLowerCase();
  return SSH_AUTH_FAILURE_MARKERS.some((marker) => normalized.includes(marker));
}

export function useWorkspaceTerminals({
  isEnglish,
  t,
}: UseWorkspaceTerminalsArgs) {
  const { exec } = useSSH();
  const { closeWorkspace, disconnectTerminal, reconnect } = useTerminal();
  const { confirm, promptWithCheckbox } = useAppDialog();
  const terminals = useWorkspaceStore(
    (state) => state.terminals as TerminalTab[],
  );
  const activeTerminalId = useWorkspaceStore((state) => state.activeTerminalId);
  const setWorkspaceState = useWorkspaceStore(
    (state) => state.setWorkspaceState,
  );
  const patchWorkspaceTerminal = useWorkspaceStore(
    (state) => state.patchWorkspaceTerminal,
  );
  const setActiveTerminalId = useCallback(
    (nextActiveTerminalId: number | null) => {
      setWorkspaceState((state) => ({
        terminals: state.terminals,
        activeTerminalId: nextActiveTerminalId,
      }));
    },
    [setWorkspaceState],
  );
  const connectingNodeIdsRef = useRef<Set<string>>(new Set());
  const launchReady = useWorkspaceLaunchStore((state) => state.ready);
  const pendingLaunchContext = useWorkspaceLaunchStore(
    (state) => state.ready && !state.consumed && state.context !== null,
  );
  const connectionErrorLabels = useMemo(() => {
    const endpointPart = (endpoint: string) => {
      if (!endpoint) {
        return "";
      }
      return isEnglish ? `: ${endpoint}` : `：${endpoint}`;
    };

    const hintPart = (hint: string) => {
      if (!hint) {
        return "";
      }
      return isEnglish ? ` ${hint}` : hint;
    };

    return {
      remoteProtocol: t("workspaceTerminals.remoteProtocol"),
      portHintRdp: t("workspaceTerminals.portHintRdp"),
      portHintVnc: t("workspaceTerminals.portHintVnc"),
      connectionRefused: ({
        protocol,
        endpoint,
        hint,
      }: {
        protocol: string;
        endpoint: string;
        hint: string;
      }) =>
        t("workspaceTerminals.connectionRefused", {
          protocol,
          endpointPart: endpointPart(endpoint),
          hintPart: hintPart(hint),
        }),
      connectionTimedOut: ({
        protocol,
        endpoint,
      }: {
        protocol: string;
        endpoint: string;
      }) =>
        t("workspaceTerminals.connectionTimedOut", {
          protocol,
          endpointPart: endpointPart(endpoint),
        }),
      hostUnreachable: ({
        protocol,
        endpoint,
      }: {
        protocol: string;
        endpoint: string;
      }) =>
        t("workspaceTerminals.hostUnreachable", {
          protocol,
          endpointPart: endpointPart(endpoint),
        }),
    };
  }, [isEnglish, t]);

  const promptForSshPasswordRetry = useCallback(async () => {
    while (true) {
      const result = await promptWithCheckbox({
        title: t("workspaceTerminals.promptPasswordTitle"),
        placeholder: t("workspaceTerminals.promptPasswordPlaceholder"),
        inputType: "password",
        trim: false,
        checkboxLabel: t("workspaceTerminals.persistPassword"),
        checkboxDefaultChecked: false,
        confirmText: t("common.connect"),
        cancelText: t("common.cancel"),
      });
      if (result === null) {
        return null;
      }
      const { value: password, checked } = result;
      if (password.length === 0) {
        toast.info(t("workspaceTerminals.passwordRequired"));
        continue;
      }
      return {
        password,
        remember: checked,
      } satisfies PasswordRetryResult;
    }
  }, [promptWithCheckbox, t]);

  const persistSshPassword = useCallback(
    async (connectionId: string, password: string) => {
      if (!connectionId || password.length === 0) {
        return;
      }
      try {
        const { getConnection, updateConnectionConfig } = await import(
          "@services/api/connections"
        );
        const node = ensureApiValue(await getConnection(connectionId));
        if (
          node.kind !== "config" ||
          (node.protocol !== "ssh" && node.protocol !== "mosh")
        ) {
          return;
        }
        const draft = configDraftFromNode(node);
        draft.password = password;
        await updateConnectionConfig(connectionId, draft);
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : t("workspaceTerminals.savePasswordFailed"),
        );
      }
    },
    [t],
  );

  const retryOnSshAuthFailure = useCallback(
    async <T,>(
      attempt: (passwordOverride?: string | null) => Promise<T>,
      onSuccess: (result: T, retry: PasswordRetryResult) => Promise<void>,
    ) => {
      let lastError: unknown = null;
      while (true) {
        const retry = await promptForSshPasswordRetry();
        if (retry === null) {
          throw (lastError ?? new Error(t("workspaceTerminals.sshAuthRetryCanceled")));
        }
        try {
          const result = await attempt(retry.password);
          await onSuccess(result, retry);
          return result;
        } catch (error) {
          if (!isSshAuthenticationFailure(error)) {
            throw error;
          }
          lastError = error;
        }
      }
    },
    [promptForSshPasswordRetry, t],
  );

  const activeTerminal = useMemo(() => {
    if (activeTerminalId !== null) {
      return (
        terminals.find((terminal) => terminal.id === activeTerminalId) ??
        terminals[0] ??
        null
      );
    }
    return terminals[0] ?? null;
  }, [activeTerminalId, terminals]);

  const activeMonitorSessionId = useMemo(
    () =>
      hasWorkspaceProtocolCapability(activeTerminal?.protocol, "monitor")
        ? (getWorkspaceTerminalSessionId(activeTerminal) ?? undefined)
        : undefined,
    [activeTerminal],
  );

  const launcherTitle = t("workspaceTerminals.newConnection");

  const createLauncherTab = useCallback(
    (activate = true) => {
      let nextTabId = 1;
      setWorkspaceState((state) => {
        const existingLauncher =
          state.terminals.find((terminal) => terminal.kind === "launcher") ?? null;
        if (existingLauncher) {
          nextTabId = existingLauncher.id;
          return {
            terminals: state.terminals,
            activeTerminalId: activate ? existingLauncher.id : state.activeTerminalId,
          };
        }

        const next = createLauncherTabState(state.terminals, launcherTitle);
        nextTabId = next.nextTabId;
        return {
          terminals: next.nextTabs,
          activeTerminalId: activate ? next.nextTabId : state.activeTerminalId,
        };
      });
      return nextTabId;
    },
    [launcherTitle, setWorkspaceState],
  );

  useEffect(() => {
    if (terminals.length === 0) {
      if (!launchReady || pendingLaunchContext) {
        return;
      }
      createLauncherTab(true);
      return;
    }
    if (
      activeTerminalId === null ||
      !terminals.some((terminal) => terminal.id === activeTerminalId)
    ) {
      setWorkspaceState((state) => ({
        terminals: state.terminals,
        activeTerminalId: terminals[0]!.id,
      }));
    }
  }, [
    activeTerminalId,
    createLauncherTab,
    launchReady,
    pendingLaunchContext,
    setWorkspaceState,
    terminals,
  ]);

  const ensureTerminal = useCallback(
    (
      nodeId: string,
      nodeName: string,
      nodeIp: string,
      options: {
        reuseExisting?: boolean;
        replaceTabId?: number | null;
      } = {},
    ) => {
      let nextTabId = 1;
      setWorkspaceState((state) => {
        const next = ensureTerminalState(
          state.terminals,
          nodeId,
          nodeName,
          nodeIp,
          options,
        );
        nextTabId = next.nextTabId;
        return {
          terminals: next.nextTabs,
          activeTerminalId: next.nextTabId,
        };
      });
      return nextTabId;
    },
    [setWorkspaceState],
  );

  const refreshTerminalWorkingDirectory = useCallback(
    async (terminalId: number, sessionIdOverride?: string) => {
      const target = terminals.find((terminal) => terminal.id === terminalId);
      if (!target) {
        return;
      }
      if (
        !sessionIdOverride &&
        !hasWorkspaceProtocolCapability(target.protocol, "workingDirectory")
      ) {
        return;
      }

      const sessionId = sessionIdOverride ?? getWorkspaceTerminalSessionId(target);
      if (!sessionId) return;
      const output = await exec(sessionId, "pwd");
      const cwd = normalizeWorkspaceRemotePath(output.stdout.split(/\r?\n/)[0] ?? "/");
      patchWorkspaceTerminal(terminalId, (terminal) => ({
        ...terminal,
        cwdPath: cwd,
        cwdSyncVersion: Date.now(),
        homePath: terminal.homePath ?? cwd,
      }));
    },
    [exec, patchWorkspaceTerminal, terminals],
  );

  const connectToTerminal = useCallback(
    async (
      nodeId: string,
      nodeName: string,
      nodeIp: string,
      options: { duplicate?: boolean } = {},
    ) => {
      let errorContext: {
        protocol?:
          | "ssh"
          | "mosh"
          | "telnet"
          | "rlogin"
          | "serial"
          | "rdp"
          | "vnc";
        host?: string;
        port?: number;
      } | null = null;
      let terminalId: number | null = null;
      const duplicate = options.duplicate ?? false;
      const replaceLauncherId =
        !duplicate && activeTerminal?.kind === "launcher"
          ? activeTerminal.id
          : null;

      if (
        !duplicate &&
        replaceLauncherId === null &&
        connectingNodeIdsRef.current.has(nodeId)
      ) {
        const existing = terminals.find((item) => item.nodeId === nodeId);
        if (existing) {
          setWorkspaceState((state) => ({
            terminals: state.terminals,
            activeTerminalId: existing.id,
          }));
        }
        return;
      }

      if (!duplicate) {
        connectingNodeIdsRef.current.add(nodeId);
      }

      try {
        const { getConnection } = await import("@services/api/connections");
        const connection = ensureApiValue(await getConnection(nodeId));
        if (connection.kind !== "config") {
          toast.info(t("workspace.connectionManager"));
          return;
        }
        errorContext = {
          protocol: connection.protocol,
          host: connection.host,
          port: connection.port,
        };
        const canRetrySshPassword = supportsSshPasswordRetry(
          connection.protocol,
          connection.sshAuthMode,
        );

        if (connection.protocol === "rdp" || connection.protocol === "vnc") {
          const { openDesktopProcess } = await import(
            "@services/desktop/open-desktop-process"
          );
          await openDesktopProcess({
            connectionId: nodeId,
            protocol: connection.protocol,
            preferredTitle: connection.name,
          });
          toast.success(
            t("workspaceTerminals.desktopWindowOpened", { name: connection.name }),
          );
          return;
        }

        if (!isTerminalProtocol(connection.protocol)) {
          toast.info(t("workspaceTerminals.unsupportedWorkspaceProtocol"));
          return;
        }
        const terminalProtocol = connection.protocol;

        if (!duplicate && replaceLauncherId === null) {
          const existingConnected = terminals.find(
            (item) =>
              item.kind !== "launcher" &&
              item.nodeId === nodeId &&
              item.status === "connected" &&
              Boolean(getWorkspaceTerminalSessionId(item)) &&
              Boolean(getWorkspaceSessionId(item)),
          );
          if (existingConnected) {
            setWorkspaceState((state) => ({
              terminals: state.terminals,
              activeTerminalId: existingConnected.id,
            }));
            return;
          }

          const existingDisconnected = terminals.find(
            (item) =>
              item.kind !== "launcher" &&
              item.nodeId === nodeId &&
              item.status === "disconnected" &&
              Boolean(getWorkspaceSessionId(item)),
          );
          if (existingDisconnected) {
            const workspaceSessionId = getWorkspaceSessionId(existingDisconnected);
            if (workspaceSessionId) {
              terminalId = existingDisconnected.id;
              setWorkspaceState((state) => ({
                terminals: state.terminals.map((item) =>
                  item.id === existingDisconnected.id
                    ? {
                        ...item,
                        status: "connecting",
                        errorMessage: null,
                      }
                    : item,
                ),
                activeTerminalId: existingDisconnected.id,
              }));
              try {
                let nextSession: WorkspaceSessionDescriptor;
                try {
                  nextSession = await reconnect(workspaceSessionId);
                } catch (error) {
                  if (!canRetrySshPassword || !isSshAuthenticationFailure(error)) {
                    throw error;
                  }
                  nextSession = await retryOnSshAuthFailure(
                    async (passwordOverride) =>
                      reconnect(workspaceSessionId, passwordOverride),
                    async (_result, retry) => {
                      if (retry.remember) {
                        await persistSshPassword(nodeId, retry.password);
                      }
                    },
                  );
                }
                patchWorkspaceTerminal(existingDisconnected.id, (item) => ({
                  ...item,
                  kind: "terminal",
                  protocol: terminalProtocol,
                  workspaceSessionId: nextSession.workspaceSessionId,
                  terminalSessionId:
                    nextSession.terminalSessionId ?? item.terminalSessionId,
                  transferSessionId:
                    nextSession.transferSessionId ?? item.transferSessionId,
                  status: "connected",
                  errorMessage: null,
                  recoveryAttempts: 0,
                  lastConnectedAt: Date.now(),
                  lastHealthCheckAt: Date.now(),
                  uiPaused: false,
                }));
                if (nextSession.terminalSessionId) {
                  void refreshTerminalWorkingDirectory(
                    existingDisconnected.id,
                    nextSession.terminalSessionId,
                  ).catch(() => undefined);
                }
                return;
              } catch (error) {
                if (canRetrySshPassword && isSshAuthenticationFailure(error)) {
                  throw error;
                }
                // Fall through and open a new workspace session when reconnect fails.
              }
            }
          }
        }

        terminalId = ensureTerminal(nodeId, nodeName, nodeIp, {
          reuseExisting: !duplicate && replaceLauncherId === null,
          replaceTabId: replaceLauncherId,
        });
        const protocol = terminalProtocol;

        patchWorkspaceTerminal(terminalId, (item) => ({
          ...item,
          protocol,
          status: "connecting",
          errorMessage: null,
          recoveryAttempts: duplicate ? (item.recoveryAttempts ?? 0) : 0,
          uiPaused: false,
        }));

        const openWorkspace = async (passwordOverride?: string | null) => {
          const response = await openWorkspaceSession(nodeId, passwordOverride);
          if (!isApiSuccess(response)) {
            throw createApiError(response.code, response.msg);
          }
          return ensureApiValue(response);
        };
        let workspaceSession: WorkspaceSessionDescriptor;
        try {
          workspaceSession = await openWorkspace();
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          const unknownHostKey = parseUnknownSshHostKeyError(message);
          if (unknownHostKey && connection.sshStrictHostKey) {
            const confirmed = await confirm({
              title: t("workspaceTerminals.trustHostKeyTitle"),
              message: t("workspaceTerminals.trustHostKeyMessage", {
                host: unknownHostKey.host,
                port: unknownHostKey.port,
                keyType: unknownHostKey.keyType,
                fingerprint: unknownHostKey.fingerprintSha256,
              }),
              confirmText: t("workspaceTerminals.trustAndRetry"),
              cancelText: t("common.cancel"),
            });
            if (!confirmed) {
              throw new Error(t("workspaceTerminals.trustCanceled"));
            }

            const { approveSshKnownHost } = await import(
              "@services/api/ssh-known-hosts"
            );
            ensureApiSuccess(await approveSshKnownHost(unknownHostKey));
            toast.success(t("workspaceTerminals.trustedReconnect"));
            try {
              workspaceSession = await openWorkspace();
            } catch (retryError) {
              if (!canRetrySshPassword || !isSshAuthenticationFailure(retryError)) {
                throw retryError;
              }
              workspaceSession = await retryOnSshAuthFailure(
                openWorkspace,
                async (_result, retry) => {
                  if (retry.remember) {
                    await persistSshPassword(nodeId, retry.password);
                  }
                },
              );
            }
          } else if (canRetrySshPassword && isSshAuthenticationFailure(error)) {
            workspaceSession = await retryOnSshAuthFailure(
              openWorkspace,
              async (_result, retry) => {
                if (retry.remember) {
                  await persistSshPassword(nodeId, retry.password);
                }
              },
            );
          } else {
            throw error;
          }
        }

        const transferRequired = hasWorkspaceProtocolCapability(
          protocol,
          "fileTransfer",
        );
        if (
          !workspaceSession.terminalSessionId ||
          (transferRequired && !workspaceSession.transferSessionId)
        ) {
          throw new Error(t("workspaceTerminals.shellSessionNotReady"));
        }

        patchWorkspaceTerminal(terminalId, (item) => ({
          ...item,
          protocol,
          kind: "terminal",
          workspaceSessionId: workspaceSession.workspaceSessionId,
          terminalSessionId: workspaceSession.terminalSessionId ?? undefined,
          transferSessionId: workspaceSession.transferSessionId ?? undefined,
          status: "connected",
          errorMessage: null,
          lastConnectedAt: Date.now(),
          lastHealthCheckAt: Date.now(),
          recoveryAttempts: 0,
          uiPaused: false,
        }));

        if (hasWorkspaceProtocolCapability(protocol, "workingDirectory")) {
          void refreshTerminalWorkingDirectory(
            terminalId,
            workspaceSession.terminalSessionId,
          ).catch(
            () => undefined,
          );
        }
      } catch (error) {
        const rawMessage =
          error instanceof Error
            ? error.message
            : t("workspaceTerminals.terminalConnectFailed");
        const message = humanizeConnectionError(rawMessage, {
          labels: connectionErrorLabels,
          protocol: errorContext?.protocol,
          host: errorContext?.host,
          port: errorContext?.port,
        });
        if (terminalId !== null) {
          patchWorkspaceTerminal(terminalId, (item) => ({
            ...item,
            workspaceSessionId: undefined,
            terminalSessionId: undefined,
            transferSessionId: undefined,
            status: "error",
            errorMessage: message,
            recoveryAttempts: (item.recoveryAttempts ?? 0) + 1,
          }));
        }
        toast.error(message);
      } finally {
        if (!duplicate) {
          connectingNodeIdsRef.current.delete(nodeId);
        }
      }
    },
    [
      activeTerminal,
      confirm,
      ensureTerminal,
      persistSshPassword,
      reconnect,
      refreshTerminalWorkingDirectory,
      retryOnSshAuthFailure,
      connectionErrorLabels,
      setWorkspaceState,
      t,
      terminals,
    ],
  );

  const closeWorkspaceSession = useCallback(
    async (terminal: TerminalTab) => {
      const workspaceSessionId = getWorkspaceSessionId(terminal);
      if (workspaceSessionId && isTerminalProtocol(terminal.protocol)) {
        await closeWorkspace(workspaceSessionId);
      }
    },
    [closeWorkspace],
  );

  const disconnectTerminalSession = useCallback(
    async (terminal: TerminalTab) => {
      const workspaceSessionId = getWorkspaceSessionId(terminal);
      if (workspaceSessionId && isTerminalProtocol(terminal.protocol)) {
        await disconnectTerminal(workspaceSessionId);
      }
    },
    [disconnectTerminal],
  );

  const reconnectWorkspaceSession = useCallback(
    async (
      terminal: TerminalTab,
      options: { interactive?: boolean } = {},
    ) => {
      const workspaceSessionId = getWorkspaceSessionId(terminal);
      if (!workspaceSessionId) {
        throw new Error(t("workspaceTerminals.shellSessionNotReady"));
      }
      const interactive = options.interactive === true;
      try {
        return await reconnect(workspaceSessionId);
      } catch (error) {
        if (
          !interactive ||
          !terminal.protocol ||
          !isSshAuthenticationFailure(error)
        ) {
          throw error;
        }
        const { getConnection } = await import("@services/api/connections");
        const node = ensureApiValue(await getConnection(terminal.nodeId));
        if (
          node.kind !== "config" ||
          !supportsSshPasswordRetry(node.protocol, node.sshAuthMode)
        ) {
          throw error;
        }
        return retryOnSshAuthFailure(
          async (passwordOverride) =>
            reconnect(workspaceSessionId, passwordOverride),
          async (_result, retry) => {
            if (retry.remember) {
              await persistSshPassword(terminal.nodeId, retry.password);
            }
          },
        );
      }
    },
    [persistSshPassword, reconnect, retryOnSshAuthFailure, t],
  );

  return {
    activeMonitorSessionId,
    activeTerminal,
    activeTerminalId,
    connectToTerminal,
    createLauncherTab,
    closeWorkspaceSession,
    disconnectTerminalSession,
    ensureTerminal,
    reconnectWorkspaceSession,
    refreshTerminalWorkingDirectory,
    setActiveTerminalId,
    terminals,
  };
}
