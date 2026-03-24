"use client";

import type { MouseEvent as ReactMouseEvent, MutableRefObject, ReactNode } from "react";
import type { WorkspaceTerminalTab } from "@models/workspace/workspace-model";
import type {
  ConnectionTreeNode,
  RecentConnection,
} from "@models/workspace/workspace-page-model";

export type TranslateFn = (
  key: string,
  params?: Record<string, string | number>,
) => string;

export type TerminalTab = WorkspaceTerminalTab;
export type { ConnectionTreeNode, RecentConnection };

export type WorkspaceRightPanelProps = {
  active: boolean;
  t: TranslateFn;
  isEnglish: boolean;
  terminals: TerminalTab[];
  setTerminals: (
    updater: TerminalTab[] | ((prev: TerminalTab[]) => TerminalTab[]),
  ) => void;
  activeTerminalId: number | null;
  setActiveTerminalId: (id: number | null) => void;
  openHomeCard: () => void;
  closeTerminal: (id: number) => void | Promise<void>;
  duplicateTerminal: (id: number) => void | Promise<void>;
  closeAllTerminals: () => void | Promise<void>;
  closeLeftTerminals: (id: number) => void | Promise<void>;
  closeRightTerminals: (id: number) => void | Promise<void>;
  innerContainerRef: MutableRefObject<HTMLDivElement | null>;
  innerLeftWidth: number;
  startInnerResize: (event: ReactMouseEvent<HTMLDivElement>) => void;
  isInnerResizing: boolean;
  connectionSearch: string;
  setConnectionSearch: (value: string) => void;
  recentSearch: string;
  setRecentSearch: (value: string) => void;
  normalizedConnectionSearch: string;
  filteredConnections: ConnectionTreeNode | null;
  renderTreeNode: (
    node: ConnectionTreeNode,
    level?: number,
    forceExpand?: boolean,
  ) => ReactNode;
  filteredRecentConnections: RecentConnection[];
  onDetachConnection: (connection: {
    id: string;
    name: string;
    ip?: string;
  }) => Promise<boolean>;
  onConnectRecent: (connection: RecentConnection) => void;
  onDeleteRecent: (connection: RecentConnection) => void;
  onClearRecent: () => void;
  onReconnectActive: () => void;
  onDisconnectActive: () => void;
  onOpenSystemInfo: () => void;
  onOpenProcessManager: () => void;
  connectionOs?: string;
  refreshTerminalWorkingDirectory: (
    terminalId: number,
    sessionIdOverride?: string,
  ) => Promise<void>;
};

export const FILE_PANEL_HEIGHT_DEFAULT = 294;
export const FILE_PANEL_HEIGHT_MIN = 140;
export const FILE_PANEL_HEIGHT_COLLAPSED = 56;
export const SHELL_PANEL_MIN = 240;
