import type { TranslateFn } from "@i18n/messages";
import type { WorkspaceScriptNode } from "@models/workspace/workspace-script-tree-model";
import { rootTreeKey, type TreeEntry } from "./workspace-script-panel-shared";

export function getWorkspaceScriptPanelLabels(t: TranslateFn) {
  return {
    emptyTree: t("workspaceScripts.emptyTree"),
    createFolder: t("workspaceScripts.newFolder"),
    createScript: t("workspaceScripts.newScript"),
    rename: t("workspaceScripts.rename"),
    remove: t("workspaceScripts.remove"),
    createFolderPrompt: t("workspaceScripts.createFolderPrompt"),
    createScriptPrompt: t("workspaceScripts.createScriptPrompt"),
    renamePrompt: t("workspaceFiles.renamePrompt"),
    deleteConfirm: t("workspaceScripts.deleteConfirm"),
    reset: t("workspaceScripts.reset"),
    save: t("workspaceScripts.save"),
    saveDone: t("workspaceScripts.saveDone"),
    samplesFolder: t("workspaceScripts.samplesFolder"),
    healthCheckSample: t("workspaceScripts.healthCheckSample"),
    sendScript: t("workspaceScripts.sendScript"),
    sendNoTarget: t("workspaceScripts.sendNoCurrent"),
    sendOnlyScript: t("workspaceScripts.sendOnlyScript"),
    sendEmpty: t("workspaceScripts.sendEmpty"),
    sendDone: t("workspaceScripts.sentCurrent"),
  };
}

export function buildWorkspaceScriptChildrenMap(nodes: WorkspaceScriptNode[]) {
  const map = new Map<string, WorkspaceScriptNode[]>();
  nodes.forEach((node) => {
    const key = node.parentId ?? rootTreeKey();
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

  walk(rootTreeKey(), 0);
  return result;
}
