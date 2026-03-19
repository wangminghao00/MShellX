import type { WorkspaceTerminalTab } from "@models/workspace/workspace-model";
import { useWorkspaceStore } from "./use-workspace-store";

export type WorkspaceStateSnapshot = {
  terminals: WorkspaceTerminalTab[];
  activeTerminalId: number | null;
};

export function getWorkspaceStateSnapshot(): WorkspaceStateSnapshot {
  const { terminals, activeTerminalId } = useWorkspaceStore.getState();
  return {
    terminals,
    activeTerminalId,
  };
}
