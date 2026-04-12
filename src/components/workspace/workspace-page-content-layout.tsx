"use client";

import type { MutableRefObject, ReactNode } from "react";
import dynamic from "next/dynamic";
import { cn } from "@utils/cn";
import { WorkspaceLeftPanel } from "./workspace-left-panel";
import { WorkspaceRightPanel } from "./workspace-right-panel";
import type { WorkspaceTerminalTab } from "@models/workspace/workspace-model";
import type {
  ConnectionTreeNode,
  RecentConnection,
  ResizeState,
} from "@models/workspace/workspace-page-model";
import { hasWorkspaceProtocolCapability } from "@models/workspace/workspace-protocols";
import { getWorkspaceTerminalSessionId } from "@models/workspace/workspace-session";

const WorkspaceSystemInfoPanelDialog = dynamic(
  () => import("./workspace-monitor-dialogs").then((mod) => mod.WorkspaceSystemInfoPanelDialog),
  { ssr: false, loading: () => null },
);

const WorkspaceProcessManagerPanelDialog = dynamic(
  () => import("./workspace-monitor-dialogs").then((mod) => mod.WorkspaceProcessManagerPanelDialog),
  { ssr: false, loading: () => null },
);

type WorkspacePageContentLayoutProps = {
  active: boolean;
  t: (key: string, params?: Record<string, string | number>) => string;
  isEnglish: boolean;
  outerContainerRef: MutableRefObject<HTMLDivElement | null>;
  resizeState: ResizeState | null;
  outerLeftWidth: number;
  selectedNode: {
    id: string;
    name: string;
    ip: string;
    os: string;
    cpu: number;
    memory: number;
    swap: number;
    uptime: string;
    load: string;
    networkRx: string;
    networkTx: string;
  };
  hostNetwork: { rx: string; tx: string };
  remoteTrend: unknown[];
  localTrend: unknown[];
  disks: Array<{ mount: string; total: string; available: string }>;
  uiProcesses: Array<{
    pid: number;
    name: string;
    cpu: number;
    memory: string;
  }>;
  copiedIp: boolean;
  copyIp: () => void;
  openSystemInfo: () => void;
  openProcessManager: () => void;
  refreshSystemInfo: () => Promise<unknown>;
  refreshProcesses: () => Promise<unknown>;
  systemInfoOpen: boolean;
  setSystemInfoOpen: (open: boolean) => void;
  systemInfo: unknown;
  processManagerOpen: boolean;
  setProcessManagerOpen: (open: boolean) => void;
  processes: Array<{
    pid: number;
    name: string;
    status: string;
    cpuUsage: number;
    memory: number;
  }>;
  processDetailPage: unknown;
  processDetailQuery: string;
  processDetailSortKey: string;
  processDetailSortDirection: string;
  processDetailStatusFilter: string;
  processDetailPageIndex: number;
  setProcessDetailQuery: (value: string) => void;
  setProcessDetailSortKey: (value: string) => void;
  setProcessDetailSortDirection: (value: string) => void;
  setProcessDetailStatusFilter: (value: string) => void;
  setProcessDetailPage: (value: number) => void;
  handleKillProcess: (pid: number) => Promise<boolean>;
  startResize: (
    target: "outer" | "inner",
  ) => (event: React.MouseEvent<HTMLDivElement>) => void;
  terminals: WorkspaceTerminalTab[];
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
    protocol?: ConnectionTreeNode["protocol"];
  }) => Promise<boolean>;
  connectToTerminalFromRecent: (connection: RecentConnection) => void;
  removeRecentConnection: (connection: RecentConnection) => void;
  clearRecentConnections: () => void;
  reconnectActiveTerminal: () => void;
  disconnectActiveTerminal: () => void;
  connectionOs?: string;
};

