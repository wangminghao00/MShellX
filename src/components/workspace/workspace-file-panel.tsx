"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useSFTP } from "@hooks/runtime/use-sftp";
import type { SftpFileInfo } from "@models/runtime/sftp";
import type { WorkspaceCommandHistoryEntry } from "@models/workspace/workspace-model";
import { useConfigStore } from "@stores/config/use-config-store";
import { cn } from "@utils/cn";
import { RemoteFileList } from "./remote-file-list";
import { RemoteFileTree } from "./remote-file-tree";
import { WorkspaceScriptPanel, type WorkspaceScriptSessionTarget } from "./workspace-script-panel";
import { buildAncestorPaths, getRemotePathName, normalizeRemotePath, sortDirectoryPaths, type DirectoryNode, type SortKey, type WorkspaceConnection } from "@models/workspace/remote-files-shared";
import { createWorkspaceFilePanelHandlers } from "@hooks/workspace/use-workspace-file-panel-ops";
import { FileContextMenu, RemoteEditorOverlay, TreeContextMenu } from "./workspace-file-overlays";
import { buildWorkspaceFilePanelLabels } from "@models/workspace/workspace-file-panel-labels";
import { WorkspaceFilePanelToolbar } from "./workspace-file-panel-toolbar";
import { useWorkspaceNativeFileDrop } from "@hooks/workspace/use-workspace-native-file-drop";
import { WorkspaceFilePanelStateCard } from "./workspace-file-panel-state-card";
import { useWorkspaceTransferRecord } from "@hooks/workspace/use-workspace-transfer-record";
import { useAppDialog } from "@hooks/app/use-app-dialog";
type WorkspaceFilePanelProps = {
  isEnglish: boolean;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  connection: WorkspaceConnection;
  sessionTargets: WorkspaceScriptSessionTarget[];
  commandHistory: WorkspaceCommandHistoryEntry[];
  transferPanelOpen: boolean;
  onTransferPanelOpenChange: (open: boolean) => void;
  transferPanelAnchor?: { left: number; top: number } | null;
  onReconnect?: () => void;
  onDisconnect?: () => void;
  onCopyTerminalSelection?: () => void;
  onPasteToTerminal?: () => void;
  onApplyHistoryCommand?: (command: string, submit?: boolean) => void;
};
const DEFAULT_TREE_PANEL_WIDTH = 200;
const MIN_TREE_PANEL_WIDTH = 160;
const MAX_TREE_PANEL_WIDTH = 420;
const TREE_RESIZE_HANDLE_WIDTH = 8;
const MIN_FILE_LIST_WIDTH = 340, MAX_EDITABLE_FILE_SIZE = 512 * 1024;
type PanelMode = "files" | "scripts";
type RemoteFileEditorState = {
  path: string;
  name: string;
  content: string;
  dirty: boolean;
  loading: boolean;
  saving: boolean;
};
export function WorkspaceFilePanel({
  isEnglish,
  collapsed,
  onToggleCollapsed,
  connection,
  sessionTargets,
  commandHistory,
  transferPanelOpen,
  onTransferPanelOpenChange,
  transferPanelAnchor,
  onReconnect,
  onDisconnect,
  onCopyTerminalSelection,
  onPasteToTerminal,
  onApplyHistoryCommand,
}: WorkspaceFilePanelProps) {
  const router = useRouter();
  const [pathInput, setPathInput] = useState("/");
  const [nameQuery, setNameQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortAsc, setSortAsc] = useState(true);
  const [selectedPaths, setSelectedPaths] = useState<string[]>([]);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; file: SftpFileInfo } | null>(null);
  const [treeContextMenu, setTreeContextMenu] = useState<{ x: number; y: number; path: string } | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [dragTargetPath, setDragTargetPath] = useState<string | null>(null);
  const [portForwardOpen, setPortForwardOpen] = useState(false);
  const [treePanelWidth, setTreePanelWidth] = useState(DEFAULT_TREE_PANEL_WIDTH);
  const [isResizingTreePanel, setIsResizingTreePanel] = useState(false);
  const [panelMode, setPanelMode] = useState<PanelMode>("files");
  const [historyPanelOpen, setHistoryPanelOpen] = useState(false);
  const [remoteFileEditor, setRemoteFileEditor] = useState<RemoteFileEditorState | null>(null);
  const [inlineCreateDraft, setInlineCreateDraft] = useState<{
    kind: "folder" | "file";
    basePath: string;
    value: string;
  } | null>(null);
  const defaultDownloadPath = useConfigStore((state) => state.config.defaultDownloadPath);
  const { confirm, prompt } = useAppDialog();
  const isTauriRuntime = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
  const [directoryTree, setDirectoryTree] = useState<Record<string, DirectoryNode>>({ "/": { path: "/", name: "/", children: [], loaded: false, loading: false } });
  const [expandedDirectories, setExpandedDirectories] = useState<string[]>(["/"]);
  const portForwardLayerRef = useRef<HTMLDivElement | null>(null);
  const historyLayerRef = useRef<HTMLDivElement | null>(null);
  const transferLayerRef = useRef<HTMLDivElement | null>(null);
  const splitPanelRef = useRef<HTMLDivElement | null>(null);
  const fileNameQueryInputRef = useRef<HTMLInputElement | null>(null);
  const inlineCreateCommittingRef = useRef(false);
  const appendTransferRecord = useWorkspaceTransferRecord(connection?.sessionId);
  const labels = useMemo(() => buildWorkspaceFilePanelLabels(isEnglish, MAX_EDITABLE_FILE_SIZE), [isEnglish]);
  const clampTreePanelWidth = useCallback((nextWidth: number) => {
    const containerWidth = splitPanelRef.current?.clientWidth ?? 0;
    const maxByContainer =
      containerWidth > 0
        ? Math.max(MIN_TREE_PANEL_WIDTH, containerWidth - MIN_FILE_LIST_WIDTH - TREE_RESIZE_HANDLE_WIDTH)
        : MAX_TREE_PANEL_WIDTH;
    const maxWidth = Math.min(MAX_TREE_PANEL_WIDTH, maxByContainer);
    return Math.min(Math.max(nextWidth, MIN_TREE_PANEL_WIDTH), maxWidth);
  }, []);
  useEffect(() => {
    if (!isResizingTreePanel) return;
    const handlePointerMove = (event: PointerEvent) => {
      const rect = splitPanelRef.current?.getBoundingClientRect();
      if (!rect) return;
      const nextWidth = event.clientX - rect.left;
      setTreePanelWidth(clampTreePanelWidth(nextWidth));
    };
    const handlePointerUp = () => {
      setIsResizingTreePanel(false);
    };
    const previousCursor = document.body.style.cursor;
    const previousUserSelect = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousUserSelect;
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [clampTreePanelWidth, isResizingTreePanel]);
  useEffect(() => {
    if (!portForwardOpen && !transferPanelOpen && !historyPanelOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (portForwardLayerRef.current?.contains(event.target as Node)) return;
      if (historyLayerRef.current?.contains(event.target as Node)) return;
      if (transferLayerRef.current?.contains(event.target as Node)) return;
      setPortForwardOpen(false);
      setHistoryPanelOpen(false);
      onTransferPanelOpenChange(false);
    };
    window.addEventListener("mousedown", handlePointerDown);
    return () => window.removeEventListener("mousedown", handlePointerDown);
  }, [historyPanelOpen, onTransferPanelOpenChange, portForwardOpen, transferPanelOpen]);
  const {
    files,
    currentPath,
    loading,
    error,
    transfers,
    listDir,
    refresh,
    createDir,
    deleteFile,
    rename,
    stat,
    upload,
    download,
    downloadEntries,
    retryTransfer,
    clearCompletedTransfers,
    cancelTransfer,
    dismissTransfer,
  } = useSFTP(connection?.sessionId);
  useEffect(() => {
    const panel = splitPanelRef.current;
    if (!panel) return;
    const observer = new ResizeObserver(() => {
      setTreePanelWidth((prev) => clampTreePanelWidth(prev));
    });
    observer.observe(panel);
    return () => observer.disconnect();
  }, [clampTreePanelWidth, connection?.sessionId, error]);
  useEffect(() => {
    setPathInput(currentPath);
  }, [currentPath]);
  useEffect(() => {
    setSelectedPaths((prev) => prev.filter((path) => files.some((file) => file.path === path)));
    setContextMenu(null);
  }, [files]);
  useEffect(() => {
    if (!connection?.sessionId) return;
    const folderPaths = files
      .filter((file) => file.isDir)
      .map((file) => normalizeRemotePath(file.path))
      .sort(sortDirectoryPaths);
    setDirectoryTree((prev) => {
      const next: Record<string, DirectoryNode> = { ...prev };
      folderPaths.forEach((path) => {
        next[path] = next[path] ?? {
          path,
          name: getRemotePathName(path),
          children: [],
          loaded: false,
          loading: false,
        };
      });
      next[currentPath] = {
        path: currentPath,
        name: currentPath === "/" ? "/" : getRemotePathName(currentPath),
        children: folderPaths,
        loaded: true,
        loading: false,
      };
      return next;
    });
  }, [connection?.sessionId, currentPath, files]);
  const filteredFiles = useMemo(() => {
    const normalized = nameQuery.trim().toLowerCase();
    const next = normalized ? files.filter((file) => file.name.toLowerCase().includes(normalized)) : files.slice();
    next.sort((left, right) => {
      if (left.isDir !== right.isDir) return left.isDir ? -1 : 1;
      let compared = 0;
      if (sortKey === "size") compared = left.size - right.size;
      else if (sortKey === "modified") compared = left.modified - right.modified;
      else compared = left.name.toLowerCase().localeCompare(right.name.toLowerCase());
      return sortAsc ? compared : -compared;
    });
    return next;
  }, [files, nameQuery, sortAsc, sortKey]);
  const selectedFiles = useMemo(() => files.filter((file) => selectedPaths.includes(file.path)), [files, selectedPaths]);
  const allVisibleSelected = filteredFiles.length > 0 && filteredFiles.every((file) => selectedPaths.includes(file.path));
  const visibleDirectoryPaths = useMemo(() => {
    const result: string[] = [];
    const walk = (path: string) => {
      result.push(path);
      if (!expandedDirectories.includes(path)) return;
      const node = directoryTree[path];
      node?.children.forEach(walk);
    };
    walk("/");
    return result;
  }, [directoryTree, expandedDirectories]);
  const handlers = useMemo(
    () =>
      createWorkspaceFilePanelHandlers({
        isEnglish,
        isTauriRuntime,
        defaultDownloadPath,
        confirm,
        prompt,
        labels,
        panelMode,
        connectionSessionId: connection?.sessionId,
        currentPath,
        files,
        selectedPaths,
        selectedFiles,
        allVisibleSelected,
        filteredFiles,
        sortKey,
        directoryTree,
        expandedDirectories,
        remoteFileEditor,
        setPathInput,
        setSelectedPaths,
        setDirectoryTree,
        setExpandedDirectories,
        setRemoteFileEditor,
        setContextMenu,
        setTreeContextMenu,
        setIsDragOver,
        setSortKey,
        setSortAsc,
        listDir,
        refresh,
        createDir,
        deleteFile,
        rename,
        stat,
        upload,
        download,
        downloadEntries,
        appendTransferRecord,
      }),
    [
      allVisibleSelected,
      appendTransferRecord,
      connection?.sessionId,
      createDir,
      currentPath,
      defaultDownloadPath,
      confirm,
      prompt,
      deleteFile,
      directoryTree,
      download,
      expandedDirectories,
      files,
      filteredFiles,
      isEnglish,
      labels,
      listDir,
      panelMode,
      refresh,
      remoteFileEditor,
      rename,
      selectedFiles,
      selectedPaths,
      sortKey,
      stat,
      upload,
      downloadEntries,
      isTauriRuntime,
    ]
  );
  const {
    handleNavigate, toggleDirectory, handleTreeNavigate,
    handleRename, handleRenameDirectoryPath, handleDelete, handleDeleteDirectoryPath, handleRefreshDirectoryPath, handleSaveRemoteEditor,
    handleOpen, handleStat, handleDropUpload, handleDropUploadPaths, handleDownload, toggleSelected, toggleSelectAllVisible, handleBatchDelete, handleBatchDownload, handleSortChange, createDirAtPath, createFileAtPath,
  } = handlers;
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  }, [handlers]);
  useEffect(() => {
    setDirectoryTree({
      "/": { path: "/", name: "/", children: [], loaded: false, loading: false },
    });
    setExpandedDirectories(["/"]);
    setRemoteFileEditor(null);
  }, [connection?.sessionId]);
  useEffect(() => {
    if (panelMode !== "scripts") return;
    setContextMenu(null);
    setTreeContextMenu(null);
    setIsDragOver(false);
    setDragTargetPath(null);
    setHistoryPanelOpen(false);
  }, [panelMode]);
  useEffect(() => {
    if (panelMode !== "files") {
      setInlineCreateDraft(null);
    }
  }, [panelMode]);
  useEffect(() => {
    if (!connection?.sessionId) return;
    void handlersRef.current.fetchDirectoryTree("/");
  }, [connection?.sessionId]);
  useEffect(() => {
    if (!connection?.sessionId) return;
    const ancestors = buildAncestorPaths(currentPath);
    setExpandedDirectories((prev) => Array.from(new Set([...prev, ...ancestors])));
    ancestors.forEach((path) => {
      if (!directoryTree[path]?.loaded && !directoryTree[path]?.loading) {
        void handlersRef.current.fetchDirectoryTree(path);
      }
    });
  }, [connection?.sessionId, currentPath, directoryTree]);
  useEffect(() => {
    if (!remoteFileEditor) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (remoteFileEditor.saving || remoteFileEditor.loading) return;
        void handleSaveRemoteEditor();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSaveRemoteEditor, remoteFileEditor]);

  useWorkspaceNativeFileDrop({
    enabled: !collapsed && panelMode === "files" && Boolean(connection?.sessionId),
    onHover: ({ position }) => {
      const target = document.elementFromPoint(position.x, position.y) as HTMLElement | null;
      const dropTarget = target?.closest<HTMLElement>("[data-sftp-drop-target='dir']");
      setIsDragOver(true);
      setDragTargetPath(dropTarget?.dataset.sftpDropPath ?? null);
    },
    onLeave: () => {
      setIsDragOver(false);
      setDragTargetPath(null);
    },
    onDrop: ({ paths, position }) => {
      const target = document.elementFromPoint(position.x, position.y) as HTMLElement | null;
      const dropTarget = target?.closest<HTMLElement>("[data-sftp-drop-target='dir']");
      const targetDirectory = dropTarget?.dataset.sftpDropPath ?? currentPath;
      setIsDragOver(false);
      setDragTargetPath(null);
      void handleDropUploadPaths(paths, targetDirectory);
    },
  });
  const emptyMessage = nameQuery.trim() ? labels.noMatch : labels.empty;
  const startInlineCreate = useCallback((kind: "folder" | "file", basePath: string) => {
    const targetPath = normalizeRemotePath(basePath);
    setInlineCreateDraft({
      kind,
      basePath: targetPath,
      value: kind === "folder" ? "new-folder" : "new-file.txt",
    });
  }, []);
  const commitInlineCreate = useCallback(async () => {
    if (!inlineCreateDraft) return;
    if (inlineCreateCommittingRef.current) return;
    const name = inlineCreateDraft.value.trim();
    if (!name) {
      setInlineCreateDraft(null);
      return;
    }
    inlineCreateCommittingRef.current = true;
    try {
      if (inlineCreateDraft.kind === "folder") {
        await createDirAtPath(inlineCreateDraft.basePath, name);
      } else {
        await createFileAtPath(inlineCreateDraft.basePath, name);
      }
      setInlineCreateDraft(null);
      toast.success(isEnglish ? "Created successfully." : "创建成功。");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      inlineCreateCommittingRef.current = false;
    }
  }, [createDirAtPath, createFileAtPath, inlineCreateDraft, isEnglish]);

  return (
    <section
      className="relative flex h-full min-h-0 flex-col overflow-hidden bg-transparent"
      onClick={() => {
        setContextMenu(null);
        setTreeContextMenu(null);
      }}
      onDragOver={(event) => {
        event.preventDefault();
        if (panelMode !== "files") return;
        if (!connection?.sessionId) return;
        if (!Array.from(event.dataTransfer.types).includes("Files")) return;
        setIsDragOver(true);
      }}
      onDragLeave={(event) => {
        event.preventDefault();
        if (panelMode !== "files") return;
        setIsDragOver(false);
        setDragTargetPath(null);
      }}
      onDrop={(event) => {
        event.preventDefault();
        if (panelMode !== "files") return;
        setIsDragOver(false);
        setDragTargetPath(null);
        void handleDropUpload(event.dataTransfer.files);
      }}
    >
      <WorkspaceFilePanelToolbar
        isEnglish={isEnglish}
        labels={labels}
        collapsed={collapsed}
        onToggleCollapsed={onToggleCollapsed}
        panelMode={panelMode}
        setPanelMode={setPanelMode}
        onBatchDownload={() => void handleBatchDownload()}
        onBatchDelete={() => void handleBatchDelete()}
        selectedCount={selectedPaths.length}
        sessionId={connection?.sessionId}
        connectionStatus={connection?.sessionId ? (connection?.status ?? "connected") : "disconnected"}
        onReconnect={onReconnect}
        onDisconnect={onDisconnect}
        onCopyTerminalSelection={onCopyTerminalSelection}
        onPasteToTerminal={onPasteToTerminal}
        historyPanelOpen={historyPanelOpen}
        setHistoryPanelOpen={setHistoryPanelOpen}
        commandHistory={commandHistory}
        onApplyHistoryCommand={onApplyHistoryCommand}
        historyLayerRef={historyLayerRef}
        portForwardOpen={portForwardOpen}
        setPortForwardOpen={setPortForwardOpen}
        portForwardLayerRef={portForwardLayerRef}
        transferPanelOpen={transferPanelOpen}
        transferPanelAnchor={transferPanelAnchor}
        transferLayerRef={transferLayerRef}
        transfers={transfers}
        clearCompletedTransfers={clearCompletedTransfers}
        retryTransfer={retryTransfer}
        cancelTransfer={cancelTransfer}
        dismissTransfer={dismissTransfer}
      />
      {!collapsed ? (
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {panelMode === "scripts" ? (
          <WorkspaceScriptPanel
            isEnglish={isEnglish}
            currentSessionId={connection?.sessionId}
            sessionTargets={sessionTargets}
          />
        ) : (
          <>
            {!connection?.sessionId ? (
              <WorkspaceFilePanelStateCard
                isEnglish={isEnglish}
                mode="empty-session"
                onPrimaryAction={onReconnect}
                onSecondaryAction={() => router.push("/connections")}
                onTertiaryAction={() => router.push("/workspace")}
              />
            ) : error ? (
              <WorkspaceFilePanelStateCard
                isEnglish={isEnglish}
                mode="load-error"
                message={error || labels.loadFail}
                onPrimaryAction={refresh}
                onSecondaryAction={onReconnect}
                onTertiaryAction={() => router.push("/connections")}
              />
            ) : (
              <div
                ref={splitPanelRef}
                className="grid h-full min-h-0 border-t border-[color:var(--theme-border-primary)]"
                style={{ gridTemplateColumns: `${treePanelWidth}px ${TREE_RESIZE_HANDLE_WIDTH}px minmax(0,1fr)` }}
              >
                <RemoteFileTree
                  labels={labels}
                  directoryTree={directoryTree}
                  expandedDirectories={expandedDirectories}
                  visibleDirectoryPaths={visibleDirectoryPaths}
                  currentPath={currentPath}
                  dragTargetPath={dragTargetPath}
                  onDragTargetChange={setDragTargetPath}
                  onDropFilesToDirectory={(path, files) => void handleDropUpload(files, path)}
                  onToggleDirectory={toggleDirectory}
                  onNavigate={handleTreeNavigate}
                  onOpenContextMenu={({ x, y, path }) => {
                    setContextMenu(null);
                    setTreeContextMenu({ x, y, path });
                  }}
                />
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label={isEnglish ? "Resize folder tree width" : "调整目录树宽度"}
                  className={cn(
                    "group relative h-full cursor-col-resize touch-none select-none",
                    isResizingTreePanel ? "bg-[var(--theme-accent-primary)]/20" : "bg-transparent"
                  )}
                  onPointerDown={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    setIsResizingTreePanel(true);
                  }}
                >
                  <div
                    className={cn(
                      "mx-auto h-full w-px transition-colors duration-150",
                      isResizingTreePanel ? "bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_85%,transparent)]" : "bg-[color:color-mix(in_srgb,var(--theme-border-primary)_72%,transparent)] group-hover:bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_36%,transparent)]"
                    )}
                  />
                </div>
                <RemoteFileList
                  labels={labels}
                  pathInput={pathInput}
                  nameQuery={nameQuery}
                  nameQueryInputRef={fileNameQueryInputRef}
                  filteredFiles={filteredFiles}
                  selectedPaths={selectedPaths}
                  loading={loading}
                  sortKey={sortKey}
                  sortAsc={sortAsc}
                  selectedCount={selectedPaths.length}
                  allVisibleSelected={allVisibleSelected}
                  showCurrentDirectoryDropHint={isDragOver && !dragTargetPath}
                  onSortChange={handleSortChange}
                  onPathInputChange={setPathInput}
                  onNameQueryChange={setNameQuery}
                  onNavigatePath={() => handleNavigate(pathInput)}
                  actionsDisabled={!connection?.sessionId || loading}
                  onRefresh={refresh}
                  onCreateDir={() => startInlineCreate("folder", currentPath)}
                  onCreateFile={() => startInlineCreate("file", currentPath)}
                  onToggleSelectAllVisible={toggleSelectAllVisible}
                  onToggleSelected={toggleSelected}
                  onOpenFile={handleOpen}
                  onOpenContextMenu={({ x, y, file }) => setContextMenu({ x, y, file })}
                  emptyMessage={emptyMessage}
                  inlineDraft={inlineCreateDraft}
                  onInlineDraftChange={(value) =>
                    setInlineCreateDraft((prev) => (prev ? { ...prev, value } : prev))
                  }
                  onInlineDraftCommit={() => void commitInlineCreate()}
                  onInlineDraftCancel={() => setInlineCreateDraft(null)}
                />
              </div>
            )}
            {remoteFileEditor ? (
              <RemoteEditorOverlay
                isEnglish={isEnglish}
                labels={labels}
                remoteFileEditor={remoteFileEditor}
                onSave={() => void handleSaveRemoteEditor()}
                onClose={() => setRemoteFileEditor(null)}
                onChange={(value) =>
                  setRemoteFileEditor((prev) =>
                    prev
                      ? {
                          ...prev,
                          content: value,
                          dirty: true,
                        }
                      : prev
                  )
                }
              />
            ) : null}
          </>
        )}
      </div>
      ) : null}
      {!collapsed && panelMode === "files" && treeContextMenu ? (
        <TreeContextMenu
          labels={labels}
          treeContextMenu={treeContextMenu}
          onOpenPath={(path) => void handleTreeNavigate(path)}
          onRefreshPath={(path) => void handleRefreshDirectoryPath(path)}
          onCreateInside={(path) => startInlineCreate("folder", path)}
          onRenamePath={(path) => void handleRenameDirectoryPath(path)}
          onDeletePath={(path) => void handleDeleteDirectoryPath(path)}
        />
      ) : null}
      {!collapsed && panelMode === "files" && contextMenu ? (
        <FileContextMenu
          labels={labels}
          contextMenu={contextMenu}
          onOpen={(file) => void handleOpen(file)}
          onDownload={(file) => void handleDownload(file)}
          onStat={(file) => void handleStat(file)}
          onRename={(file) => void handleRename(file)}
          onDelete={(file) => void handleDelete(file)}
        />
      ) : null}
    </section>
  );
}



