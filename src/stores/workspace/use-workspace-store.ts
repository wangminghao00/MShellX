import { create } from "zustand";
import type { WorkspaceTerminalTab } from "@models/workspace/workspace-model";

export type { WorkspaceTerminalTab } from "@models/workspace/workspace-model";

type WorkspaceSnapshot = {
  terminals: WorkspaceTerminalTab[];
  activeTerminalId: number | null;
};

type WorkspaceStateUpdater = (
  state: WorkspaceSnapshot,
) => WorkspaceSnapshot;

function normalizeActiveTerminalId(
  terminals: WorkspaceTerminalTab[],
  activeTerminalId: number | null,
) {
  if (
    activeTerminalId !== null &&
    terminals.some((terminal) => terminal.id === activeTerminalId)
  ) {
    return activeTerminalId;
  }
  return terminals[0]?.id ?? null;
}

type WorkspaceState = {
  terminals: WorkspaceTerminalTab[];
  activeTerminalId: number | null;
  setWorkspaceState: (updater: WorkspaceStateUpdater) => void;
  replaceWorkspaceState: (
    terminals: WorkspaceTerminalTab[],
    activeTerminalId?: number | null,
  ) => void;
  patchWorkspaceTerminal: (
    terminalId: number,
    updater: (terminal: WorkspaceTerminalTab) => WorkspaceTerminalTab,
  ) => void;
  removeWorkspaceTerminals: (terminalIds: number[]) => void;
  resetWorkspace: () => void;
};

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  terminals: [],
  activeTerminalId: null,
  setWorkspaceState: (updater) =>
    set((state) => {
      const next = updater({
        terminals: state.terminals,
        activeTerminalId: state.activeTerminalId,
      });
      if (
        next.terminals === state.terminals &&
        next.activeTerminalId === state.activeTerminalId
      ) {
        return state;
      }
      return {
        ...state,
        terminals: next.terminals,
        activeTerminalId: normalizeActiveTerminalId(
          next.terminals,
          next.activeTerminalId,
        ),
      };
    }),
  replaceWorkspaceState: (terminals, activeTerminalId = null) =>
    set({
      terminals,
      activeTerminalId: normalizeActiveTerminalId(terminals, activeTerminalId),
    }),
  patchWorkspaceTerminal: (terminalId, updater) =>
    set((state) => {
      let changed = false;
      const nextTerminals = state.terminals.map((terminal) => {
        if (terminal.id !== terminalId) {
          return terminal;
        }

        const nextTerminal = updater(terminal);
        if (nextTerminal === terminal) {
          return terminal;
        }

        changed = true;
        return nextTerminal;
      });

      if (!changed) {
        return state;
      }

      return {
        ...state,
        terminals: nextTerminals,
        activeTerminalId: normalizeActiveTerminalId(
          nextTerminals,
          state.activeTerminalId,
        ),
      };
    }),
  removeWorkspaceTerminals: (terminalIds) =>
    set((state) => {
      if (terminalIds.length === 0) {
        return state;
      }

      const removableIds = new Set(terminalIds);
      const nextTerminals = state.terminals.filter(
        (terminal) => !removableIds.has(terminal.id),
      );
      if (nextTerminals.length === state.terminals.length) {
        return state;
      }

      return {
        ...state,
        terminals: nextTerminals,
        activeTerminalId: normalizeActiveTerminalId(
          nextTerminals,
          state.activeTerminalId,
        ),
      };
    }),
  resetWorkspace: () => set({ terminals: [], activeTerminalId: null }),
}));
