import type { PageContextSnapshot } from "@services/api/ai";
import {
  getWorkspaceRuntimeSessionId,
  getWorkspaceTerminalSessionId,
} from "@models/workspace/workspace-session";
import { listConnections } from "@services/api/connections";
import { ensureApiArray } from "@services/client/tauri-client";
import { listScripts } from "@services/api/scripts";
import { listSchedulerTasks } from "@services/api/scheduler";
import { getAppConfig } from "@stores/config/config-snapshot";
import { getWorkspaceStateSnapshot } from "@stores/workspace/workspace-snapshot";

export type PageContextPayload = {
  pageId: string;
  title: string;
  summary?: string;
  data?: Record<string, unknown>;
};

export type PageContextAdapter = () => PageContextPayload | Promise<PageContextPayload>;

const registry = new Map<string, PageContextAdapter>();

export function registerPageContextAdapter(pageId: string, adapter: PageContextAdapter) {
  registry.set(pageId, adapter);
  return () => registry.delete(pageId);
}

function resolveWorkspaceContext(fallbackTitle: string): PageContextPayload {
  const workspace = getWorkspaceStateSnapshot();
  const terminals = workspace.terminals;
  const activeTerminal = workspace.activeTerminalId === null
    ? null
    : terminals.find((item) => item.id === workspace.activeTerminalId) ?? null;

  return {
    pageId: "workspace",
    title: fallbackTitle,
    summary: "Workspace terminal and remote operation overview.",
    data: {
      terminalsCount: terminals.length,
      activeTerminalId: workspace.activeTerminalId,
      activeTerminalNode: activeTerminal?.nodeName ?? null,
      activeProtocol: activeTerminal?.protocol ?? null,
      activeKind: activeTerminal?.kind ?? null,
      activeSessionId: getWorkspaceRuntimeSessionId(activeTerminal),
      activeTerminalSessionId: getWorkspaceTerminalSessionId(activeTerminal),
    },
  };
}

async function resolveConnectionsContext(fallbackTitle: string): Promise<PageContextPayload> {
  const nodes = ensureApiArray(await listConnections());
  const folderCount = nodes.filter((item) => item.kind === "folder").length;
  const connectionCount = nodes.filter((item) => item.kind === "config").length;

  return {
    pageId: "connections",
    title: fallbackTitle,
    summary: "Connection topology and endpoint summary.",
    data: {
      totalNodes: nodes.length,
      folderCount,
      connectionCount,
    },
  };
}

async function resolveScriptsContext(fallbackTitle: string): Promise<PageContextPayload> {
  const scripts = await listScripts();

  return {
    pageId: "scripts",
    title: fallbackTitle,
    summary: "Script library and command batch summary.",
    data: {
      scriptsCount: scripts.length,
      latestScript: scripts[0]?.name ?? null,
    },
  };
}

async function resolveTasksContext(fallbackTitle: string): Promise<PageContextPayload> {
  const tasks = ensureApiArray(await listSchedulerTasks());

  return {
    pageId: "tasks",
    title: fallbackTitle,
    summary: "Scheduled workflow status and queue summary.",
    data: {
      tasksCount: tasks.length,
      enabledCount: tasks.filter((item) => item.enabled).length,
    },
  };
}

function resolveSettingsContext(fallbackTitle: string): PageContextPayload {
  const config = getAppConfig();
  return {
    pageId: "settings",
    title: fallbackTitle,
    summary: "Global theme, terminal, and shell preference summary.",
    data: {
      theme: config.theme,
      language: config.language,
      aiEntryEnabled: config.aiAssistantEnabled,
    },
  };
}

async function resolveBuiltInPageContext(pageId: string, fallbackTitle: string): Promise<PageContextPayload | null> {
  if (pageId === "workspace" || pageId.startsWith("workspace/")) {
    return resolveWorkspaceContext(fallbackTitle);
  }
  if (pageId === "connections" || pageId.startsWith("connections/")) {
    return await resolveConnectionsContext(fallbackTitle);
  }
  if (pageId === "scripts" || pageId.startsWith("scripts/")) {
    return await resolveScriptsContext(fallbackTitle);
  }
  if (pageId === "tasks" || pageId.startsWith("tasks/")) {
    return await resolveTasksContext(fallbackTitle);
  }
  if (pageId === "settings" || pageId.startsWith("settings/")) {
    return resolveSettingsContext(fallbackTitle);
  }
  if (pageId === "home") {
    return {
      pageId: "home",
      title: fallbackTitle,
      summary: "Global launcher and navigation hub.",
      data: {},
    };
  }
  return null;
}

export async function resolveCurrentPageContext(
  pageId: string,
  fallbackTitle: string,
): Promise<PageContextPayload> {
  const adapter = registry.get(pageId);
  if (adapter) {
    return adapter();
  }

  const builtIn = await resolveBuiltInPageContext(pageId, fallbackTitle);
  if (builtIn) {
    return builtIn;
  }

  return {
    pageId,
    title: fallbackTitle,
    summary: "No page-specific adapter registered yet.",
    data: {},
  };
}

export async function buildPageContextSnapshot(
  pagePath: string,
  pageTitle: string,
  activeSessionId?: string | null,
): Promise<PageContextSnapshot> {
  const pageId = pagePath.replace(/^\//, "") || "home";
  const context = await resolveCurrentPageContext(pageId, pageTitle);
  return {
    pageId: context.pageId,
    pagePath,
    pageTitle: context.title,
    summary: context.summary ?? "",
    activeSessionId: activeSessionId ?? null,
    selectedEntity: {},
    data: context.data ?? {},
  };
}


