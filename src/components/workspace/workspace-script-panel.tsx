"use client";

import { createPortal } from "react-dom";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  FileCode2,
  Folder,
  FolderPlus,
  Pencil,
  Send,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";
import {
  SCRIPTS_CHANGED_EVENT,
  listScripts,
  replaceScripts,
} from "@services/api/scripts";
import { appWebSocketClient } from "@services/client/app-websocket-client";
import { cn } from "@utils/cn";
import {
  buildWorkspaceNodes,
  serializeSharedScripts,
  toSharedScriptRecords,
  type WorkspaceScriptNode,
} from "@models/workspace/workspace-script-tree-model";
import {
  readStoredWorkspaceNodes,
  writeStoredWorkspaceNodes,
} from "@services/workspace/workspace-script-tree-storage";
import { useAppDialog } from "@hooks/app/use-app-dialog";

export type WorkspaceScriptSessionTarget = {
  sessionId: string;
  label: string;
};

type WorkspaceScriptPanelProps = {
  isEnglish: boolean;
  currentSessionId?: string;
  sessionTargets: WorkspaceScriptSessionTarget[];
};

type TreeEntry = {
  node: WorkspaceScriptNode;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
};

const ROOT_KEY = "__root__";
const MENU_MARGIN = 12;
const MENU_WIDTH = 172;
const MENU_HEIGHT = 170;

