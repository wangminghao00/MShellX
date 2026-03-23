"use client";

import type {
  Dispatch,
  MutableRefObject,
  SetStateAction,
} from "react";
import { useCallback, useEffect } from "react";
import { useAppNavigate, useAppSearchParams } from "@hooks/app/router-navigation";
import { toast } from "sonner";
import {
  ensureApiValue,
} from "@services/client/tauri-client";
import { getConnection } from "@services/api/connections";
import {
  configDraftFromNode,
  isConfigNode,
  isFolderNode,
  resolveFolderTargetId,
} from "@models/connections/connection-tree";
import type { ConnectionPageText } from "@models/connections/connection-page-text";
import type {
  ConnectionConfigDraft,
  ConnectionContextAction,
  ConnectionNode,
} from "@models/connections/connection-types";
import { useConnectionsScreenCommands } from "./use-connections-screen-commands";

type ContextMenuState = {
  open: boolean;
  x: number;
  y: number;
  nodeId: string | null;
  targetFolderId: string | null;
};

type UseConnectionsScreenActionsArgs = {
  active: boolean;
  labels: ConnectionPageText;
  isEnglish: boolean;
  nodes: ConnectionNode[];
  nodeMap: Map<string, ConnectionNode>;
  selectedId: string | null;
  selectedFolderId: string | null;
  contextMenu: ContextMenuState;
  contextNode: ConnectionNode | null;
  editingConfigId: string | null;
  configParentId: string | null;
  folderDialogEditingId: string | null;
  folderDialogParentId: string | null;
  clipboardDraft: ConnectionConfigDraft | null;
  importInputRef: MutableRefObject<HTMLInputElement | null>;
  handledIntentRef: MutableRefObject<string | null>;
  setNodes: Dispatch<SetStateAction<ConnectionNode[]>>;
  setSelectedId: Dispatch<SetStateAction<string | null>>;
  setCheckedIds: Dispatch<SetStateAction<string[]>>;
  setExpandedIds: Dispatch<SetStateAction<string[]>>;
  setEditingConfigId: Dispatch<SetStateAction<string | null>>;
  setConfigParentId: Dispatch<SetStateAction<string | null>>;
  setConfigDialogOpen: Dispatch<SetStateAction<boolean>>;
  setFolderDialogEditingId: Dispatch<SetStateAction<string | null>>;
  setFolderDialogParentId: Dispatch<SetStateAction<string | null>>;
  setFolderDialogOpen: Dispatch<SetStateAction<boolean>>;
  setContextMenu: Dispatch<SetStateAction<ContextMenuState>>;
  setClipboardDraft: Dispatch<SetStateAction<ConnectionConfigDraft | null>>;
};

