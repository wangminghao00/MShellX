import type {
  PageActionDescriptor,
  PageActionRequest,
  PageContextSnapshot,
} from "@services/api/ai";
import {
  createConnectionFolder,
  deleteConnection,
  listConnections,
} from "@services/api/connections";
import {
  createScript,
  deleteScript,
  listScripts,
  updateScript,
} from "@services/api/scripts";
import {
  listSchedulerTasks,
  removeSchedulerTask,
  runSchedulerTaskNow,
} from "@services/api/scheduler";
import {
  getTerminalSessionSnapshot,
  type TerminalEventPayload,
} from "@services/api/terminal";
import { ensureApiArray, ensureApiSuccess, ensureApiValue } from "@services/client/tauri-client";
import { appWebSocketClient } from "@services/client/app-websocket-client";
import {
  getWorkspaceRuntimeSessionId,
  getWorkspaceTerminalSessionId,
} from "@models/workspace/workspace-session";
import { getAppConfig } from "@stores/config/config-snapshot";
import { getWorkspaceStateSnapshot } from "@stores/workspace/workspace-snapshot";
import { useAIAssistantStore } from "@stores/assistant/use-ai-assistant-store";

export type PageContextPayload = {
  pageId: string;
  title: string;
  summary?: string;
  selectedEntity?: Record<string, unknown>;
  activeTarget?: Record<string, unknown>;
  availableActions?: PageActionDescriptor[];
  data?: Record<string, unknown>;
  contextVersion?: string;
};

type AiPageAdapter = {
  buildContext: (pagePath: string, fallbackTitle: string) => Promise<PageContextPayload> | PageContextPayload;
  dispatchAction?: (actionKey: string, payload: unknown) => Promise<unknown>;
};

type NavigationDispatcher = (path: string) => Promise<void> | void;
type DesktopActionDispatcher = (
  actionKey: string,
  payload: unknown,
) => Promise<unknown> | unknown;

const adapters = new Map<string, AiPageAdapter>();
let navigationDispatcher: NavigationDispatcher | null = null;
let desktopDispatcher: DesktopActionDispatcher | null = null;
let desktopSessionSnapshot: {
  sessionId: string;
  protocol: "vnc" | "rdp";
} | null = null;

const WORKSPACE_ACTIONS: PageActionDescriptor[] = [
  {
    key: "workspace.terminal.sendText",
    title: "发送终端文本",
    description: "向当前可见终端写入原始文本。",
    mutating: true,
  },
  {
    key: "workspace.terminal.sendLine",
    title: "执行终端命令",
    description: "向当前可见终端写入一行命令并换行。",
    mutating: true,
  },
];

const DESKTOP_ACTIONS: PageActionDescriptor[] = [
  {
    key: "desktop.refresh",
    title: "刷新桌面会话",
    description: "触发当前桌面会话刷新。",
    mutating: false,
  },
  {
    key: "desktop.togglePause",
    title: "暂停或继续桌面会话",
    description: "切换当前桌面会话暂停状态。",
    mutating: true,
  },
  {
    key: "desktop.sendCommand",
    title: "发送桌面指令",
    description: "向当前桌面会话发送结构化控制命令。",
    mutating: true,
  },
];

const CONNECTION_ACTIONS: PageActionDescriptor[] = [
  {
    key: "connections.refresh",
    title: "刷新连接列表",
    description: "重新读取连接树。",
    mutating: false,
  },
  {
    key: "connections.createFolder",
    title: "新建连接分组",
    description: "创建新的连接分组。",
    mutating: true,
  },
  {
    key: "connections.deleteNode",
    title: "删除连接节点",
    description: "删除指定连接或分组。",
    mutating: true,
  },
];

const SCRIPT_ACTIONS: PageActionDescriptor[] = [
  {
    key: "scripts.list",
    title: "列出脚本",
    description: "读取当前脚本列表。",
    mutating: false,
  },
  {
    key: "scripts.create",
    title: "创建脚本",
    description: "创建脚本记录。",
    mutating: true,
  },
  {
    key: "scripts.update",
    title: "更新脚本",
    description: "更新脚本名称、类型或内容。",
    mutating: true,
  },
  {
    key: "scripts.delete",
    title: "删除脚本",
    description: "删除脚本记录。",
    mutating: true,
  },
];

