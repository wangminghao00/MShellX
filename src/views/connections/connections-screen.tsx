"use client";

import { Suspense, type ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { useI18n } from "@hooks/app/use-i18n";
import { useAppDialog } from "@hooks/app/use-app-dialog";
import { useConfigStore } from "@stores/config/use-config-store";
import {
  createConnectionConfig,
  createConnectionFolder,
  deleteConnection,
  exportConnections,
  getConnection,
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
  buildChildrenMap,
  collectNodeIdsForDelete,
  configDraftFromNode,
  deserializeConnectionNodes,
  isConfigNode,
  isFolderNode,
  resolveFolderTargetId,
} from "@models/connections/connection-tree";
import { getConnectionPageText } from "@views/connections/connection-text";
import { ConnectionsWorkbench } from "@components/connections/connections-workbench";
import { ConnectionContextMenu } from "@components/connections/connection-context-menu";
import { ConnectionEditorDialog } from "@components/connections/connection-editor-dialog";
import { FolderEditorDialog } from "@components/connections/folder-editor-dialog";
import type { ConnectionConfigDraft, ConnectionNode } from "@models/connections/connection-types";

type ConnectionsScreenProps = {
  active?: boolean;
  preloaded?: boolean;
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

function ConnectionsPageContent({
  active = true,
}: ConnectionsScreenProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t, isEnglish } = useI18n();
  const { confirm } = useAppDialog();
  const lowPerfMode = useConfigStore((state) => state.config.lowPerfMode);
  const desktopFPS = useConfigStore((state) => state.config.desktopFPS);
  const desktopQuality = useConfigStore((state) => state.config.desktopQuality);
  const desktopColorDepth = useConfigStore((state) => state.config.desktopColorDepth);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const handledIntentRef = useRef<string | null>(null);

  const [nodes, setNodes] = useState<ConnectionNode[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedNodeDetails, setSelectedNodeDetails] = useState<ConnectionNode | null>(null);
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

  useEffect(() => {
    if (!active) {
      return;
    }
    let cancelled = false;

    const load = async () => {
      try {
        const nextNodes = ensureApiArray(await fetchConnectionNodes());
        if (cancelled) return;
        setNodes(nextNodes);
        setSelectedId((prev) => resolveSelectedConnectionId(nextNodes, prev));
        setExpandedIds((prev) => {
          const valid = prev.filter((id) => nextNodes.some((item) => item.id === id));
          if (valid.length > 0) return valid;
          return nextNodes.filter((item) => item.kind === "folder" && item.parentId === null).map((item) => item.id);
        });
      } catch (error) {
        if (!cancelled) {
          toast.error(error instanceof Error ? error.message : labels.invalidImport);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [active, labels]);

  useEffect(() => {
    const nodeIdSet = new Set(nodes.map((item) => item.id));
    setSelectedId((prev) => resolveSelectedConnectionId(nodes, prev));
    setSelectedNodeDetails((prev) => (prev && nodeIdSet.has(prev.id) ? prev : null));
    setCheckedIds((prev) => prev.filter((item) => nodeIdSet.has(item)));
    setExpandedIds((prev) => prev.filter((item) => nodeIdSet.has(item)));
  }, [nodes]);

  const nodeMap = useMemo(() => new Map(nodes.map((item) => [item.id, item])), [nodes]);
  const selectedFolderId = resolveFolderTargetId(nodes, selectedId);
  const checkedSet = useMemo(() => new Set(checkedIds), [checkedIds]);
  const expandedSet = useMemo(() => new Set(expandedIds), [expandedIds]);
  const contextNode = contextMenu.nodeId ? nodeMap.get(contextMenu.nodeId) ?? null : null;
  const selectedListNode = selectedId ? nodeMap.get(selectedId) ?? null : null;
  const selectedNode =
    selectedNodeDetails && selectedNodeDetails.id === selectedId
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
    if (!selectedId) {
      setSelectedNodeDetails(null);
      return;
    }

    if (isFolderNode(selectedListNode)) {
      setSelectedNodeDetails(selectedListNode);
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

  const reloadConnections = async (preferredSelectedId?: string | null) => {
    const nextNodes = ensureApiArray(await fetchConnectionNodes());
    setNodes(nextNodes);
    setSelectedId((prev) =>
      resolveSelectedConnectionId(nextNodes, prev, preferredSelectedId),
    );
    setExpandedIds((prev) => {
      const valid = prev.filter((id) => nextNodes.some((item) => item.id === id));
      if (valid.length > 0) return valid;
      return nextNodes.filter((item) => item.kind === "folder" && item.parentId === null).map((item) => item.id);
    });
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

  const openCreateFolder = useCallback((parentHint?: string | null) => {
    const parentId = resolveFolderTargetId(nodes, parentHint ?? selectedId);
    setFolderDialogEditingId(null);
    setFolderDialogParentId(parentId);
    setFolderDialogOpen(true);
    closeContextMenu();
  }, [closeContextMenu, nodes, selectedId]);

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
  }, [closeContextMenu, ensureExpanded, labels.selectNodeFirst, nodeMap, selectedFolderId]);

  const openEditNode = (node: ConnectionNode) => {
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
            prev.map((item) => (item.id === editableNode.id ? editableNode : item)),
          );
        } catch (error) {
          toast.error(
            error instanceof Error
              ? error.message
              : labels.loadDetailFail,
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
  };

  const deleteByIds = async (ids: string[]) => {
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
  };

  const handleCopyConfig = (node: ConnectionNode | null) => {
    if (!isConfigNode(node)) return;
    setClipboardDraft(configDraftFromNode(node));
    toast.success(labels.copyOk);
    closeContextMenu();
  };

  const handlePasteConfig = async (folderHint?: string | null) => {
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
  };

  const handleContextAction = (action: "addNode" | "addConfig" | "edit" | "delete" | "copyConfig" | "pasteConfig") => {
    if (action === "addNode") {
      const parentId = contextNode ? (isFolderNode(contextNode) ? contextNode.id : contextNode.parentId) : contextMenu.targetFolderId;
      openCreateFolder(parentId);
      return;
    }

    if (action === "addConfig") {
      const folderId = contextNode ? (isFolderNode(contextNode) ? contextNode.id : contextNode.parentId) : contextMenu.targetFolderId;
      openCreateConfig(folderId);
      return;
    }

    if (action === "pasteConfig") {
      const folderId = contextNode
        ? isFolderNode(contextNode)
          ? contextNode.id
          : contextNode.parentId
        : contextMenu.targetFolderId;
      handlePasteConfig(folderId);
      return;
    }

    if (!contextNode) return;

    if (action === "edit") {
      openEditNode(contextNode);
      return;
    }

    if (action === "delete") {
      deleteByIds([contextNode.id]);
      return;
    }

    if (action === "copyConfig") {
      handleCopyConfig(contextNode);
      return;
    }
  };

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

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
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
  };

  const handleExport = () => {
    void (async () => {
      try {
        const payload = ensureApiValue(await exportConnections());
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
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
  };

  const connectNode = useCallback((nodeId: string, fallbackName: string) => {
    void (async () => {
      const targetNode = nodeMap.get(nodeId);
      const nodeName = targetNode?.name ?? fallbackName;

      try {
        if (isConfigNode(targetNode) && targetNode.protocol === "vnc") {
          const launch = ensureApiValue(await openRuntimeConnection(nodeId, {
            profile: resolveDesktopPerformanceProfile({
              desktopQuality,
              desktopColorDepth,
              lowPerfMode,
            }),
            targetFps: resolveEffectiveDesktopFps({
              desktopFPS,
              lowPerfMode,
            }),
          }));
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
  }, [
    desktopColorDepth,
    desktopFPS,
    desktopQuality,
    isEnglish,
    labels,
    lowPerfMode,
    nodeMap,
    router,
  ]);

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
  }, [active, nodeMap, openCreateConfig, router, searchParams]);

  return (
    <>
      <div onClick={closeContextMenu} className="h-full">
        <ConnectionsWorkbench
          labels={labels}
          isEnglish={isEnglish}
          foldersCount={foldersCount}
          connectionsCount={connectionsCount}
          query={query}
          setQuery={setQuery}
          onImport={() => importInputRef.current?.click()}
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

      <ConnectionEditorDialog
        key={configDialogKey}
        open={configDialogOpen}
        isEnglish={isEnglish}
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

      <FolderEditorDialog
        key={folderDialogKey}
        open={folderDialogOpen}
        isEnglish={isEnglish}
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

      <ConnectionContextMenu
        open={contextMenu.open}
        x={contextMenu.x}
        y={contextMenu.y}
        node={contextNode}
        hasClipboard={Boolean(clipboardDraft)}
        isEnglish={isEnglish}
        onClose={closeContextMenu}
        onAction={handleContextAction}
      />
    </>
  );
}

export default function ConnectionsPage({
  active = true,
  preloaded = false,
}: ConnectionsScreenProps) {
  return (
    <Suspense fallback={null}>
      <ConnectionsPageContent active={active} preloaded={preloaded} />
    </Suspense>
  );
}


