"use client";

import {
  type ChangeEvent,
  type MouseEvent as ReactMouseEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { useI18n } from "@hooks/app/use-i18n";
import { listConnections as fetchConnectionNodes, getConnection } from "@services/api/connections";
import { ensureApiArray, ensureApiValue } from "@services/client/tauri-client";
import {
  buildChildrenMap,
  isConfigNode,
  isFolderNode,
  resolveFolderTargetId,
} from "@models/connections/connection-tree";
import { getConnectionPageText } from "@models/connections/connection-page-text";
import type {
  ConnectionConfigDraft,
  ConnectionNode,
} from "@models/connections/connection-types";
import { useConnectionsScreenActions } from "./use-connections-screen-actions";

type ContextMenuState = {
  open: boolean;
  x: number;
  y: number;
  nodeId: string | null;
  targetFolderId: string | null;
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

export function useConnectionsScreen(active = true) {
  const { t, isEnglish } = useI18n();
  const labels = useMemo(() => getConnectionPageText(t), [t]);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const handledIntentRef = useRef<string | null>(null);

  const [nodes, setNodes] = useState<ConnectionNode[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedNodeDetails, setSelectedNodeDetails] =
    useState<ConnectionNode | null>(null);
  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [query, setQuery] = useState("");

  const [configDialogOpen, setConfigDialogOpen] = useState(false);
  const [editingConfigId, setEditingConfigId] = useState<string | null>(null);
  const [configParentId, setConfigParentId] = useState<string | null>(null);

  const [folderDialogOpen, setFolderDialogOpen] = useState(false);
  const [folderDialogEditingId, setFolderDialogEditingId] =
    useState<string | null>(null);
  const [folderDialogParentId, setFolderDialogParentId] = useState<string | null>(null);

  const [contextMenu, setContextMenu] = useState<ContextMenuState>({
    open: false,
    x: 0,
    y: 0,
    nodeId: null,
    targetFolderId: null,
  });

  const [clipboardDraft, setClipboardDraft] =
    useState<ConnectionConfigDraft | null>(null);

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
          const valid = prev.filter((id) =>
            nextNodes.some((item) => item.id === id),
          );
          if (valid.length > 0) return valid;
          return nextNodes
            .filter((item) => item.kind === "folder" && item.parentId === null)
            .map((item) => item.id);
        });
      } catch (error) {
        if (!cancelled) {
          toast.error(
            error instanceof Error ? error.message : labels.invalidImport,
          );
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [active, labels.invalidImport]);

  useEffect(() => {
    const nodeIdSet = new Set(nodes.map((item) => item.id));
    const timer = window.setTimeout(() => {
      setSelectedId((prev) => resolveSelectedConnectionId(nodes, prev));
      setSelectedNodeDetails((prev) =>
        prev && nodeIdSet.has(prev.id) ? prev : null,
      );
      setCheckedIds((prev) => prev.filter((item) => nodeIdSet.has(item)));
      setExpandedIds((prev) => prev.filter((item) => nodeIdSet.has(item)));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [nodes]);

  const nodeMap = useMemo(() => new Map(nodes.map((item) => [item.id, item])), [nodes]);
  const selectedFolderId = resolveFolderTargetId(nodes, selectedId);
  const checkedSet = useMemo(() => new Set(checkedIds), [checkedIds]);
  const expandedSet = useMemo(() => new Set(expandedIds), [expandedIds]);
  const contextNode = contextMenu.nodeId
    ? nodeMap.get(contextMenu.nodeId) ?? null
    : null;
  const selectedListNode = selectedId ? nodeMap.get(selectedId) ?? null : null;
  const selectedNode =
    selectedNodeDetails && selectedNodeDetails.id === selectedId
      ? selectedNodeDetails
      : selectedListNode;
  const editingConfigCandidate = editingConfigId
    ? nodeMap.get(editingConfigId) ?? null
    : null;
  const editingFolderCandidate = folderDialogEditingId
    ? nodeMap.get(folderDialogEditingId) ?? null
    : null;
  const editingConfigNode = isConfigNode(editingConfigCandidate)
    ? editingConfigCandidate
    : null;
  const editingFolderNode = isFolderNode(editingFolderCandidate)
    ? editingFolderCandidate
    : null;
  const configDialogKey = `config-${configDialogOpen ? "open" : "closed"}-${editingConfigId ?? "new"}-${configParentId ?? "none"}`;
  const folderDialogKey = `folder-${folderDialogOpen ? "open" : "closed"}-${folderDialogEditingId ?? "new"}-${folderDialogParentId ?? "none"}`;

  const connectionsCount = nodes.filter((item) => item.kind === "config").length;
  const foldersCount = nodes.filter((item) => item.kind === "folder").length;
  const childrenMap = useMemo(() => buildChildrenMap(nodes), [nodes]);
  const selectedChildrenCount = useMemo(
    () => (selectedNode ? (childrenMap.get(selectedNode.id) ?? []).length : 0),
    [childrenMap, selectedNode],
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
      const timer = window.setTimeout(() => {
        setSelectedNodeDetails(null);
      }, 0);
      return () => window.clearTimeout(timer);
    }

    if (isFolderNode(selectedListNode)) {
      const timer = window.setTimeout(() => {
        setSelectedNodeDetails(selectedListNode);
      }, 0);
      return () => window.clearTimeout(timer);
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

  const actions = useConnectionsScreenActions({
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
  });

  return {
    labels,
    isEnglish,
    query,
    setQuery,
    foldersCount,
    connectionsCount,
    nodes,
    expandedSet,
    checkedSet,
    selectedId,
    selectedNode,
    selectedChildrenCount,
    selectedDescendantsCount,
    hasClipboard: Boolean(clipboardDraft),
    configDialogKey,
    configDialogOpen,
    editingConfigNode,
    folderDialogKey,
    folderDialogOpen,
    editingFolderName: editingFolderNode?.name ?? "",
    editingFolder: Boolean(folderDialogEditingId),
    importInputRef: actions.importInputRef,
    contextMenu: actions.contextMenu,
    contextNode: actions.contextNode,
    onImport: () => actions.importInputRef.current?.click(),
    onExport: actions.handleExport,
    onEditNode: actions.openEditNode,
    onContextMenu: (event: ReactMouseEvent<HTMLDivElement>, node: ConnectionNode) => {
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
    },
    onBlankContextMenu: (event: ReactMouseEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.stopPropagation();
      setContextMenu({
        open: true,
        x: event.clientX,
        y: event.clientY,
        nodeId: null,
        targetFolderId: selectedFolderId ?? null,
      });
    },
    onConnectNode: actions.connectNode,
    onAddFolder: () => actions.openCreateFolder(),
    onAddConfig: () => actions.openCreateConfig(),
    onCopyConfig: actions.handleCopyConfig,
    onCloseContextMenu: actions.closeContextMenu,
    onContextAction: actions.handleContextAction,
    onToggleExpand: (id: string) =>
      setExpandedIds((prev) =>
        prev.includes(id)
          ? prev.filter((item) => item !== id)
          : [...prev, id],
      ),
    onToggleChecked: (id: string) =>
      setCheckedIds((prev) =>
        prev.includes(id)
          ? prev.filter((item) => item !== id)
          : [...prev, id],
      ),
    onSelect: setSelectedId,
    onDeleteSelected: () => void actions.deleteByIds(checkedIds),
    onDeleteNode: (node: ConnectionNode) => void actions.deleteByIds([node.id]),
    onPasteConfig: () => void actions.handlePasteConfig(),
    onConfigDialogOpenChange: (open: boolean) => {
      setConfigDialogOpen(open);
      if (!open) {
        setEditingConfigId(null);
        setConfigParentId(null);
      }
    },
    onConfigSubmit: (draft: ConnectionConfigDraft) =>
      void actions.handleSaveConfig(draft),
    onFolderDialogOpenChange: (open: boolean) => {
      setFolderDialogOpen(open);
      if (!open) {
        setFolderDialogEditingId(null);
        setFolderDialogParentId(null);
      }
    },
    onFolderSubmit: (name: string) => void actions.handleSaveFolder(name),
    onImportFile: (event: ChangeEvent<HTMLInputElement>) =>
      void actions.handleImportFile(event),
  };
}
