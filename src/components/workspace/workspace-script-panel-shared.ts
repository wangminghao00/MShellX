import type { WorkspaceScriptNode } from "@models/workspace/workspace-script-tree-model";

export type WorkspaceScriptSessionTarget = {
  sessionId: string;
  label: string;
};

export type TreeEntry = {
  node: WorkspaceScriptNode;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
};

const ROOT_KEY = "__root__";
const MENU_MARGIN = 12;
const MENU_WIDTH = 172;
const MENU_HEIGHT = 170;

export function rootTreeKey() {
  return ROOT_KEY;
}

export function createScriptNodeId(prefix: string) {
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${random}`;
}

export function getScriptMenuPosition(x: number, y: number) {
  if (typeof window === "undefined") {
    return { left: x, top: y };
  }
  const maxLeft = Math.max(
    MENU_MARGIN,
    window.innerWidth - MENU_WIDTH - MENU_MARGIN,
  );
  const maxTop = Math.max(
    MENU_MARGIN,
    window.innerHeight - MENU_HEIGHT - MENU_MARGIN,
  );
  return {
    left: Math.min(Math.max(x, MENU_MARGIN), maxLeft),
    top: Math.min(Math.max(y, MENU_MARGIN), maxTop),
  };
}

export function normalizeScriptContent(content: string) {
  const normalized = content.replace(/\r\n/g, "\n");
  return normalized.endsWith("\n") ? normalized : `${normalized}\n`;
}
