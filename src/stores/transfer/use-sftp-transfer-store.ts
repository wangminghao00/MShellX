import { create } from "zustand";
import type { SftpTransfer } from "@models/runtime/sftp";

type SftpTransferState = {
  transfers: SftpTransfer[];
  setTransfers: (updater: SftpTransfer[] | ((prev: SftpTransfer[]) => SftpTransfer[])) => void;
};

export const useSftpTransferStore = create<SftpTransferState>((set) => ({
  transfers: [],
  setTransfers: (updater) =>
    set((state) => ({
      transfers: typeof updater === "function" ? updater(state.transfers) : updater,
    })),
}));
