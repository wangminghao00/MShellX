"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { toast } from "@components/ui/notify";
import { useI18n } from "@hooks/app/use-i18n";
import { useAppDialog } from "@hooks/app/use-app-dialog";
import { getConnectionPageText } from "@models/connections/connection-page-text";
import {
  createConnectionConfig,
  createConnectionFolder,
  getConnection,
  getConnectionProfile,
  listConnections as fetchConnectionNodes,
  updateConnectionConfig,
  updateConnectionFolder,
} from "@services/api/connections";
import {
  ensureApiArray,
  ensureApiValue,
} from "@services/client/tauri-client";
import {
  buildChildrenMap,
  isConfigNode,
  isFolderNode,
  resolveFolderTargetId,
} from "@models/connections/connection-tree";
import { ConnectionsWorkbench } from "@components/connections/connections-workbench";
import type { ConnectionProfile } from "@models/connections/connection-profile";
import type { ConnectionConfigDraft, ConnectionNode } from "@models/connections/connection-types";
import { useConnectionsScreenActions } from "./use-connections-screen-actions";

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

function ConnectionsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t } = useI18n();
  const { confirm } = useAppDialog();
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const handledIntentRef = useRef<string | null>(null);

  const [nodes, setNodes] = useState<ConnectionNode[]>([]);
  const [nodesLoaded, setNodesLoaded] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedNodeDetails, setSelectedNodeDetails] = useState<ConnectionNode | null>(null);
  const [selectedProfileDetails, setSelectedProfileDetails] = useState<ConnectionProfile | null>(null);
  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [query, setQuery] = useState("");

  const [configDialogOpen, setConfigDialogOpen] = useState(false);
  const [editingConfigId, setEditingConfigId] = useState<string | null>(null);
  const [configParentId, setConfigParentId] = useState<string | null>(null);

  const [folderDialogOpen, setFolderDialogOpen] = useState(false);
  const [folderDialogEditingId, setFolderDialogEditingId] = useState<string | null>(null);
  const [folderDialogParentId, setFolderDialogParentId] = useState<string | null>(null);

  const [contextMenu, setContextMenu] = useState<{
    open: boolean;
    x: number;
    y: number;
    nodeId: string | null;
    targetFolderId: string | null;
  }>({
    open: false,
    x: 0,
    y: 0,
    nodeId: null,
    targetFolderId: null,
  });

  const [clipboardDraft, setClipboardDraft] = useState<ConnectionConfigDraft | null>(null);
  const labels = useMemo(() => getConnectionPageText(t), [t]);
  const applyConnectionSnapshot = useCallback(
    (
      nextNodes: ConnectionNode[],
      preferredSelectedId?: string | null,
    ) => {
      const nextNodeMap = new Map(nextNodes.map((item) => [item.id, item]));
      setNodes(nextNodes);
      setSelectedId((prev) =>
        resolveSelectedConnectionId(nextNodes, prev, preferredSelectedId),
      );
      setSelectedNodeDetails((prev) =>
        prev && nextNodeMap.has(prev.id) ? prev : null,
      );
      setSelectedProfileDetails((prev) =>
        prev && nextNodeMap.has(prev.nodeId) ? prev : null,
      );
      setCheckedIds((prev) =>
        prev.filter((item) => nextNodeMap.has(item)),
      );
      setExpandedIds((prev) => {
        const valid = prev.filter((id) => nextNodeMap.has(id));
        if (valid.length > 0) {
          return valid;
        }
        return nextNodes
          .filter((item) => item.kind === "folder" && item.parentId === null)
          .map((item) => item.id);
      });
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    setNodesLoaded(false);

    const load = async () => {
      try {
        const nextNodes = ensureApiArray(await fetchConnectionNodes());
        if (cancelled) return;
        applyConnectionSnapshot(nextNodes);
      } catch (error) {
        if (!cancelled) {
          toast.error(error instanceof Error ? error.message : labels.invalidImport);
        }
      } finally {
        if (!cancelled) {
          setNodesLoaded(true);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [applyConnectionSnapshot, labels]);

  const nodeMap = useMemo(() => new Map(nodes.map((item) => [item.id, item])), [nodes]);
  const selectedFolderId = resolveFolderTargetId(nodes, selectedId);
  const checkedSet = useMemo(() => new Set(checkedIds), [checkedIds]);
  const expandedSet = useMemo(() => new Set(expandedIds), [expandedIds]);
  const contextNode = contextMenu.nodeId ? nodeMap.get(contextMenu.nodeId) ?? null : null;
  const selectedListNode = selectedId ? nodeMap.get(selectedId) ?? null : null;
  const selectedNode =
    !selectedListNode
      ? null
      : isFolderNode(selectedListNode)
        ? selectedListNode
        : selectedNodeDetails && selectedNodeDetails.id === selectedId
          ? selectedNodeDetails
          : selectedListNode;
  const editingConfigCandidate = editingConfigId ? nodeMap.get(editingConfigId) ?? null : null;
  const editingFolderCandidate = folderDialogEditingId ? nodeMap.get(folderDialogEditingId) ?? null : null;
  const editingConfigNode = isConfigNode(editingConfigCandidate) ? editingConfigCandidate : null;
  const editingFolderNode = isFolderNode(editingFolderCandidate) ? editingFolderCandidate : null;
  const configDialogKey = `config-${configDialogOpen ? "open" : "closed"}-${editingConfigId ?? "new"}-${configParentId ?? "none"}`;
  const folderDialogKey = `folder-${folderDialogOpen ? "open" : "closed"}-${folderDialogEditingId ?? "new"}-${folderDialogParentId ?? "none"}`;

  const connectionsCount = nodes.filter((item) => item.kind === "config").length;
  const foldersCount = nodes.filter((item) => item.kind === "folder").length;
  const childrenMap = useMemo(() => buildChildrenMap(nodes), [nodes]);
  const selectedChildrenCount = useMemo(
    () => (selectedNode ? (childrenMap.get(selectedNode.id) ?? []).length : 0),
    [childrenMap, selectedNode]
  );
  const selectedDescendantsCount = useMemo(() => {
    if (!selectedNode) return 0;
    const stack = [...(childrenMap.get(selectedNode.id) ?? [])];
    let count = 0;
    while (stack.length > 0) {
      const current = stack.pop();
      if (!current) continue;
      count += 1;
      const children = childrenMap.get(current.id) ?? [];
      stack.push(...children);
    }
    return count;
  }, [childrenMap, selectedNode]);

  useEffect(() => {
    if (!selectedId || !selectedListNode || isFolderNode(selectedListNode)) {
      setSelectedProfileDetails(null);
      return;
    }

    let cancelled = false;
    void getConnection(selectedId)
      .then(ensureApiValue)
      .then((detail) => {
        if (cancelled) return;
        setSelectedNodeDetails(detail);
      })
      .catch(() => {
        if (!cancelled) {
          setSelectedNodeDetails(selectedListNode);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedId, selectedListNode]);

  useEffect(() => {
    if (!selectedId || !selectedListNode || isFolderNode(selectedListNode)) {
      return;
    }

    let cancelled = false;
    void getConnectionProfile(selectedId)
      .then(ensureApiValue)
      .then((profile) => {
        if (cancelled) return;
        setSelectedProfileDetails(profile);
      })
      .catch(() => {
        if (!cancelled) {
          setSelectedProfileDetails(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedId, selectedListNode]);

  const reloadConnections = async (preferredSelectedId?: string | null) => {
    const nextNodes = ensureApiArray(await fetchConnectionNodes());
    applyConnectionSnapshot(nextNodes, preferredSelectedId);
    return nextNodes;
  };

  const closeContextMenu = useCallback(() => {
    setContextMenu((prev) =>
      prev.open ? { open: false, x: 0, y: 0, nodeId: null, targetFolderId: null } : prev
    );
  }, []);

  const ensureExpanded = useCallback((folderId: string | null) => {
    if (!folderId) return;
    setExpandedIds((prev) => (prev.includes(folderId) ? prev : [...prev, folderId]));
  }, []);
  const {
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
  } = useConnectionsScreenActions({
    nodes,
    nodeMap,
    selectedId,
    selectedFolderId,
    contextNode,
    contextTargetFolderId: contextMenu.targetFolderId,
    clipboardDraft,
    labels,
    t,
    routerPush: (href) => {
      router.push(href);
    },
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
  });

  const handleSaveFolder = async (name: string) => {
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
  };

  const handleSaveConfig = async (draft: ConnectionConfigDraft) => {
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
  };

  useEffect(() => {
    const intent = searchParams.get("intent");
    if (!intent) {
      handledIntentRef.current = null;
      return;
    }

    const folderId = searchParams.get("folderId");
    const nodeId = searchParams.get("nodeId");
    const fingerprint = `${intent}:${folderId ?? ""}:${nodeId ?? ""}`;
    if (handledIntentRef.current === fingerprint) {
      return;
    }

    if (intent !== "import" && !nodesLoaded) {
      return;
    }

    if (intent === "new-config") {
      handledIntentRef.current = fingerprint;
      openCreateConfig(folderId);
      router.replace("/connections");
      return;
    }

    if (intent === "edit-config") {
      if (!nodeId) {
        handledIntentRef.current = fingerprint;
        router.replace("/connections");
        return;
      }
      const candidate = nodeMap.get(nodeId) ?? null;
      if (candidate && isConfigNode(candidate)) {
        handledIntentRef.current = fingerprint;
        openEditNode(candidate);
        router.replace("/connections");
        return;
      }
      handledIntentRef.current = fingerprint;
      router.replace("/connections");
      return;
    }

    if (intent === "import") {
      handledIntentRef.current = fingerprint;
      setTimeout(() => importInputRef.current?.click(), 0);
      router.replace("/connections");
    }
  }, [
    nodeMap,
    nodesLoaded,
    openCreateConfig,
    openEditNode,
    router,
    searchParams,
  ]);

  return (
    <>
      <div onClick={closeContextMenu} className="h-full">
        <ConnectionsWorkbench
          labels={labels}
          foldersCount={foldersCount}
          connectionsCount={connectionsCount}
          query={query}
          setQuery={setQuery}
          onImport={triggerImport}
          onExport={handleExport}
          nodes={nodes}
          expandedSet={expandedSet}
          checkedSet={checkedSet}
          selectedId={selectedId}
          onToggleExpand={(id) =>
            setExpandedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))
          }
          onToggleChecked={(id) =>
            setCheckedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))
          }
          onSelect={setSelectedId}
          onEditNode={openEditNode}
          onDeleteNode={(node) => deleteByIds([node.id])}
          onContextMenu={(event, node) => {
            event.preventDefault();
            event.stopPropagation();
            setSelectedId(node.id);
            setContextMenu({
              open: true,
              x: event.clientX,
              y: event.clientY,
              nodeId: node.id,
              targetFolderId: isFolderNode(node) ? node.id : node.parentId,
            });
          }}
          onBlankContextMenu={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setContextMenu({
              open: true,
              x: event.clientX,
              y: event.clientY,
              nodeId: null,
              targetFolderId: selectedFolderId ?? null,
            });
          }}
          onConnectNode={connectNode}
          onAddFolder={() => openCreateFolder()}
          onAddConfig={() => openCreateConfig()}
          onDeleteSelected={() => deleteByIds(checkedIds)}
          checkedCount={checkedIds.length}
          selectedNode={selectedNode}
          selectedProfile={selectedProfileDetails}
          selectedChildrenCount={selectedChildrenCount}
          selectedDescendantsCount={selectedDescendantsCount}
          hasClipboard={Boolean(clipboardDraft)}
          onCopyConfig={handleCopyConfig}
          onPasteConfig={() => void handlePasteConfig()}
        />
      </div>

      <input
        ref={importInputRef}
        type="file"
        accept=".json,application/json,text/json"
        className="hidden"
        onChange={handleImportFile}
      />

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
  );
}

export default function ConnectionsPage() {
  return (
    <Suspense fallback={null}>
      <ConnectionsPageContent />
    </Suspense>
  );
}
