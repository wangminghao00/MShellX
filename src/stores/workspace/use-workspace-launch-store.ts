import { create } from "zustand";
import type { WorkspaceWindowLaunchContext } from "@models/workspace/workspace-window-intents";

type WorkspaceLaunchState = {
  ready: boolean;
  consumed: boolean;
  context: WorkspaceWindowLaunchContext | null;
  setLaunchContext: (context: WorkspaceWindowLaunchContext | null) => void;
  markReady: () => void;
  consumeLaunchContext: () => void;
  clearLaunchContext: () => void;
  resetLaunchContext: () => void;
};

export const useWorkspaceLaunchStore = create<WorkspaceLaunchState>((set) => ({
  ready: false,
  consumed: false,
  context: null,
  setLaunchContext: (context) =>
    set({
      context,
      consumed: false,
    }),
  markReady: () => set({ ready: true }),
  consumeLaunchContext: () => set({ consumed: true }),
  clearLaunchContext: () =>
    set({
      context: null,
      consumed: true,
    }),
  resetLaunchContext: () =>
    set({
      ready: false,
      consumed: false,
      context: null,
    }),
}));
