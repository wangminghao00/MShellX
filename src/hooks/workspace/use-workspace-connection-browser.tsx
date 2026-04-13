"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "@components/ui/notify";
import { useAppDialog } from "@hooks/app/use-app-dialog";
import { getProtocolLabel } from "@models/connections/connection-protocols";
import { ensureApiArray, ensureApiSuccess, ensureApiValue } from "@services/client/tauri-client";
import type { ApiResponse } from "@services/client/tauri-client";
import {
  buildRecentConnections,
  buildWorkspaceConnectionTree,
  type ConnectionTreeNode,
  type RecentConnection,
} from "@models/workspace/workspace-page-model";
import { getConnectionPageText } from "@models/connections/connection-page-text";
import {
  collectNodeIdsForDelete,
  configDraftFromNode,
  isConfigNode,
  isFolderNode,
  resolveFolderTargetId,
} from "@models/connections/connection-tree";
import type { Locale } from "@i18n/messages";
import type {
  ConnectionConfigDraft,
  ConnectionContextAction,
  ConnectionNode,
} from "@models/connections/connection-types";
import type { RecentConnectionItem } from "@services/api/connections";

type UseWorkspaceConnectionBrowserArgs = {
  enabled?: boolean;
  locale: Locale;
  selectedNodeIp: string;
  t: (key: string, params?: Record<string, string | number>) => string;
  connectToTerminal: (
    nodeId: string,
    nodeName: string,
    nodeIp: string,
    options?: { duplicate?: boolean },
  ) => Promise<void>;
};

type ConnectionContextState = {
  open: boolean;
  x: number;
  y: number;
  nodeId: string | null;
  targetFolderId: string | null;
};

const CLOSED_CONTEXT_MENU: ConnectionContextState = {
  open: false,
  x: 0,
  y: 0,
  nodeId: null,
  targetFolderId: null,
};

async function loadConnectionsApi() {
  return import("@services/api/connections");
}

const ConnectionContextMenu = dynamic(
  () => import("@components/connections/connection-context-menu").then((mod) => mod.ConnectionContextMenu),
  { ssr: false, loading: () => null },
);

const ConnectionEditorDialog = dynamic(
  () => import("@components/connections/connection-editor-dialog").then((mod) => mod.ConnectionEditorDialog),
  { ssr: false, loading: () => null },
);

const FolderEditorDialog = dynamic(
  () => import("@components/connections/folder-editor-dialog").then((mod) => mod.FolderEditorDialog),
  { ssr: false, loading: () => null },
);

const WorkspaceConnectionTree = dynamic(
  () => import("@components/workspace/workspace-connection-tree").then((mod) => mod.WorkspaceConnectionTree),
  { ssr: false, loading: () => null },
);

