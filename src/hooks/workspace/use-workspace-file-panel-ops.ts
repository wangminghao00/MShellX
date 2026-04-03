import { toast } from "sonner";
import type { SftpFileInfo } from "@models/runtime/sftp";
import { ensureApiSuccess, ensureApiValue } from "@services/client/tauri-client";
import {
  createRemoteFile,
  listRemoteDir,
  readRemoteFile,
  uploadRemoteEntries,
  writeRemoteFile,
} from "@services/api/remote-fs";
import {
  type DirectoryNode,
  type SortKey,
} from "@models/workspace/remote-files-shared";
import { formatFileSize, formatModified } from "@utils/file-format";
import {
  buildAncestorPaths,
  getRemotePathName,
  joinRemotePath,
  normalizeRemotePath,
  sortDirectoryPaths,
} from "@utils/workspace-path";
import { isUsableDownloadBasePath } from "@utils/local-path";
import { MAX_EDITABLE_FILE_SIZE } from "@models/workspace/workspace-file-panel-shared";
import type { WorkspaceFilePanelHandlersContext } from "./workspace-file-panel-ops-types";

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
    if (isUsableDownloadBasePath(configured, ctx.hostPlatform)) {
      return configured;
    }
    if (!ctx.isTauriRuntime) {
      return isUsableDownloadBasePath(suggested, ctx.hostPlatform)
        ? suggested
        : null;
    }
    const defaultValue = isUsableDownloadBasePath(suggested, ctx.hostPlatform)
      ? suggested
      : "";
    const input = await ctx.prompt({
      title: ctx.labels.downloadPathTitle,
      message: ctx.labels.savePathPrompt,
      defaultValue,
      placeholder: defaultValue || undefined,
      confirmText: ctx.labels.confirmText,
      cancelText: ctx.labels.cancelText ?? "Cancel",
    });
    const nextPath = input?.trim() || "";
    return isUsableDownloadBasePath(nextPath, ctx.hostPlatform)
      ? nextPath
      : null;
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
    ensureApiSuccess(await createRemoteFile(ctx.connectionSessionId, targetPath));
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
    const suggestedBasePath = isUsableDownloadBasePath(
      ctx.defaultDownloadPath,
      ctx.hostPlatform,
    )
      ? ctx.defaultDownloadPath.trim()
      : ctx.suggestedDownloadPath.trim();
    const basePath = await resolveDownloadBasePath(suggestedBasePath);
    if (!basePath) return;

    const targetPath = joinLocalPath(basePath, fileName);
    await ctx.download(remotePath, targetPath);
  };

  const downloadEntryAtPath = async (file: SftpFileInfo) => {
    if (file.isDir) {
      await downloadSelectedEntries([file.path]);
      return;
    }
    await downloadFileAtPath(file.path);
  };

  const downloadSelectedEntries = async (remotePaths: string[]) => {
    if (!ctx.connectionSessionId || remotePaths.length === 0) {
      return;
    }
    const suggestedBasePath = isUsableDownloadBasePath(
      ctx.defaultDownloadPath,
      ctx.hostPlatform,
    )
      ? ctx.defaultDownloadPath.trim()
      : ctx.suggestedDownloadPath.trim();
    const basePath = await resolveDownloadBasePath(suggestedBasePath);
    if (!basePath) return;
    await ctx.downloadEntries(remotePaths, basePath);
  };

  const downloadSelectedFiles = async () => {
    await downloadSelectedEntries(ctx.selectedPaths);
  };

  const saveRemoteFileEditor = async () => {
    if (!ctx.remoteFileEditor || !ctx.connectionSessionId) return;
    const editor = ctx.remoteFileEditor;
    ctx.setRemoteFileEditor((prev) => (prev ? { ...prev, saving: true } : prev));
    try {
      await writeRemoteFile(ctx.connectionSessionId, editor.path, editor.content).then(
        ensureApiSuccess,
      );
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
    } catch (error) {
      ctx.setRemoteFileEditor((prev) => (prev ? { ...prev, saving: false } : prev));
      throw error;
    }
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
    try {
      const output = ensureApiValue(
        await readRemoteFile(ctx.connectionSessionId, normalizeRemotePath(file.path)),
      );
      ctx.setRemoteFileEditor({
        path: normalizeRemotePath(file.path),
        name: file.name,
        content: output.content,
        dirty: false,
        loading: false,
        saving: false,
      });
      toast.success(ctx.labels.editorOpenSuccess);
    } catch (error) {
      ctx.setRemoteFileEditor(null);
      const message = error instanceof Error ? error.message : String(error);
      if (message.toLowerCase().includes("utf-8")) {
        toast.error(ctx.labels.editorUnsupportedEncoding);
        return;
      }
      toast.error(message);
    }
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

  const formatErrorMessage = (error: unknown) =>
    error instanceof Error ? error.message : String(error);

  const deletePath = async (path: string, isDir: boolean) => {
    const confirmed = await ctx.confirm({
      title: ctx.labels.deleteTitle,
      message: `${ctx.labels.deleteConfirm}\n${path}`,
      confirmText: ctx.labels.deleteConfirmText,
      cancelText: ctx.labels.cancelText ?? "Cancel",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await ctx.deleteFile(path, isDir);
      toast.success(ctx.labels.deletedSuccess);
    } catch (error) {
      toast.error(formatErrorMessage(error));
    }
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
    try {
      for (const file of ctx.selectedFiles) {
        await ctx.deleteFile(file.path, file.isDir);
      }
      ctx.setSelectedPaths([]);
      toast.success(ctx.labels.selectedDeleted);
    } catch (error) {
      toast.error(formatErrorMessage(error));
    }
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
    try {
      await downloadEntryAtPath(file);
    } catch (error) {
      toast.error(formatErrorMessage(error));
    }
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
    try {
      await downloadSelectedFiles();
    } catch (error) {
      toast.error(formatErrorMessage(error));
    }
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

