"use client";

import { useCallback, useMemo, useState } from "react";
import { useAppSearchParams } from "@hooks/app/router-navigation";
import { toast } from "sonner";
import { useI18n } from "@hooks/app/use-i18n";
import { useSystemMonitor } from "@hooks/runtime/use-system-monitor";
import { useConfigStore } from "@stores/config/use-config-store";
import { normalizeTerminalFontSize } from "@models/config";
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
import { getWorkspaceRuntimeSessionId } from "@models/workspace/workspace-session";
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
  const searchParams = useAppSearchParams();
  const { t, isEnglish, locale } = useI18n();
  const lowPerfMode = useConfigStore((state) => state.config.lowPerfMode === true);
  const fontSize = useConfigStore((state) =>
    normalizeTerminalFontSize(state.config.terminalFontSize),
  );
  const monitorShowNetworkChart = useConfigStore(
    (state) => state.config.monitorShowNetworkChart,
  );
  const monitorShowProcessList = useConfigStore(
    (state) => state.config.monitorShowProcessList,
  );
  const showTopProcessPreview = monitorShowProcessList;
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
    disconnectWorkspaceSession,
    reconnectWorkspaceSession,
    refreshTerminalWorkingDirectory,
    setActiveTerminalId,
    setTerminals,
    terminals,
    openStandaloneVncWindow,
  } = useWorkspaceTerminals({
    fontSize,
    isEnglish,
    outerContainerRef,
    outerLeftWidth,
    t,
  });
  const launcherVisible =
    active &&
    (terminals.length === 0 || activeTerminal?.kind === "launcher");

  const [systemInfoOpen, setSystemInfoOpen] = useState(false);
  const [processManagerOpen, setProcessManagerOpen] = useState(false);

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
    includeProcesses: showTopProcessPreview,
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
  const hasRemoteSummary = Boolean(activeMonitorSessionId && effectiveSummary);
  const latestLocalTrend = localTrend.at(-1);
  const selectedNode = useMemo(() => {
    const latestTrend = hasRemoteSummary ? remoteTrend.at(-1) : null;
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
      id: activeTerminal?.nodeId ?? "active-node",
      name: activeTerminal?.nodeName ?? t("ui.noData"),
      ip: activeTerminal?.nodeIp ?? t("ui.noData"),
      os: "Linux",
      cpu: cpuUsage,
      memory: effectiveSummary?.memory.total
        ? Math.round(
            (effectiveSummary.memory.used /
              effectiveSummary.memory.total) *
              100,
          )
        : 0,
      swap: effectiveSummary?.memory.swapTotal
        ? Math.round(
            (effectiveSummary.memory.swapUsed /
              effectiveSummary.memory.swapTotal) *
              100,
          )
        : 0,
      uptime: hasRemoteSummary ? formatUptime(effectiveSummary?.uptime ?? 0) : t("ui.noData"),
      load: hasRemoteSummary ? (effectiveSummary?.loadAverage ?? t("ui.noData")) : t("ui.noData"),
      networkRx: latestTrend ? formatRate(latestTrend.rx) : t("ui.noData"),
      networkTx: latestTrend ? formatRate(latestTrend.tx) : t("ui.noData"),
    };
  }, [
    activeTerminal?.nodeId,
    activeTerminal?.nodeIp,
    activeTerminal?.nodeName,
    effectiveSummary,
    hasRemoteSummary,
    remoteTrend,
    t,
  ]);
  const selectedNodeIp = activeTerminal?.nodeIp ?? "";

  const {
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
    enabled: launcherVisible,
    isEnglish,
    locale,
    selectedNodeIp,
    t,
    connectToTerminal,
  });

  useWorkspaceWindowIntentBootstrap({
    active,
    setTerminals,
    setActiveTerminalId,
    connectToTerminal,
  });

  useWorkspaceRuntimeEffects({
    active,
    lowPerfMode,
    connectToTerminal,
    connectionTree,
    t,
    reconnectWorkspaceSession,
    refreshTerminalWorkingDirectory,
    searchParams,
    selectedNodeIp,
    setTerminals,
    terminals,
    openStandaloneVncWindow,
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
    setTerminals,
    setActiveTerminalId,
    createLauncherTab: () => createLauncherTab(true),
    disconnect: async (sessionId: string) => {
      const terminal = terminals.find(
        (item) => getWorkspaceRuntimeSessionId(item) === sessionId,
      );
      if (!terminal) {
        return;
      }
      await disconnectWorkspaceSession(terminal);
    },
    reconnect: async (sessionId: string) => {
      const terminal = terminals.find(
        (item) => getWorkspaceRuntimeSessionId(item) === sessionId,
      );
      if (!terminal) {
        throw new Error(t("workspace.sessionNotFound"));
      }
      const nextSession = await reconnectWorkspaceSession(terminal);
      return typeof nextSession === "string" ? nextSession : sessionId;
    },
    connectToTerminal,
    refreshTerminalWorkingDirectory,
    t,
  });

  const copyIp = () => {
    if (!activeTerminal?.nodeIp) {
      toast.info(t("ui.noData"));
      return;
    }
    navigator.clipboard.writeText(selectedNode.ip);
    setCopiedIp(true);
    toast.success(t("workspace.ipCopied"));
    setTimeout(() => setCopiedIp(false), 2000);
  };

  return (
    <WorkspacePageContentLayout
      active={active}
      t={t}
      isEnglish={isEnglish}
      outerContainerRef={outerContainerRef}
      resizeState={resizeState}
      outerLeftWidth={outerLeftWidth}
      selectedNode={selectedNode}
      hasRemoteSummary={hasRemoteSummary}
      hostNetwork={{
        rx: latestLocalTrend ? formatRate(latestLocalTrend.rx) : t("ui.noData"),
        tx: latestLocalTrend ? formatRate(latestLocalTrend.tx) : t("ui.noData"),
      }}
      remoteTrend={remoteTrend}
      disks={disks}
      uiProcesses={uiProcesses}
      localTrend={localTrend}
      monitorShowNetworkChart={monitorShowNetworkChart}
      monitorShowProcessList={monitorShowProcessList}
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
      setTerminals={setTerminals}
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
    />
  );
}





