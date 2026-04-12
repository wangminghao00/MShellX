"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ensureApiValue } from "@services/client/tauri-client";
import {
  getLocalSystemInfo,
  killProcess as killRemoteProcess,
  type MonitorSummarySnapshot,
  type ProcessDetailPage,
  type ProcessInfo,
  type ProcessPreview,
  type SystemInfoSnapshot,
} from "@services/api/monitoring";
import { resolveEffectiveMonitorRefreshInterval } from "@models/config";
import { appWebSocketClient } from "@services/client/app-websocket-client";
import { useConfigStore } from "@stores/config/use-config-store";
import { useDocumentVisibility } from "@hooks/app/use-document-visibility";

export type { MonitorSummarySnapshot, ProcessDetailPage, ProcessInfo, ProcessPreview, SystemInfoSnapshot };

export type TrendPoint = {
  time: number;
  rx: number;
  tx: number;
};

type MonitorState = {
  sessionId: string | null;
  summary: MonitorSummarySnapshot | null;
  systemInfoDetail: SystemInfoSnapshot | null;
  processDetailPage: ProcessDetailPage | null;
  processPreviews: ProcessPreview[];
  connected: boolean;
  error: string | null;
  remoteTrend: TrendPoint[];
  localTrend: TrendPoint[];
};

type UseSystemMonitorOptions = {
  enabled?: boolean;
  includeSystemInfo?: boolean;
  includeProcesses?: boolean;
  includeLocal?: boolean;
  systemInfoDetailOpen?: boolean;
  processManagerOpen?: boolean;
  suspendWhenHidden?: boolean;
};

const EMPTY_STATE: MonitorState = {
  sessionId: null,
  summary: null,
  systemInfoDetail: null,
  processDetailPage: null,
  processPreviews: [],
  connected: false,
  error: null,
  remoteTrend: [],
  localTrend: [],
};

const DEFAULT_PROCESS_DETAIL = {
  query: "",
  sortKey: "cpu",
  sortDirection: "desc",
  statusFilter: "all",
  page: 1,
  pageSize: 20,
};

function pushTrend(history: TrendPoint[], point: TrendPoint) {
  const next = [...history, point];
  if (next.length > 30) next.shift();
  return next;
}

function calculateTrend(
  totals: { rx: number; tx: number },
  previous: { rx: number; tx: number; at: number } | null,
) {
  const now = Date.now();
  const elapsedSeconds = previous ? Math.max(1, (now - previous.at) / 1000) : 1;
  const rxRate = previous ? Math.max(0, totals.rx - previous.rx) / 1024 / 1024 / elapsedSeconds : 0;
  const txRate = previous ? Math.max(0, totals.tx - previous.tx) / 1024 / 1024 / elapsedSeconds : 0;

  return {
    point: {
      time: now,
      rx: rxRate,
      tx: txRate,
    },
    totals: { rx: totals.rx, tx: totals.tx, at: now },
  };
}

