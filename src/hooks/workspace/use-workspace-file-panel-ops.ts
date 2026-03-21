import { toast } from "sonner";
import type { Dispatch, SetStateAction } from "react";
import type { SftpFileInfo } from "@models/runtime/sftp";
import { runRemoteCommand } from "@services/api/remote-exec";
import { ensureApiSuccess, ensureApiValue } from "@services/client/tauri-client";
import { listRemoteDir, uploadRemoteEntries } from "@services/api/remote-fs";
import type { DirectoryNode, SortKey } from "@models/workspace/remote-files-shared";
import {
  buildAncestorPaths,
  formatFileSize,
  formatModified,
  getRemotePathName,
  normalizeRemotePath,
  sortDirectoryPaths,
} from "@models/workspace/remote-files-shared";

const MAX_EDITABLE_FILE_SIZE = 512 * 1024;

type RemoteFileEditorState = {
  path: string;
  name: string;
  content: string;
  dirty: boolean;
  loading: boolean;
  saving: boolean;
};

type WorkspaceFilePanelHandlersContext = {
  isTauriRuntime: boolean;
  defaultDownloadPath: string;
  confirm: (options: {
    title?: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
    destructive?: boolean;
  }) => Promise<boolean>;
  prompt: (options: {
    title?: string;
    message?: string;
    placeholder?: string;
    defaultValue?: string;
    confirmText?: string;
    cancelText?: string;
    destructive?: boolean;
  }) => Promise<string | null>;
  labels: {
    download: string;
    createPrompt: string;
    createFilePrompt: string;
    renamePrompt: string;
    deleteConfirm: string;
    statTitle: string;
    savePathPrompt: string;
    dragUnsupported: string;
    editorSaveSuccess: string;
    editorTooLarge: string;
    editorOpenSuccess: string;
    downloadPathTitle: string;
    renameTitle: string;
    deleteTitle: string;
    createFolderTitle: string;
    createFileTitle: string;
    folderNamePlaceholder: string;
    fileNamePlaceholder: string;
    confirmText: string;
    deleteConfirmText: string;
    createText: string;
    cancelText: string;
  };
  panelMode: "files" | "scripts";
  connectionSessionId?: string;
  currentPath: string;
  files: SftpFileInfo[];
  selectedPaths: string[];
  selectedFiles: SftpFileInfo[];
  allVisibleSelected: boolean;
  filteredFiles: SftpFileInfo[];
  sortKey: SortKey;
  directoryTree: Record<string, DirectoryNode>;
  expandedDirectories: string[];
  remoteFileEditor: RemoteFileEditorState | null;
  setPathInput: Dispatch<SetStateAction<string>>;
  setSelectedPaths: Dispatch<SetStateAction<string[]>>;
  setDirectoryTree: Dispatch<SetStateAction<Record<string, DirectoryNode>>>;
  setExpandedDirectories: Dispatch<SetStateAction<string[]>>;
  setRemoteFileEditor: Dispatch<SetStateAction<RemoteFileEditorState | null>>;
  setContextMenu: Dispatch<SetStateAction<{ x: number; y: number; file: SftpFileInfo } | null>>;
  setTreeContextMenu: Dispatch<SetStateAction<{ x: number; y: number; path: string } | null>>;
  setIsDragOver: Dispatch<SetStateAction<boolean>>;
  setSortKey: Dispatch<SetStateAction<SortKey>>;
  setSortAsc: Dispatch<SetStateAction<boolean>>;
  listDir: (path: string) => Promise<boolean>;
  refresh: () => Promise<void>;
  createDir: (path: string) => Promise<void>;
  deleteFile: (path: string, isDir: boolean) => Promise<void>;
  rename: (path: string, nextPath: string) => Promise<void>;
  stat: (path: string) => Promise<SftpFileInfo | null>;
  upload: (localPath: string, remotePath: string) => Promise<void>;
  download: (remotePath: string, localPath: string) => Promise<void>;
  downloadEntries: (remotePaths: string[], localTargetDir: string) => Promise<void>;
  appendTransferRecord: (args: {
    direction: "upload" | "download";
    path: string;
    status: "running" | "completed" | "failed";
    total: number;
    transferred: number;
    error?: string | null;
    localPath?: string;
  }) => void;
};