export function WorkspacePageContentLayout({
  active,
  t,
  isEnglish,
  outerContainerRef,
  resizeState,
  outerLeftWidth,
  selectedNode,
  hostNetwork,
  remoteTrend,
  localTrend,
  disks,
  uiProcesses,
  copiedIp,
  copyIp,
  openSystemInfo,
  openProcessManager,
  refreshSystemInfo,
  refreshProcesses,
  systemInfoOpen,
  setSystemInfoOpen,
  systemInfo,
  processManagerOpen,
  setProcessManagerOpen,
  processes,
  processDetailPage,
  processDetailQuery,
  processDetailSortKey,
  processDetailSortDirection,
  processDetailStatusFilter,
  processDetailPageIndex,
  setProcessDetailQuery,
  setProcessDetailSortKey,
  setProcessDetailSortDirection,
  setProcessDetailStatusFilter,
  setProcessDetailPage,
  handleKillProcess,
  startResize,
  terminals,
  activeTerminalId,
  setActiveTerminalId,
  openHomeCard,
  closeTerminal,
  duplicateTerminal,
  closeAllTerminals,
  closeLeftTerminals,
  closeRightTerminals,
  innerContainerRef,
  innerLeftWidth,
  connectionSearch,
  setConnectionSearch,
  recentSearch,
  setRecentSearch,
  normalizedConnectionSearch,
  filteredConnections,
  renderTreeNode,
  filteredRecentConnections,
  onDetachConnection,
  connectToTerminalFromRecent,
  removeRecentConnection,
  clearRecentConnections,
  reconnectActiveTerminal,
  disconnectActiveTerminal,
  connectionOs,
}: WorkspacePageContentLayoutProps) {
  const activeTerminal =
    activeTerminalId === null
      ? null
      : (terminals.find((item) => item.id === activeTerminalId) ?? null);
  const sessionMeta = {
    nodeName: activeTerminal?.nodeName ?? selectedNode.name,
    nodeIp: activeTerminal?.nodeIp ?? selectedNode.ip,
    sessionId:
      hasWorkspaceProtocolCapability(activeTerminal?.protocol, "monitor")
        ? (getWorkspaceTerminalSessionId(activeTerminal) ?? undefined)
        : undefined,
  };

  return (
    <div
      ref={outerContainerRef}
      className={cn(
        "app-surface-card-strong workspace-shell workspace-surface relative flex h-full overflow-hidden rounded-none",
        resizeState ? "select-none" : "",
      )}
    >
      <div className="absolute inset-0 bg-[linear-gradient(180deg,color-mix(in_srgb,var(--theme-bg-hover)_34%,transparent),transparent_16%,transparent_84%,color-mix(in_srgb,var(--theme-bg-hover)_18%,transparent))]" />

      <WorkspaceLeftPanel
        width={outerLeftWidth}
        t={t}
        selectedNode={selectedNode}
        hostNetwork={hostNetwork}
        networkTrend={remoteTrend as never}
        hostNetworkTrend={localTrend as never}
        disks={disks}
        processes={uiProcesses}
        copiedIp={copiedIp}
        onCopyIp={copyIp}
        onShowSystemInfo={openSystemInfo}
        onShowProcessManager={openProcessManager}
      />

      {systemInfoOpen ? (
        <WorkspaceSystemInfoPanelDialog
          t={t}
          open
          onOpenChange={setSystemInfoOpen}
          snapshot={systemInfo as never}
          onRefresh={refreshSystemInfo}
          sessionMeta={sessionMeta}
        />
      ) : null}
      {processManagerOpen ? (
        <WorkspaceProcessManagerPanelDialog
          t={t}
          open
          onOpenChange={setProcessManagerOpen}
          processes={processes as never}
          detailPage={processDetailPage as never}
          query={processDetailQuery}
          sortKey={processDetailSortKey}
          sortDirection={processDetailSortDirection}
          statusFilter={processDetailStatusFilter}
          page={processDetailPageIndex}
          onQueryChange={setProcessDetailQuery}
          onSortKeyChange={setProcessDetailSortKey}
          onSortDirectionChange={setProcessDetailSortDirection}
          onStatusFilterChange={setProcessDetailStatusFilter}
          onPageChange={setProcessDetailPage}
          onRefresh={refreshProcesses}
          onKill={handleKillProcess}
          sessionMeta={sessionMeta}
        />
      ) : null}

      <div
        role="separator"
        aria-orientation="vertical"
        onMouseDown={startResize("outer")}
        className={cn(
          "group relative z-10 w-[2px] shrink-0 cursor-col-resize",
          resizeState?.target === "outer" ? "ws-separator-active" : "",
        )}
      >
        <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-current opacity-0 transition-opacity group-hover:opacity-50" />
      </div>

      <WorkspaceRightPanel
        active={active}
        t={t}
        isEnglish={isEnglish}
        terminals={terminals}
        activeTerminalId={activeTerminalId}
        setActiveTerminalId={setActiveTerminalId}
        openHomeCard={openHomeCard}
        closeTerminal={closeTerminal}
        duplicateTerminal={duplicateTerminal}
        closeAllTerminals={closeAllTerminals}
        closeLeftTerminals={closeLeftTerminals}
        closeRightTerminals={closeRightTerminals}
        innerContainerRef={innerContainerRef}
        innerLeftWidth={innerLeftWidth}
        startInnerResize={startResize("inner")}
        isInnerResizing={resizeState?.target === "inner"}
        connectionSearch={connectionSearch}
        setConnectionSearch={setConnectionSearch}
        recentSearch={recentSearch}
        setRecentSearch={setRecentSearch}
        normalizedConnectionSearch={normalizedConnectionSearch}
        filteredConnections={filteredConnections}
        renderTreeNode={renderTreeNode}
        filteredRecentConnections={filteredRecentConnections}
        onDetachConnection={onDetachConnection}
        onConnectRecent={connectToTerminalFromRecent}
        onDeleteRecent={removeRecentConnection}
        onClearRecent={clearRecentConnections}
        onReconnectActive={reconnectActiveTerminal}
        onDisconnectActive={disconnectActiveTerminal}
        onOpenSystemInfo={openSystemInfo}
        onOpenProcessManager={openProcessManager}
        connectionOs={connectionOs}
      />
    </div>
  );
}
