import type { AIAssistantToolRequest } from "./assistant-tool-protocol";

export type AIAssistantToolGuardResult = {
  allowed: boolean;
  reason?: string;
  requiresConfirm?: boolean;
};

const READ_DATA_WHITELIST = new Set(["workspace", "connections", "tasks", "scripts", "settings"]);
const APPLY_CHANGES_WHITELIST = new Set(["draft", "settings-config"]);

export function guardAIAssistantTool(request: AIAssistantToolRequest): AIAssistantToolGuardResult {
  if (request.name === "readPageContent") {
    return { allowed: true };
  }

  if (request.name === "readData") {
    const resource = String(request.payload?.resource ?? "").trim();
    if (!resource || !READ_DATA_WHITELIST.has(resource)) {
      return { allowed: false, reason: `Resource "${resource || "unknown"}" is not in read whitelist.` };
    }
    return { allowed: true };
  }

  if (request.name === "applyChanges") {
    const target = String(request.payload?.target ?? "").trim();
    if (!target || !APPLY_CHANGES_WHITELIST.has(target)) {
      return { allowed: false, reason: `Target "${target || "unknown"}" is not in write whitelist.` };
    }
    if (target === "settings-config") {
      const patch = request.payload?.patch;
      if (!patch || typeof patch !== "object") {
        return { allowed: false, reason: "settings-config patch is required." };
      }
    }
    if (!request.confirm) {
      return { allowed: true, requiresConfirm: true };
    }
    return { allowed: true };
  }

  return { allowed: false, reason: "Unsupported tool." };
}
