"use client";

import type { ConnectionStatus } from "./terminal-view-types";
import { normalizeRemotePath } from "@utils/workspace-path";
import { DEFAULT_CONFIG } from "@models/config";

export const initializedShellSessions = new Set<string>();
export const CONNECTION_STATUS_TIMEOUT_MS = 15000;
const TERMINAL_REPORT_PATTERNS = [
  /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g,
  /\x1bP[\s\S]*?\x1b\\/g,
  /\x1b\[[0-9]+;[0-9]+R/g,
  /\x1b\[[0-9;?]*n/g,
  /\x1b\[[?>][0-9;]*c/g,
  /\x1b\[[0-9;?]*\$y/g,
  /\x1b\[[0-9;?]*\$r/g,
];
const TERMINAL_ANSI_PATTERNS = [
  /\x1b\[[0-9;?]*[ -/]*[@-~]/g,
  /\x1b[@-Z\\-_]/g,
];

export function extractPromptTail(history: string) {
  const lines = history.split(/\r?\n/);
  const lastLine = lines[lines.length - 1];
  if (lastLine && /[#$]\s*$/.test(lastLine.trim())) {
    return lastLine;
  }
  return "";
}

export function shouldBootstrapTerminal(status?: ConnectionStatus) {
  return status === "connected";
}

export function mapInitialStatus(
  status?: ConnectionStatus,
): ConnectionStatus {
  if (
    status === "connected" ||
    status === "connecting" ||
    status === "reconnecting" ||
    status === "degraded" ||
    status === "error"
  ) {
    return status;
  }
  return "disconnected";
}

function stripWrappingQuotes(value: string) {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith("\"") && trimmed.endsWith("\"")) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function normalizeOutputNewlines(data: string) {
  if (!data) {
    return data;
  }

  return data.replace(/\r\n/g, "\r\n").replace(/(?<!\r)\n/g, "\r\n");
}

export function stripTerminalReportSequences(data: string) {
  if (!data.includes("\u001b")) {
    return data;
  }

  let next = data;
  for (const pattern of TERMINAL_REPORT_PATTERNS) {
    next = next.replace(pattern, "");
  }
  return next;
}

export function stripTerminalAnsiSequences(data: string) {
  if (!data.includes("\u001b")) {
    return data;
  }

  let next = stripTerminalReportSequences(data);
  for (const pattern of TERMINAL_ANSI_PATTERNS) {
    next = next.replace(pattern, "");
  }
  return next;
}

export function resolveWorkingDirectoryFromCommand(
  commandLine: string,
  currentDir: string,
  homeDir: string,
) {
  const firstSegment = commandLine.split(/&&|\|\||;|\|/)[0]?.trim() ?? "";
  if (!firstSegment) return null;
  const matched = firstSegment.match(/^cd(?:\s+(.+))?$/);
  if (!matched) return null;

  const rawTarget = stripWrappingQuotes(matched[1] ?? "");
  if (!rawTarget || rawTarget === "~") {
    return normalizeRemotePath(homeDir || "/");
  }
  if (rawTarget === "-") {
    return null;
  }
  if (rawTarget.startsWith("~/")) {
    return normalizeRemotePath(`${homeDir || "/"}\/${rawTarget.slice(2)}`);
  }
  if (rawTarget.startsWith("/")) {
    return normalizeRemotePath(rawTarget);
  }
  return normalizeRemotePath(`${currentDir || "/"}\/${rawTarget}`);
}

export function resolveWorkingDirectoryFromPromptLine(
  line: string,
  homeDir: string,
) {
  const trimmed = stripTerminalAnsiSequences(line).trim();
  if (!trimmed) return null;

  const matched = trimmed.match(/^[^@\s]+@[^:\s]+:(.+?)[#$]\s*$/);
  if (!matched) return null;

  const rawPath = matched[1]?.trim();
  if (!rawPath) return null;
  if (rawPath === "~") {
    return normalizeRemotePath(homeDir || "/");
  }
  if (rawPath.startsWith("~/")) {
    return normalizeRemotePath(`${homeDir || "/"}\/${rawPath.slice(2)}`);
  }
  if (rawPath.startsWith("/")) {
    return normalizeRemotePath(rawPath);
  }
  return null;
}

export function resolveWorkingDirectoryFromPromptBuffer(
  buffer: string,
  homeDir: string,
) {
  const lines = buffer.split(/\r?\n/).slice(-8).reverse();
  for (const line of lines) {
    const resolved = resolveWorkingDirectoryFromPromptLine(line, homeDir);
    if (resolved) {
      return resolved;
    }
  }
  return null;
}

export function resolveTerminalWheelLineDelta(
  event: Pick<WheelEvent, "deltaX" | "deltaY" | "deltaMode">,
  mouseWheelSpeed: number,
) {
  const dominantDelta =
    Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
  if (!dominantDelta) {
    return 0;
  }

  const normalizedSpeed = Number.isFinite(mouseWheelSpeed)
    ? Math.max(1, Math.min(10, Math.round(mouseWheelSpeed)))
    : DEFAULT_CONFIG.terminalMouseWheelSpeed;
  const speedScale = normalizedSpeed / DEFAULT_CONFIG.terminalMouseWheelSpeed;
  const baseStep = Math.max(
    1,
    Math.round(Math.abs(dominantDelta) / (event.deltaMode === 1 ? 1 : 40)),
  );
  const scaledStep = Math.max(1, Math.round(baseStep * speedScale));
  const direction = dominantDelta > 0 ? 1 : -1;

  return direction * scaledStep;
}