function quoteShellPath(path: string) {
  return `'${path.replace(/'/g, `"'"'`)}'`;
}

function ensureExecSuccess(result: import("@services/api/remote-exec").RemoteExecResult) {
  if ((result.exitCode ?? 0) === 0) {
    return result;
  }
  const detail = result.stderr.trim() || result.combined.trim() || `Exit code ${result.exitCode ?? -1}`;
  throw new Error(detail);
}

function joinLocalPath(basePath: string, fileName: string) {
  const trimmedBase = basePath.trim();
  const trimmedName = fileName.trim().replace(/^[/\\]+/, "");
  if (!trimmedBase) {
    return trimmedName;
  }

  if (!trimmedName) {
    return trimmedBase;
  }

  if (/^[A-Za-z]:$/.test(trimmedBase)) {
    return `${trimmedBase}\\${trimmedName}`;
  }

  const separator = trimmedBase.includes("\\") ? "\\" : "/";
  const normalizedBase = trimmedBase.replace(/[\\/]+$/, "");
  return `${normalizedBase}${separator}${trimmedName}`;
}

function joinRemotePath(basePath: string, name: string) {
  const base = normalizeRemotePath(basePath);
  const trimmedName = name.trim().replace(/^\/+|\/+$/g, "");
  if (!trimmedName) {
    return base;
  }
  return base === "/" ? `/${trimmedName}` : `${base}/${trimmedName}`;
}

export function createWorkspaceFilePanelHandlers(ctx: WorkspaceFilePanelHandlersContext) {
  const resolveDownloadBasePath = async (suggested: string) => {
    const configured = ctx.defaultDownloadPath.trim();
    if (configured) {
      return configured;
    }
    if (!ctx.isTauriRuntime) {
      return ctx.labels.download;
    }
    const input = await ctx.prompt({
      title: ctx.labels.downloadPathTitle,
      message: ctx.labels.savePathPrompt,
      defaultValue: suggested,
      placeholder: suggested,
      confirmText: ctx.labels.confirmText,
      cancelText: ctx.labels.cancelText ?? "Cancel",
    });
    return input?.trim() || null;
  };

  const createDirAtPath = async (basePath: string, name: string) => {
    const targetPath = normalizeRemotePath(basePath);
    const nextPath = targetPath === "/" ? `/${name}` : `${targetPath}/${name}`;
    await ctx.createDir(nextPath);
    await fetchDirectoryTree(targetPath);
    if (targetPath === ctx.currentPath) {
      await ctx.refresh();
    }
  };

  const createFileAtPath = async (basePath: string, name: string) => {
    if (!ctx.connectionSessionId) return;
    const targetBase = normalizeRemotePath(basePath);
    const targetPath =
      targetBase === "/" ? `/${name}` : `${targetBase}/${name}`;
    await runRemoteCommand(
      ctx.connectionSessionId,
      `touch ${quoteShellPath(targetPath)}`,
    ).then(ensureApiValue).then(ensureExecSuccess);
    if (targetBase !== ctx.currentPath) {
      await fetchDirectoryTree(targetBase);
    }
    await ctx.refresh();
  };

  const handleNavigate = async (path: string) => {
    const targetPath = normalizeRemotePath(path);
    ctx.setPathInput(targetPath);
    await ctx.listDir(targetPath);
  };

  const fetchDirectoryTree = async (path: string) => {
    const targetPath = normalizeRemotePath(path);
    if (!ctx.connectionSessionId) return;

    ctx.setDirectoryTree((prev) => ({
      ...prev,
      [targetPath]: prev[targetPath] ?? {
        path: targetPath,
        name: getRemotePathName(targetPath),
        children: [],
        loaded: false,
        loading: true,
      },
      ...(prev[targetPath]
        ? {
            [targetPath]: {
              ...prev[targetPath],
              loading: true,
            },
          }
        : {}),
    }));

    try {
      const result = ensureApiValue(await listRemoteDir(ctx.connectionSessionId, targetPath));

      const directoryItems = result.filter((item) => item.isDir).sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: "base" }));

      ctx.setDirectoryTree((prev) => {
        const next: Record<string, DirectoryNode> = { ...prev };
        const childPaths = directoryItems.map((item) => normalizeRemotePath(item.path));

        childPaths.forEach((childPath, index) => {
          next[childPath] = {
            path: childPath,
            name: directoryItems[index]?.name ?? getRemotePathName(childPath),
            children: next[childPath]?.children ?? [],
            loaded: next[childPath]?.loaded ?? false,
            loading: false,
          };
        });

        next[targetPath] = {
          path: targetPath,
          name: targetPath === "/" ? "/" : getRemotePathName(targetPath),
          children: childPaths.sort(sortDirectoryPaths),
          loaded: true,
          loading: false,
        };

        return next;
      });
    } catch {
      ctx.setDirectoryTree((prev) => ({
        ...prev,
        [targetPath]: {
          path: targetPath,
          name: targetPath === "/" ? "/" : getRemotePathName(targetPath),
          children: prev[targetPath]?.children ?? [],
          loaded: true,
          loading: false,
        },
      }));
    }
  };

  const toggleDirectory = async (path: string) => {
    const targetPath = normalizeRemotePath(path);
    const isExpanded = ctx.expandedDirectories.includes(targetPath);

    ctx.setExpandedDirectories((prev) => (prev.includes(targetPath) ? prev.filter((item) => item !== targetPath) : [...prev, targetPath]));

    const node = ctx.directoryTree[targetPath];
    if (!isExpanded && (!node || !node.loaded)) {
      await fetchDirectoryTree(targetPath);
    }
  };

  const selectPath = (path: string, checked: boolean) => {
    const targetPath = normalizeRemotePath(path);
    ctx.setSelectedPaths((prev) => {
      if (checked) {
        return prev.includes(targetPath) ? prev : [...prev, targetPath];
      }
      return prev.filter((item) => item !== targetPath);
    });
  };

  const selectAllVisible = () => {
    if (ctx.allVisibleSelected) {
      ctx.setSelectedPaths([]);
      return;
    }
    ctx.setSelectedPaths(ctx.filteredFiles.map((item) => normalizeRemotePath(item.path)));
  };

  const startUploadFromLocalPath = async (localPath: string) => {
    if (!ctx.connectionSessionId) return;
    const name = localPath.split(/[\\/]/).filter(Boolean).pop() ?? "upload";
    const remotePath = joinRemotePath(ctx.currentPath, name);
    ctx.appendTransferRecord({
      direction: "upload",
      path: remotePath,
      status: "running",
      total: 0,
      transferred: 0,
      localPath,
    });
    await ctx.upload(localPath, remotePath);
    await ctx.refresh();
  };

  const uploadEntriesAtPath = async (localPaths: string[], targetPath: string) => {
    if (!ctx.connectionSessionId || localPaths.length === 0) {
      return;
    }
    ensureApiSuccess(
      await uploadRemoteEntries(
        ctx.connectionSessionId,
        localPaths,
        normalizeRemotePath(targetPath),
      ),
    );
    await ctx.refresh();
  };

  const uploadEntriesAtCurrentPath = async (localPaths: string[]) => {
    await uploadEntriesAtPath(localPaths, ctx.currentPath);
  };

  const downloadFileAtPath = async (remotePath: string) => {
    if (!ctx.connectionSessionId) return;
    const fileName = getRemotePathName(remotePath);
    const suggestedBasePath = ctx.defaultDownloadPath.trim() || ctx.labels.download;
    const basePath = await resolveDownloadBasePath(suggestedBasePath);
    if (!basePath) return;

    const targetPath = joinLocalPath(basePath, fileName);
    ctx.appendTransferRecord({
      direction: "download",
      path: remotePath,
      status: "running",
      total: 0,
      transferred: 0,
      localPath: targetPath,
    });
    await ctx.download(remotePath, targetPath);
  };

  const downloadSelectedFiles = async () => {
    if (!ctx.connectionSessionId || ctx.selectedPaths.length === 0) {
      return;
    }
    const suggestedBasePath = ctx.defaultDownloadPath.trim() || ctx.labels.download;
    const basePath = await resolveDownloadBasePath(suggestedBasePath);
    if (!basePath) return;
    await ctx.downloadEntries(ctx.selectedPaths, basePath);
  };

  const saveRemoteFileEditor = async () => {
    if (!ctx.remoteFileEditor || !ctx.connectionSessionId) return;
    const editor = ctx.remoteFileEditor;
    ctx.setRemoteFileEditor((prev) => (prev ? { ...prev, saving: true } : prev));
    await runRemoteCommand(
      ctx.connectionSessionId,
      `cat > ${quoteShellPath(editor.path)} <<'MSHELLX_EOF'\n${editor.content}\nMSHELLX_EOF`,
    ).then(ensureApiValue).then(ensureExecSuccess);
    ctx.setRemoteFileEditor((prev) =>
      prev
        ? {
            ...prev,
            saving: false,
            dirty: false,
          }
        : prev,
    );
    toast.success(ctx.labels.editorSaveSuccess);
    await ctx.refresh();
  };

  const openRemoteFileEditor = async (file: SftpFileInfo) => {
    if (!ctx.connectionSessionId) return;
    if (!file.isDir && file.size > MAX_EDITABLE_FILE_SIZE) {
      toast.info(ctx.labels.editorTooLarge);
      return;
    }
    ctx.setRemoteFileEditor({
      path: normalizeRemotePath(file.path),
      name: file.name,
      content: "",
      dirty: false,
      loading: true,
      saving: false,
    });
    const output = await runRemoteCommand(
      ctx.connectionSessionId,
      `cat ${quoteShellPath(file.path)}`,
    ).then(ensureApiValue).then(ensureExecSuccess);
    ctx.setRemoteFileEditor({
      path: normalizeRemotePath(file.path),
      name: file.name,
      content: output.stdout,
      dirty: false,
      loading: false,
      saving: false,
    });
    toast.success(ctx.labels.editorOpenSuccess);
  };

  const showRemoteFileStat = async (path: string) => {
    const result = await ctx.stat(normalizeRemotePath(path));
    if (!result) return;
    toast.info(`${ctx.labels.statTitle}: ${result.path} | ${formatFileSize(result.size)} | ${formatModified(result.modified)}`);
  };

  const renamePath = async (path: string) => {
    const currentName = getRemotePathName(path);
    const nextName = await ctx.prompt({
      title: ctx.labels.renameTitle,
      message: ctx.labels.renamePrompt,
      defaultValue: currentName,
      placeholder: currentName,
      confirmText: ctx.labels.confirmText,
      cancelText: ctx.labels.cancelText ?? "Cancel",
    });
    if (!nextName) return;
    const basePath = normalizeRemotePath(path).split("/").slice(0, -1).join("/") || "/";
    await ctx.rename(path, joinRemotePath(basePath, nextName));
  };

  const deletePath = async (path: string, isDir: boolean) => {
    const confirmed = await ctx.confirm({
      title: ctx.labels.deleteTitle,
      message: `${ctx.labels.deleteConfirm}\n${path}`,
      confirmText: ctx.labels.deleteConfirmText,
      cancelText: ctx.labels.cancelText ?? "Cancel",
      destructive: true,
    });
    if (!confirmed) return;
    await ctx.deleteFile(path, isDir);
  };

  const deleteSelectedPaths = async () => {
    if (ctx.selectedFiles.length === 0) return;
    const confirmed = await ctx.confirm({
      title: ctx.labels.deleteTitle,
      message: `${ctx.labels.deleteConfirm}\n${ctx.selectedFiles.map((file) => file.path).join("\n")}`,
      confirmText: ctx.labels.deleteConfirmText,
      cancelText: ctx.labels.cancelText ?? "Cancel",
      destructive: true,
    });
    if (!confirmed) return;
    for (const file of ctx.selectedFiles) {
      await ctx.deleteFile(file.path, file.isDir);
    }
    ctx.setSelectedPaths([]);
  };

  const createDirectoryAtCurrentPath = async () => {
    const input = await ctx.prompt({
      title: ctx.labels.createFolderTitle,
      message: ctx.labels.createPrompt,
      placeholder: ctx.labels.folderNamePlaceholder,
      confirmText: ctx.labels.createText,
      cancelText: ctx.labels.cancelText ?? "Cancel",
    });
    if (!input) return;
    await createDirAtPath(ctx.currentPath, input);
  };

  const createFileAtCurrentPath = async () => {
    const input = await ctx.prompt({
      title: ctx.labels.createFileTitle,
      message: ctx.labels.createFilePrompt,
      placeholder: ctx.labels.fileNamePlaceholder,
      confirmText: ctx.labels.createText,
      cancelText: ctx.labels.cancelText ?? "Cancel",
    });
    if (!input) return;
    await createFileAtPath(ctx.currentPath, input);
  };

  const handleNativeDropUpload = async (localPaths: string[]) => {
    if (!ctx.connectionSessionId) {
      toast.error(ctx.labels.dragUnsupported);
      return;
    }
    if (localPaths.length === 0) {
      toast.error(ctx.labels.dragUnsupported);
      return;
    }
    await uploadEntriesAtCurrentPath(localPaths);
  };

  const handleTreeCreateInside = async (path: string) => {
    const input = await ctx.prompt({
      title: ctx.labels.createFolderTitle,
      message: ctx.labels.createPrompt,
      placeholder: ctx.labels.folderNamePlaceholder,
      confirmText: ctx.labels.createText,
      cancelText: ctx.labels.cancelText ?? "Cancel",
    });
    if (!input) return;
    await createDirAtPath(path, input);
  };

  const expandDirectoryAncestors = (path: string) => {
    const ancestors = buildAncestorPaths(path);
    ctx.setExpandedDirectories((prev) => Array.from(new Set([...prev, ...ancestors])));
  };

  const handleTreeNavigate = async (path: string) => {
    expandDirectoryAncestors(path);
    await handleNavigate(path);
  };

  const handleRename = async (file: SftpFileInfo) => {
    await renamePath(file.path);
  };

  const handleRenameDirectoryPath = async (path: string) => {
    await renamePath(path);
  };

  const handleDelete = async (file: SftpFileInfo) => {
    await deletePath(file.path, file.isDir);
  };

  const handleDeleteDirectoryPath = async (path: string) => {
    await deletePath(path, true);
  };

  const handleRefreshDirectoryPath = async (path: string) => {
    await fetchDirectoryTree(path);
    if (normalizeRemotePath(path) === ctx.currentPath) {
      await ctx.refresh();
    }
  };

  const handleSaveRemoteEditor = async () => {
    await saveRemoteFileEditor();
  };

  const handleOpen = async (file: SftpFileInfo) => {
    if (file.isDir) {
      await handleTreeNavigate(file.path);
      return;
    }
    await openRemoteFileEditor(file);
  };

  const handleStat = async (file: SftpFileInfo) => {
    await showRemoteFileStat(file.path);
  };

  const extractLocalPathsFromFileList = (files: FileList | null) => {
    if (!files) {
      return [];
    }
    return Array.from(files)
      .map((file) => {
        const candidate = (
          file as File & {
            path?: string;
          }
        ).path;
        return typeof candidate === "string" ? candidate.trim() : "";
      })
      .filter(Boolean);
  };

  const handleDropUpload = async (
    files: FileList | null,
    targetPath = ctx.currentPath,
  ) => {
    const localPaths = extractLocalPathsFromFileList(files);
    if (localPaths.length === 0) {
      toast.error(ctx.labels.dragUnsupported);
      return;
    }
    await uploadEntriesAtPath(localPaths, targetPath);
  };

  const handleDropUploadPaths = async (
    localPaths: string[],
    targetPath = ctx.currentPath,
  ) => {
    await uploadEntriesAtPath(localPaths, targetPath);
  };

  const handleDownload = async (file: SftpFileInfo) => {
    await downloadFileAtPath(file.path);
  };

  const toggleSelected = (path: string) => {
    const normalizedPath = normalizeRemotePath(path);
    selectPath(normalizedPath, !ctx.selectedPaths.includes(normalizedPath));
  };

  const toggleSelectAllVisible = () => {
    selectAllVisible();
  };

  const handleBatchDelete = async () => {
    await deleteSelectedPaths();
  };

  const handleBatchDownload = async () => {
    await downloadSelectedFiles();
  };

  const handleSortChange = (nextSortKey: SortKey) => {
    if (ctx.sortKey === nextSortKey) {
      ctx.setSortAsc((prev) => !prev);
      return;
    }
    ctx.setSortKey(nextSortKey);
    ctx.setSortAsc(true);
  };

  return {
    handleNavigate,
    fetchDirectoryTree,
    toggleDirectory,
    handleTreeNavigate,
    selectPath,
    toggleSelected,
    selectAllVisible,
    toggleSelectAllVisible,
    createDirectoryAtCurrentPath,
    createFileAtCurrentPath,
    handleTreeCreateInside,
    createDirAtPath,
    createFileAtPath,
    renamePath,
    handleRename,
    handleRenameDirectoryPath,
    deletePath,
    handleDelete,
    handleDeleteDirectoryPath,
    handleRefreshDirectoryPath,
    deleteSelectedPaths,
    handleBatchDelete,
    startUploadFromLocalPath,
    handleDropUpload,
    uploadEntriesAtCurrentPath,
    handleDropUploadPaths,
    downloadFileAtPath,
    handleDownload,
    downloadSelectedFiles,
    handleBatchDownload,
    saveRemoteFileEditor,
    handleSaveRemoteEditor,
    openRemoteFileEditor,
    handleOpen,
    showRemoteFileStat,
    handleStat,
    handleNativeDropUpload,
    expandDirectoryAncestors,
    handleSortChange,
  };
}

