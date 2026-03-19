import type { WorkspaceSearchState } from "@models/workspace/workspace-model";

const DEFAULT_TERMINAL_SEARCH_STATE: WorkspaceSearchState = {
  query: "",
  activeMatchIndex: 0,
  matchCount: 0,
  isOpen: false,
};

export function createTerminalSearchState(): WorkspaceSearchState {
  return { ...DEFAULT_TERMINAL_SEARCH_STATE };
}
