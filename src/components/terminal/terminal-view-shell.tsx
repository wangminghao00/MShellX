"use client";

import { AlertTriangle, LoaderCircle } from "lucide-react";
import { cn } from "@utils/cn";
import type { ConnectionStatus } from "./terminal-view-types";

type TerminalViewShellProps = {
  connectionStatus: ConnectionStatus;
  lowPerfMode: boolean;
  wrapperClassName: string;
  shellClassName: string;
  bodyClassName: string;
  hostClassName: string;
  statusStyle: {
    badge: string;
    icon: string;
  };
  containerRef: React.RefObject<HTMLDivElement | null>;
};

function getConnectionStatusText(connectionStatus: ConnectionStatus) {
  return connectionStatus === "connecting"
    ? "Opening shell session..."
    : connectionStatus === "reconnecting"
      ? "Reconnecting shell session..."
      : connectionStatus === "degraded"
        ? "Connection health degraded..."
        : "Shell session encountered an error.";
}

export function TerminalViewShell({
  connectionStatus,
  lowPerfMode,
  wrapperClassName,
  shellClassName,
  bodyClassName,
  hostClassName,
  statusStyle,
  containerRef,
}: TerminalViewShellProps) {
  const showStatus =
    connectionStatus === "connecting" ||
    connectionStatus === "reconnecting" ||
    connectionStatus === "degraded" ||
    connectionStatus === "error";

  return (
    <div className={wrapperClassName}>
      <div className={shellClassName}>
        {showStatus ? (
          <div className="pointer-events-none absolute inset-x-0 top-4 z-10 flex justify-center px-4">
            <div
              className={cn(
                "flex items-center gap-2 rounded-none border px-3 py-2 text-xs text-[color:var(--theme-text-primary)] shadow-[var(--ws-card-soft-shadow)]",
                lowPerfMode ? "" : "backdrop-blur-xl",
                statusStyle.badge,
              )}
              style={{
                background:
                  "color-mix(in srgb, var(--ws-panel-bg-strong) 94%, transparent)",
              }}
            >
              {connectionStatus === "error" ? (
                <AlertTriangle className={cn("h-4 w-4", statusStyle.icon)} />
              ) : (
                <LoaderCircle className={cn("h-4 w-4 animate-spin", statusStyle.icon)} />
              )}
              <span>{getConnectionStatusText(connectionStatus)}</span>
            </div>
          </div>
        ) : null}

        <div className={bodyClassName}>
          {lowPerfMode ? null : (
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "radial-gradient(circle at top, color-mix(in srgb, var(--theme-text-primary) 6%, transparent), transparent 24%), linear-gradient(180deg, color-mix(in srgb, var(--theme-text-primary) 2%, transparent), transparent 26%)",
              }}
            />
          )}
          {lowPerfMode ? null : (
            <div
              className="pointer-events-none absolute inset-0 opacity-[0.028] mix-blend-soft-light"
              style={{
                backgroundImage:
                  "radial-gradient(color-mix(in srgb, var(--theme-text-primary) 78%, transparent) 0.55px, transparent 0.55px)",
                backgroundSize: "8px 8px",
              }}
            />
          )}
          {lowPerfMode ? null : (
            <>
              <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-[color:color-mix(in_srgb,var(--theme-text-primary)_12%,transparent)]" />
              <div
                className="pointer-events-none absolute inset-x-0 bottom-0 h-16"
                style={{
                  background:
                    "linear-gradient(180deg, transparent, color-mix(in srgb, var(--theme-shadow-color) 10%, transparent))",
                }}
              />
            </>
          )}
          <div ref={containerRef} className={hostClassName} tabIndex={0} />
        </div>
      </div>
    </div>
  );
}
