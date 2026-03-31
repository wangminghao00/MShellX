"use client";

export function isDesktopSessionGoneError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  const normalized = message.trim().toLowerCase();
  return (
    normalized.includes("session not found") ||
    normalized.includes("runtime session not found") ||
    normalized.includes("会话不存在") ||
    normalized.includes("會話不存在") ||
    normalized.includes("运行时会话不存在") ||
    normalized.includes("運行時會話不存在") ||
    normalized.includes("desktop websocket is not connected") ||
    normalized.includes("websocket is not connected")
  );
}

export function ignoreDesktopSessionGone(error: unknown) {
  if (isDesktopSessionGoneError(error)) {
    return;
  }
  throw error;
}
