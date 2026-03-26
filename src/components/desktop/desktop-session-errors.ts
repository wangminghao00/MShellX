"use client";

export function isDesktopSessionGoneError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  const normalized = message.trim().toLowerCase();
  return (
    normalized.includes("session not found") ||
    normalized.includes("runtime session not found") ||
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
