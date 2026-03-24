import {
  getWorkspaceRuntimeSessionId,
  getWorkspaceTerminalSessionId,
} from "@models/workspace/workspace-session";
import { listConnections } from "@services/api/connections";
import { ensureApiArray } from "@services/client/tauri-client";
import { listScripts } from "@services/api/scripts";
import { listSchedulerTasks } from "@services/api/scheduler";
import { getAppConfig, updateAppConfig } from "@stores/config/config-snapshot";
import { getWorkspaceStateSnapshot } from "@stores/workspace/workspace-snapshot";
import type { AppConfig, AIAssistantDefaultScope } from "@models/config";
import {
  getAIAssistantDraftStorageKey,
  writeAIAssistantDraft,
} from "@services/ai/assistant-draft-storage";
import { guardAIAssistantTool } from "@services/ai/assistant-tool-guards";
import { resolveCurrentPageContext } from "./page-context-adapter";
import type { AIAssistantToolRequest, AIAssistantToolResponse } from "@services/ai/assistant-tool-protocol";

function readMainContent() {
  if (typeof document === "undefined") {
    return "";
  }

  const main = document.querySelector("main");
  const source = main ?? document.body;
  const raw = source?.textContent ?? "";
  return raw.replace(/\s+/g, " ").trim().slice(0, 6000);
}

function buildApplyPreview(request: AIAssistantToolRequest) {
  const target = String(request.payload?.target ?? "");
  if (target === "draft") {
    const value = String(request.payload?.value ?? "");
    const preview = value.length > 220 ? `${value.slice(0, 220)}...` : value;
    return `Target: draft\nAction: write local draft\nSize: ${value.length} chars\nPreview:\n${preview}`;
  }

  if (target === "settings-config") {
    const patch = request.payload?.patch;
    if (!patch || typeof patch !== "object") {
      return "Target: settings-config\nAction: invalid patch";
    }
    return `Target: settings-config\nAction: update config\nPatch:\n${JSON.stringify(patch, null, 2)}`;
  }

  return "Unsupported apply target.";
}

function sanitizeSettingsPatch(rawPatch: unknown): Partial<AppConfig> {
  if (!rawPatch || typeof rawPatch !== "object") return {};
  const patch = rawPatch as Record<string, unknown>;
  const next: Partial<AppConfig> = {};

  if (typeof patch.aiAssistantEnabled === "boolean") {
    next.aiAssistantEnabled = patch.aiAssistantEnabled;
  }
  if (typeof patch.aiAssistantModel === "string" && patch.aiAssistantModel.trim()) {
    next.aiAssistantModel = patch.aiAssistantModel.trim();
  }
  if (typeof patch.aiAssistantAgent === "string" && patch.aiAssistantAgent.trim()) {
    next.aiAssistantAgent = patch.aiAssistantAgent.trim();
  }
  if (typeof patch.aiAssistantDefaultScope === "string") {
    const scope = patch.aiAssistantDefaultScope as AIAssistantDefaultScope;
    if (scope === "current-page" || scope === "workspace" || scope === "global") {
      next.aiAssistantDefaultScope = scope;
    }
  }
  if (Array.isArray(patch.aiAssistantSkills)) {
    const skills = patch.aiAssistantSkills
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim())
      .filter(Boolean);
    if (skills.length > 0) {
      next.aiAssistantSkills = Array.from(new Set(skills));
    }
  }

  return next;
}

export async function runAIAssistantTool(request: AIAssistantToolRequest): Promise<AIAssistantToolResponse> {
  const guard = guardAIAssistantTool(request);
  if (!guard.allowed) {
    return {
      ok: false,
      name: request.name,
      error: guard.reason ?? "Blocked by tool guard.",
    };
  }

  if (guard.requiresConfirm) {
    return {
      ok: false,
      name: request.name,
      requiresConfirm: true,
      preview: request.name === "applyChanges" ? buildApplyPreview(request) : "This write action requires explicit confirmation.",
      error: "Confirmation required.",
    };
  }

  if (request.name === "readPageContent") {
    const pageId = String(request.payload?.pageId ?? "unknown");
    const title =
      (typeof document !== "undefined" && document.title) ? document.title : "MShellX";
    const context = await resolveCurrentPageContext(pageId, title);
    return {
      ok: true,
      name: request.name,
      data: {
        context,
        text: readMainContent(),
      },
    };
  }

  if (request.name === "readData") {
    const resource = String(request.payload?.resource ?? "").trim();
    if (resource === "workspace") {
      const workspace = getWorkspaceStateSnapshot();
      return {
        ok: true,
        name: request.name,
        data: {
          resource,
          terminals: workspace.terminals.map((item) => ({
            id: item.id,
            nodeName: item.nodeName,
            nodeIp: item.nodeIp,
            protocol: item.protocol ?? null,
            kind: item.kind ?? null,
            status: item.status ?? "idle",
            sessionId: getWorkspaceRuntimeSessionId(item),
            terminalSessionId: getWorkspaceTerminalSessionId(item),
          })),
          activeTerminalId: workspace.activeTerminalId,
        },
      };
    }

    if (resource === "connections") {
      const nodes = ensureApiArray(await listConnections());
      return {
        ok: true,
        name: request.name,
        data: {
          resource,
          totalNodes: nodes.length,
          folders: nodes.filter((item) => item.kind === "folder").length,
          connections: nodes.filter((item) => item.kind === "config").length,
          sample: nodes.slice(0, 20),
        },
      };
    }

    if (resource === "scripts") {
      const scripts = await listScripts();
      return {
        ok: true,
        name: request.name,
        data: {
          resource,
          count: scripts.length,
          sample: scripts.slice(0, 20),
        },
      };
    }

    if (resource === "tasks") {
      const tasks = ensureApiArray(await listSchedulerTasks());
      return {
        ok: true,
        name: request.name,
        data: {
          resource,
          count: tasks.length,
          enabledCount: tasks.filter((item) => item.enabled).length,
          sample: tasks.slice(0, 20),
        },
      };
    }

    if (resource === "settings") {
      const config = getAppConfig();
      return {
        ok: true,
        name: request.name,
        data: {
          resource,
          config,
        },
      };
    }

    return {
      ok: false,
      name: request.name,
      error: `Unsupported readData resource: ${resource || "unknown"}.`,
    };
  }

  if (request.name === "applyChanges") {
    const target = String(request.payload?.target ?? "").trim();
    if (target === "draft") {
      const value = String(request.payload?.value ?? "");
      try {
        const record = await writeAIAssistantDraft(value);
        return {
          ok: true,
          name: request.name,
          data: {
            target,
            result: `Draft content has been stored under key ${getAIAssistantDraftStorageKey()}.`,
            length: value.length,
            updatedAt: record.updatedAt,
          },
        };
      } catch (error) {
        return {
          ok: false,
          name: request.name,
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }

    if (target === "settings-config") {
      const patch = sanitizeSettingsPatch(request.payload?.patch);
      if (Object.keys(patch).length === 0) {
        return {
          ok: false,
          name: request.name,
          error: "No valid settings patch fields found.",
        };
      }
      updateAppConfig(patch);
      return {
        ok: true,
        name: request.name,
        data: {
          target,
          result: "Settings patch applied.",
          patch,
        },
      };
    }

    return {
      ok: false,
      name: request.name,
      error: `Unsupported applyChanges target: ${target || "unknown"}.`,
    };
  }

  return {
    ok: false,
    name: request.name,
    error: "Unsupported tool.",
  };
}


