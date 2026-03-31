import type { WorkspaceConnection } from "@models/workspace/remote-files-shared";
import type { WorkspaceScriptSessionTarget } from "./workspace-script-panel-shared";
import type { WorkspaceTerminalCommandStripProps } from "./workspace-terminal-command-strip";

export type WorkspaceFilePanelProps = {
  isEnglish: boolean;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  connection: WorkspaceConnection;
  sessionTargets: WorkspaceScriptSessionTarget[];
  onReconnect?: () => void;
  terminalCommandStripProps?: WorkspaceTerminalCommandStripProps | null;
};
