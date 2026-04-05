import type { WorkspaceConnectionTreeNode } from "@models/connections/connection-types";
import type { ConnectionProtocol } from "@models/connections/connection-types";
import type { ConnectionNode } from "@models/connections/connection-types";
import type { Locale } from "@i18n/messages";
import { formatLocaleRelativeTime } from "@i18n/format";
import {
  buildChildrenMap,
  isConfigNode,
} from "@models/connections/connection-tree";

export type ConnectionTreeNode = {
  id: string;
  name: string;
  type: "root" | "folder" | "server";
  children?: ConnectionTreeNode[];
  ip?: string;
  port?: number;
  user?: string;
  protocol?: ConnectionProtocol;
};

export type RecentConnection = {
  id: string;
  name: string;
  protocol: ConnectionProtocol;
  ip: string;
  lastConnect: string;
};

type RecentConnectionSource = {
  id: string;
  name: string;
  protocol: ConnectionProtocol;
  host: string;
  updatedAt: number;
};

export type ResizeTarget = "outer" | "inner";

export type ResizeState = {
  target: ResizeTarget;
  startX: number;
  startWidth: number;
};

export const OUTER_LEFT_DEFAULT = 149;
export const OUTER_LEFT_MIN = 120;
export const OUTER_LEFT_MAX = 420;
export const OUTER_RIGHT_MIN = 520;
export const OUTER_LEFT_RATIO = 0.14;
export const OUTER_LEFT_RATIO_NARROW = 0.165;
export const OUTER_FORCE_AUTO_BREAKPOINT = 1120;

export const INNER_LEFT_DEFAULT = 180;
export const INNER_LEFT_MIN = 160;
export const INNER_LEFT_MAX = 320;
export const INNER_RIGHT_MIN = 420;
export const INNER_LEFT_RATIO = 0.17;
export const INNER_LEFT_RATIO_NARROW = 0.2;
export const INNER_FORCE_AUTO_BREAKPOINT = 1120;
export const INNER_LEFT_WIDTH_OFFSET = 5;

export function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

export function getBounds(
  totalWidth: number,
  minLeft: number,
  maxLeft: number,
  minRight: number,
) {
  const safeMin = Math.min(minLeft, Math.max(140, totalWidth - minRight));
  const safeMax = Math.max(safeMin, Math.min(maxLeft, totalWidth - minRight));
  return { min: safeMin, max: safeMax };
}

export function getAdaptiveWidth(
  totalWidth: number,
  bounds: { min: number; max: number },
  normalRatio: number,
  narrowRatio: number,
  breakpoint: number,
) {
  const ratio = totalWidth < breakpoint ? narrowRatio : normalRatio;
  return clamp(Math.round(totalWidth * ratio), bounds.min, bounds.max);
}

export function estimateInitialTerminalSize(
  containerWidth: number,
  viewportHeight: number,
  fontSize: number,
) {
  const safeWidth = Math.max(640, containerWidth);
  const safeHeight = Math.max(360, Math.floor(viewportHeight * 0.48));
  const cols = clamp(
    Math.floor((safeWidth - 32) / Math.max(7.2, fontSize * 0.62)),
    80,
    240,
  );
  const rows = clamp(
    Math.floor((safeHeight - 48) / Math.max(14, fontSize * 1.45)),
    24,
    72,
  );
  return { cols, rows };
}

export function formatRate(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0 B/s";
  const units = ["B/s", "KB/s", "MB/s", "GB/s", "TB/s"];
  let amount = value * 1024 * 1024;
  let index = 0;
  while (amount >= 1024 && index < units.length - 1) {
    amount /= 1024;
    index += 1;
  }
  const precision = amount >= 100 ? 0 : amount >= 10 ? 1 : 2;
  return `${amount
    .toFixed(precision)
    .replace(/\.0+$/, "")
    .replace(/(\.\d*[1-9])0+$/, "$1")} ${units[index]}`;
}

export function formatBytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let amount = value;
  let index = 0;
  while (amount >= 1024 && index < units.length - 1) {
    amount /= 1024;
    index += 1;
  }
  return `${amount >= 10 || index === 0 ? amount.toFixed(0) : amount.toFixed(1)} ${units[index]}`;
}

export function formatUptime(seconds: number) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${days}d ${hours}h ${minutes}m`;
}

export function normalizeWorkspaceRemotePath(path: string) {
  const normalized = path.replace(/\\/g, "/").trim();
  if (!normalized || normalized === "/") return "/";
  const segments = normalized.split("/").filter(Boolean);
  const result: string[] = [];
  for (const segment of segments) {
    if (segment === ".") continue;
    if (segment === "..") {
      result.pop();
      continue;
    }
    result.push(segment);
  }
  const joined = result.join("/");
  return joined ? `/${joined}` : "/";
}

export function mapWorkspaceTreeNode(
  node: WorkspaceConnectionTreeNode,
): ConnectionTreeNode {
  return {
    id: node.id,
    name: node.name,
    type: node.kind === "folder" ? "folder" : "server",
    ip: node.host,
    port: node.port,
    user: node.username,
    protocol: node.protocol,
    children: node.children.map(mapWorkspaceTreeNode),
  };
}

function mapConnectionNodeToWorkspaceTree(
  node: ConnectionNode,
  childrenMap: Map<string | null, ConnectionNode[]>,
): ConnectionTreeNode {
  if (isConfigNode(node)) {
    return {
      id: node.id,
      name: node.name,
      type: "server",
      ip: node.host,
      port: node.port,
      user: node.username,
      protocol: node.protocol,
    };
  }

  return {
    id: node.id,
    name: node.name,
    type: "folder",
    children: (childrenMap.get(node.id) ?? []).map((child) =>
      mapConnectionNodeToWorkspaceTree(child, childrenMap),
    ),
  };
}

export function buildWorkspaceConnectionTree(
  nodes: ConnectionNode[],
): ConnectionTreeNode[] {
  const childrenMap = buildChildrenMap(nodes);
  return (childrenMap.get(null) ?? []).map((node) =>
    mapConnectionNodeToWorkspaceTree(node, childrenMap),
  );
}

export function formatRelativeTime(timestamp: number, locale: Locale) {
  return formatLocaleRelativeTime(timestamp, locale);
}

export function buildRecentConnections(
  recent: RecentConnectionSource[],
  locale: Locale,
): RecentConnection[] {
  const seen = new Set<string>();
  const next: RecentConnection[] = [];

  for (const item of recent) {
    if (seen.has(item.id)) {
      continue;
    }
    seen.add(item.id);
    next.push({
      id: item.id,
      name: item.name,
      protocol: item.protocol,
      ip: item.host,
      lastConnect: formatRelativeTime(item.updatedAt, locale),
    });
  }

  return next;
}
