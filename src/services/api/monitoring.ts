import { tauriInvoke } from "@services/client/tauri-client";

export type CpuInfo = {
  usage: number;
  cores: number[];
  frequency: number;
};

export type MemoryInfo = {
  total: number;
  used: number;
  available: number;
  swapTotal: number;
  swapUsed: number;
};

export type DiskInfo = {
  name: string;
  mountPoint: string;
  total: number;
  available: number;
  fileSystem: string;
};

export type NetworkInfo = {
  interface: string;
  received: number;
  transmitted: number;
  packetsReceived: number;
  packetsTransmitted: number;
};

export type DiskIoInfo = {
  device: string;
  readBytes: number;
  writeBytes: number;
  readIos: number;
  writeIos: number;
};

export type ProcessInfo = {
  pid: number;
  name: string;
  command: string;
  cpuUsage: number;
  memory: number;
  status: string;
  ports: number[];
};

export type ProcessPreview = {
  pid: number;
  name: string;
  command: string;
  cpuUsage: number;
  memory: number;
  status: string;
};

export type SystemInfoSnapshot = {
  hostname: string;
  osName: string;
  kernelVersion: string;
  architecture: string;
  cpu: CpuInfo;
  memory: MemoryInfo;
  disks: DiskInfo[];
  diskIo: DiskIoInfo[];
  network: NetworkInfo[];
  uptime: number;
  loadAverage: string;
};

export type DiskSummary = {
  mountPoint: string;
  total: number;
  available: number;
};

export type NetworkAggregate = {
  received: number;
  transmitted: number;
  packetsReceived: number;
  packetsTransmitted: number;
};

export type MonitorSummarySnapshot = {
  hostname: string;
  osName: string;
  kernelVersion: string;
  architecture: string;
  cpu: CpuInfo;
  memory: MemoryInfo;
  disks: DiskSummary[];
  network: NetworkAggregate;
  uptime: number;
  loadAverage: string;
  topProcesses: ProcessPreview[];
};

export type ProcessDetailStats = {
  running: number;
  sleeping: number;
  zombie: number;
  cpuHot: number;
  memoryHeavy: number;
  avgCpu: number;
  totalMemory: number;
};

export type ProcessDetailPage = {
  page: number;
  pageSize: number;
  total: number;
  query: string;
  sortKey: string;
  sortDirection: string;
  statusFilter: string;
  stats: ProcessDetailStats;
  rows: ProcessInfo[];
};

export function getLocalSystemInfo() {
  return tauriInvoke<SystemInfoSnapshot>("monitoring_get_local_system_info");
}

export function getRemoteMonitorSummary(sessionId: string) {
  return tauriInvoke<MonitorSummarySnapshot>("monitoring_get_remote_summary", {
    sessionId,
  });
}

export function getRemoteSystemInfo(sessionId: string) {
  return tauriInvoke<SystemInfoSnapshot>("monitoring_get_remote_system_info", {
    sessionId,
  });
}

export function getRemoteProcessDetail(args: {
  sessionId: string;
  query?: string;
  sortKey?: string;
  sortDirection?: string;
  statusFilter?: string;
  page?: number;
  pageSize?: number;
}) {
  return tauriInvoke<ProcessDetailPage>("monitoring_get_remote_process_detail", args);
}

export function killProcess(sessionId: string, pid: number) {
  return tauriInvoke<boolean>("monitoring_kill_process", { sessionId, pid });
}

