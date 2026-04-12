"use client";

import { useShallow } from "zustand/react/shallow";
import {
  useSftpTransferStore,
  type SftpTransferStoreState,
} from "@stores/transfer/use-sftp-transfer-store";

export function useSftpSessionTransfers(transferSessionId?: string) {
  const selector = useShallow(
    (state: SftpTransferStoreState) =>
      transferSessionId
        ? state.transfers.filter((item) => item.sessionId === transferSessionId)
        : [],
  );
  return useSftpTransferStore(selector);
}

export function useHasRunningSftpTransfers(transferSessionId?: string) {
  return useSftpTransferStore(
    (state: SftpTransferStoreState) =>
      Boolean(
        transferSessionId &&
          state.transfers.some(
            (item) =>
              item.sessionId === transferSessionId && item.status === "running",
          ),
      ),
  );
}
