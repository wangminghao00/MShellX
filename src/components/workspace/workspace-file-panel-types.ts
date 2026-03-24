import type { WorkspaceCommandHistoryEntry } from "@models/workspace/workspace-model";
import type { WorkspaceConnection } from "@models/workspace/remote-files-shared";
import type { WorkspaceScriptSessionTarget } from "./workspace-script-panel-shared";

export type WorkspaceFilePanelProps = {
  isEnglish: boolean;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  connection: WorkspaceConnection;
  sessionTargets: WorkspaceScriptSessionTarget[];
  commandHistory: WorkspaceCommandHistoryEntry[];
  onReconnect?: () => void;
  onDisconnect?: () => void;
  onCopyTerminalSelection?: () => void;
  onPasteToTerminal?: () => void;
  onApplyHistoryCommand?: (command: string, submit?: boolean) => void;
};
