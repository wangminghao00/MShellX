"use client";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "@components/ui/notify";
import { useSftpDirectoryBrowser } from "@hooks/runtime/use-sftp-directory-browser";
import { useSftpTransferController } from "@hooks/runtime/use-sftp-transfer-controller";
import type { SftpFileInfo } from "@models/runtime/sftp";
import { useConfigStore } from "@stores/config/use-config-store";
import { useHostEnvironmentStore } from "@stores/system/use-host-environment-store";
import { cn } from "@utils/cn";
import { RemoteFileList } from "./remote-file-list";
import { RemoteFileTree } from "./remote-file-tree";
import type { DirectoryNode, SortKey } from "@models/workspace/remote-files-shared";
import {
  buildAncestorPaths,
  getParentRemotePath,
  getRemotePathName,
  normalizeRemotePath,
  sortDirectoryPaths,
} from "@utils/workspace-path";
import { createWorkspaceFilePanelHandlers } from "@hooks/workspace/use-workspace-file-panel-ops";
import { buildWorkspaceFilePanelLabels } from "@models/workspace/workspace-file-panel-labels";
import { WorkspaceFilePanelToolbar } from "./workspace-file-panel-toolbar";
import { useWorkspaceNativeFileDrop } from "@hooks/workspace/use-workspace-native-file-drop";
import { WorkspaceFilePanelStateCard } from "./workspace-file-panel-state-card";
import { useAppDialog } from "@hooks/app/use-app-dialog";
import { useI18n } from "@hooks/app/use-i18n";
import type { WorkspaceFilePanelProps } from "./workspace-file-panel-types";
import { clampWorkspaceTreePanelWidth, DEFAULT_TREE_PANEL_WIDTH, MAX_EDITABLE_FILE_SIZE, type PanelMode, type RemoteFileEditorState, TREE_RESIZE_HANDLE_WIDTH } from "@models/workspace/workspace-file-panel-shared";

const WorkspaceScriptPanel = dynamic(
  () => import("./workspace-script-panel").then((mod) => mod.WorkspaceScriptPanel),
  { ssr: false, loading: () => null },
);

const FileContextMenu = dynamic(
  () => import("./workspace-file-overlays").then((mod) => mod.FileContextMenu),
  { ssr: false, loading: () => null },
);

const RemoteEditorOverlay = dynamic(
  () => import("./workspace-file-overlays").then((mod) => mod.RemoteEditorOverlay),
  { ssr: false, loading: () => null },
);

const TreeContextMenu = dynamic(
  () => import("./workspace-file-overlays").then((mod) => mod.TreeContextMenu),
  { ssr: false, loading: () => null },
);

