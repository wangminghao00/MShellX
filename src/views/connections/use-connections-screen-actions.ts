"use client";

import {
  type ChangeEvent,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
  useCallback,
} from "react";
import { toast } from "@components/ui/notify";
import type { ConnectionPageText } from "@models/connections/connection-page-text";
import type { ConnectionProfile } from "@models/connections/connection-profile";
import type { ConnectionConfigDraft, ConnectionNode } from "@models/connections/connection-types";
import {
  collectNodeIdsForDelete,
  configDraftFromNode,
  deserializeConnectionNodes,
  isConfigNode,
  isFolderNode,
  resolveFolderTargetId,
} from "@models/connections/connection-tree";
import {
  getConnectionProfile,
  createConnectionConfig,
  deleteConnection,
  exportConnections,
  importConnections,
} from "@services/api/connections";
import { ensureApiSuccess, ensureApiValue } from "@services/client/tauri-client";
import { openDesktopProcess } from "@services/desktop/open-desktop-process";
import { createDraftFromProfile } from "@components/connections/connection-editor/connection-editor-dialog-data";

type ConnectionsScreenActionArgs = {
  nodes: ConnectionNode[];
  nodeMap: Map<string, ConnectionNode>;
  selectedId: string | null;
  selectedFolderId: string | null;
  contextNode: ConnectionNode | null;
  contextTargetFolderId: string | null;
  clipboardDraft: ConnectionConfigDraft | null;
  labels: ConnectionPageText;
  t: (key: string, params?: Record<string, string | number>) => string;
  routerPush: (href: string) => void;
  confirm: (options: {
    title: string;
    message: string;
    confirmText: string;
    cancelText: string;
    destructive?: boolean;
  }) => Promise<boolean>;
  importInputRef: MutableRefObject<HTMLInputElement | null>;
  setSelectedId: Dispatch<SetStateAction<string | null>>;
  setCheckedIds: Dispatch<SetStateAction<string[]>>;
  setConfigDialogOpen: (value: boolean) => void;
  setEditingConfigId: (value: string | null) => void;
  setConfigParentId: (value: string | null) => void;
  setFolderDialogOpen: (value: boolean) => void;
  setFolderDialogEditingId: (value: string | null) => void;
  setFolderDialogParentId: (value: string | null) => void;
  setClipboardDraft: (value: ConnectionConfigDraft | null) => void;
  closeContextMenu: () => void;
  ensureExpanded: (folderId: string | null) => void;
  reloadConnections: (preferredSelectedId?: string | null) => Promise<ConnectionNode[]>;
};