const TASK_ACTIONS: PageActionDescriptor[] = [
  {
    key: "tasks.list",
    title: "列出任务",
    description: "读取调度任务列表。",
    mutating: false,
  },
  {
    key: "tasks.runNow",
    title: "立即运行任务",
    description: "立刻执行指定任务。",
    mutating: true,
  },
  {
    key: "tasks.delete",
    title: "删除任务",
    description: "删除指定任务。",
    mutating: true,
  },
];

const HOME_ACTIONS: PageActionDescriptor[] = [
  {
    key: "home.navigate",
    title: "导航到页面",
    description: "切换到目标主页面。",
    mutating: false,
  },
];

const SETTINGS_ACTIONS: PageActionDescriptor[] = [
  {
    key: "settings.navigate",
    title: "切换设置页",
    description: "切换到目标设置分组页面。",
    mutating: false,
  },
];

const TERMINAL_CAPTURE_TIMEOUT_MS = 3200;
const TERMINAL_CAPTURE_POLL_MS = 160;
const TERMINAL_CAPTURE_IDLE_MS = 420;
const TERMINAL_CAPTURE_MAX_CHARS = 6000;

function normalizePageId(pagePath: string) {
  return pagePath.replace(/^\//, "") || "home";
}

function currentPageId() {
  return normalizePageId(useAIAssistantStore.getState().context.pagePath || "/");
}

function ensurePageIsActive(pageId: string) {
  const active = currentPageId();
  const activeRoot = active.split("/")[0];
  const requestedRoot = pageId.split("/")[0];
  if (active !== pageId && activeRoot !== requestedRoot) {
    throw new Error(
      `Action page mismatch: current page is \`${active}\`, requested page is \`${pageId}\``,
    );
  }
}

function parsePayloadObject(payload: unknown) {
  return payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
}

function readString(payload: Record<string, unknown>, key: string) {
  const value = payload[key];
  return typeof value === "string" ? value.trim() : "";
}

function resolveWorkspaceTarget() {
  const workspace = getWorkspaceStateSnapshot();
  const terminals = workspace.terminals;
  const activeTerminal =
    workspace.activeTerminalId === null
      ? null
      : terminals.find((item) => item.id === workspace.activeTerminalId) ?? null;
  const terminalSessionId = getWorkspaceTerminalSessionId(activeTerminal);
  return {
    activeTerminal,
    terminalSessionId,
    runtimeSessionId: getWorkspaceRuntimeSessionId(activeTerminal),
    terminalsCount: terminals.length,
  };
}

function maxTerminalSeq(events: TerminalEventPayload[]) {
  return events.reduce((max, event) => Math.max(max, event.seq), 0);
}

function normalizeTerminalText(value: string) {
  return value.replace(/\r\n/g, "\n");
}

function truncateText(value: string, maxChars: number) {
  if (value.length <= maxChars) {
    return value;
  }
  return `${value.slice(0, maxChars)}...`;
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

async function captureTerminalDelta(sessionId: string, baselineSeq: number) {
  const start = Date.now();
  const deadline = start + TERMINAL_CAPTURE_TIMEOUT_MS;
  let latestEvents: TerminalEventPayload[] = [];
  let latestSeq = baselineSeq;
  let lastChangeAt = start;

  while (Date.now() < deadline) {
    const snapshot = ensureApiValue(await getTerminalSessionSnapshot(sessionId));
    const nextEvents = snapshot.events.filter((event) => event.seq > baselineSeq);
    if (nextEvents.length > 0) {
      latestEvents = nextEvents;
      const currentMaxSeq = maxTerminalSeq(nextEvents);
      if (currentMaxSeq > latestSeq) {
        latestSeq = currentMaxSeq;
        lastChangeAt = Date.now();
      }
      if (Date.now() - lastChangeAt >= TERMINAL_CAPTURE_IDLE_MS) {
        break;
      }
    }
    await sleep(TERMINAL_CAPTURE_POLL_MS);
  }

  const outputEvents = latestEvents.filter(
    (event) => event.kind === "stdout" || event.kind === "stderr",
  );
  const outputText = truncateText(
    outputEvents.map((event) => normalizeTerminalText(event.data)).join(""),
    TERMINAL_CAPTURE_MAX_CHARS,
  );

  return {
    lastSeq: latestSeq,
    timedOut: Date.now() >= deadline,
    eventsCount: latestEvents.length,
    outputEventsCount: outputEvents.length,
    outputText,
  };
}

async function dispatchWorkspaceAction(actionKey: string, payload: unknown) {
  const target = resolveWorkspaceTarget();
  if (!target.terminalSessionId) {
    throw new Error("No active workspace terminal session is available");
  }
  const sessionId = target.terminalSessionId;
  const input = parsePayloadObject(payload);
  if (actionKey === "workspace.terminal.sendText") {
    const text = readString(input, "text");
    if (!text) {
      throw new Error("workspace.terminal.sendText requires non-empty payload.text");
    }
    const beforeSnapshot = ensureApiValue(await getTerminalSessionSnapshot(sessionId));
    const baselineSeq = maxTerminalSeq(beforeSnapshot.events);

    await appWebSocketClient.sendTerminalWrite(sessionId, text);
    const capture = await captureTerminalDelta(sessionId, baselineSeq);

    return {
      sessionId,
      bytes: text.length,
      sent: text,
      terminalLastSeq: capture.lastSeq,
      terminalEventCount: capture.eventsCount,
      terminalOutputEventCount: capture.outputEventsCount,
      terminalOutputCaptured: capture.outputEventsCount > 0,
      terminalOutput: capture.outputText,
      terminalOutputCaptureTimedOut: capture.timedOut,
    };
  }
  if (actionKey === "workspace.terminal.sendLine") {
    const command = readString(input, "command");
    if (!command) {
      throw new Error("workspace.terminal.sendLine requires non-empty payload.command");
    }
    const beforeSnapshot = ensureApiValue(await getTerminalSessionSnapshot(sessionId));
    const baselineSeq = maxTerminalSeq(beforeSnapshot.events);

    const line = `${command}\n`;
    await appWebSocketClient.sendTerminalWrite(sessionId, line);
    const capture = await captureTerminalDelta(sessionId, baselineSeq);

    return {
      sessionId,
      bytes: line.length,
      command,
      terminalLastSeq: capture.lastSeq,
      terminalEventCount: capture.eventsCount,
      terminalOutputEventCount: capture.outputEventsCount,
      terminalOutputCaptured: capture.outputEventsCount > 0,
      terminalOutput: capture.outputText,
      terminalOutputCaptureTimedOut: capture.timedOut,
    };
  }
  throw new Error(`Unsupported workspace action \`${actionKey}\``);
}

async function dispatchDesktopAction(actionKey: string, payload: unknown) {
  if (!desktopDispatcher) {
    throw new Error("Desktop action dispatcher is unavailable on current page");
  }
  return desktopDispatcher(actionKey, payload);
}

async function dispatchConnectionsAction(actionKey: string, payload: unknown) {
  const input = parsePayloadObject(payload);
  if (actionKey === "connections.refresh") {
    const nodes = ensureApiArray(await listConnections());
    return { total: nodes.length };
  }
  if (actionKey === "connections.createFolder") {
    const name = readString(input, "name");
    if (!name) {
      throw new Error("connections.createFolder requires payload.name");
    }
    const parentId = readString(input, "parentId") || null;
    const node = await createConnectionFolder({ parentId, name }).then(ensureApiValue);
    return { id: node.id, name: node.name, parentId };
  }
  if (actionKey === "connections.deleteNode") {
    const id = readString(input, "id");
    if (!id) {
      throw new Error("connections.deleteNode requires payload.id");
    }
    await deleteConnection(id).then(ensureApiSuccess);
    return { id, deleted: true };
  }
  throw new Error(`Unsupported connections action \`${actionKey}\``);
}

async function dispatchScriptsAction(actionKey: string, payload: unknown) {
  const input = parsePayloadObject(payload);
  if (actionKey === "scripts.list") {
    const scripts = await listScripts();
    return { total: scripts.length };
  }
  if (actionKey === "scripts.create") {
    const name = readString(input, "name");
    if (!name) {
      throw new Error("scripts.create requires payload.name");
    }
    const type = readString(input, "type") || "shell";
    const content = readString(input, "content");
    const commands = content
      ? content.split(/\r?\n/).map((item) => item.trim()).filter(Boolean)
      : [];
    const now = Date.now();
    const created = await createScript({
      id:
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `ai-script-${now}`,
      name,
      type: type === "workflow" ? "workflow" : "shell",
      commands,
      createdAt: now,
      updatedAt: now,
    });
    return { id: created.id, name: created.name };
  }
  if (actionKey === "scripts.update") {
    const id = readString(input, "id");
    if (!id) {
      throw new Error("scripts.update requires payload.id");
    }
    const patch: { name?: string; type?: "shell" | "workflow"; commands?: string[] } = {};
    const name = readString(input, "name");
    if (name) {
      patch.name = name;
    }
    const type = readString(input, "type");
    if (type === "shell" || type === "workflow") {
      patch.type = type;
    }
    const content = readString(input, "content");
    if (content) {
      patch.commands = content
        .split(/\r?\n/)
        .map((item) => item.trim())
        .filter(Boolean);
    }
    const updated = await updateScript(id, patch);
    return { id: updated.id, name: updated.name };
  }
  if (actionKey === "scripts.delete") {
    const id = readString(input, "id");
    if (!id) {
      throw new Error("scripts.delete requires payload.id");
    }
    await deleteScript(id);
    return { id, deleted: true };
  }
  throw new Error(`Unsupported scripts action \`${actionKey}\``);
}

async function dispatchTasksAction(actionKey: string, payload: unknown) {
  const input = parsePayloadObject(payload);
  if (actionKey === "tasks.list") {
    const tasks = ensureApiArray(await listSchedulerTasks());
    return { total: tasks.length };
  }
  if (actionKey === "tasks.runNow") {
    const id = readString(input, "id");
    if (!id) {
      throw new Error("tasks.runNow requires payload.id");
    }
    await runSchedulerTaskNow(id).then(ensureApiSuccess);
    return { id, started: true };
  }
  if (actionKey === "tasks.delete") {
    const id = readString(input, "id");
    if (!id) {
      throw new Error("tasks.delete requires payload.id");
    }
    await removeSchedulerTask(id).then(ensureApiSuccess);
    return { id, deleted: true };
  }
  throw new Error(`Unsupported tasks action \`${actionKey}\``);
}

async function dispatchNavigationAction(actionKey: string, payload: unknown, prefix = "") {
  if (!navigationDispatcher) {
    throw new Error("Navigation dispatcher is unavailable");
  }
  const input = parsePayloadObject(payload);
  const path = readString(input, "path");
  if (!path) {
    throw new Error(`${actionKey} requires payload.path`);
  }
  const resolved = prefix ? `${prefix}${path.replace(/^\//, "")}` : path;
  await navigationDispatcher(resolved.startsWith("/") ? resolved : `/${resolved}`);
  return { path: resolved };
}

function ensureBuiltInAdapters() {
  if (adapters.size > 0) {
    return;
  }

  adapters.set("workspace", {
    buildContext: async (_pagePath, fallbackTitle) => {
      const target = resolveWorkspaceTarget();
      return {
        pageId: "workspace",
        title: fallbackTitle,
        summary: "Workspace terminal and runtime sessions.",
        selectedEntity: target.activeTerminal
          ? {
              terminalId: target.activeTerminal.id,
              terminalName: target.activeTerminal.nodeName,
              protocol: target.activeTerminal.protocol ?? "",
              nodeName: target.activeTerminal.nodeName ?? "",
            }
          : {},
        activeTarget: {
          terminalSessionId: target.terminalSessionId,
          runtimeSessionId: target.runtimeSessionId,
        },
        availableActions: WORKSPACE_ACTIONS,
        data: {
          terminalsCount: target.terminalsCount,
          activeTerminalId: target.activeTerminal?.id ?? null,
        },
        contextVersion: `workspace:${target.activeTerminal?.id ?? "none"}:${target.terminalsCount}`,
      };
    },
    dispatchAction: dispatchWorkspaceAction,
  });

  adapters.set("desktop", {
    buildContext: (_pagePath, fallbackTitle) => ({
      pageId: "desktop",
      title: fallbackTitle,
      summary: "Remote desktop interaction surface.",
      selectedEntity: desktopSessionSnapshot
        ? {
            sessionId: desktopSessionSnapshot.sessionId,
            protocol: desktopSessionSnapshot.protocol,
          }
        : {},
      activeTarget: desktopSessionSnapshot ?? {},
      availableActions: DESKTOP_ACTIONS,
      data: {
        connected: Boolean(desktopSessionSnapshot),
      },
      contextVersion: desktopSessionSnapshot
        ? `desktop:${desktopSessionSnapshot.sessionId}`
        : "desktop:none",
    }),
    dispatchAction: dispatchDesktopAction,
  });

  adapters.set("connections", {
    buildContext: async (_pagePath, fallbackTitle) => {
      const nodes = ensureApiArray(await listConnections());
      const folderCount = nodes.filter((item) => item.kind === "folder").length;
      const connectionCount = nodes.filter((item) => item.kind === "config").length;
      return {
        pageId: "connections",
        title: fallbackTitle,
        summary: "Connection topology and endpoint inventory.",
        selectedEntity: {},
        activeTarget: {},
        availableActions: CONNECTION_ACTIONS,
        data: {
          totalNodes: nodes.length,
          folderCount,
          connectionCount,
        },
        contextVersion: `connections:${nodes.length}:${folderCount}:${connectionCount}`,
      };
    },
    dispatchAction: dispatchConnectionsAction,
  });

  adapters.set("scripts", {
    buildContext: async (_pagePath, fallbackTitle) => {
      const scripts = await listScripts();
      return {
        pageId: "scripts",
        title: fallbackTitle,
        summary: "Script library management.",
        selectedEntity: {},
        activeTarget: {},
        availableActions: SCRIPT_ACTIONS,
        data: {
          scriptsCount: scripts.length,
          latestScript: scripts[0]?.name ?? null,
        },
        contextVersion: `scripts:${scripts.length}:${scripts[0]?.id ?? "none"}`,
      };
    },
    dispatchAction: dispatchScriptsAction,
  });

  adapters.set("tasks", {
    buildContext: async (_pagePath, fallbackTitle) => {
      const tasks = ensureApiArray(await listSchedulerTasks());
      return {
        pageId: "tasks",
        title: fallbackTitle,
        summary: "Scheduled task orchestration.",
        selectedEntity: {},
        activeTarget: {},
        availableActions: TASK_ACTIONS,
        data: {
          tasksCount: tasks.length,
          enabledCount: tasks.filter((item) => item.enabled).length,
        },
        contextVersion: `tasks:${tasks.length}`,
      };
    },
    dispatchAction: dispatchTasksAction,
  });

  adapters.set("settings", {
    buildContext: (_pagePath, fallbackTitle) => {
      const config = getAppConfig();
      return {
        pageId: "settings",
        title: fallbackTitle,
        summary: "Application settings.",
        selectedEntity: {},
        activeTarget: {},
        availableActions: SETTINGS_ACTIONS,
        data: {
          theme: config.theme,
          language: config.language,
        },
        contextVersion: `settings:${config.theme}:${config.language}`,
      };
    },
    dispatchAction: (actionKey, payload) => dispatchNavigationAction(actionKey, payload, "/settings/"),
  });

  adapters.set("home", {
    buildContext: (_pagePath, fallbackTitle) => ({
      pageId: "home",
      title: fallbackTitle,
      summary: "Global launcher and navigation hub.",
      selectedEntity: {},
      activeTarget: {},
      availableActions: HOME_ACTIONS,
      data: {},
      contextVersion: "home",
    }),
    dispatchAction: (actionKey, payload) => dispatchNavigationAction(actionKey, payload),
  });
}

function resolveAdapter(pageId: string) {
  ensureBuiltInAdapters();
  if (adapters.has(pageId)) {
    return adapters.get(pageId) ?? null;
  }
  const root = pageId.split("/")[0];
  return adapters.get(root) ?? null;
}

export function registerPageContextAdapter(pageId: string, adapter: AiPageAdapter) {
  adapters.set(pageId, adapter);
  return () => adapters.delete(pageId);
}

export function registerAiNavigationDispatcher(dispatcher: NavigationDispatcher | null) {
  navigationDispatcher = dispatcher;
  return () => {
    if (navigationDispatcher === dispatcher) {
      navigationDispatcher = null;
    }
  };
}

export function registerDesktopActionDispatcher(
  session: { sessionId: string; protocol: "vnc" | "rdp" } | null,
  dispatcher: DesktopActionDispatcher | null,
) {
  desktopSessionSnapshot = session;
  desktopDispatcher = dispatcher;
  return () => {
    if (desktopDispatcher === dispatcher) {
      desktopDispatcher = null;
    }
    if (
      session &&
      desktopSessionSnapshot &&
      desktopSessionSnapshot.sessionId === session.sessionId
    ) {
      desktopSessionSnapshot = null;
    }
  };
}

export async function resolveCurrentPageContext(
  pageId: string,
  pagePath: string,
  fallbackTitle: string,
): Promise<PageContextPayload> {
  const adapter = resolveAdapter(pageId);
  if (!adapter) {
    return {
      pageId,
      title: fallbackTitle,
      summary: "No page adapter is registered for current page.",
      selectedEntity: {},
      activeTarget: {},
      availableActions: [],
      data: {},
      contextVersion: `${pageId}:missing`,
    };
  }
  const context = await adapter.buildContext(pagePath, fallbackTitle);
  return {
    ...context,
    availableActions: context.availableActions ?? [],
    selectedEntity: context.selectedEntity ?? {},
    activeTarget: context.activeTarget ?? {},
    data: context.data ?? {},
    contextVersion: context.contextVersion ?? `${context.pageId}:${Date.now()}`,
  };
}

export async function buildPageContextSnapshot(
  pagePath: string,
  pageTitle: string,
  activeSessionId?: string | null,
): Promise<PageContextSnapshot> {
  const pageId = normalizePageId(pagePath);
  const context = await resolveCurrentPageContext(pageId, pagePath, pageTitle);
  return {
    pageId: context.pageId,
    pagePath,
    pageTitle: context.title,
    summary: context.summary ?? "",
    activeSessionId: activeSessionId ?? null,
    selectedEntity: context.selectedEntity ?? {},
    activeTarget: context.activeTarget ?? {},
    availableActions: context.availableActions ?? [],
    contextVersion: context.contextVersion ?? `${context.pageId}:${Date.now()}`,
    data: context.data ?? {},
  };
}

export async function dispatchAIPageAction(request: PageActionRequest) {
  ensurePageIsActive(request.pageId);
  const adapter = resolveAdapter(request.pageId);
  if (!adapter?.dispatchAction) {
    throw new Error(`No action adapter is registered for page \`${request.pageId}\``);
  }
  const context = await resolveCurrentPageContext(
    request.pageId,
    useAIAssistantStore.getState().context.pagePath,
    useAIAssistantStore.getState().context.pageTitle || "MShellX",
  );
  const supported = new Set((context.availableActions ?? []).map((item) => item.key));
  if (!supported.has(request.actionKey)) {
    throw new Error(
      `Action \`${request.actionKey}\` is not available on current page \`${request.pageId}\``,
    );
  }
  return adapter.dispatchAction(request.actionKey, request.payload);
}
