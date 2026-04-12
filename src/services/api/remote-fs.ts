import { tauriInvoke } from "@services/client/tauri-client";
import type { RemoteFileInfo, RemoteTextFile } from "@models/runtime/remote-fs";

export function listRemoteDir(sessionId: string, path: string) {
  return tauriInvoke<RemoteFileInfo[]>("remote_fs_list_dir", { sessionId, path });
}

export function statRemotePath(sessionId: string, path: string) {
  return tauriInvoke<RemoteFileInfo>("remote_fs_stat", { sessionId, path });
}

export function createRemoteDir(sessionId: string, path: string) {
  return tauriInvoke("remote_fs_create_dir", { sessionId, path });
}

export function createRemoteFile(sessionId: string, path: string) {
  return tauriInvoke("remote_fs_create_file", { sessionId, path });
}

export function deleteRemotePath(sessionId: string, path: string, isDir: boolean) {
  return tauriInvoke("remote_fs_delete", { sessionId, path, isDir });
}

export function renameRemotePath(sessionId: string, oldPath: string, newPath: string) {
  return tauriInvoke("remote_fs_rename", { sessionId, oldPath, newPath });
}

export function readRemoteFile(sessionId: string, path: string) {
  return tauriInvoke<RemoteTextFile>("remote_fs_read_file", { sessionId, path });
}

export function writeRemoteFile(sessionId: string, path: string, content: string) {
  return tauriInvoke("remote_fs_write_file", { sessionId, path, content });
}

export function clearFinishedRemoteTransfers(sessionId: string) {
  return tauriInvoke<number>("remote_fs_clear_finished_transfers", { sessionId });
}

