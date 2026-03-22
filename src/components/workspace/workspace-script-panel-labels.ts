import type { TranslateFn } from "@i18n/messages";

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
    sendScript: t("workspaceScripts.sendScript"),
    sendNoTarget: t("workspaceScripts.sendNoCurrent"),
    sendOnlyScript: t("workspaceScripts.sendOnlyScript"),
    sendEmpty: t("workspaceScripts.sendEmpty"),
    sendDone: t("workspaceScripts.sentCurrent"),
  };
}