export function useSystemMonitor(
  sessionId?: string,
  options: UseSystemMonitorOptions = {},
) {
  const {
    enabled = true,
    includeSystemInfo = true,
    includeProcesses = true,
    includeLocal = true,
    systemInfoDetailOpen = false,
    processManagerOpen = false,
    suspendWhenHidden = true,
  } = options;
  const isDocumentVisible = useDocumentVisibility(suspendWhenHidden);
  const monitorActive = enabled && (!suspendWhenHidden || isDocumentVisible);
  const monitorRefreshInterval = useConfigStore((state) =>
    resolveEffectiveMonitorRefreshInterval(
      state.config.monitorRefreshInterval,
      state.config.lowPerfMode,
    ),
  );
  const [state, setState] = useState<MonitorState>(EMPTY_STATE);
  const [processDetailQuery, setProcessDetailQueryState] = useState(DEFAULT_PROCESS_DETAIL.query);
  const [processDetailSortKey, setProcessDetailSortKeyState] = useState(DEFAULT_PROCESS_DETAIL.sortKey);
  const [processDetailSortDirection, setProcessDetailSortDirectionState] = useState(DEFAULT_PROCESS_DETAIL.sortDirection);
  const [processDetailStatusFilter, setProcessDetailStatusFilterState] = useState(DEFAULT_PROCESS_DETAIL.statusFilter);
  const [processDetailPage, setProcessDetailPageState] = useState(DEFAULT_PROCESS_DETAIL.page);
  const remoteTotalsRef = useRef<{ rx: number; tx: number; at: number } | null>(null);
  const localTotalsRef = useRef<{ rx: number; tx: number; at: number } | null>(null);

  useEffect(() => {
    remoteTotalsRef.current = null;
  }, [sessionId]);

  const setProcessDetailQuery = useCallback((value: string) => {
    setProcessDetailPageState(DEFAULT_PROCESS_DETAIL.page);
    setProcessDetailQueryState(value);
  }, []);

  const setProcessDetailSortKey = useCallback((value: string) => {
    setProcessDetailPageState(DEFAULT_PROCESS_DETAIL.page);
    setProcessDetailSortKeyState(value);
  }, []);

  const setProcessDetailSortDirection = useCallback((value: string) => {
    setProcessDetailPageState(DEFAULT_PROCESS_DETAIL.page);
    setProcessDetailSortDirectionState(value);
  }, []);

  const setProcessDetailStatusFilter = useCallback((value: string) => {
    setProcessDetailPageState(DEFAULT_PROCESS_DETAIL.page);
    setProcessDetailStatusFilterState(value);
  }, []);

  const setProcessDetailPage = useCallback((value: number) => {
    setProcessDetailPageState(value);
  }, []);

  const refreshWorkspaceSummary = useCallback(async () => {
    if (!monitorActive || !sessionId || !includeSystemInfo) {
      await appWebSocketClient.setWorkspaceSummary(null);
      return 0;
    }
    return appWebSocketClient.setWorkspaceSummary({
      sessionId,
      intervalMs: monitorRefreshInterval,
    });
  }, [includeSystemInfo, monitorActive, monitorRefreshInterval, sessionId]);

  const refreshSystemInfoDetail = useCallback(async () => {
    if (!monitorActive || !sessionId || !systemInfoDetailOpen) {
      await appWebSocketClient.setSystemInfoDetail(null);
      return 0;
    }
    return appWebSocketClient.setSystemInfoDetail({
      sessionId,
      intervalMs: monitorRefreshInterval,
    });
  }, [monitorActive, monitorRefreshInterval, sessionId, systemInfoDetailOpen]);

  const refreshProcessDetail = useCallback(async () => {
    if (!monitorActive || !sessionId || !processManagerOpen) {
      await appWebSocketClient.setProcessManagerDetail(null);
      return 0;
    }
    return appWebSocketClient.setProcessManagerDetail({
      sessionId,
      intervalMs: monitorRefreshInterval,
      query: processDetailQuery,
      sortKey: processDetailSortKey,
      sortDirection: processDetailSortDirection,
      statusFilter: processDetailStatusFilter,
      page: processDetailPage,
      pageSize: DEFAULT_PROCESS_DETAIL.pageSize,
      includePortsForCurrentPage: true,
    });
  }, [
    monitorRefreshInterval,
    processDetailPage,
    processDetailQuery,
    processDetailSortDirection,
    processDetailSortKey,
    processDetailStatusFilter,
    processManagerOpen,
    sessionId,
    monitorActive,
  ]);

  const killProcess = useCallback(
    async (pid: number) => {
      if (!sessionId) return false;
      return ensureApiValue(await killRemoteProcess(sessionId, pid));
    },
    [sessionId],
  );

  useEffect(() => {
    if (!monitorActive || !includeLocal) {
      return;
    }

    let disposed = false;
    const pullLocal = async () => {
      try {
        const snapshot = ensureApiValue(await getLocalSystemInfo());
        if (disposed) return;
        const totals = snapshot.network.reduce(
          (aggregate, item) => ({
            rx: aggregate.rx + item.received,
            tx: aggregate.tx + item.transmitted,
          }),
          { rx: 0, tx: 0 },
        );
        const trend = calculateTrend(totals, localTotalsRef.current);
        localTotalsRef.current = trend.totals;
        setState((prev) => ({
          ...prev,
          localTrend: pushTrend(prev.localTrend, trend.point),
        }));
      } catch {
        return;
      }
    };

    void pullLocal();
    const timer = window.setInterval(pullLocal, monitorRefreshInterval);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [includeLocal, monitorActive, monitorRefreshInterval]);

  useEffect(() => {
    if (!monitorActive || !sessionId) {
      return;
    }

    let disposed = false;
    const unsubscribe = appWebSocketClient.subscribeMonitor((event) => {
      if (disposed || event.sessionId !== sessionId) return;

      switch (event.type) {
        case "monitorSummary": {
          const trend = calculateTrend(
            {
              rx: event.snapshot.network.received,
              tx: event.snapshot.network.transmitted,
            },
            remoteTotalsRef.current,
          );
          remoteTotalsRef.current = trend.totals;
          const nextProcessPreviews =
            event.snapshot.topProcesses.length > 0
              ? event.snapshot.topProcesses
              : [];
          setState((prev) => ({
            ...prev,
            sessionId: event.sessionId,
            connected: true,
            error: null,
            summary: event.snapshot,
            processPreviews:
              nextProcessPreviews.length > 0
                ? nextProcessPreviews
                : prev.processPreviews,
            remoteTrend: pushTrend(prev.remoteTrend, trend.point),
          }));
          return;
        }
        case "monitorSystemInfoDetail":
          setState((prev) => ({
            ...prev,
            sessionId: event.sessionId,
            connected: true,
            error: null,
            systemInfoDetail: event.snapshot,
          }));
          return;
        case "monitorProcessDetail":
          setState((prev) => ({
            ...prev,
            sessionId: event.sessionId,
            connected: true,
            error: null,
            processDetailPage: event.page,
            processPreviews:
              prev.processPreviews.length > 0
                ? prev.processPreviews
                : event.page.rows.slice(0, 4).map((process) => ({
                    pid: process.pid,
                    name: process.name,
                    command: process.command,
                    cpuUsage: process.cpuUsage,
                    memory: process.memory,
                    status: process.status,
                  })),
          }));
          return;
      }
    });

    return () => {
      disposed = true;
      unsubscribe();
    };
  }, [monitorActive, sessionId]);

  useEffect(() => {
    if (!monitorActive || !sessionId || !includeSystemInfo) {
      remoteTotalsRef.current = null;
      void appWebSocketClient.setWorkspaceSummary(null);
      return;
    }

    void refreshWorkspaceSummary().catch((error) => {
      setState((prev) => ({
        ...prev,
        error: error instanceof Error ? error.message : String(error),
      }));
    });

    return () => {
      void appWebSocketClient.setWorkspaceSummary(null);
    };
  }, [includeSystemInfo, monitorActive, refreshWorkspaceSummary, sessionId]);

  useEffect(() => {
    if (!monitorActive || !sessionId || !systemInfoDetailOpen) {
      void appWebSocketClient.setSystemInfoDetail(null);
      return;
    }

    void refreshSystemInfoDetail().catch((error) => {
      setState((prev) => ({
        ...prev,
        error: error instanceof Error ? error.message : String(error),
      }));
    });

    return () => {
      void appWebSocketClient.setSystemInfoDetail(null);
    };
  }, [monitorActive, refreshSystemInfoDetail, sessionId, systemInfoDetailOpen]);

  useEffect(() => {
    if (!monitorActive || !sessionId || !processManagerOpen) {
      void appWebSocketClient.setProcessManagerDetail(null);
      return;
    }

    void refreshProcessDetail().catch((error) => {
      setState((prev) => ({
        ...prev,
        error: error instanceof Error ? error.message : String(error),
      }));
    });

    return () => {
      void appWebSocketClient.setProcessManagerDetail(null);
    };
  }, [monitorActive, processManagerOpen, refreshProcessDetail, sessionId]);

  const activeSessionMatches = Boolean(sessionId) && state.sessionId === sessionId;
  const visibleSummary =
    monitorActive && includeSystemInfo && activeSessionMatches ? state.summary : null;
  const visibleSystemInfoDetail =
    monitorActive && systemInfoDetailOpen && activeSessionMatches
      ? state.systemInfoDetail
      : null;
  const visibleProcessDetailPage =
    monitorActive && processManagerOpen && activeSessionMatches
      ? state.processDetailPage
      : null;
  const processPreviews = useMemo(
    () => (includeProcesses && monitorActive && activeSessionMatches ? state.processPreviews : []),
    [activeSessionMatches, includeProcesses, monitorActive, state.processPreviews],
  );

  return useMemo(
    () => ({
      summary: visibleSummary,
      systemInfoDetail: visibleSystemInfoDetail,
      processPreviews,
      processDetailPage: visibleProcessDetailPage,
      connected: monitorActive && activeSessionMatches ? state.connected : false,
      error: state.error,
      remoteTrend: monitorActive && activeSessionMatches ? state.remoteTrend : [],
      localTrend: includeLocal && monitorActive ? state.localTrend : [],
      processDetailQuery,
      processDetailSortKey,
      processDetailSortDirection,
      processDetailStatusFilter,
      processDetailPageIndex: processDetailPage,
      setProcessDetailQuery,
      setProcessDetailSortKey,
      setProcessDetailSortDirection,
      setProcessDetailStatusFilter,
      setProcessDetailPage,
      refreshSystemInfoDetail,
      refreshProcessDetail,
      killProcess,
    }),
    [
      killProcess,
      processDetailPage,
      processDetailQuery,
      processDetailSortDirection,
      processDetailSortKey,
      processDetailStatusFilter,
      processPreviews,
      refreshProcessDetail,
      refreshSystemInfoDetail,
      setProcessDetailPage,
      setProcessDetailQuery,
      setProcessDetailSortDirection,
      setProcessDetailSortKey,
      setProcessDetailStatusFilter,
      state.connected,
      state.error,
      state.localTrend,
      state.remoteTrend,
      visibleProcessDetailPage,
      visibleSummary,
      visibleSystemInfoDetail,
      monitorActive,
      includeLocal,
      activeSessionMatches,
    ],
  );
}


