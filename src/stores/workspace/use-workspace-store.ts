import { create } from "zustand";
import type { WorkspaceTerminalTab } from "@models/workspace/workspace-model";

export type { WorkspaceTerminalTab } from "@models/workspace/workspace-model";

type WorkspaceState = {
  terminals: WorkspaceTerminalTab[];
  activeTerminalId: number | null;
  setTerminals: (updater: WorkspaceTerminalTab[] | ((prev: WorkspaceTerminalTab[]) => WorkspaceTerminalTab[])) => void;
  setActiveTerminalId: (id: number | null) => void;
  resetWorkspace: () => void;
};

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  terminals: [],
  activeTerminalId: null,
  setTerminals: (updater) =>
    set((state) => {
      const nextTerminals =
        typeof updater === "function" ? updater(state.terminals) : updater;
      if (nextTerminals === state.terminals) {
        return state;
      }
      return {
        ...state,
        terminals: nextTerminals,
      };
    }),
  setActiveTerminalId: (activeTerminalId) => set({ activeTerminalId }),
  resetWorkspace: () => set({ terminals: [], activeTerminalId: null }),
}));
