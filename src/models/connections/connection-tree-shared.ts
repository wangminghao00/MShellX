import type {
  ConnectionConfigNode,
  ConnectionFolderNode,
  ConnectionNode,
  ConnectionProtocol,
} from "@models/connections/connection-types";

export const CONNECTIONS_STORAGE_KEY = "mshellx-connections-v2";

export function isFolderNode(
  node: ConnectionNode | null | undefined,
): node is ConnectionFolderNode {
  return Boolean(node && node.kind === "folder");
}

export function isConfigNode(
  node: ConnectionNode | null | undefined,
): node is ConnectionConfigNode {
  return Boolean(
    node &&
      node.kind === "config" &&
      protocolFromUnknown((node as Partial<ConnectionConfigNode>).protocol) !== null &&
      typeof (node as Partial<ConnectionConfigNode>).host === "string" &&
      typeof (node as Partial<ConnectionConfigNode>).username === "string",
  );
}

export function defaultPortByProtocol(protocol: ConnectionProtocol): number {
  if (protocol === "mosh") return 60001;
  if (protocol === "telnet") return 23;
  if (protocol === "rlogin") return 513;
  if (protocol === "serial") return 9600;
  if (protocol === "rdp") return 3389;
  if (protocol === "vnc") return 5900;
  if (protocol === "webrtc") return 8080;
  return 22;
}

export function generateNodeId(prefix: string): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  const randomId = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now()}-${randomId}`;
}

export function normalizeName(value: string): string {
  return value.trim();
}

export function normalizeHost(value: string): string {
  return value.trim();
}

export function normalizeRemark(value: string): string {
  return value.trim();
}

export function normalizeText(value: string): string {
  return value.trim();
}

export function normalizePort(value: unknown, protocol: ConnectionProtocol): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return defaultPortByProtocol(protocol);
  if (parsed < 1 || parsed > 65535) return defaultPortByProtocol(protocol);
  return Math.round(parsed);
}

export function normalizeProxyPort(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 1080;
  if (parsed < 1 || parsed > 65535) return 1080;
  return Math.round(parsed);
}

export function normalizeTunnelPort(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 22;
  if (parsed < 1 || parsed > 65535) return 22;
  return Math.round(parsed);
}

export function normalizeMoshSshPort(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 22;
  if (parsed < 1 || parsed > 65535) return 22;
  return Math.round(parsed);
}

export function normalizeProxyType(value: unknown): "none" | "http" | "socks5" {
  if (value === "http" || value === "socks5") return value;
  return "none";
}

export function normalizeBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === "boolean") return value;
  return fallback;
}

export function protocolFromUnknown(value: unknown): ConnectionProtocol | null {
  if (
    value === "ssh" ||
    value === "mosh" ||
    value === "telnet" ||
    value === "rlogin" ||
    value === "serial" ||
    value === "rdp" ||
    value === "vnc" ||
    value === "webrtc"
  ) {
    return value;
  }
  return null;
}
