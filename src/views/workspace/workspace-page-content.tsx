"use client";

import { useCallback, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "@components/ui/notify";
import { useI18n } from "@hooks/app/use-i18n";
import { useSystemMonitor } from "@hooks/runtime/use-system-monitor";
import type { WorkspaceTerminalTab } from "@models/workspace/workspace-model";
import { WorkspacePageContentLayout } from "@components/workspace/workspace-page-content-layout";
import { useWorkspaceConnectionBrowser } from "@hooks/workspace/use-workspace-connection-browser";
import { useWorkspaceLayoutResize } from "@hooks/workspace/use-workspace-layout-resize";
import { useWorkspaceRuntimeEffects } from "@hooks/workspace/use-workspace-runtime-effects";
import { useWorkspaceWindowIntentBootstrap } from "@hooks/workspace/use-workspace-window-intent-bootstrap";
import { useWorkspaceTerminals } from "@hooks/workspace/use-workspace-terminals";
import { useWorkspaceRecentHistoryActions } from "@hooks/workspace/use-workspace-recent-history-actions";
import { useWorkspaceTerminalActions } from "@hooks/workspace/use-workspace-terminal-actions";
import { useWorkspaceMonitorActions } from "@hooks/workspace/use-workspace-monitor-actions";
import {
  getWorkspaceSessionId,
} from "@models/workspace/workspace-session";
import {
  formatBytes,
  formatRate,
  formatUptime,
} from "@models/workspace/workspace-page-model";

type TerminalTab = WorkspaceTerminalTab;

type WorkspacePageContentProps = {
  active?: boolean;
};

export function WorkspacePageContent({
  active = true,
}: WorkspacePageContentProps) {
  const searchParams = useSearchParams();
  const { t, isEnglish, locale } = useI18n();
  const {
    innerContainerRef,
    innerLeftWidth,
    outerContainerRef,
    outerLeftWidth,
    resizeState,
    startResize,
  } = useWorkspaceLayoutResize();
  const {
    activeMonitorSessionId,
    activeTerminal,
    activeTerminalId,
    connectToTerminal,
    createLauncherTab,
    closeWorkspaceSession,
    disconnectTerminalSession,
    reconnectWorkspaceSession,
    refreshTerminalWorkingDirectory,
    setActiveTerminalId,
    terminals,
  } = useWorkspaceTerminals({
    isEnglish,
    t,
  });

  const [systemInfoOpen, setSystemInfoOpen] = useState(false);
  const [processManagerOpen, setProcessManagerOpen] = useState(false);
  const hasActiveRemoteSession = Boolean(activeMonitorSessionId);

  const {
    summary,
    systemInfoDetail,
    processPreviews,
    processDetailPage,
    remoteTrend,
    localTrend,
    killProcess,
    refreshSystemInfoDetail,
    refreshProcessDetail,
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
  } = useSystemMonitor(activeMonitorSessionId, {
    enabled: active,
    includeSystemInfo: true,
    includeProcesses: true,
    includeLocal: active,
    systemInfoDetailOpen: systemInfoOpen,
    processManagerOpen,
  });
  const { handleKillProcess } = useWorkspaceMonitorActions({
    t,
    killProcess,
    onProcessKilled: () => {
      void refreshProcessDetail();
    },
  });
  const [copiedIp, setCopiedIp] = useState(false);
  const effectiveSummary = summary;
  const latestLocalTrend = localTrend.at(-1);
  const selectedNode = useMemo(() => {
    const latestTrend = remoteTrend.at(-1);
    const cpuUsage = Number.isFinite(effectiveSummary?.cpu.usage)
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round((effectiveSummary?.cpu.usage ?? 0) * 10) / 10,
          ),
        )
      : 0;

    return {
      id: activeTerminal?.nodeId ?? "workspace-empty",
      name: hasActiveRemoteSession
        ? (activeTerminal?.nodeName ?? t("workspace.remoteNode"))
        : t("workspace.noActiveSession"),
      ip: hasActiveRemoteSession ? (activeTerminal?.nodeIp ?? "--") : "--",
      os: hasActiveRemoteSession ? (effectiveSummary?.osName ?? "--") : "--",
      cpu: hasActiveRemoteSession ? cpuUsage : 0,
      memory: hasActiveRemoteSession && effectiveSummary?.memory.total
        ? Math.round(
            (effectiveSummary.memory.used /
              effectiveSummary.memory.total) *
              100,
          )
        : 0,
      swap: hasActiveRemoteSession && effectiveSummary?.memory.swapTotal
        ? Math.round(
            (effectiveSummary.memory.swapUsed /
              effectiveSummary.memory.swapTotal) *
              100,
          )
        : 0,
      uptime: hasActiveRemoteSession
        ? formatUptime(effectiveSummary?.uptime ?? 0)
        : "--",
      load: hasActiveRemoteSession
        ? (effectiveSummary?.loadAverage ?? "0.00, 0.00, 0.00")
        : "--",
      networkRx: hasActiveRemoteSession ? formatRate(latestTrend?.rx ?? 0) : "--",
      networkTx: hasActiveRemoteSession ? formatRate(latestTrend?.tx ?? 0) : "--",
    };
  }, [
    activeTerminal?.nodeId,
    activeTerminal?.nodeIp,
    activeTerminal?.nodeName,
    effectiveSummary,
    hasActiveRemoteSession,
    remoteTrend,
    t,
  ]);
  const selectedNodeIp = hasActiveRemoteSession ? selectedNode.ip : "";
  const connectionBrowserEnabled =
    active &&
    (terminals.length === 0 || activeTerminal?.kind === "launcher");

  const {
    connectionManagementLayer,
    connectionSearch,
    connectionTree,
    filteredConnections,
    filteredRecentConnections,
    normalizedConnectionSearch,
    openDetachedConnectionWindow,
    recentSearch,
    renderTreeNode,
    setConnectionSearch,
    setRecentConnections,
    setRecentSearch,
  } = useWorkspaceConnectionBrowser({
    enabled: connectionBrowserEnabled,
    locale,
    selectedNodeIp,
    t,
    connectToTerminal,
  });

  useWorkspaceWindowIntentBootstrap({
    active,
    connectToTerminal,
  });

  useWorkspaceRuntimeEffects({
    active,
    connectToTerminal,
    connectionTree,
    t,
    reconnectWorkspaceSession,
    refreshTerminalWorkingDirectory,
    searchParams,
    selectedNodeIp,
    terminals,
  });

  const disks = useMemo(
    () =>
      (effectiveSummary?.disks ?? []).map((disk) => ({
        mount: disk.mountPoint,
        total: formatBytes(disk.total),
        available: formatBytes(disk.available),
      })),
    [effectiveSummary],
  );
  const uiProcesses = useMemo(
    () =>
      processPreviews.map((process) => ({
        pid: process.pid,
        name: process.name,
        cpu: Math.round(process.cpuUsage * 10) / 10,
        memory: formatBytes(process.memory),
      })),
    [processPreviews],
  );
  const openSystemInfo = useCallback(() => {
    setSystemInfoOpen(true);
    void refreshSystemInfoDetail();
  }, [refreshSystemInfoDetail]);
  const openProcessManager = useCallback(() => {
    setProcessManagerOpen(true);
    void refreshProcessDetail();
  }, [refreshProcessDetail]);

  const { removeRecentConnection, clearRecentConnections } =
    useWorkspaceRecentHistoryActions({ locale, t, setRecentConnections });

  const {
    openHomeCard,
    closeTerminal,
    duplicateTerminal,
    closeAllTerminals,
    closeLeftTerminals,
    closeRightTerminals,
    reconnectActiveTerminal,
    disconnectActiveTerminal,
  } = useWorkspaceTerminalActions({
    terminals: terminals as TerminalTab[],
    activeTerminalId,
    createLauncherTab: () => createLauncherTab(true),
    closeWorkspace: async (workspaceSessionId: string) => {
      const terminal = terminals.find(
        (item) => getWorkspaceSessionId(item) === workspaceSessionId,
      );
      if (!terminal) {
        return;
      }
      await closeWorkspaceSession(terminal);
    },
    disconnectTerminal: async (workspaceSessionId: string) => {
      const terminal = terminals.find(
        (item) => getWorkspaceSessionId(item) === workspaceSessionId,
      );
      if (!terminal) {
        return;
      }
      await disconnectTerminalSession(terminal);
    },
    reconnect: async (workspaceSessionId: string) => {
      const terminal = terminals.find(
        (item) => getWorkspaceSessionId(item) === workspaceSessionId,
      );
      if (!terminal) {
        throw new Error(t("workspace.sessionNotFound"));
      }
      const nextSession = await reconnectWorkspaceSession(terminal, {
        interactive: true,
      });
      if (!nextSession.terminalSessionId) {
        throw new Error(t("workspaceTerminals.shellSessionNotReady"));
      }
      return nextSession.terminalSessionId;
    },
    connectToTerminal,
    refreshTerminalWorkingDirectory,
    t,
  });

  const copyIp = () => {
    if (!hasActiveRemoteSession || !selectedNode.ip || selectedNode.ip === "--") {
      toast.info(t("workspace.noActiveSession"));
      return;
    }

    void navigator.clipboard
      .writeText(selectedNode.ip)
      .then(() => {
        setCopiedIp(true);
        toast.success(t("workspace.ipCopied"));
        setTimeout(() => setCopiedIp(false), 2000);
      })
      .catch(() => {
        toast.error(t("workspace.ipCopyFailed"));
      });
  };

  return (
    <>
      <WorkspacePageContentLayout
        active={active}
        t={t}
        isEnglish={isEnglish}
        outerContainerRef={outerContainerRef}
        resizeState={resizeState}
        outerLeftWidth={outerLeftWidth}
        selectedNode={selectedNode}
        hostNetwork={{
          rx: formatRate(latestLocalTrend?.rx ?? 0),
          tx: formatRate(latestLocalTrend?.tx ?? 0),
        }}
        remoteTrend={remoteTrend}
        disks={disks}
        uiProcesses={uiProcesses}
        localTrend={localTrend}
        copiedIp={copiedIp}
        copyIp={copyIp}
        openSystemInfo={openSystemInfo}
        openProcessManager={openProcessManager}
        refreshSystemInfo={refreshSystemInfoDetail}
        refreshProcesses={refreshProcessDetail}
        systemInfoOpen={systemInfoOpen}
        setSystemInfoOpen={setSystemInfoOpen}
        systemInfo={systemInfoDetail}
        processManagerOpen={processManagerOpen}
        setProcessManagerOpen={setProcessManagerOpen}
        processes={processDetailPage?.rows ?? []}
        processDetailPage={processDetailPage}
        processDetailQuery={processDetailQuery}
        processDetailSortKey={processDetailSortKey}
        processDetailSortDirection={processDetailSortDirection}
        processDetailStatusFilter={processDetailStatusFilter}
        processDetailPageIndex={processDetailPageIndex}
        setProcessDetailQuery={setProcessDetailQuery}
        setProcessDetailSortKey={setProcessDetailSortKey}
        setProcessDetailSortDirection={setProcessDetailSortDirection}
        setProcessDetailStatusFilter={setProcessDetailStatusFilter}
        setProcessDetailPage={setProcessDetailPage}
        handleKillProcess={handleKillProcess}
        startResize={startResize}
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
        connectionSearch={connectionSearch}
        setConnectionSearch={setConnectionSearch}
        recentSearch={recentSearch}
        setRecentSearch={setRecentSearch}
        normalizedConnectionSearch={normalizedConnectionSearch}
        filteredConnections={filteredConnections}
        renderTreeNode={renderTreeNode}
        filteredRecentConnections={filteredRecentConnections}
        onDetachConnection={openDetachedConnectionWindow}
        connectToTerminalFromRecent={(connection) =>
          void connectToTerminal(connection.id, connection.name, connection.ip)
        }
        removeRecentConnection={removeRecentConnection}
        clearRecentConnections={clearRecentConnections}
        reconnectActiveTerminal={reconnectActiveTerminal}
        disconnectActiveTerminal={disconnectActiveTerminal}
        connectionOs={selectedNode.os}
      />
      {connectionBrowserEnabled ? connectionManagementLayer : null}
    </>
  );
}