export function useConnectionsScreenActions({
  nodes,
  nodeMap,
  selectedId,
  selectedFolderId,
  contextNode,
  contextTargetFolderId,
  clipboardDraft,
  labels,
  t,
  routerPush,
  confirm,
  importInputRef,
  setSelectedId,
  setCheckedIds,
  setConfigDialogOpen,
  setEditingConfigId,
  setConfigParentId,
  setFolderDialogOpen,
  setFolderDialogEditingId,
  setFolderDialogParentId,
  setClipboardDraft,
  closeContextMenu,
  ensureExpanded,
  reloadConnections,
}: ConnectionsScreenActionArgs) {
  const openCreateFolder = useCallback((parentHint?: string | null) => {
    const parentId = resolveFolderTargetId(nodes, parentHint ?? selectedId);
    setFolderDialogEditingId(null);
    setFolderDialogParentId(parentId);
    setFolderDialogOpen(true);
    closeContextMenu();
  }, [
    closeContextMenu,
    nodes,
    selectedId,
    setFolderDialogEditingId,
    setFolderDialogOpen,
    setFolderDialogParentId,
  ]);

  const openCreateConfig = useCallback((folderHint?: string | null) => {
    const folderId = folderHint ?? selectedFolderId ?? null;
    if (folderId) {
      const folder = nodeMap.get(folderId);
      if (!isFolderNode(folder)) {
        toast.info(labels.selectNodeFirst);
        return;
      }
    }

    setEditingConfigId(null);
    setConfigParentId(folderId);
    setConfigDialogOpen(true);
    ensureExpanded(folderId);
    closeContextMenu();
  }, [
    closeContextMenu,
    ensureExpanded,
    labels.selectNodeFirst,
    nodeMap,
    selectedFolderId,
    setConfigDialogOpen,
    setConfigParentId,
    setEditingConfigId,
  ]);

  const openEditNode = useCallback((node: ConnectionNode) => {
    setSelectedId(node.id);
    if (isFolderNode(node)) {
      setFolderDialogEditingId(node.id);
      setFolderDialogParentId(node.parentId);
      setFolderDialogOpen(true);
      closeContextMenu();
      return;
    }

    if (!isConfigNode(node)) {
      toast.error(labels.invalidNodeEdit);
      closeContextMenu();
      return;
    }

    setEditingConfigId(node.id);
    setConfigParentId(node.parentId);
    setConfigDialogOpen(true);
    closeContextMenu();
  }, [
    closeContextMenu,
    labels.invalidNodeEdit,
    setConfigDialogOpen,
    setConfigParentId,
    setEditingConfigId,
    setFolderDialogEditingId,
    setFolderDialogOpen,
    setFolderDialogParentId,
    setSelectedId,
  ]);

  const deleteByIds = useCallback(async (ids: string[]) => {
    if (ids.length === 0) return;
    const deleting = collectNodeIdsForDelete(nodes, ids);
    if (deleting.size === 0) return;
    const confirmed = await confirm({
      title: labels.deleteDialogTitle,
      message: labels.confirmDelete(deleting.size),
      confirmText: t("workspaceFiles.deleteConfirmText"),
      cancelText: t("common.cancel"),
      destructive: true,
    });
    if (!confirmed) return;

    const roots = ids.filter((id) => {
      let parentId = nodeMap.get(id)?.parentId ?? null;
      while (parentId) {
        if (ids.includes(parentId)) return false;
        parentId = nodeMap.get(parentId)?.parentId ?? null;
      }
      return true;
    });

    try {
      await Promise.all(roots.map((id) => deleteConnection(id).then(ensureApiSuccess)));
      setCheckedIds((prev) => prev.filter((item) => !deleting.has(item)));
      setSelectedId((prev) => (prev && deleting.has(prev) ? null : prev));
      await reloadConnections(selectedId && deleting.has(selectedId) ? null : selectedId);
      toast.success(labels.deleted(deleting.size));
      closeContextMenu();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : labels.invalidImport);
    }
  }, [
    closeContextMenu,
    confirm,
    labels,
    nodeMap,
    nodes,
    reloadConnections,
    selectedId,
    setCheckedIds,
    setSelectedId,
    t,
  ]);

  const handleCopyConfig = useCallback((node: ConnectionNode | null) => {
    if (!isConfigNode(node)) return;
    void (async () => {
      try {
        const profile = ensureApiValue(await getConnectionProfile(node.id));
        setClipboardDraft(createDraftFromProfile(profile));
      } catch {
        setClipboardDraft(configDraftFromNode(node));
      }
      toast.success(labels.copyOk);
      closeContextMenu();
    })();
  }, [closeContextMenu, labels.copyOk, setClipboardDraft]);

  const handlePasteConfig = useCallback(async (folderHint?: string | null) => {
    if (!clipboardDraft) {
      toast.info(labels.noClipboard);
      return;
    }
    const folderId = folderHint ?? selectedFolderId ?? null;
    if (folderId) {
      const folder = nodeMap.get(folderId);
      if (!isFolderNode(folder)) {
        toast.info(labels.selectNodeFirst);
        return;
      }
    }

    try {
      const nextNode = ensureApiValue(
        await createConnectionConfig(folderId, {
          ...clipboardDraft,
          name: `${clipboardDraft.name} ${labels.copySuffix}`,
        }),
      );
      setSelectedId(nextNode.id);
      ensureExpanded(folderId);
      await reloadConnections(nextNode.id);
      toast.success(labels.pasteOk);
      closeContextMenu();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : labels.invalidImport);
    }
  }, [
    clipboardDraft,
    closeContextMenu,
    ensureExpanded,
    labels,
    nodeMap,
    reloadConnections,
    selectedFolderId,
    setSelectedId,
  ]);

  const handleContextAction = useCallback((
    action: "addNode" | "addConfig" | "edit" | "delete" | "copyConfig" | "pasteConfig"
  ) => {
    if (action === "addNode") {
      const parentId = contextNode
        ? (isFolderNode(contextNode) ? contextNode.id : contextNode.parentId)
        : contextTargetFolderId;
      openCreateFolder(parentId);
      return;
    }

    if (action === "addConfig") {
      const folderId = contextNode
        ? (isFolderNode(contextNode) ? contextNode.id : contextNode.parentId)
        : contextTargetFolderId;
      openCreateConfig(folderId);
      return;
    }

    if (action === "pasteConfig") {
      const folderId = contextNode
        ? isFolderNode(contextNode)
          ? contextNode.id
          : contextNode.parentId
        : contextTargetFolderId;
      void handlePasteConfig(folderId);
      return;
    }

    if (!contextNode) return;

    if (action === "edit") {
      openEditNode(contextNode);
      return;
    }

    if (action === "delete") {
      void deleteByIds([contextNode.id]);
      return;
    }

    if (action === "copyConfig") {
      handleCopyConfig(contextNode);
    }
  }, [
    contextNode,
    contextTargetFolderId,
    deleteByIds,
    handleCopyConfig,
    handlePasteConfig,
    openCreateConfig,
    openCreateFolder,
    openEditNode,
  ]);

  const handleImportFile = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (nodes.length > 0) {
      const confirmed = await confirm({
        title: labels.importDialogTitle,
        message: labels.confirmImportReplace,
        confirmText: labels.replaceImport,
        cancelText: t("common.cancel"),
        destructive: true,
      });
      if (!confirmed) {
        event.target.value = "";
        return;
      }
    }

    try {
      const raw = await file.text();
      const parsed: unknown = JSON.parse(raw);
      const source = parsed as {
        version?: unknown;
        exportedAt?: unknown;
        profiles?: unknown;
      };
      if (source.version !== 3 || !Array.isArray(source.profiles)) {
        toast.error(labels.invalidImport);
        event.target.value = "";
        return;
      }
      const imported = deserializeConnectionNodes(parsed);
      if (imported.length === 0) {
        toast.error(labels.invalidImport);
        event.target.value = "";
        return;
      }

      ensureApiSuccess(await importConnections({
        version: 3,
        exportedAt:
          typeof source.exportedAt === "number" && Number.isFinite(source.exportedAt)
            ? source.exportedAt
            : Date.now(),
        nodes: imported,
        profiles: source.profiles as ConnectionProfile[],
      }));
      setSelectedId(null);
      setCheckedIds([]);
      await reloadConnections(null);
      toast.success(labels.importSuccess(imported.length));
    } catch {
      toast.error(labels.importFailedRead);
    } finally {
      event.target.value = "";
    }
  }, [
    confirm,
    labels,
    nodes.length,
    reloadConnections,
    setCheckedIds,
    setSelectedId,
    t,
  ]);

  const handleExport = useCallback(() => {
    void (async () => {
      try {
        const payload = ensureApiValue(await exportConnections());
        const blob = new Blob([JSON.stringify(payload, null, 2)], {
          type: "application/json",
        });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        const stamp = new Date().toISOString().replace(/[:]/g, "-");
        anchor.href = url;
        anchor.download = `mshellx-connections-${stamp}.json`;
        anchor.click();
        URL.revokeObjectURL(url);
        toast.success(labels.exportSuccess);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : labels.invalidImport);
      }
    })();
  }, [labels]);

  const connectNode = useCallback((nodeId: string, fallbackName: string) => {
    void (async () => {
      const targetNode = nodeMap.get(nodeId);
      const nodeName = targetNode?.name ?? fallbackName;

      try {
        if (
          isConfigNode(targetNode) &&
          (targetNode.protocol === "vnc" || targetNode.protocol === "rdp")
        ) {
          await openDesktopProcess({
            connectionId: nodeId,
            protocol: targetNode.protocol,
            preferredTitle: targetNode.name,
          });
          toast.success(labels.standaloneVncOpenSuccess(targetNode.name));
          return;
        }

        toast.success(labels.connectTo(nodeName));
        routerPush(`/workspace?connection=${encodeURIComponent(nodeId)}`);
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : labels.standaloneVncOpenFail,
        );
      }
    })();
  }, [
    labels,
    nodeMap,
    routerPush,
  ]);

  const triggerImport = useCallback(() => {
    importInputRef.current?.click();
  }, [importInputRef]);

  return {
    openCreateFolder,
    openCreateConfig,
    openEditNode,
    deleteByIds,
    handleCopyConfig,
    handlePasteConfig,
    handleContextAction,
    handleImportFile,
    handleExport,
    connectNode,
    triggerImport,
  };
}