export function useConnectionsScreenActions({
  active,
  labels,
  isEnglish,
  nodes,
  nodeMap,
  selectedId,
  selectedFolderId,
  contextMenu,
  contextNode,
  editingConfigId,
  configParentId,
  folderDialogEditingId,
  folderDialogParentId,
  clipboardDraft,
  importInputRef,
  handledIntentRef,
  setNodes,
  setSelectedId,
  setCheckedIds,
  setExpandedIds,
  setEditingConfigId,
  setConfigParentId,
  setConfigDialogOpen,
  setFolderDialogEditingId,
  setFolderDialogParentId,
  setFolderDialogOpen,
  setContextMenu,
  setClipboardDraft,
}: UseConnectionsScreenActionsArgs) {
  const router = useAppNavigate();
  const searchParams = useAppSearchParams();

  const closeContextMenu = useCallback(() => {
    setContextMenu((prev) =>
      prev.open
        ? { open: false, x: 0, y: 0, nodeId: null, targetFolderId: null }
        : prev,
    );
  }, [setContextMenu]);

  const ensureExpanded = useCallback(
    (folderId: string | null) => {
      if (!folderId) return;
      setExpandedIds((prev) =>
        prev.includes(folderId) ? prev : [...prev, folderId],
      );
    },
    [setExpandedIds],
  );

  const openCreateFolder = useCallback(
    (parentHint?: string | null) => {
      const parentId = resolveFolderTargetId(nodes, parentHint ?? selectedId);
      setFolderDialogEditingId(null);
      setFolderDialogParentId(parentId);
      setFolderDialogOpen(true);
      closeContextMenu();
    },
    [
      closeContextMenu,
      nodes,
      selectedId,
      setFolderDialogEditingId,
      setFolderDialogOpen,
      setFolderDialogParentId,
    ],
  );

  const openCreateConfig = useCallback(
    (folderHint?: string | null) => {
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
    },
    [
      closeContextMenu,
      ensureExpanded,
      labels.selectNodeFirst,
      nodeMap,
      selectedFolderId,
      setConfigDialogOpen,
      setConfigParentId,
      setEditingConfigId,
    ],
  );

  const openEditNode = useCallback(
    (node: ConnectionNode) => {
      void (async () => {
        setSelectedId(node.id);
        if (isFolderNode(node)) {
          setFolderDialogEditingId(node.id);
          setFolderDialogParentId(node.parentId);
          setFolderDialogOpen(true);
          closeContextMenu();
          return;
        }

        let editableNode = node;
        if (!isConfigNode(node)) {
          try {
            editableNode = ensureApiValue(await getConnection(node.id));
            setNodes((prev) =>
              prev.map((item) =>
                item.id === editableNode.id ? editableNode : item,
              ),
            );
          } catch (error) {
            toast.error(
              error instanceof Error ? error.message : labels.loadDetailFail,
            );
            closeContextMenu();
            return;
          }
        }

        if (!isConfigNode(editableNode)) {
          toast.error(labels.invalidNodeEdit);
          closeContextMenu();
          return;
        }

        setEditingConfigId(editableNode.id);
        setConfigParentId(editableNode.parentId);
        setConfigDialogOpen(true);
        closeContextMenu();
      })();
    },
    [
      closeContextMenu,
      labels.invalidNodeEdit,
      labels.loadDetailFail,
      setConfigDialogOpen,
      setConfigParentId,
      setEditingConfigId,
      setFolderDialogEditingId,
      setFolderDialogOpen,
      setFolderDialogParentId,
      setNodes,
      setSelectedId,
    ],
  );

  const handleCopyConfig = useCallback(
    (node: ConnectionNode | null) => {
      if (!isConfigNode(node)) return;
      setClipboardDraft(configDraftFromNode(node));
      toast.success(labels.copyOk);
      closeContextMenu();
    },
    [closeContextMenu, labels.copyOk, setClipboardDraft],
  );

  const commands = useConnectionsScreenCommands({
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
  });

  const handleContextAction = useCallback(
    (action: ConnectionContextAction) => {
      if (action === "addNode") {
        const parentId = contextNode
          ? isFolderNode(contextNode)
            ? contextNode.id
            : contextNode.parentId
          : contextMenu.targetFolderId;
        openCreateFolder(parentId);
        return;
      }

      if (action === "addConfig") {
        const folderId = contextNode
          ? isFolderNode(contextNode)
            ? contextNode.id
            : contextNode.parentId
          : contextMenu.targetFolderId;
        openCreateConfig(folderId);
        return;
      }

      if (action === "pasteConfig") {
        const folderId = contextNode
          ? isFolderNode(contextNode)
            ? contextNode.id
            : contextNode.parentId
          : contextMenu.targetFolderId;
        void commands.handlePasteConfig(folderId);
        return;
      }

      if (!contextNode) return;

      if (action === "edit") {
        openEditNode(contextNode);
        return;
      }

      if (action === "delete") {
        void commands.deleteByIds([contextNode.id]);
        return;
      }

      if (action === "copyConfig") {
        handleCopyConfig(contextNode);
      }
    },
    [
      commands,
      contextMenu.targetFolderId,
      contextNode,
      handleCopyConfig,
      openCreateConfig,
      openCreateFolder,
      openEditNode,
    ],
  );

  useEffect(() => {
    if (!active) {
      return;
    }
    const intent = searchParams.get("intent");
    if (!intent) {
      handledIntentRef.current = null;
      return;
    }

    const folderId = searchParams.get("folderId");
    const fingerprint = `${intent}:${folderId ?? ""}`;
    if (handledIntentRef.current === fingerprint) {
      return;
    }

    handledIntentRef.current = fingerprint;

    if (intent === "new-config") {
      openCreateConfig(folderId);
      router.replace("/connections");
      return;
    }

    if (intent === "edit-config") {
      const nodeId = searchParams.get("nodeId");
      if (!nodeId) {
        router.replace("/connections");
        return;
      }
      const candidate = nodeMap.get(nodeId) ?? null;
      if (candidate && isConfigNode(candidate)) {
        setSelectedId(candidate.id);
        setEditingConfigId(candidate.id);
        setConfigParentId(candidate.parentId);
        setConfigDialogOpen(true);
      }
      router.replace("/connections");
      return;
    }

    if (intent === "import") {
      setTimeout(() => importInputRef.current?.click(), 0);
      router.replace("/connections");
    }
  }, [
    active,
    handledIntentRef,
    importInputRef,
    nodeMap,
    openCreateConfig,
    router,
    searchParams,
    setConfigDialogOpen,
    setConfigParentId,
    setEditingConfigId,
    setSelectedId,
  ]);

  return {
    importInputRef,
    contextMenu,
    contextNode,
    closeContextMenu,
    openCreateFolder,
    openCreateConfig,
    openEditNode,
    handleCopyConfig,
    handleContextAction,
    ...commands,
  };
}

