"use client";

import type { ChangeEvent } from "react";
import { useCallback } from "react";
import { useAppNavigate } from "@hooks/app/router-navigation";
import { toast } from "sonner";
import { useAppDialog } from "@hooks/app/use-app-dialog";
import { useI18n } from "@hooks/app/use-i18n";
import { useConfigStore } from "@stores/config/use-config-store";
import {
  createConnectionConfig,
  createConnectionFolder,
  deleteConnection,
  exportConnections,
  importConnections,
  listConnections as fetchConnectionNodes,
  updateConnectionConfig,
  updateConnectionFolder,
} from "@services/api/connections";
import { openRuntimeConnection } from "@services/api/runtime-sessions";
import {
  ensureApiArray,
  ensureApiSuccess,
  ensureApiValue,
} from "@services/client/tauri-client";
import { openStandaloneDesktopSessionWithRollback } from "@services/runtime/open-standalone-desktop-session";
import {
  resolveDesktopPerformanceProfile,
  resolveEffectiveDesktopFps,
} from "@models/config";
import {
  collectNodeIdsForDelete,
  deserializeConnectionNodes,
  isConfigNode,
  isFolderNode,
} from "@models/connections/connection-tree";
import type { ConnectionPageText } from "@models/connections/connection-page-text";
import type {
  ConnectionConfigDraft,
  ConnectionNode,
} from "@models/connections/connection-types";

type UseConnectionsScreenCommandsArgs = {
  labels: ConnectionPageText;
  isEnglish: boolean;
  nodes: ConnectionNode[];
  nodeMap: Map<string, ConnectionNode>;
  selectedId: string | null;
  selectedFolderId: string | null;
  clipboardDraft: ConnectionConfigDraft | null;
  editingConfigId: string | null;
  configParentId: string | null;
  folderDialogEditingId: string | null;
  folderDialogParentId: string | null;
  setNodes: React.Dispatch<React.SetStateAction<ConnectionNode[]>>;
  setSelectedId: React.Dispatch<React.SetStateAction<string | null>>;
  setCheckedIds: React.Dispatch<React.SetStateAction<string[]>>;
  setExpandedIds: React.Dispatch<React.SetStateAction<string[]>>;
  setConfigDialogOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setFolderDialogOpen: React.Dispatch<React.SetStateAction<boolean>>;
  ensureExpanded: (folderId: string | null) => void;
  closeContextMenu: () => void;
};

function resolveSelectedConnectionId(
  nodes: ConnectionNode[],
  currentId?: string | null,
  preferredId?: string | null,
) {
  const existingId = (id?: string | null) =>
    id && nodes.some((item) => item.id === id) ? id : null;

  return (
    existingId(preferredId) ??
    existingId(currentId) ??
    nodes.find((item) => item.kind === "config")?.id ??
    nodes[0]?.id ??
    null
  );
}

