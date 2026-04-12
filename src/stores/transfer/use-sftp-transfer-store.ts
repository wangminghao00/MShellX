import { create } from "zustand";
import type { SftpTransfer } from "@models/runtime/sftp";

type SftpProgressEvent = {
  taskId: string;
  sessionId: string;
  direction: "upload" | "download";
  path: string;
  status: "running" | "completed" | "failed" | "canceled";
  error?: string | null;
  progress: number;
  transferred: number;
  total: number;
};

export type SftpTransferStoreState = {
  transfers: SftpTransfer[];
  upsertFromProgressEvent: (payload: SftpProgressEvent) => void;
  upsertFromTaskSnapshots: (
    snapshots: Array<{
      taskId: string;
      sessionId: string;
      direction: "upload" | "download";
      path: string;
      status: "running" | "completed" | "failed" | "canceled";
      progress: number;
      transferred: number;
      total: number;
      error: string;
      createdAt: number;
      updatedAt: number;
    }>,
  ) => void;
  clearFinishedBySession: (sessionId?: string) => void;
};

const MAX_TRANSFERS = 20;

function isSameTransfer(left: SftpTransfer, right: SftpTransfer) {
  return (
    left.id === right.id &&
    left.sessionId === right.sessionId &&
    left.direction === right.direction &&
    left.path === right.path &&
    left.localPath === right.localPath &&
    left.remotePath === right.remotePath &&
    left.progress === right.progress &&
    left.transferred === right.transferred &&
    left.total === right.total &&
    left.status === right.status &&
    (left.error ?? null) === (right.error ?? null) &&
    left.startedAt === right.startedAt &&
    (left.finishedAt ?? null) === (right.finishedAt ?? null)
  );
}

function upsertTransferItem(transfers: SftpTransfer[], transfer: SftpTransfer) {
  const existing = transfers.find((item) => item.id === transfer.id);
  if (existing && isSameTransfer(existing, transfer)) {
    return transfers;
  }
  return [transfer, ...transfers.filter((item) => item.id !== transfer.id)].slice(0, MAX_TRANSFERS);
}

export const useSftpTransferStore = create<SftpTransferStoreState>((set) => ({
  transfers: [],
  upsertFromProgressEvent: (payload) =>
    set((state) => {
      const existing = state.transfers.find((item) => item.id === payload.taskId);
      if (
        existing &&
        (existing.status === "completed" ||
          existing.status === "failed" ||
          existing.status === "canceled") &&
        payload.status === "running"
      ) {
        return state;
      }

      const now = Date.now();
      const incomingStatus = payload.status;
      const nextProgress =
        incomingStatus === "completed"
          ? 100
          : Math.max(existing?.progress ?? 0, payload.progress);
      const nextTransferred = Math.max(existing?.transferred ?? 0, payload.transferred);
      const nextTotal = Math.max(existing?.total ?? 0, payload.total);
      const nextStatus: SftpTransfer["status"] = incomingStatus;
      const next: SftpTransfer = {
        id: payload.taskId,
        sessionId: payload.sessionId,
        direction: payload.direction,
        path: payload.path,
        localPath: existing?.localPath,
        remotePath: existing?.remotePath ?? payload.path,
        progress: nextProgress,
        transferred: nextTransferred,
        total: nextTotal,
        status: nextStatus,
        error:
          nextStatus === "failed" || nextStatus === "canceled"
            ? payload.error ?? existing?.error ?? null
            : null,
        startedAt: existing?.startedAt ?? now,
        finishedAt:
          nextStatus === "completed" ||
          nextStatus === "failed" ||
          nextStatus === "canceled"
            ? (existing?.finishedAt ?? now)
            : null,
      };

      return {
        transfers: upsertTransferItem(state.transfers, next),
      };
    }),
  upsertFromTaskSnapshots: (snapshots) =>
    set((state) => {
      if (!snapshots.length) {
        return state;
      }
      const indexed = new Map(state.transfers.map((item) => [item.id, item]));
      let changed = false;
      for (const snapshot of snapshots) {
        const existing = indexed.get(snapshot.taskId);
        const next: SftpTransfer = {
          id: snapshot.taskId,
          sessionId: snapshot.sessionId,
          direction: snapshot.direction,
          path: snapshot.path,
          localPath: existing?.localPath,
          remotePath: existing?.remotePath ?? snapshot.path,
          progress: snapshot.progress,
          transferred: snapshot.transferred,
          total: snapshot.total,
          status: snapshot.status,
          error: snapshot.error || null,
          startedAt: existing?.startedAt ?? snapshot.createdAt,
          finishedAt:
            snapshot.status === "running" ? null : (existing?.finishedAt ?? snapshot.updatedAt),
        };
        if (!existing || !isSameTransfer(existing, next)) {
          indexed.set(snapshot.taskId, next);
          changed = true;
        }
      }
      if (!changed) {
        return state;
      }
      const nextTransfers = Array.from(indexed.values())
        .sort((left, right) => {
          const leftTs = left.finishedAt ?? left.startedAt;
          const rightTs = right.finishedAt ?? right.startedAt;
          return rightTs - leftTs;
        })
        .slice(0, MAX_TRANSFERS);
      return { transfers: nextTransfers };
    }),
  clearFinishedBySession: (sessionId) =>
    set((state) => {
      const next = state.transfers.filter((item) => {
        if (sessionId && item.sessionId !== sessionId) {
          return true;
        }
        return item.status === "running";
      });
      if (next.length === state.transfers.length) {
        return state;
      }
      return { transfers: next };
    }),
}));
