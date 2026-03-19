import { toast } from "sonner";
import type { Dispatch, SetStateAction } from "react";
import type { SftpFileInfo } from "@models/runtime/sftp";
import { runRemoteCommand } from "@services/api/remote-exec";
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
  isEnglish: boolean;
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
  return `'${path.replace(/'/g, `'"'"'`)}'`;
}

function ensureExecSuccess(result: {
  stdout: string;
  stderr: string;
  exitCode?: number | null;
  combined: string;
}) {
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

export function createWorkspaceFilePanelHandlers(ctx: WorkspaceFilePanelHandlersContext) {
  const resolveDownloadBasePath = async (suggested: string) => {
    const configured = ctx.defaultDownloadPath.trim();
    if (configured) {
      return configured;
    }
    if (!ctx.isTauriRuntime) {
      return "Downloads";
    }
    const input = await ctx.prompt({
      title: ctx.isEnglish ? "Download Path" : "下载路径",
      message: ctx.labels.savePathPrompt,
      defaultValue: suggested,
      placeholder: suggested,
      confirmText: ctx.isEnglish ? "Confirm" : "确认",
      cancelText: ctx.isEnglish ? "Cancel" : "取消",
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
    ).then(ensureExecSuccess);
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
      const result = await listRemoteDir(ctx.connectionSessionId, targetPath);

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

    if (!isExpanded && !ctx.directoryTree[targetPath]?.loaded) {
      await fetchDirectoryTree(targetPath);
    }
  };

  const handleTreeNavigate = async (path: string) => {
    const targetPath = normalizeRemotePath(path);
    const ancestors = buildAncestorPaths(targetPath);
    ctx.setExpandedDirectories((prev) => Array.from(new Set([...prev, ...ancestors])));
    await handleNavigate(targetPath);
    if (!ctx.directoryTree[targetPath]?.loaded) {
      await fetchDirectoryTree(targetPath);
    }
  };

  const handleCreateDir = async () => {
    const name = await ctx.prompt({
      title: ctx.isEnglish ? "Create Folder" : "新建文件夹",
      message: ctx.labels.createPrompt,
      defaultValue: "new-folder",
      placeholder: "new-folder",
      confirmText: ctx.isEnglish ? "Create" : "创建",
      cancelText: ctx.isEnglish ? "Cancel" : "取消",
    });
    if (!name?.trim()) return;
    try {
      await createDirAtPath(ctx.currentPath, name.trim());
      toast.success(ctx.isEnglish ? "Folder created." : "文件夹已创建。");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCreateFile = async () => {
    if (!ctx.connectionSessionId) return;
    const name = await ctx.prompt({
      title: ctx.isEnglish ? "Create File" : "新建文件",
      message: ctx.labels.createFilePrompt,
      defaultValue: "new-file.txt",
      placeholder: "new-file.txt",
      confirmText: ctx.isEnglish ? "Create" : "创建",
      cancelText: ctx.isEnglish ? "Cancel" : "取消",
    });
    if (!name?.trim()) return;

    const trimmed = name.trim();
    try {
      if (trimmed.startsWith("/")) {
        await createFileAtPath("/", trimmed.replace(/^\/+/, ""));
      } else {
        await createFileAtPath(ctx.currentPath, trimmed);
      }
      toast.success(ctx.isEnglish ? "File created." : "文件已创建。");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCreateDirAt = async (basePath: string) => {
    const name = await ctx.prompt({
      title: ctx.isEnglish ? "Create Folder" : "新建文件夹",
      message: ctx.labels.createPrompt,
      defaultValue: "new-folder",
      placeholder: "new-folder",
      confirmText: ctx.isEnglish ? "Create" : "创建",
      cancelText: ctx.isEnglish ? "Cancel" : "取消",
    });
    if (!name?.trim()) return;

    try {
      await createDirAtPath(basePath, name.trim());
      toast.success(ctx.isEnglish ? "Folder created." : "文件夹已创建。");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRename = async (file: SftpFileInfo) => {
    const value = await ctx.prompt({
      title: ctx.isEnglish ? "Rename" : "重命名",
      message: ctx.labels.renamePrompt,
      defaultValue: file.name,
      placeholder: file.name,
      confirmText: ctx.isEnglish ? "Rename" : "重命名",
      cancelText: ctx.isEnglish ? "Cancel" : "取消",
    });
    if (!value?.trim() || value.trim() === file.name) return;
    try {
      await ctx.rename(file.path, value.trim());
      toast.success(ctx.isEnglish ? "Renamed successfully." : "重命名成功。");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRenameDirectoryPath = async (path: string) => {
    if (path === "/") return;

    const currentName = getRemotePathName(path);
    const value = await ctx.prompt({
      title: ctx.isEnglish ? "Rename" : "重命名",
      message: ctx.labels.renamePrompt,
      defaultValue: currentName,
      placeholder: currentName,
      confirmText: ctx.isEnglish ? "Rename" : "重命名",
      cancelText: ctx.isEnglish ? "Cancel" : "取消",
    });
    if (!value?.trim() || value.trim() === currentName) return;

    const parentPath = path.split("/").filter(Boolean).slice(0, -1).join("/");
    const nextPath = parentPath ? `/${parentPath}/${value.trim()}` : `/${value.trim()}`;

    try {
      await ctx.rename(path, nextPath);
      await fetchDirectoryTree("/");
      if (ctx.currentPath === path || ctx.currentPath.startsWith(`${path}/`)) {
        await handleTreeNavigate(nextPath);
      } else {
        await ctx.refresh();
      }
      toast.success(ctx.isEnglish ? "Renamed successfully." : "重命名成功。");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDelete = async (file: SftpFileInfo) => {
    const confirmed = await ctx.confirm({
      title: ctx.isEnglish ? "Delete" : "删除",
      message: `${ctx.labels.deleteConfirm}\n${file.path}`,
      confirmText: ctx.isEnglish ? "Delete" : "删除",
      cancelText: ctx.isEnglish ? "Cancel" : "取消",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await ctx.deleteFile(file.path, file.isDir);
      toast.success(ctx.isEnglish ? "Deleted successfully." : "删除成功。");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteDirectoryPath = async (path: string) => {
    if (path === "/") return;
    const confirmed = await ctx.confirm({
      title: ctx.isEnglish ? "Delete" : "删除",
      message: `${ctx.labels.deleteConfirm}\n${path}`,
      confirmText: ctx.isEnglish ? "Delete" : "删除",
      cancelText: ctx.isEnglish ? "Cancel" : "取消",
      destructive: true,
    });
    if (!confirmed) return;

    try {
      await ctx.deleteFile(path, true);
      const parentPath = normalizeRemotePath(path.split("/").filter(Boolean).slice(0, -1).join("/") || "/");
      await fetchDirectoryTree(parentPath);
      if (ctx.currentPath === path || ctx.currentPath.startsWith(`${path}/`)) {
        await handleTreeNavigate(parentPath);
      } else if (parentPath === ctx.currentPath) {
        await ctx.refresh();
      }
      toast.success(ctx.isEnglish ? "Deleted successfully." : "删除成功。");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRefreshDirectoryPath = async (path: string) => {
    const targetPath = normalizeRemotePath(path);
    try {
      await fetchDirectoryTree(targetPath);
      if (targetPath === ctx.currentPath) {
        await ctx.refresh();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSaveRemoteEditor = async () => {
    if (!ctx.connectionSessionId || !ctx.remoteFileEditor) return;
    const content = ctx.remoteFileEditor.content.replace(/\r\n/g, "\n");
    const bytes = new TextEncoder().encode(content).length;

    ctx.setRemoteFileEditor((prev) => (prev ? { ...prev, saving: true } : prev));
    try {
      if (content.length === 0) {
        await runRemoteCommand(
          ctx.connectionSessionId,
          `: > ${quoteShellPath(ctx.remoteFileEditor.path)}`,
        ).then(ensureExecSuccess);
      } else {
        let delimiter = `__MSHELLX_EDITOR_${Date.now().toString(36)}__`;
        while (content.includes(delimiter)) {
          delimiter = `__MSHELLX_EDITOR_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}__`;
        }
        const command = `cat > ${quoteShellPath(ctx.remoteFileEditor.path)} <<'${delimiter}'\n${content}\n${delimiter}`;
        await runRemoteCommand(ctx.connectionSessionId, command).then(ensureExecSuccess);
      }

      ctx.setRemoteFileEditor((prev) => (prev ? { ...prev, dirty: false, saving: false } : prev));
      ctx.appendTransferRecord({
        direction: "upload",
        path: ctx.remoteFileEditor.path,
        status: "completed",
        total: Math.max(bytes, 1),
        transferred: Math.max(bytes, 1),
      });
      void ctx.refresh();
      toast.success(ctx.labels.editorSaveSuccess);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      ctx.setRemoteFileEditor((prev) => (prev ? { ...prev, saving: false } : prev));
      ctx.appendTransferRecord({
        direction: "upload",
        path: ctx.remoteFileEditor.path,
        status: "failed",
        total: Math.max(bytes, 1),
        transferred: 0,
        error: message,
      });
      toast.error(message);
    }
  };

  const handleOpen = async (file: SftpFileInfo) => {
    if (file.isDir) {
      await handleNavigate(file.path);
      return;
    }

    if (!ctx.connectionSessionId) return;

    if (file.size > MAX_EDITABLE_FILE_SIZE) {
      toast.info(ctx.labels.editorTooLarge);
      return;
    }

    ctx.setRemoteFileEditor({ path: file.path, name: file.name, content: "", dirty: false, loading: true, saving: false });

    try {
      const output = await runRemoteCommand(
        ctx.connectionSessionId,
        `cat ${quoteShellPath(file.path)}`,
      ).then(ensureExecSuccess);
      const normalized = output.stdout.replace(/\r\n/g, "\n");
      const bytes = new TextEncoder().encode(normalized).length;
      ctx.setRemoteFileEditor({ path: file.path, name: file.name, content: normalized, dirty: false, loading: false, saving: false });
      ctx.appendTransferRecord({
        direction: "download",
        path: file.path,
        status: "completed",
        total: Math.max(bytes, 1),
        transferred: Math.max(bytes, 1),
      });
      toast.success(ctx.labels.editorOpenSuccess);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      ctx.setRemoteFileEditor(null);
      ctx.appendTransferRecord({
        direction: "download",
        path: file.path,
        status: "failed",
        total: Math.max(file.size, 1),
        transferred: 0,
        error: message,
      });
      toast.error(message);
    }
  };

  const handleStat = async (file: SftpFileInfo) => {
    try {
      const result = await ctx.stat(file.path);
      if (!result) return;
      toast.info(`${ctx.labels.statTitle}: ${result.path} | ${formatFileSize(result.size)} | ${formatModified(result.modified)}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDropUploadPaths = async (
    localPaths: string[],
    targetDirectoryPath = ctx.currentPath,
  ) => {
    if (!localPaths.length || !ctx.connectionSessionId) return;

    const uploadTargetDirectory = normalizeRemotePath(targetDirectoryPath);
    const normalizedLocalPaths = localPaths
      .map((path) => path.trim())
      .filter((path) => path.length > 0);

    if (!normalizedLocalPaths.length) {
      toast.error(ctx.labels.dragUnsupported);
      return;
    }

    try {
      await uploadRemoteEntries(
        ctx.connectionSessionId,
        normalizedLocalPaths,
        uploadTargetDirectory,
      );
      if (uploadTargetDirectory === ctx.currentPath) {
        await ctx.refresh();
      } else {
        await fetchDirectoryTree(uploadTargetDirectory);
      }
      toast.success(ctx.isEnglish ? "Dropped files uploaded." : "拖拽文件已上传。");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDropUpload = async (
    fileList: FileList | null,
    targetDirectoryPath = ctx.currentPath,
  ) => {
    if (!fileList?.length) return;

    const droppedFiles = Array.from(fileList) as Array<File & { path?: string }>;
    const localPaths = droppedFiles
      .map((file) => file.path?.trim())
      .filter((path): path is string => Boolean(path));

    if (!localPaths.length) {
      toast.error(ctx.labels.dragUnsupported);
      return;
    }

    await handleDropUploadPaths(localPaths, targetDirectoryPath);
  };

  const handleDownload = async (file: SftpFileInfo) => {
    const basePath = await resolveDownloadBasePath(file.name);
    if (!basePath?.trim()) return;
    try {
      if (file.isDir) {
        await ctx.downloadEntries([file.path], basePath.trim());
      } else {
        const localPath = joinLocalPath(basePath.trim(), file.name);
        await ctx.download(file.path, localPath.trim());
      }
      toast.success(ctx.isEnglish ? "Download completed." : "下载完成。");
    } catch (err) {
      if (!ctx.defaultDownloadPath.trim() && !ctx.isTauriRuntime && basePath.trim() === "Downloads") {
        const manualPath = await ctx.prompt({
          title: ctx.isEnglish ? "Retry Download Path" : "重试下载路径",
          message: ctx.labels.savePathPrompt,
          defaultValue: basePath.trim(),
          placeholder: file.name,
          confirmText: ctx.isEnglish ? "Retry" : "重试",
          cancelText: ctx.isEnglish ? "Cancel" : "取消",
        });
        if (manualPath?.trim()) {
          try {
            if (file.isDir) {
              await ctx.downloadEntries([file.path], manualPath.trim());
            } else {
              const localPath = joinLocalPath(manualPath.trim(), file.name);
              await ctx.download(file.path, localPath.trim());
            }
            toast.success(ctx.isEnglish ? "Download completed." : "下载完成。");
            return;
          } catch (retryError) {
            toast.error(retryError instanceof Error ? retryError.message : String(retryError));
            return;
          }
        }
      }
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const toggleSelected = (path: string) => {
    ctx.setSelectedPaths((prev) => (prev.includes(path) ? prev.filter((item) => item !== path) : [...prev, path]));
  };

  const toggleSelectAllVisible = () => {
    ctx.setSelectedPaths((prev) => {
      if (ctx.allVisibleSelected) {
        return prev.filter((path) => !ctx.filteredFiles.some((file) => file.path === path));
      }
      const next = new Set(prev);
      ctx.filteredFiles.forEach((file) => next.add(file.path));
      return [...next];
    });
  };

  const handleBatchDelete = async () => {
    if (!ctx.selectedFiles.length) return;
    const confirmed = await ctx.confirm({
      title: ctx.isEnglish ? "Delete Selected" : "删除所选",
      message: `${ctx.labels.deleteConfirm}\n${ctx.selectedFiles.map((file) => file.path).join("\n")}`,
      confirmText: ctx.isEnglish ? "Delete" : "删除",
      cancelText: ctx.isEnglish ? "Cancel" : "取消",
      destructive: true,
    });
    if (!confirmed) return;
    for (const file of ctx.selectedFiles) {
      try {
        await ctx.deleteFile(file.path, file.isDir);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : String(err));
        return;
      }
    }
    ctx.setSelectedPaths([]);
    toast.success(ctx.isEnglish ? "Selected items deleted." : "已删除所选项。");
  };

  const handleBatchDownload = async () => {
    const targets = ctx.selectedFiles;
    if (!targets.length) return;
    const basePath = await resolveDownloadBasePath(targets[0]?.name ?? "download");
    if (!basePath?.trim()) return;
    try {
      const dirPaths = targets.filter((file) => file.isDir).map((file) => file.path);
      if (dirPaths.length > 0) {
        await ctx.downloadEntries(dirPaths, basePath.trim());
      }
      for (const file of targets.filter((item) => !item.isDir)) {
        const localPath = joinLocalPath(basePath.trim(), file.name);
        await ctx.download(file.path, localPath.trim());
      }
      toast.success(ctx.isEnglish ? "Selected downloads completed." : "批量下载完成。");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
      return;
    }
  };

  const handleSortChange = (nextKey: SortKey) => {
    if (ctx.sortKey === nextKey) {
      ctx.setSortAsc((value) => !value);
      return;
    }

    ctx.setSortKey(nextKey);
    ctx.setSortAsc(true);
  };

  return {
    handleNavigate,
    fetchDirectoryTree,
    toggleDirectory,
    handleTreeNavigate,
    handleCreateDir,
    handleCreateFile,
    handleCreateDirAt,
    handleRename,
    handleRenameDirectoryPath,
    handleDelete,
    handleDeleteDirectoryPath,
    handleRefreshDirectoryPath,
    handleSaveRemoteEditor,
    handleOpen,
    handleStat,
    handleDropUpload,
    handleDropUploadPaths,
    handleDownload,
    toggleSelected,
    toggleSelectAllVisible,
    handleBatchDelete,
    handleBatchDownload,
    handleSortChange,
    createDirAtPath,
    createFileAtPath,
  };
}
