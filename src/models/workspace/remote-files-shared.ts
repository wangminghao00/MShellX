import {
  File,
  FileCode2,
  FileImage,
  FileJson,
  FileText,
  Folder,
} from "lucide-react";
import type { buildWorkspaceFilePanelLabels } from "@models/workspace/workspace-file-panel-labels";
import type { SftpFileInfo } from "@models/runtime/sftp";

export type WorkspaceConnection = {
  id: string;
  name: string;
  ip: string;
  terminalSessionId?: string;
  transferSessionId?: string;
  cwdPath?: string;
  cwdSyncVersion?: number;
  status?:
    | "idle"
    | "connecting"
    | "closing"
    | "close_failed"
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

export type FilePanelLabels = ReturnType<typeof buildWorkspaceFilePanelLabels>;

export function iconForFile(file: SftpFileInfo) {
  if (file.isDir) return Folder;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (["png", "jpg", "jpeg", "gif", "svg", "webp"].includes(ext)) return FileImage;
  if (["ts", "tsx", "js", "jsx", "rs", "py", "go", "java", "c", "cpp", "sh", "yaml", "yml"].includes(ext)) return FileCode2;
  if (ext === "json") return FileJson;
  if (["txt", "log", "md", "conf", "ini", "toml"].includes(ext)) return FileText;
  return File;
}