export function useConnectionsScreenCommands({
  labels,
  isEnglish,
  nodes,
  nodeMap,
  selectedId,
  selectedFolderId,
  clipboardDraft,
  editingConfigId,
  configParentId,
  folderDialogEditingId,
  folderDialogParentId,
  setNodes,
  setSelectedId,
  setCheckedIds,
  setExpandedIds,
  setConfigDialogOpen,
  setFolderDialogOpen,
  ensureExpanded,
  closeContextMenu,
}: UseConnectionsScreenCommandsArgs) {
  const router = useAppNavigate();
  const { confirm } = useAppDialog();
  const { t } = useI18n();
  const lowPerfMode = useConfigStore((state) => state.config.lowPerfMode);
  const desktopFPS = useConfigStore((state) => state.config.desktopFPS);
  const desktopQuality = useConfigStore((state) => state.config.desktopQuality);
  const desktopColorDepth = useConfigStore(
    (state) => state.config.desktopColorDepth,
  );

  const reloadConnections = useCallback(
    async (preferredSelectedId?: string | null) => {
      const nextNodes = ensureApiArray(await fetchConnectionNodes());
      setNodes(nextNodes);
      setSelectedId((prev) =>
        resolveSelectedConnectionId(nextNodes, prev, preferredSelectedId),
      );
      setExpandedIds((prev) => {
        const valid = prev.filter((id) =>
          nextNodes.some((item) => item.id === id),
        );
        if (valid.length > 0) return valid;
        return nextNodes
          .filter((item) => item.kind === "folder" && item.parentId === null)
          .map((item) => item.id);
      });
      return nextNodes;
    },
    [setExpandedIds, setNodes, setSelectedId],
  );

  const deleteByIds = useCallback(
    async (ids: string[]) => {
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
        await Promise.all(
          roots.map((id) => deleteConnection(id).then(ensureApiSuccess)),
        );
        setCheckedIds((prev) => prev.filter((item) => !deleting.has(item)));
        setSelectedId((prev) => (prev && deleting.has(prev) ? null : prev));
        await reloadConnections(
          selectedId && deleting.has(selectedId) ? null : selectedId,
        );
        toast.success(labels.deleted(deleting.size));
        closeContextMenu();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : labels.invalidImport);
      }
    },
    [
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
    ],
  );

  const handlePasteConfig = useCallback(
    async (folderHint?: string | null) => {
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
        const suffix = labels.copySuffix;
        const nextNode = ensureApiValue(
          await createConnectionConfig(folderId, {
            ...clipboardDraft,
            name: `${clipboardDraft.name} ${suffix}`,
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
    },
    [
      clipboardDraft,
      closeContextMenu,
      ensureExpanded,
      labels,
      nodeMap,
      reloadConnections,
      selectedFolderId,
      setSelectedId,
    ],
  );

  const handleSaveFolder = useCallback(
    async (name: string) => {
      if (folderDialogEditingId) {
        try {
          const updated = ensureApiValue(
            await updateConnectionFolder(folderDialogEditingId, { name }),
          );
          await reloadConnections(updated.id);
          toast.success(labels.updated);
          setFolderDialogOpen(false);
        } catch (error) {
          toast.error(error instanceof Error ? error.message : labels.invalidImport);
        }
        return;
      }

      try {
        const newNode = ensureApiValue(
          await createConnectionFolder({ name, parentId: folderDialogParentId }),
        );
        setSelectedId(newNode.id);
        ensureExpanded(folderDialogParentId);
        await reloadConnections(newNode.id);
        toast.success(labels.created);
        setFolderDialogOpen(false);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : labels.invalidImport);
      }
    },
    [
      ensureExpanded,
      folderDialogEditingId,
      folderDialogParentId,
      labels.created,
      labels.invalidImport,
      labels.updated,
      reloadConnections,
      setFolderDialogOpen,
      setSelectedId,
    ],
  );

  const handleSaveConfig = useCallback(
    async (draft: ConnectionConfigDraft) => {
      if (editingConfigId) {
        try {
          const updated = ensureApiValue(
            await updateConnectionConfig(editingConfigId, draft),
          );
          await reloadConnections(updated.id);
          toast.success(labels.updated);
          setConfigDialogOpen(false);
        } catch (error) {
          toast.error(error instanceof Error ? error.message : labels.invalidImport);
        }
        return;
      }

      if (configParentId) {
        const parent = nodeMap.get(configParentId);
        if (!isFolderNode(parent)) {
          toast.info(labels.selectNodeFirst);
          return;
        }
      }

      try {
        const newNode = ensureApiValue(
          await createConnectionConfig(configParentId, draft),
        );
        setSelectedId(newNode.id);
        ensureExpanded(configParentId);
        await reloadConnections(newNode.id);
        toast.success(labels.created);
        setConfigDialogOpen(false);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : labels.invalidImport);
      }
    },
    [
      configParentId,
      editingConfigId,
      ensureExpanded,
      labels.created,
      labels.invalidImport,
      labels.selectNodeFirst,
      labels.updated,
      nodeMap,
      reloadConnections,
      setConfigDialogOpen,
      setSelectedId,
    ],
  );

  const handleImportFile = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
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
        const imported = deserializeConnectionNodes(parsed);
        if (imported.length === 0) {
          toast.error(labels.invalidImport);
          event.target.value = "";
          return;
        }

        ensureApiSuccess(await importConnections(imported));
        setSelectedId(null);
        setCheckedIds([]);
        await reloadConnections(null);
        toast.success(labels.importSuccess(imported.length));
      } catch {
        toast.error(labels.importFailedRead);
      } finally {
        event.target.value = "";
      }
    },
    [confirm, labels, nodes.length, reloadConnections, setCheckedIds, setSelectedId, t],
  );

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
  }, [labels.exportSuccess, labels.invalidImport]);

  const connectNode = useCallback(
    (nodeId: string, fallbackName: string) => {
      void (async () => {
        const targetNode = nodeMap.get(nodeId);
        const nodeName = targetNode?.name ?? fallbackName;

        try {
          if (isConfigNode(targetNode) && targetNode.protocol === "vnc") {
            const launch = ensureApiValue(
              await openRuntimeConnection(nodeId, {
                profile: resolveDesktopPerformanceProfile({
                  desktopQuality,
                  desktopColorDepth,
                  lowPerfMode,
                }),
                targetFps: resolveEffectiveDesktopFps({
                  desktopFPS,
                  lowPerfMode,
                }),
              }),
            );
            await openStandaloneDesktopSessionWithRollback({
              sessionId: launch.sessionId,
              protocol: "vnc",
              connectionId: nodeId,
              title: launch.displayName,
              isEnglish,
            });
            toast.success(labels.standaloneVncOpenSuccess(launch.displayName));
            return;
          }

          toast.success(labels.connectTo(nodeName));
          router.push(`/workspace?connection=${encodeURIComponent(nodeId)}`);
        } catch (error) {
          toast.error(
            error instanceof Error
              ? error.message
              : labels.standaloneVncOpenFail,
          );
        }
      })();
    },
    [
      desktopColorDepth,
      desktopFPS,
      desktopQuality,
      isEnglish,
      labels,
      lowPerfMode,
      nodeMap,
      router,
    ],
  );

  return {
    reloadConnections,
    deleteByIds,
    handlePasteConfig,
    handleSaveFolder,
    handleSaveConfig,
    handleImportFile,
    handleExport,
    connectNode,
  };
}

