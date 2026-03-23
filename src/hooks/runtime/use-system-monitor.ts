"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ensureApiValue } from "@services/client/tauri-client";
import {
  getLocalSystemInfo,
  getRemoteMonitorSummary,
  getRemoteProcessDetail,
  getRemoteSystemInfo,
  killProcess as killRemoteProcess,
  type MonitorSummarySnapshot,
  type ProcessDetailPage,
  type ProcessInfo,
  type ProcessPreview,
  type SystemInfoSnapshot,
} from "@services/api/monitoring";
import { resolveEffectiveMonitorRefreshInterval } from "@models/config";
import { useConfigStore } from "@stores/config/use-config-store";

export type { MonitorSummarySnapshot, ProcessDetailPage, ProcessInfo, ProcessPreview, SystemInfoSnapshot };

export type TrendPoint = {
  time: number;
  rx: number;
  tx: number;
};

type MonitorState = {
  summary: MonitorSummarySnapshot | null;
  systemInfoDetail: SystemInfoSnapshot | null;
  processDetailPage: ProcessDetailPage | null;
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
};

const EMPTY_STATE: MonitorState = {
  summary: null,
  systemInfoDetail: null,
  processDetailPage: null,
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

function toErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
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
  } = options;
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
  const localInFlightRef = useRef(false);
  const summaryInFlightRef = useRef(false);
  const systemInfoInFlightRef = useRef(false);
  const processDetailInFlightRef = useRef(false);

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
    if (!enabled || !sessionId || !includeSystemInfo) {
      summaryInFlightRef.current = false;
      setState((prev) => ({
        ...prev,
        connected: false,
        error: null,
        summary: null,
        remoteTrend: [],
      }));
      remoteTotalsRef.current = null;
      return false;
    }
    if (summaryInFlightRef.current) {
      return false;
    }
    summaryInFlightRef.current = true;
    try {
      const snapshot = ensureApiValue(await getRemoteMonitorSummary(sessionId));
      const trend = calculateTrend(
        {
          rx: snapshot.network.received,
          tx: snapshot.network.transmitted,
        },
        remoteTotalsRef.current,
      );
      remoteTotalsRef.current = trend.totals;
      setState((prev) => ({
        ...prev,
        connected: true,
        error: null,
        summary: snapshot,
        remoteTrend: pushTrend(prev.remoteTrend, trend.point),
      }));
      return true;
    } catch (error) {
      remoteTotalsRef.current = null;
      setState((prev) => ({
        ...prev,
        connected: false,
        error: toErrorMessage(error),
        summary: null,
        remoteTrend: [],
      }));
      return false;
    } finally {
      summaryInFlightRef.current = false;
    }
  }, [enabled, includeSystemInfo, sessionId]);

  const refreshSystemInfoDetail = useCallback(async () => {
    if (!enabled || !sessionId || !systemInfoDetailOpen) {
      systemInfoInFlightRef.current = false;
      setState((prev) => ({
        ...prev,
        error: null,
        systemInfoDetail: null,
      }));
      return false;
    }
    if (systemInfoInFlightRef.current) {
      return false;
    }
    systemInfoInFlightRef.current = true;
    try {
      const snapshot = ensureApiValue(await getRemoteSystemInfo(sessionId));
      setState((prev) => ({
        ...prev,
        connected: true,
        error: null,
        systemInfoDetail: snapshot,
      }));
      return true;
    } catch (error) {
      setState((prev) => ({
        ...prev,
        error: toErrorMessage(error),
        systemInfoDetail: null,
      }));
      return false;
    } finally {
      systemInfoInFlightRef.current = false;
    }
  }, [enabled, sessionId, systemInfoDetailOpen]);

  const refreshProcessDetail = useCallback(async () => {
    if (!enabled || !sessionId || !processManagerOpen) {
      processDetailInFlightRef.current = false;
      setState((prev) => ({
        ...prev,
        error: null,
        processDetailPage: null,
      }));
      return false;
    }
    if (processDetailInFlightRef.current) {
      return false;
    }
    processDetailInFlightRef.current = true;
    try {
      const page = ensureApiValue(await getRemoteProcessDetail({
        sessionId,
        query: processDetailQuery,
        sortKey: processDetailSortKey,
        sortDirection: processDetailSortDirection,
        statusFilter: processDetailStatusFilter,
        page: processDetailPage,
        pageSize: DEFAULT_PROCESS_DETAIL.pageSize,
      }));
      setState((prev) => ({
        ...prev,
        connected: true,
        error: null,
        processDetailPage: page,
      }));
      return true;
    } catch (error) {
      setState((prev) => ({
        ...prev,
        error: toErrorMessage(error),
        processDetailPage: null,
      }));
      return false;
    } finally {
      processDetailInFlightRef.current = false;
    }
  }, [
    enabled,
    processDetailPage,
    processDetailQuery,
    processDetailSortDirection,
    processDetailSortKey,
    processDetailStatusFilter,
    processManagerOpen,
    sessionId,
  ]);

  const killProcess = useCallback(
    async (pid: number) => {
      if (!sessionId) return false;
      return ensureApiValue(await killRemoteProcess(sessionId, pid));
    },
    [sessionId],
  );

  useEffect(() => {
    if (!enabled || !includeLocal) {
      return;
    }

    let disposed = false;
    const pullLocal = async () => {
      if (localInFlightRef.current) {
        return;
      }
      localInFlightRef.current = true;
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
      } finally {
        localInFlightRef.current = false;
      }
    };

    void pullLocal();
    const timer = window.setInterval(pullLocal, monitorRefreshInterval);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [enabled, includeLocal, monitorRefreshInterval]);

  useEffect(() => {
    void refreshWorkspaceSummary();
    if (!enabled || !sessionId || !includeSystemInfo) {
      return;
    }

    const timer = window.setInterval(() => {
      void refreshWorkspaceSummary();
    }, monitorRefreshInterval);

    return () => {
      window.clearInterval(timer);
    };
  }, [enabled, includeSystemInfo, monitorRefreshInterval, refreshWorkspaceSummary, sessionId]);

  useEffect(() => {
    void refreshSystemInfoDetail();
    if (!enabled || !sessionId || !systemInfoDetailOpen) {
      return;
    }

    const timer = window.setInterval(() => {
      void refreshSystemInfoDetail();
    }, monitorRefreshInterval);

    return () => {
      window.clearInterval(timer);
    };
  }, [enabled, monitorRefreshInterval, refreshSystemInfoDetail, sessionId, systemInfoDetailOpen]);

  useEffect(() => {
    void refreshProcessDetail();
    if (!enabled || !sessionId || !processManagerOpen) {
      return;
    }

    const timer = window.setInterval(() => {
      void refreshProcessDetail();
    }, monitorRefreshInterval);

    return () => {
      window.clearInterval(timer);
    };
  }, [enabled, monitorRefreshInterval, processManagerOpen, refreshProcessDetail, sessionId]);

  const visibleSummary = enabled && sessionId && includeSystemInfo ? state.summary : null;
  const visibleSystemInfoDetail = enabled && sessionId && systemInfoDetailOpen ? state.systemInfoDetail : null;
  const visibleProcessDetailPage = enabled && sessionId && processManagerOpen ? state.processDetailPage : null;
  const processPreviews = useMemo(
    () => (includeProcesses ? visibleSummary?.topProcesses ?? [] : []),
    [includeProcesses, visibleSummary?.topProcesses],
  );

  return useMemo(
    () => ({
      summary: visibleSummary,
      systemInfoDetail: visibleSystemInfoDetail,
      processPreviews,
      processDetailPage: visibleProcessDetailPage,
      connected: enabled && Boolean(sessionId) ? state.connected : false,
      error: state.error,
      remoteTrend: enabled && sessionId ? state.remoteTrend : [],
      localTrend: includeLocal ? state.localTrend : [],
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
      enabled,
      includeLocal,
      sessionId,
    ],
  );
}


