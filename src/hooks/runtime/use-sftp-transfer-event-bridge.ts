"use client";

import { useCallback } from "react";
import { useTauriEvent } from "@hooks/runtime/use-tauri-event";
import { SYSTEM_TOPICS } from "@models/runtime/system-topics";
import { useSftpTransferStore } from "@stores/transfer/use-sftp-transfer-store";

type SftpProgressPayload = {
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

type TransferStatePayload = {
  taskId: string;
  sessionId: string;
  direction: "upload" | "download";
  path: string;
  state: "running" | "completed" | "failed" | "canceled";
  reason?: string | null;
};

type UseSftpTransferEventBridgeOptions = {
  enabled?: boolean;
};

export function useSftpTransferEventBridge(
  options: UseSftpTransferEventBridgeOptions = {},
) {
  const { enabled = true } = options;
  const upsertFromProgressEvent = useSftpTransferStore(
    (state) => state.upsertFromProgressEvent,
  );

  const onProgress = useCallback(
    (payload: SftpProgressPayload) => {
      upsertFromProgressEvent(payload);
    },
    [upsertFromProgressEvent],
  );

  const onState = useCallback(
    (payload: TransferStatePayload) => {
      upsertFromProgressEvent({
        taskId: payload.taskId,
        sessionId: payload.sessionId,
        direction: payload.direction,
        path: payload.path,
        status: payload.state,
        error: payload.reason ?? null,
        progress: payload.state === "completed" ? 100 : 0,
        transferred: 0,
        total: 0,
      });
    },
    [upsertFromProgressEvent],
  );

  useTauriEvent<SftpProgressPayload>(SYSTEM_TOPICS.transferProgress, {
    enabled,
    onMessage: onProgress,
  });
  useTauriEvent<TransferStatePayload>(SYSTEM_TOPICS.transferState, {
    enabled,
    onMessage: onState,
  });
}