export function useWorkspaceConnectionBrowser({
  enabled = true,
  locale,
  selectedNodeIp,
  t,
  connectToTerminal,
}: UseWorkspaceConnectionBrowserArgs) {
  const { confirm } = useAppDialog();
  const labels = useMemo(() => getConnectionPageText(t), [t]);

  const [connectionNodes, setConnectionNodes] = useState<ConnectionNode[]>([]);
  const [recentConnections, setRecentConnections] = useState<RecentConnection[]>([]);
  const [expandedFolders, setExpandedFolders] = useState<string[]>(["root"]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [connectionSearch, setConnectionSearch] = useState("");
  const [recentSearch, setRecentSearch] = useState("");

  const [configDialogOpen, setConfigDialogOpen] = useState(false);
  const [editingConfigId, setEditingConfigId] = useState<string | null>(null);
  const [configParentId, setConfigParentId] = useState<string | null>(null);

  const [folderDialogOpen, setFolderDialogOpen] = useState(false);
  const [folderDialogEditingId, setFolderDialogEditingId] = useState<string | null>(null);
  const [folderDialogParentId, setFolderDialogParentId] = useState<string | null>(null);

  const [contextMenu, setContextMenu] =
    useState<ConnectionContextState>(CLOSED_CONTEXT_MENU);
  const [clipboardDraft, setClipboardDraft] =
    useState<ConnectionConfigDraft | null>(null);

  useEffect(() => {
    if (enabled) {
      return;
    }
    setConnectionNodes([]);
    setRecentConnections([]);
    setExpandedFolders(["root"]);
    setSelectedNodeId(null);
    setConnectionSearch("");
    setRecentSearch("");
    setConfigDialogOpen(false);
    setEditingConfigId(null);
    setConfigParentId(null);
    setFolderDialogOpen(false);
    setFolderDialogEditingId(null);
    setFolderDialogParentId(null);
    setContextMenu(CLOSED_CONTEXT_MENU);
    setClipboardDraft(null);
  }, [enabled]);

  const nodeMap = useMemo(
    () => new Map(connectionNodes.map((item) => [item.id, item])),
    [connectionNodes],
  );
  const selectedFolderId = resolveFolderTargetId(connectionNodes, selectedNodeId);
  const contextNode = contextMenu.nodeId
    ? (nodeMap.get(contextMenu.nodeId) ?? null)
    : null;
  const connectionTree = useMemo(
    () => buildWorkspaceConnectionTree(connectionNodes),
    [connectionNodes],
  );

  const editingConfigCandidate = editingConfigId
    ? (nodeMap.get(editingConfigId) ?? null)
    : null;
  const editingFolderCandidate = folderDialogEditingId
    ? (nodeMap.get(folderDialogEditingId) ?? null)
    : null;
  const editingConfigNode = isConfigNode(editingConfigCandidate)
    ? editingConfigCandidate
    : null;
  const editingFolderNode = isFolderNode(editingFolderCandidate)
    ? editingFolderCandidate
    : null;
  const configDialogKey = `workspace-config-${configDialogOpen ? "open" : "closed"}-${editingConfigId ?? "new"}-${configParentId ?? "none"}`;
  const folderDialogKey = `workspace-folder-${folderDialogOpen ? "open" : "closed"}-${folderDialogEditingId ?? "new"}-${folderDialogParentId ?? "none"}`;

  const applyBrowserSnapshot = useCallback((
    nextNodes: ConnectionNode[],
    nextRecent: ApiResponse<RecentConnectionItem[]>,
    preferredSelectedId?: string | null,
  ) => {
    const nextNodeMap = new Map(nextNodes.map((item) => [item.id, item]));
    const nextFolderIds = new Set(
      nextNodes.filter((item) => item.kind === "folder").map((item) => item.id),
    );

    setConnectionNodes(nextNodes);
    setRecentConnections(buildRecentConnections(ensureApiArray(nextRecent), locale));
    setSelectedNodeId((prev) => {
      const candidate = preferredSelectedId !== undefined
        ? preferredSelectedId
        : prev;
      return candidate && nextNodeMap.has(candidate) ? candidate : null;
    });
    setExpandedFolders((prev) => {
      const valid = prev.filter((id) => id === "root" || nextFolderIds.has(id));
      return valid.length > 0 ? valid : ["root"];
    });
    setContextMenu((prev) => {
      if (!prev.open) {
        return prev;
      }
      const nextNodeId = prev.nodeId && nextNodeMap.has(prev.nodeId)
        ? prev.nodeId
        : null;
      const nextTargetFolderId =
        prev.targetFolderId && nextFolderIds.has(prev.targetFolderId)
          ? prev.targetFolderId
          : null;
      if (!nextNodeId && !nextTargetFolderId) {
        return CLOSED_CONTEXT_MENU;
      }
      return {
        ...prev,
        nodeId: nextNodeId,
        targetFolderId: nextTargetFolderId,
      };
    });
  }, [locale]);

  const loadConnectionsSnapshot = useCallback(async () => {
    const connectionsApi = await loadConnectionsApi();
    const [nodesResponse, recentResponse] = await Promise.all([
      connectionsApi.listConnections(),
      connectionsApi.listRecentConnections(),
    ]);
    return {
      nodesResponse,
      recentResponse,
    };
  }, []);

  const refreshBrowserData = useCallback(async (
    preferredSelectedId?: string | null,
  ) => {
    const { nodesResponse, recentResponse } = await loadConnectionsSnapshot();
    applyBrowserSnapshot(
      ensureApiArray(nodesResponse),
      recentResponse,
      preferredSelectedId,
    );
  }, [applyBrowserSnapshot, loadConnectionsSnapshot]);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    let cancelled = false;

    const loadConnections = async () => {
      try {
        const { nodesResponse, recentResponse } = await loadConnectionsSnapshot();
        if (cancelled) {
          return;
        }
        applyBrowserSnapshot(
          ensureApiArray(nodesResponse),
          recentResponse,
        );
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : t("workspace.connectionManager"),
        );
      }
    };

    void loadConnections();
    return () => {
      cancelled = true;
    };
  }, [applyBrowserSnapshot, enabled, loadConnectionsSnapshot, t]);

  const normalizedConnectionSearch = connectionSearch.trim().toLowerCase();
  const normalizedRecentSearch = recentSearch.trim().toLowerCase();

  const localizedConnections = useMemo<ConnectionTreeNode>(
    () => ({
      id: "root",
      name: t("workspace.rootFolder"),
      type: "root",
      children: connectionTree,
    }),
    [connectionTree, t],
  );

  const filteredConnections = useMemo(() => {
    if (!normalizedConnectionSearch) return localizedConnections;

    const filterNode = (node: ConnectionTreeNode): ConnectionTreeNode | null => {
      const protocolLabel = node.protocol
        ? getProtocolLabel(node.protocol, t).toLowerCase()
        : "";
      const protocolValue = node.protocol?.toLowerCase() ?? "";
      const matchedSelf =
        node.name.toLowerCase().includes(normalizedConnectionSearch) ||
        protocolLabel.includes(normalizedConnectionSearch) ||
        protocolValue.includes(normalizedConnectionSearch);
      const filteredChildren = node.children
        ?.map(filterNode)
        .filter((child): child is ConnectionTreeNode => child !== null);
      if (node.type === "root") {
        if (!matchedSelf && (filteredChildren?.length ?? 0) === 0) return null;
        return { ...node, children: filteredChildren };
      }
      if (matchedSelf || (filteredChildren?.length ?? 0) > 0) {
        return { ...node, children: filteredChildren };
      }
      return null;
    };

    return filterNode(localizedConnections);
  }, [localizedConnections, normalizedConnectionSearch, t]);

  const filteredRecentConnections = useMemo(() => {
    if (!normalizedRecentSearch) return recentConnections;
    return recentConnections.filter((connection) => {
      const name = connection.name.toLowerCase();
      const ip = connection.ip.toLowerCase();
      const protocol = connection.protocol.toLowerCase();
      const protocolLabel = getProtocolLabel(connection.protocol, t).toLowerCase();
      return (
        name.includes(normalizedRecentSearch) ||
        ip.includes(normalizedRecentSearch) ||
        protocol.includes(normalizedRecentSearch) ||
        protocolLabel.includes(normalizedRecentSearch)
      );
    });
  }, [normalizedRecentSearch, recentConnections, t]);

  const toggleFolder = useCallback((folderId: string) => {
    setExpandedFolders((prev) =>
      prev.includes(folderId)
        ? prev.filter((id) => id !== folderId)
        : [...prev, folderId],
    );
  }, []);

  const closeContextMenu = useCallback(() => {
    setContextMenu((prev) => (prev.open ? CLOSED_CONTEXT_MENU : prev));
  }, []);

  const ensureExpanded = useCallback((folderId: string | null) => {
    if (!folderId) {
      return;
    }
    setExpandedFolders((prev) => (
      prev.includes(folderId) ? prev : [...prev, folderId]
    ));
  }, []);

  const openDetachedConnectionWindow = useCallback(
    async (connection: {
      id: string;
      name: string;
      ip?: string;
      protocol?: ConnectionTreeNode["protocol"];
    }) => {
      try {
        if (connection.protocol === "rdp" || connection.protocol === "vnc") {
          const { openDesktopProcess } = await import("@services/desktop/open-desktop-process");
          await openDesktopProcess({
            connectionId: connection.id,
            protocol: connection.protocol,
            preferredTitle: connection.name,
          });
          return true;
        }
        const { spawnWorkspaceProcessForConnection } = await import(
          "@services/runtime/open-workspace-window"
        );
        await spawnWorkspaceProcessForConnection({
          connectionId: connection.id,
          nodeName: connection.name,
          nodeIp: connection.ip ?? null,
          launchFailureMessage: t("connectionPage.detachedWorkspaceOpenFail"),
        });
        return true;
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : t("connectionPage.detachedWorkspaceOpenFail"),
        );
        return false;
      }
    },
    [t],
  );

  const openCreateFolder = useCallback((parentHint?: string | null) => {
    const parentId = resolveFolderTargetId(
      connectionNodes,
      parentHint ?? selectedNodeId,
    );
    setFolderDialogEditingId(null);
    setFolderDialogParentId(parentId);
    setFolderDialogOpen(true);
    closeContextMenu();
  }, [closeContextMenu, connectionNodes, selectedNodeId]);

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
  ]);

  const openEditNode = useCallback((node: ConnectionNode) => {
    setSelectedNodeId(node.id);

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
  }, [closeContextMenu, labels.invalidNodeEdit]);

  const deleteByIds = useCallback(async (ids: string[]) => {
    if (ids.length === 0) {
      return;
    }

    const deleting = collectNodeIdsForDelete(connectionNodes, ids);
    if (deleting.size === 0) {
      return;
    }

    const confirmed = await confirm({
      title: labels.deleteDialogTitle,
      message: labels.confirmDelete(deleting.size),
      confirmText: t("workspaceFiles.deleteConfirmText"),
      cancelText: t("common.cancel"),
      destructive: true,
    });
    if (!confirmed) {
      return;
    }

    const roots = ids.filter((id) => {
      let parentId = nodeMap.get(id)?.parentId ?? null;
      while (parentId) {
        if (ids.includes(parentId)) {
          return false;
        }
        parentId = nodeMap.get(parentId)?.parentId ?? null;
      }
      return true;
    });

    try {
      const { deleteConnection } = await loadConnectionsApi();
      await Promise.all(
        roots.map((id) => deleteConnection(id).then(ensureApiSuccess)),
      );
      const nextSelectedId =
        selectedNodeId && deleting.has(selectedNodeId) ? null : selectedNodeId;
      setSelectedNodeId(nextSelectedId);
      await refreshBrowserData(nextSelectedId);
      toast.success(labels.deleted(deleting.size));
      closeContextMenu();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : labels.invalidImport);
    }
  }, [
    closeContextMenu,
    confirm,
    connectionNodes,
    labels,
    nodeMap,
    refreshBrowserData,
    selectedNodeId,
    t,
  ]);

  const handleCopyConfig = useCallback((node: ConnectionNode | null) => {
    if (!isConfigNode(node)) {
      return;
    }

    void (async () => {
      try {
        const [{ getConnectionProfile }, { createDraftFromProfile }] = await Promise.all([
          loadConnectionsApi(),
          import("@components/connections/connection-editor/connection-editor-dialog-data"),
        ]);
        const profile = ensureApiValue(await getConnectionProfile(node.id));
        setClipboardDraft(createDraftFromProfile(profile));
      } catch {
        setClipboardDraft(configDraftFromNode(node));
      }
      toast.success(labels.copyOk);
      closeContextMenu();
    })();
  }, [closeContextMenu, labels.copyOk]);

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
      const { createConnectionConfig } = await loadConnectionsApi();
      const nextNode = ensureApiValue(
        await createConnectionConfig(folderId, {
          ...clipboardDraft,
          name: `${clipboardDraft.name} ${labels.copySuffix}`,
        }),
      );
      setSelectedNodeId(nextNode.id);
      ensureExpanded(folderId);
      await refreshBrowserData(nextNode.id);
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
    refreshBrowserData,
    selectedFolderId,
  ]);

  const handleContextAction = useCallback((
    action: ConnectionContextAction,
  ) => {
    if (action === "addNode") {
      const parentId = contextNode
        ? (isFolderNode(contextNode) ? contextNode.id : contextNode.parentId)
        : contextMenu.targetFolderId;
      openCreateFolder(parentId);
      return;
    }

    if (action === "addConfig") {
      const folderId = contextNode
        ? (isFolderNode(contextNode) ? contextNode.id : contextNode.parentId)
        : contextMenu.targetFolderId;
      openCreateConfig(folderId);
      return;
    }

    if (action === "pasteConfig") {
      const folderId = contextNode
        ? (isFolderNode(contextNode) ? contextNode.id : contextNode.parentId)
        : contextMenu.targetFolderId;
      void handlePasteConfig(folderId);
      return;
    }

    if (!contextNode) {
      return;
    }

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
    contextMenu.targetFolderId,
    contextNode,
    deleteByIds,
    handleCopyConfig,
    handlePasteConfig,
    openCreateConfig,
    openCreateFolder,
    openEditNode,
  ]);

  const handleSaveFolder = useCallback(async (name: string) => {
    if (folderDialogEditingId) {
      try {
        const { updateConnectionFolder } = await loadConnectionsApi();
        const updated = ensureApiValue(
          await updateConnectionFolder(folderDialogEditingId, { name }),
        );
        setSelectedNodeId(updated.id);
        await refreshBrowserData(updated.id);
        toast.success(labels.updated);
        setFolderDialogOpen(false);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : labels.invalidImport);
      }
      return;
    }

    try {
      const { createConnectionFolder } = await loadConnectionsApi();
      const newNode = ensureApiValue(
        await createConnectionFolder({
          name,
          parentId: folderDialogParentId,
        }),
      );
      setSelectedNodeId(newNode.id);
      ensureExpanded(folderDialogParentId);
      await refreshBrowserData(newNode.id);
      toast.success(labels.created);
      setFolderDialogOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : labels.invalidImport);
    }
  }, [
    ensureExpanded,
    folderDialogEditingId,
    folderDialogParentId,
    labels.created,
    labels.invalidImport,
    labels.updated,
    refreshBrowserData,
  ]);

  const handleSaveConfig = useCallback(async (draft: ConnectionConfigDraft) => {
    if (editingConfigId) {
      try {
        const { updateConnectionConfig } = await loadConnectionsApi();
        const updated = ensureApiValue(
          await updateConnectionConfig(editingConfigId, draft),
        );
        setSelectedNodeId(updated.id);
        await refreshBrowserData(updated.id);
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
      const { createConnectionConfig } = await loadConnectionsApi();
      const newNode = ensureApiValue(
        await createConnectionConfig(configParentId, draft),
      );
      setSelectedNodeId(newNode.id);
      ensureExpanded(configParentId);
      await refreshBrowserData(newNode.id);
      toast.success(labels.created);
      setConfigDialogOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : labels.invalidImport);
    }
  }, [
    configParentId,
    editingConfigId,
    ensureExpanded,
    labels.created,
    labels.invalidImport,
    labels.selectNodeFirst,
    labels.updated,
    nodeMap,
    refreshBrowserData,
  ]);

  const renderTreeNode = useCallback((
    node: ConnectionTreeNode,
    level = 0,
    forceExpand = false,
  ): ReactNode => (
    <div
      className={level === 0 ? "min-h-full" : undefined}
      onContextMenu={level === 0
        ? (event) => {
            event.preventDefault();
            event.stopPropagation();
            setContextMenu({
              open: true,
              x: event.clientX,
              y: event.clientY,
              nodeId: null,
              targetFolderId: selectedFolderId ?? null,
            });
          }
        : undefined}
    >
      <WorkspaceConnectionTree
        node={node}
        expandedFolders={expandedFolders}
        forceExpand={forceExpand}
        t={t}
        selectedNodeIp={selectedNodeIp}
        selectedNodeId={selectedNodeId}
        onToggleFolder={toggleFolder}
        onSelectNode={(target) => {
          setSelectedNodeId(target.type === "root" ? null : target.id);
        }}
        onNodeContextMenu={(event, target) => {
          event.preventDefault();
          event.stopPropagation();

          if (target.type === "root") {
            setSelectedNodeId(null);
            setContextMenu({
              open: true,
              x: event.clientX,
              y: event.clientY,
              nodeId: null,
              targetFolderId: null,
            });
            return;
          }

          const sourceNode = nodeMap.get(target.id);
          setSelectedNodeId(target.id);
          setContextMenu({
            open: true,
            x: event.clientX,
            y: event.clientY,
            nodeId: target.id,
            targetFolderId:
              target.type === "folder"
                ? target.id
                : sourceNode?.parentId ?? null,
          });
        }}
        onConnect={(target) => {
          setSelectedNodeId(target.id);
          void connectToTerminal(
            target.id,
            target.name,
            target.ip ?? selectedNodeIp,
          );
        }}
        onDetachConnection={(target) =>
          openDetachedConnectionWindow({
            id: target.id,
            name: target.name,
            ip: target.ip ?? selectedNodeIp,
            protocol: target.protocol,
          })
        }
      />
    </div>
  ), [
    connectToTerminal,
    expandedFolders,
    nodeMap,
    openDetachedConnectionWindow,
    selectedFolderId,
    selectedNodeId,
    selectedNodeIp,
    t,
    toggleFolder,
  ]);

  const connectionManagementLayer = enabled ? (
    <>
      {configDialogOpen ? (
        <ConnectionEditorDialog
          key={configDialogKey}
          open
          node={editingConfigNode}
          onOpenChange={(open) => {
            setConfigDialogOpen(open);
            if (!open) {
              setEditingConfigId(null);
              setConfigParentId(null);
            }
          }}
          onSubmit={handleSaveConfig}
        />
      ) : null}

      {folderDialogOpen ? (
        <FolderEditorDialog
          key={folderDialogKey}
          open
          initialName={editingFolderNode?.name ?? ""}
          editing={Boolean(folderDialogEditingId)}
          onOpenChange={(open) => {
            setFolderDialogOpen(open);
            if (!open) {
              setFolderDialogEditingId(null);
              setFolderDialogParentId(null);
            }
          }}
          onSubmit={handleSaveFolder}
        />
      ) : null}

      {contextMenu.open ? (
        <ConnectionContextMenu
          open
          x={contextMenu.x}
          y={contextMenu.y}
          node={contextNode}
          hasClipboard={Boolean(clipboardDraft)}
          onClose={closeContextMenu}
          onAction={handleContextAction}
        />
      ) : null}
    </>
  ) : null;

  return {
    connectionManagementLayer,
    connectionSearch,
    connectionTree,
    filteredConnections,
    filteredRecentConnections,
    normalizedConnectionSearch,
    openDetachedConnectionWindow,
    recentSearch,
    renderTreeNode,
    setConnectionSearch,
    setRecentConnections,
    setRecentSearch,
  };
}
