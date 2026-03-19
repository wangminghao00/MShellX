import type { RemoteFileInfo } from "./remote-fs";

export type SftpFileInfo = RemoteFileInfo;

export type SftpTransfer = {
  id: string;
  sessionId: string;
  direction: "upload" | "download";
  path: string;
  localPath?: string;
  remotePath: string;
  progress: number;
  transferred: number;
  total: number;
  status: "running" | "completed" | "failed" | "canceled";
  error?: string | null;
  startedAt: number;
  finishedAt?: number | null;
};
