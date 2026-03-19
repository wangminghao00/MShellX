import type { WorkspaceScriptNode } from "@models/workspace/workspace-script-tree-model";
import { isWorkspaceScriptNode } from "@models/workspace/workspace-script-tree-model";
import {
  readBrowserJson,
  writeBrowserJson,
} from "@services/client/browser-storage";

export const WORKSPACE_SCRIPT_TREE_STORAGE_KEY =
  "mshellx-workspace-script-tree-v1";

export function readWorkspaceScriptTreeStorage(): unknown {
  return readBrowserJson(WORKSPACE_SCRIPT_TREE_STORAGE_KEY);
}

export function writeWorkspaceScriptTreeStorage(nodes: WorkspaceScriptNode[]) {
  writeBrowserJson(WORKSPACE_SCRIPT_TREE_STORAGE_KEY, nodes);
}

export function readStoredWorkspaceNodes(): WorkspaceScriptNode[] {
  const parsed = readWorkspaceScriptTreeStorage();
  return Array.isArray(parsed) ? parsed.filter(isWorkspaceScriptNode) : [];
}

export function writeStoredWorkspaceNodes(nodes: WorkspaceScriptNode[]) {
  writeWorkspaceScriptTreeStorage(nodes);
}
