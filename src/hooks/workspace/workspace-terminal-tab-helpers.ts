import type { WorkspaceTerminalTab } from "@models/workspace/workspace-model";
import { createTerminalSearchState } from "@models/workspace/workspace-terminal-search";

type TerminalTab = WorkspaceTerminalTab;

export function buildLauncherTab(id: number, title: string): TerminalTab {
  return {
    id,
    nodeId: `launcher-${id}`,
    nodeName: title,
    nodeIp: "",
    kind: "launcher",
    status: "idle",
    errorMessage: null,
    search: createTerminalSearchState(),
    commandHistory: [],
    uiPaused: false,
  };
}

export function createLauncherTabState(prev: TerminalTab[], title: string) {
  const nextTabId =
    prev.length > 0 ? Math.max(...prev.map((item) => item.id)) + 1 : 1;
  return {
    nextTabId,
    nextTabs: [...prev, buildLauncherTab(nextTabId, title)],
  };
}

export function ensureTerminalState(
  prev: TerminalTab[],
  nodeId: string,
  nodeName: string,
  nodeIp: string,
  options: {
    reuseExisting?: boolean;
    replaceTabId?: number | null;
  } = {},
) {
  const replaceTarget =
    options.replaceTabId !== null && options.replaceTabId !== undefined
      ? prev.find(
          (item) => item.id === options.replaceTabId && item.kind === "launcher",
        ) ?? null
      : null;

  if (replaceTarget) {
    return {
      nextTabId: replaceTarget.id,
      nextTabs: prev.map((item): TerminalTab =>
        item.id === replaceTarget.id
          ? {
              ...item,
              nodeId,
              nodeName,
              nodeIp,
              protocol: undefined,
              kind: "terminal" as const,
              workspaceSessionId: undefined,
              terminalSessionId: undefined,
              transferSessionId: undefined,
              status: "idle" as const,
              errorMessage: null,
              cwdPath: undefined,
              homePath: undefined,
              lastHealthCheckAt: undefined,
              lastConnectedAt: undefined,
              recoveryAttempts: 0,
              search: item.search ?? createTerminalSearchState(),
              commandHistory: item.commandHistory ?? [],
              uiPaused: false,
            }
          : item,
      ),
    };
  }

  const existing = options.reuseExisting
    ? prev.find((item) => item.kind !== "launcher" && item.nodeId === nodeId) ?? null
    : null;
  if (existing) {
    return {
      nextTabId: existing.id,
      nextTabs: prev.map((item): TerminalTab =>
        item.id === existing.id
          ? {
              ...item,
              nodeName,
              nodeIp,
              protocol: item.protocol,
              kind: (item.kind ?? "terminal") as TerminalTab["kind"],
              status: item.status ?? "idle",
              errorMessage: item.errorMessage ?? null,
              search: item.search ?? createTerminalSearchState(),
              commandHistory: item.commandHistory ?? [],
              uiPaused: item.uiPaused ?? false,
            }
          : item,
      ),
    };
  }

  const nextTabId =
    prev.length > 0 ? Math.max(...prev.map((item) => item.id)) + 1 : 1;
  return {
    nextTabId,
    nextTabs: [
      ...prev,
      {
        id: nextTabId,
        nodeId,
        nodeName,
        nodeIp,
        kind: "terminal" as const,
        workspaceSessionId: undefined,
        terminalSessionId: undefined,
        transferSessionId: undefined,
        status: "idle" as const,
        errorMessage: null,
        search: createTerminalSearchState(),
        commandHistory: [],
        uiPaused: false,
      },
    ],
  };
}
