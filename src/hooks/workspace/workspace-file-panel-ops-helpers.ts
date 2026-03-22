import type { Dispatch, SetStateAction } from "react";
import type { RemoteExecResult } from "@services/api/remote-exec";
import type { SftpFileInfo } from "@models/runtime/sftp";
import type {
  DirectoryNode,
  SortKey,
} from "@models/workspace/remote-files-shared";
import { normalizeRemotePath } from "@models/workspace/remote-files-shared";

export const MAX_EDITABLE_FILE_SIZE = 512 * 1024;

export type RemoteFileEditorState = {
  path: string;
  name: string;
  content: string;
  dirty: boolean;
  loading: boolean;
  saving: boolean;
};

export type WorkspaceFilePanelHandlersContext = {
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
  setContextMenu: Dispatch<
    SetStateAction<{ x: number; y: number; file: SftpFileInfo } | null>
  >;
  setTreeContextMenu: Dispatch<
    SetStateAction<{ x: number; y: number; path: string } | null>
  >;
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

export function quoteShellPath(path: string) {
  return `'${path.replace(/'/g, `"'"'`)}'`;
}

export function ensureExecSuccess(result: RemoteExecResult) {
  if ((result.exitCode ?? 0) === 0) {
    return result;
  }
  const detail =
    result.stderr.trim() ||
    result.combined.trim() ||
    `Exit code ${result.exitCode ?? -1}`;
  throw new Error(detail);
}

export function joinLocalPath(basePath: string, fileName: string) {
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

export function joinRemotePath(basePath: string, name: string) {
  const base = normalizeRemotePath(basePath);
  const trimmedName = name.trim().replace(/^\/+|\/+$/g, "");
  if (!trimmedName) {
    return base;
  }
  return base === "/" ? `/${trimmedName}` : `${base}/${trimmedName}`;
}
