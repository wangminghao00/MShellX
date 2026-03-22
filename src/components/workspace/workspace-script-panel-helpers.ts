import type { WorkspaceScriptNode } from "@models/workspace/workspace-script-tree-model";

export type WorkspaceScriptSessionTarget = {
  sessionId: string;
  label: string;
};

export type WorkspaceScriptTreeMenuState = {
  x: number;
  y: number;
  targetId: string | null;
};

export type WorkspaceScriptInlineDraft = {
  kind: "folder" | "script";
  parentId: string | null;
  value: string;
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

export function buildWorkspaceScriptChildrenMap(nodes: WorkspaceScriptNode[]) {
  const map = new Map<string, WorkspaceScriptNode[]>();
  nodes.forEach((node) => {
    const key = node.parentId ?? ROOT_KEY;
    const siblings = map.get(key) ?? [];
    siblings.push(node);
    map.set(key, siblings);
  });

  map.forEach((siblings) => {
    siblings.sort((left, right) => {
      if (left.type !== right.type) return left.type === "folder" ? -1 : 1;
      return left.name.localeCompare(right.name, undefined, {
        sensitivity: "base",
      });
    });
  });

  return map;
}

export function buildWorkspaceScriptTreeEntries(
  childrenMap: Map<string, WorkspaceScriptNode[]>,
  expandedFolderIds: string[],
) {
  const result: TreeEntry[] = [];

  const walk = (parentKey: string, depth: number) => {
    const siblings = childrenMap.get(parentKey) ?? [];
    siblings.forEach((node) => {
      const children = childrenMap.get(node.id) ?? [];
      const hasChildren = children.length > 0;
      const expanded = expandedFolderIds.includes(node.id);
      result.push({ node, depth, hasChildren, expanded });
      if (node.type === "folder" && hasChildren && expanded) {
        walk(node.id, depth + 1);
      }
    });
  };

  walk(ROOT_KEY, 0);
  return result;
}

export function createWorkspaceScriptNodeId(prefix: string) {
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${random}`;
}

export function getWorkspaceScriptMenuPosition(x: number, y: number) {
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

export function normalizeWorkspaceScriptContent(content: string) {
  const normalized = content.replace(/\r\n/g, "\n");
  return normalized.endsWith("\n") ? normalized : `${normalized}\n`;
}