function createNodeId(prefix: string) {
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${random}`;
}

function getMenuPosition(x: number, y: number) {
  if (typeof window === "undefined") {
    return { left: x, top: y };
  }
  const maxLeft = Math.max(MENU_MARGIN, window.innerWidth - MENU_WIDTH - MENU_MARGIN);
  const maxTop = Math.max(MENU_MARGIN, window.innerHeight - MENU_HEIGHT - MENU_MARGIN);
  return {
    left: Math.min(Math.max(x, MENU_MARGIN), maxLeft),
    top: Math.min(Math.max(y, MENU_MARGIN), maxTop),
  };
}

function normalizeScriptContent(content: string) {
  const normalized = content.replace(/\r\n/g, "\n");
  return normalized.endsWith("\n") ? normalized : `${normalized}\n`;
}

export function WorkspaceScriptPanel({
  isEnglish,
  currentSessionId,
  sessionTargets: _sessionTargets,
}: WorkspaceScriptPanelProps) {
  void _sessionTargets;
  const [nodes, setNodes] = useState<WorkspaceScriptNode[]>([]);
  const [ready, setReady] = useState(false);
  const [expandedFolderIds, setExpandedFolderIds] = useState<string[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [editorContent, setEditorContent] = useState("");
  const [treeMenu, setTreeMenu] = useState<{ x: number; y: number; targetId: string | null } | null>(null);
  const [inlineDraft, setInlineDraft] = useState<{
    kind: "folder" | "script";
    parentId: string | null;
    value: string;
  } | null>(null);
  const { confirm, prompt } = useAppDialog();
  const sharedScriptsSnapshotRef = useRef("");
  const inlineCommittingRef = useRef(false);

  const labels = useMemo(
    () => ({
      emptyTree: isEnglish ? "No scripts available." : "暂无脚本数据。",
      createFolder: isEnglish ? "New Folder" : "新建文件夹",
      createScript: isEnglish ? "New Script" : "新建脚本",
      rename: isEnglish ? "Rename" : "重命名",
      remove: isEnglish ? "Delete" : "删除",
      createFolderPrompt: isEnglish ? "Folder name" : "文件夹名称",
      createScriptPrompt: isEnglish ? "Script name" : "脚本名称",
      renamePrompt: isEnglish ? "Rename to" : "重命名为",
      deleteConfirm: isEnglish ? "Delete selected item?" : "确认删除当前项目吗？",
      reset: isEnglish ? "Reset" : "重置",
      save: isEnglish ? "Save" : "保存",
      saveDone: isEnglish ? "Saved." : "已保存。",
      sendScript: isEnglish ? "Send Script" : "发送脚本",
      sendNoTarget: isEnglish ? "Current session is unavailable." : "当前会话不可用。",
      sendOnlyScript: isEnglish ? "Only script items can be sent." : "仅脚本项可发送。",
      sendEmpty: isEnglish ? "Script content is empty." : "脚本内容为空。",
      sendDone: isEnglish ? "Script sent to current session." : "脚本已发送到当前会话。",
    }),
    [isEnglish],
  );

  useEffect(() => {
    if (typeof window === "undefined") {
      setReady(true);
      return;
    }

    let disposed = false;

    const applySharedScripts = async () => {
      try {
        const storedNodes = readStoredWorkspaceNodes();
        const storedScriptNodes = storedNodes.filter((node) => node.type === "script");
        let sharedScripts = await listScripts();

        if (sharedScripts.length === 0 && storedScriptNodes.length > 0) {
          sharedScripts = await replaceScripts(toSharedScriptRecords(storedNodes));
        }

        if (disposed) return;

        const nextNodes = buildWorkspaceNodes(storedNodes, sharedScripts, isEnglish);
        const nextSnapshot = serializeSharedScripts(nextNodes);
        sharedScriptsSnapshotRef.current = nextSnapshot;

        setNodes((prev) => {
          const prevSnapshot = serializeSharedScripts(prev);
          const prevTree = JSON.stringify(prev);
          const nextTree = JSON.stringify(nextNodes);
          return prevSnapshot === nextSnapshot && prevTree === nextTree ? prev : nextNodes;
        });
        setExpandedFolderIds((prev) => {
          const nextFolderIds = nextNodes
            .filter((item) => item.type === "folder")
            .map((item) => item.id);
          return prev.length > 0 ? prev.filter((id) => nextFolderIds.includes(id)) : nextFolderIds;
        });
        setSelectedNodeId((prev) => {
          if (prev && nextNodes.some((item) => item.id === prev)) {
            return prev;
          }
          return nextNodes.find((item) => item.type === "script")?.id ?? null;
        });
      } catch (error) {
        if (disposed) return;
        toast.error(error instanceof Error ? error.message : String(error));
      } finally {
        if (!disposed) {
          setReady(true);
        }
      }
    };

    void applySharedScripts();

    const handleScriptsChanged = () => {
      void applySharedScripts();
    };

    window.addEventListener(SCRIPTS_CHANGED_EVENT, handleScriptsChanged);
    return () => {
      disposed = true;
      window.removeEventListener(SCRIPTS_CHANGED_EVENT, handleScriptsChanged);
    };
  }, [isEnglish]);

  useEffect(() => {
    if (!ready || typeof window === "undefined") return;
    writeStoredWorkspaceNodes(nodes);
    const nextSnapshot = serializeSharedScripts(nodes);
    if (nextSnapshot === sharedScriptsSnapshotRef.current) {
      return;
    }
    sharedScriptsSnapshotRef.current = nextSnapshot;
    void replaceScripts(toSharedScriptRecords(nodes)).catch((error) => {
      toast.error(error instanceof Error ? error.message : String(error));
    });
  }, [nodes, ready]);

  useEffect(() => {
    if (!selectedNodeId) return;
    if (nodes.some((item) => item.id === selectedNodeId)) return;
    setSelectedNodeId(null);
  }, [nodes, selectedNodeId]);

  const childrenMap = useMemo(() => {
    const map = new Map<string, WorkspaceScriptNode[]>();
    nodes.forEach((node) => {
      const key = node.parentId ?? ROOT_KEY;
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
  }, [nodes]);

  const treeEntries = useMemo(() => {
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

    walk(ROOT_KEY, 0);
    return result;
  }, [childrenMap, expandedFolderIds]);

  const selectedNode = useMemo(
    () => nodes.find((item) => item.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId],
  );
  const hasEditorChanges =
    selectedNode?.type === "script" && editorContent !== selectedNode.content;

  const toggleFolder = useCallback((folderId: string) => {
    setExpandedFolderIds((prev) =>
      prev.includes(folderId)
        ? prev.filter((id) => id !== folderId)
        : [...prev, folderId],
    );
  }, []);

  useEffect(() => {
    if (!selectedNode || selectedNode.type !== "script") {
      setEditorContent("");
      return;
    }
    setEditorContent(selectedNode.content);
  }, [selectedNode]);

  const saveScriptContent = useCallback(() => {
    if (!selectedNode || selectedNode.type !== "script") return;
    const now = Date.now();
    setNodes((prev) =>
      prev.map((node) =>
        node.id === selectedNode.id
          ? { ...node, content: editorContent, updatedAt: now }
          : node,
      ),
    );
    toast.success(labels.saveDone);
  }, [editorContent, labels.saveDone, selectedNode]);

  const resetEditorContent = useCallback(() => {
    if (!selectedNode || selectedNode.type !== "script") return;
    setEditorContent(selectedNode.content);
  }, [selectedNode]);

  const getContextParentId = useCallback(
    (targetId: string | null) => {
      const targetNode = targetId ? nodes.find((node) => node.id === targetId) ?? null : null;
      if (!targetNode) return null;
      return targetNode.type === "folder" ? targetNode.id : targetNode.parentId;
    },
    [nodes],
  );

  const createNode = useCallback((kind: "folder" | "script", parentId: string | null, name: string) => {
    const now = Date.now();
    const next: WorkspaceScriptNode = {
      id: createNodeId(kind),
      name: name.trim(),
      type: kind,
      parentId,
      content: "",
      createdAt: now,
      updatedAt: now,
    };
    setNodes((prev) => [...prev, next]);
    setExpandedFolderIds((prev) =>
      parentId && !prev.includes(parentId) ? [...prev, parentId] : prev,
    );
    setSelectedNodeId(next.id);
  }, []);

  const startInlineCreate = useCallback((kind: "folder" | "script", targetId: string | null) => {
    const parentId = getContextParentId(targetId);
    setInlineDraft({
      kind,
      parentId,
      value: kind === "folder" ? "new-folder" : "new-script.sh",
    });
  }, [getContextParentId]);

  const commitInlineCreate = useCallback(() => {
    if (!inlineDraft) return;
    if (inlineCommittingRef.current) return;
    const value = inlineDraft.value.trim();
    if (!value) {
      setInlineDraft(null);
      return;
    }
    inlineCommittingRef.current = true;
    createNode(inlineDraft.kind, inlineDraft.parentId, value);
    setInlineDraft(null);
    queueMicrotask(() => {
      inlineCommittingRef.current = false;
    });
  }, [createNode, inlineDraft]);

  const renameNode = useCallback(async (targetId: string | null) => {
    if (!targetId) return;
    const node = nodes.find((item) => item.id === targetId);
    if (!node) return;
    const value = await prompt({
      title: isEnglish ? "Rename Item" : "重命名",
      message: labels.renamePrompt,
      defaultValue: node.name,
      placeholder: node.name,
      confirmText: isEnglish ? "Rename" : "重命名",
      cancelText: isEnglish ? "Cancel" : "取消",
    });
    if (!value?.trim()) return;
    const now = Date.now();
    setNodes((prev) =>
      prev.map((item) =>
        item.id === node.id ? { ...item, name: value.trim(), updatedAt: now } : item,
      ),
    );
  }, [isEnglish, labels.renamePrompt, nodes, prompt]);

  const removeNode = useCallback(async (targetId: string | null) => {
    if (!targetId) return;
    const confirmed = await confirm({
      title: isEnglish ? "Delete Item" : "删除项目",
      message: labels.deleteConfirm,
      confirmText: isEnglish ? "Delete" : "删除",
      cancelText: isEnglish ? "Cancel" : "取消",
      destructive: true,
    });
    if (!confirmed) return;

    const removeIds = new Set<string>();
    const collect = (id: string) => {
      removeIds.add(id);
      const children = childrenMap.get(id) ?? [];
      children.forEach((child) => collect(child.id));
    };
    collect(targetId);

    setNodes((prev) => prev.filter((node) => !removeIds.has(node.id)));
    setExpandedFolderIds((prev) => prev.filter((id) => !removeIds.has(id)));
    setSelectedNodeId((prev) => (prev && removeIds.has(prev) ? null : prev));
  }, [childrenMap, confirm, isEnglish, labels.deleteConfirm]);

  useEffect(() => {
    if (!treeMenu) return;
    const closeMenu = () => setTreeMenu(null);
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setTreeMenu(null);
      }
    };
    window.addEventListener("mousedown", closeMenu);
    window.addEventListener("scroll", closeMenu, true);
    window.addEventListener("keydown", handleEsc);
    return () => {
      window.removeEventListener("mousedown", closeMenu);
      window.removeEventListener("scroll", closeMenu, true);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [treeMenu]);

  const sendToSession = useCallback(async (sessionId: string, rawContent: string) => {
    const payload = normalizeScriptContent(rawContent);
    await appWebSocketClient.sendTerminalWrite(sessionId, payload);
  }, []);

  const sendSelectedScript = useCallback(async () => {
    if (!selectedNode || selectedNode.type !== "script") {
      toast.info(labels.sendOnlyScript);
      return;
    }
    if (!currentSessionId) {
      toast.info(labels.sendNoTarget);
      return;
    }
    const payload = editorContent.trim();
    if (!payload) {
      toast.info(labels.sendEmpty);
      return;
    }

    try {
      await sendToSession(currentSessionId, payload);
      toast.success(labels.sendDone);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    }
  }, [
    currentSessionId,
    editorContent,
    labels.sendDone,
    labels.sendEmpty,
    labels.sendNoTarget,
    labels.sendOnlyScript,
    selectedNode,
    sendToSession,
  ]);

  return (
    <div className="grid h-full min-h-0 grid-cols-1 overflow-hidden border-t border-[color:var(--theme-border-primary)] md:grid-cols-2">
      <section className="flex min-h-0 flex-col border-b border-[color:var(--theme-border-primary)] md:border-b-0 md:border-r">
        <div
          className="min-h-0 flex-1 overflow-auto p-3"
          onContextMenu={(event) => {
            event.preventDefault();
            setTreeMenu({ x: event.clientX, y: event.clientY, targetId: null });
          }}
        >
          {inlineDraft ? (
            <div className="app-surface-dense mb-2 rounded-lg border border-[color:var(--theme-border-primary)] px-2 py-2">
              <div className="mb-1 text-[10px] text-[color:var(--theme-text-secondary)]">
                {inlineDraft.parentId
                  ? (nodes.find((node) => node.id === inlineDraft.parentId)?.name ?? "/")
                  : "/"}
              </div>
              <Input
                value={inlineDraft.value}
                autoFocus
                onChange={(event) =>
                  setInlineDraft((prev) => (prev ? { ...prev, value: event.target.value } : prev))
                }
                onBlur={commitInlineCreate}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    commitInlineCreate();
                    return;
                  }
                  if (event.key === "Escape") {
                    event.preventDefault();
                    setInlineDraft(null);
                  }
                }}
                className="h-8 rounded-md px-2 text-xs"
              />
            </div>
          ) : null}
          {treeEntries.length > 0 ? (
            <div className="space-y-0.5">
              {treeEntries.map(({ node, depth, hasChildren, expanded }) => {
                const selected = node.id === selectedNodeId;
                return (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => {
                      if (
                        node.type === "folder" &&
                        hasChildren &&
                        !expandedFolderIds.includes(node.id)
                      ) {
                        setExpandedFolderIds((prev) => [...prev, node.id]);
                      }
                      setSelectedNodeId(node.id);
                    }}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      setSelectedNodeId(node.id);
                      setTreeMenu({ x: event.clientX, y: event.clientY, targetId: node.id });
                    }}
                    className={cn(
                      "group flex h-8 w-full items-center gap-1 rounded-lg pr-2 text-left text-xs transition-colors",
                      selected
                        ? "bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_14%,var(--theme-bg-secondary))] text-[var(--theme-text-primary)]"
                        : "text-[var(--theme-text-secondary)] hover:bg-[color:var(--theme-bg-hover)]",
                    )}
                    style={{ paddingLeft: `${Math.max(6, depth * 14 + 6)}px` }}
                  >
                    <span
                      className="inline-flex h-4 w-4 items-center justify-center rounded"
                      onClick={(event) => {
                        if (node.type !== "folder") return;
                        event.stopPropagation();
                        toggleFolder(node.id);
                      }}
                    >
                      {node.type === "folder" ? (
                        hasChildren ? (
                          expanded ? (
                            <ChevronDown className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )
                        ) : (
                          <span className="h-3.5 w-3.5" />
                        )
                      ) : (
                        <span className="h-3.5 w-3.5" />
                      )}
                    </span>

                    {node.type === "folder" ? (
                      <Folder className="h-3.5 w-3.5 shrink-0 text-[color:var(--theme-accent-secondary)]" />
                    ) : (
                      <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[var(--theme-accent-primary)]" />
                    )}
                    <span className="truncate">{node.name}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="px-3 py-4 text-xs text-[var(--theme-text-secondary)]">
              {labels.emptyTree}
            </div>
          )}
        </div>

        <div className="border-t border-[color:var(--theme-border-primary)] px-3 py-3">
          <div className="h-8" />
        </div>
      </section>

      <section className="flex min-h-0 flex-col">
        <div className="min-h-0 flex-1">
          {selectedNode?.type === "script" ? (
            <textarea
              value={editorContent}
              onChange={(event) => setEditorContent(event.target.value)}
              className="h-full w-full min-h-0 resize-none border-0 bg-transparent px-4 py-3 text-xs leading-6 text-[var(--theme-text-primary)] outline-none"
            />
          ) : <div className="h-full" />}
        </div>

        <div className="border-t border-[color:var(--theme-border-primary)] px-3 py-3">
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="h-8 px-3 text-[11px]"
              onClick={resetEditorContent}
              disabled={!hasEditorChanges}
            >
              {labels.reset}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="h-8 px-3 text-[11px]"
              onClick={saveScriptContent}
              disabled={!hasEditorChanges}
            >
              {labels.save}
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-8 px-3 text-[11px]"
              onClick={() => void sendSelectedScript()}
              disabled={!currentSessionId || !selectedNode || selectedNode.type !== "script"}
            >
              <Send className="h-3.5 w-3.5" />
              {labels.sendScript}
            </Button>
          </div>
        </div>
      </section>

      {treeMenu && typeof document !== "undefined"
        ? createPortal(
            <div
              className="app-surface-floating fixed z-[80] min-w-40 rounded-xl p-1.5"
              style={getMenuPosition(treeMenu.x, treeMenu.y)}
              onMouseDown={(event) => event.stopPropagation()}
              onContextMenu={(event) => event.preventDefault()}
            >
              <Button
                variant="ghost"
                size="sm"
                className="h-8 w-full justify-start px-2 text-xs"
                onClick={() => {
                  startInlineCreate("folder", treeMenu.targetId);
                  setTreeMenu(null);
                }}
              >
                <FolderPlus className="h-3.5 w-3.5" />
                {labels.createFolder}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 w-full justify-start px-2 text-xs"
                onClick={() => {
                  startInlineCreate("script", treeMenu.targetId);
                  setTreeMenu(null);
                }}
              >
                <FileCode2 className="h-3.5 w-3.5" />
                {labels.createScript}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 w-full justify-start px-2 text-xs"
                onClick={() => {
                  void renameNode(treeMenu.targetId);
                  setTreeMenu(null);
                }}
                disabled={!treeMenu.targetId}
              >
                <Pencil className="h-3.5 w-3.5" />
                {labels.rename}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 w-full justify-start px-2 text-xs text-[color:var(--theme-error)]"
                onClick={() => {
                  void removeNode(treeMenu.targetId);
                  setTreeMenu(null);
                }}
                disabled={!treeMenu.targetId}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {labels.remove}
              </Button>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
