import {
  File,
  FileCode2,
  FileImage,
  FileJson,
  FileText,
  Folder,
} from "lucide-react";
import type { SftpFileInfo, SftpTransfer } from "@models/runtime/sftp";

export type WorkspaceConnection = {
  id: string;
  name: string;
  ip: string;
  sessionId?: string;
  cwdPath?: string;
  cwdSyncVersion?: number;
  status?:
    | "idle"
    | "connecting"
    | "connected"
    | "reconnecting"
    | "degraded"
    | "disconnected"
    | "error";
} | null;

export type SortKey = "name" | "size" | "modified";

export type DirectoryNode = {
  path: string;
  name: string;
  children: string[];
  loaded: boolean;
  loading: boolean;
};

export type FilePanelLabels = ReturnType<typeof getFilePanelLabels>;

export function getFilePanelLabels(isEnglish: boolean) {
  return {
    title: isEnglish ? "Files" : "文件",
    selectHint: isEnglish
      ? "Open an SSH tab to enable SFTP file operations."
      : "请先打开 SSH 终端标签以启用 SFTP 文件操作。",
    path: isEnglish ? "Remote path" : "远程路径",
    filter: isEnglish ? "Filter name" : "过滤名称",
    back: isEnglish ? "Back" : "返回",
    refresh: isEnglish ? "Refresh" : "刷新",
    upload: isEnglish ? "Upload" : "上传",
    download: isEnglish ? "Download" : "下载",
    mkdir: isEnglish ? "New Folder" : "新建文件夹",
    mkfile: isEnglish ? "New File" : "新建文件",
    empty: isEnglish ? "No files in current directory." : "当前目录没有文件。",
    noMatch: isEnglish ? "No files matched current filter." : "没有匹配当前过滤条件的文件。",
    nameCol: isEnglish ? "Name" : "名称",
    sizeCol: isEnglish ? "Size" : "大小",
    modifiedCol: isEnglish ? "Modified" : "修改时间",
    actionCol: isEnglish ? "Actions" : "操作",
    selected: isEnglish ? "selected" : "已选择",
    batchDelete: isEnglish ? "Delete Selected" : "删除所选",
    batchDownload: isEnglish ? "Download Selected" : "下载所选",
    folders: isEnglish ? "Folders" : "文件夹",
    fileList: isEnglish ? "File List" : "文件列表",
    treeEmpty: isEnglish ? "No folders" : "暂无文件夹",
    itemsCount: isEnglish ? "items" : "项",
    foldersCount: isEnglish ? "folders" : "文件夹",
    currentDir: isEnglish ? "Current" : "当前目录",
    openFolder: isEnglish ? "Open folder" : "打开文件夹",
    refreshFolder: isEnglish ? "Refresh folder" : "刷新文件夹",
    createInside: isEnglish ? "New folder here" : "在此新建文件夹",
    dragHint: isEnglish ? "Drop local files here to upload" : "拖拽本地文件到这里上传",
    dropIntoFolderHint: isEnglish ? "Drop into this folder" : "放到此文件夹",
    dropIntoCurrentFolderHint: isEnglish ? "Drop to upload into current folder" : "松开以上传到当前文件夹",
    dragUnsupported: isEnglish ? "Dropped files are missing local paths in current runtime." : "当前运行环境下拖入文件缺少本地路径。",
    loadFail: isEnglish ? "Failed to load remote files." : "加载远程文件失败。",
    createPrompt: isEnglish ? "New folder name" : "新建文件夹名称",
    createFilePrompt: isEnglish ? "New file name" : "新建文件名称",
    renamePrompt: isEnglish ? "Rename to" : "重命名为",
    deleteConfirm: isEnglish ? "Delete this item?" : "确认删除该项目吗？",
    statTitle: isEnglish ? "File Info" : "文件信息",
    reconnect: isEnglish ? "Reconnect" : "重新连接",
    localPathPrompt: isEnglish ? "Local file path" : "本地文件路径",
    savePathPrompt: isEnglish ? "Save to local path" : "保存到本地路径",
    rowDownloadHint: isEnglish ? "Use row actions to download files." : "请使用行操作下载文件。",
    open: isEnglish ? "Open" : "打开",
    info: isEnglish ? "Info" : "信息",
    rename: isEnglish ? "Rename" : "重命名",
    remove: isEnglish ? "Delete" : "删除",
  };
}

export function normalizeRemotePath(path: string) {
  const normalized = path.replace(/\\/g, "/").trim();
  if (!normalized) return "/";
  if (normalized === "/") return "/";
  const compact = normalized.replace(/\/+/g, "/");
  return compact.startsWith("/") ? compact : `/${compact}`;
}

export function getParentRemotePath(path: string) {
  const normalized = normalizeRemotePath(path);
  if (normalized === "/") return "/";
  const segments = normalized.split("/").filter(Boolean);
  segments.pop();
  return segments.length > 0 ? `/${segments.join("/")}` : "/";
}

export function getRemotePathName(path: string) {
  if (path === "/") return "/";
  return path.split("/").filter(Boolean).at(-1) ?? "/";
}

export function buildAncestorPaths(path: string) {
  const normalized = normalizeRemotePath(path);
  if (normalized === "/") return ["/"];
  const segments = normalized.split("/").filter(Boolean);
  const paths = ["/"];
  segments.forEach((_, index) => {
    paths.push(`/${segments.slice(0, index + 1).join("/")}`);
  });
  return paths;
}

export function sortDirectoryPaths(left: string, right: string) {
  return getRemotePathName(left).localeCompare(getRemotePathName(right), undefined, { sensitivity: "base" });
}

export function formatFileSize(size: number) {
  if (!Number.isFinite(size) || size <= 0) return "-";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = size;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value >= 10 || unitIndex === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[unitIndex]}`;
}

export function formatModified(timestamp: number) {
  if (!timestamp) return "-";
  return new Date(timestamp * 1000).toLocaleString();
}

export function iconForFile(file: SftpFileInfo) {
  if (file.isDir) return Folder;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (["png", "jpg", "jpeg", "gif", "svg", "webp"].includes(ext)) return FileImage;
  if (["ts", "tsx", "js", "jsx", "rs", "py", "go", "java", "c", "cpp", "sh", "yaml", "yml"].includes(ext)) return FileCode2;
  if (ext === "json") return FileJson;
  if (["txt", "log", "md", "conf", "ini", "toml"].includes(ext)) return FileText;
  return File;
}

export function transferStatusLabel(transfer: SftpTransfer, isEnglish: boolean) {
  if (transfer.status === "running") return isEnglish ? "Running" : "进行中";
  if (transfer.status === "completed") return isEnglish ? "Completed" : "已完成";
  if (transfer.status === "canceled") return isEnglish ? "Canceled" : "已取消";
  return isEnglish ? "Failed" : "失败";
}

export function sortIndicator(active: boolean, asc: boolean) {
  if (!active) return "";
  return asc ? " ↑" : " ↓";
}