export function WorkspaceFilePanel({
  collapsed,
  onToggleCollapsed: _onToggleCollapsed,
  connection,
  sessionTargets,
  onReconnect,
  terminalCommandStripProps,
}: WorkspaceFilePanelProps) {
  const { t } = useI18n();
  void _onToggleCollapsed;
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
  const [treePanelWidth, setTreePanelWidth] = useState(DEFAULT_TREE_PANEL_WIDTH);
  const [isResizingTreePanel, setIsResizingTreePanel] = useState(false);
  const [panelMode, setPanelMode] = useState<PanelMode>("files");
  const [remoteFileEditor, setRemoteFileEditor] = useState<RemoteFileEditorState | null>(null);
  const [inlineCreateDraft, setInlineCreateDraft] = useState<{
    kind: "folder" | "file";
    basePath: string;
    value: string;
  } | null>(null);
  const defaultDownloadPath = useConfigStore((state) => state.config.defaultDownloadPath);
  const hostPlatform = useHostEnvironmentStore(
    (state) => state.environment.hostPlatform,
  );
  const nativeDropSupported = useHostEnvironmentStore(
    (state) => state.environment.hostCapabilities.nativeDrop,
  );
  const suggestedDownloadPath = useHostEnvironmentStore(
    (state) => state.environment.hostPaths.downloadsDir,
  );
  const { confirm, prompt } = useAppDialog();
  const isTauriRuntime = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
  const [directoryTree, setDirectoryTree] = useState<Record<string, DirectoryNode>>({ "/": { path: "/", name: "/", children: [], loaded: false, loading: false } });
  const [expandedDirectories, setExpandedDirectories] = useState<string[]>(["/"]);
  const splitPanelRef = useRef<HTMLDivElement | null>(null);
  const fileNameQueryInputRef = useRef<HTMLInputElement | null>(null);
  const inlineCreateCommittingRef = useRef(false);
  const labels = useMemo(
    () => buildWorkspaceFilePanelLabels(t, MAX_EDITABLE_FILE_SIZE),
    [t],
  );
  const clampTreePanelWidth = useCallback((nextWidth: number) => {
    return clampWorkspaceTreePanelWidth(
      nextWidth,
      splitPanelRef.current?.clientWidth ?? 0,
    );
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
  const sftpSessionId =
    !collapsed && panelMode === "files"
      ? connection?.transferSessionId
      : undefined;
  const {
    files,
    currentPath,
    loading,
    error,
    listDir,
    refresh,
    createDir,
    deleteFile,
    rename,
    stat,
  } = useSftpDirectoryBrowser(sftpSessionId);
  const {
    uploadEntries,
    download,
    downloadEntries,
  } = useSftpTransferController(sftpSessionId);
  useEffect(() => {
    const panel = splitPanelRef.current;
    if (!panel) return;
    const observer = new ResizeObserver(() => {
      setTreePanelWidth((prev) => clampTreePanelWidth(prev));
    });
    observer.observe(panel);
    return () => observer.disconnect();
  }, [clampTreePanelWidth, sftpSessionId, error]);
  useEffect(() => {
    setPathInput(currentPath);
  }, [currentPath]);
  useEffect(() => {
    const targetCwd = connection?.cwdPath ? normalizeRemotePath(connection.cwdPath) : null;
    if (!sftpSessionId || !targetCwd || panelMode !== "files") {
      return;
    }
    void listDir(targetCwd, { silent: true }).then((success) => {
      if (success) {
        setPathInput(targetCwd);
      }
    });
  }, [
    connection?.cwdPath,
    connection?.cwdSyncVersion,
    sftpSessionId,
    listDir,
    panelMode,
  ]);
  useEffect(() => {
    setSelectedPaths((prev) => prev.filter((path) => files.some((file) => file.path === path)));
    setContextMenu(null);
  }, [files]);
  useEffect(() => {
    if (!sftpSessionId) return;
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
  }, [sftpSessionId, currentPath, files]);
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
        isTauriRuntime,
        hostPlatform,
        defaultDownloadPath,
        suggestedDownloadPath,
        confirm,
        prompt,
        labels,
        panelMode,
        connectionSessionId: sftpSessionId,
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
        uploadEntries,
        download,
        downloadEntries,
      }),
    [
      allVisibleSelected,
      sftpSessionId,
      createDir,
      currentPath,
      defaultDownloadPath,
      hostPlatform,
      suggestedDownloadPath,
      confirm,
      prompt,
      deleteFile,
      directoryTree,
      download,
      expandedDirectories,
      files,
      filteredFiles,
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
      uploadEntries,
      downloadEntries,
      isTauriRuntime,
      hostPlatform,
    ]
  );
  const {
    handleNavigate, toggleDirectory, handleTreeNavigate,
    handleRename, handleRenameDirectoryPath, handleDelete, handleDeleteDirectoryPath, handleRefreshDirectoryPath, handleSaveRemoteEditor,
    handleOpen, handleStat, handleDropUpload, handleDropUploadPaths, handleDownload, toggleSelected, handleBatchDelete, handleBatchDownload, createDirAtPath, createFileAtPath,
  } = handlers;
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  }, [handlers]);
  useEffect(() => {
    const targetCwd = connection?.cwdPath ? normalizeRemotePath(connection.cwdPath) : null;
    if (!sftpSessionId || !targetCwd || panelMode !== "files") {
      return;
    }
    const ancestors = buildAncestorPaths(targetCwd);
    setExpandedDirectories((prev) => Array.from(new Set([...prev, ...ancestors])));
    ancestors.forEach((path) => {
      const node = directoryTree[path];
      if (!node?.loaded && !node?.loading) {
        void handlersRef.current.fetchDirectoryTree(path);
      }
    });
  }, [
    connection?.cwdPath,
    connection?.cwdSyncVersion,
    sftpSessionId,
    directoryTree,
    panelMode,
  ]);
  useEffect(() => {
    setDirectoryTree({
      "/": { path: "/", name: "/", children: [], loaded: false, loading: false },
    });
    setExpandedDirectories(["/"]);
    setRemoteFileEditor(null);
  }, [sftpSessionId]);
  useEffect(() => {
    if (panelMode !== "scripts") return;
    setContextMenu(null);
    setTreeContextMenu(null);
    setIsDragOver(false);
    setDragTargetPath(null);
  }, [panelMode]);
  useEffect(() => {
    if (panelMode !== "files") {
      setInlineCreateDraft(null);
    }
  }, [panelMode]);
  useEffect(() => {
    if (!sftpSessionId) return;
    void handlersRef.current.fetchDirectoryTree("/");
  }, [sftpSessionId]);
  useEffect(() => {
    if (!sftpSessionId) return;
    const ancestors = buildAncestorPaths(currentPath);
    setExpandedDirectories((prev) => Array.from(new Set([...prev, ...ancestors])));
    ancestors.forEach((path) => {
      if (!directoryTree[path]?.loaded && !directoryTree[path]?.loading) {
        void handlersRef.current.fetchDirectoryTree(path);
      }
    });
  }, [sftpSessionId, currentPath, directoryTree]);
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
    enabled:
      !collapsed &&
      panelMode === "files" &&
      Boolean(sftpSessionId) &&
      nativeDropSupported,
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
      toast.success(labels.createSuccess);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      inlineCreateCommittingRef.current = false;
    }
  }, [createDirAtPath, createFileAtPath, inlineCreateDraft, labels.createSuccess]);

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
        if (!sftpSessionId) return;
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
        labels={labels}
        panelMode={panelMode}
        setPanelMode={setPanelMode}
        terminalCommandStripProps={terminalCommandStripProps}
      />
      {!collapsed ? (
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {panelMode === "scripts" ? (
          <WorkspaceScriptPanel
            currentSessionId={connection?.terminalSessionId}
            sessionTargets={sessionTargets}
          />
        ) : (
          <>
            {!sftpSessionId ? (
              <WorkspaceFilePanelStateCard
                mode="empty-session"
                onPrimaryAction={onReconnect}
                onSecondaryAction={() => router.push("/connections")}
                onTertiaryAction={() => router.push("/workspace")}
              />
            ) : error ? (
              <WorkspaceFilePanelStateCard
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
                  aria-label={labels.resizeTreeWidth}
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
                  currentPath={currentPath}
                  pathInput={pathInput}
                  nameQuery={nameQuery}
                  nameQueryInputRef={fileNameQueryInputRef}
                  filteredFiles={filteredFiles}
                  selectedPaths={selectedPaths}
                  loading={loading}
                  showCurrentDirectoryDropHint={isDragOver && !dragTargetPath}
                  onPathInputChange={setPathInput}
                  onNameQueryChange={setNameQuery}
                  onNavigatePath={() => handleNavigate(pathInput)}
                  onNavigateParent={() => handleNavigate(getParentRemotePath(currentPath))}
                  actionsDisabled={!sftpSessionId || loading}
                  onRefresh={refresh}
                  onCreateDir={() => startInlineCreate("folder", currentPath)}
                  onCreateFile={() => startInlineCreate("file", currentPath)}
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
          showSelectedActions={selectedPaths.includes(contextMenu.file.path)}
          onOpen={(file) => void handleOpen(file)}
          onDownload={(file) => void handleDownload(file)}
          onBatchDownload={() => void handleBatchDownload()}
          onStat={(file) => void handleStat(file)}
          onRename={(file) => void handleRename(file)}
          onDelete={(file) => void handleDelete(file)}
          onBatchDelete={() => void handleBatchDelete()}
          onClose={() => setContextMenu(null)}
        />
      ) : null}
    </section>
  );
}



