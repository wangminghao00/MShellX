"use client";

import { Minus, Monitor, Square, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Window } from "@tauri-apps/api/window";
import { useI18n } from "@hooks/app/use-i18n";
import { useHostEnvironmentStore } from "@stores/system/use-host-environment-store";
import type {
  DesktopProtocol,
  DesktopSessionDescriptor,
  DesktopSessionSnapshot,
} from "@services/api/desktop-sessions";
import { useRollingFrameRate } from "./use-rolling-frame-rate";

type DesktopSessionHeaderProps = {
  protocol: DesktopProtocol | null;
  descriptor: DesktopSessionDescriptor | null;
  snapshot: DesktopSessionSnapshot | null;
  title: string;
  errorMessage?: string | null;
};

function isInteractiveTarget(target: HTMLElement | null) {
  return Boolean(
    target?.closest("button,[role='button'],a,input,textarea,select,[data-no-window-drag]"),
  );
}

function getStateTone(state: string) {
  if (state === "ready" || state === "connected") {
    return "border-emerald-500/25 bg-emerald-500/12 text-emerald-200";
  }
  if (state === "degraded" || state === "reconnecting") {
    return "border-amber-500/25 bg-amber-500/12 text-amber-100";
  }
  if (state === "error" || state === "disconnected") {
    return "border-rose-500/25 bg-rose-500/12 text-rose-100";
  }
  return "border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-tertiary)_82%,transparent)] text-[color:var(--theme-text-secondary)]";
}

export function DesktopSessionHeader({
  protocol,
  descriptor,
  snapshot,
  title,
  errorMessage,
}: DesktopSessionHeaderProps) {
  const { t } = useI18n();
  const hostEnvironment = useHostEnvironmentStore((state) => state.environment);
  const customTitleBar = hostEnvironment.hostCapabilities.customTitleBar;
  const [appWindow, setAppWindow] = useState<Window | null>(null);
  const [isMaximized, setIsMaximized] = useState(false);
  const { rollingFps, idle } = useRollingFrameRate(snapshot);

  useEffect(() => {
    if (!customTitleBar) {
      return;
    }

    let unlisten: (() => void) | null = null;
    let mounted = true;

    const initWindow = async () => {
      try {
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        const currentWindow = getCurrentWindow();
        if (!mounted) {
          return;
        }
        setAppWindow(currentWindow);

        unlisten = await currentWindow.onResized(async () => {
          const maximized = await currentWindow.isMaximized();
          if (mounted) {
            setIsMaximized(maximized);
          }
        });

        const maximized = await currentWindow.isMaximized();
        if (mounted) {
          setIsMaximized(maximized);
        }
      } catch {
        // Ignore browser/non-Tauri environments.
      }
    };

    void initWindow();

    return () => {
      mounted = false;
      unlisten?.();
    };
  }, [customTitleBar]);

  const stateLabel = useMemo(() => {
    if (snapshot?.state) {
      return snapshot.state;
    }
    if (errorMessage) {
      return "error";
    }
    if (descriptor) {
      return "connecting";
    }
    return "idle";
  }, [descriptor, errorMessage, snapshot?.state]);

  const endpoint = useMemo(() => {
    const host = snapshot?.metadata.host ?? descriptor?.host ?? "";
    const port = snapshot?.metadata.port ?? descriptor?.port ?? null;
    if (host && typeof port === "number") {
      return `${host}:${port}`;
    }
    return title;
  }, [descriptor?.host, descriptor?.port, snapshot?.metadata.host, snapshot?.metadata.port, title]);

  const routeLabel = useMemo(() => {
    const nextLabel =
      snapshot?.metadata.routeLabel?.trim() ||
      descriptor?.displayName?.trim() ||
      title.trim();
    if (!nextLabel || nextLabel === endpoint) {
      return "";
    }
    return nextLabel;
  }, [descriptor?.displayName, endpoint, snapshot?.metadata.routeLabel, title]);

  const headline = routeLabel ? `${endpoint} (${routeLabel})` : endpoint;
  const protocolLabel = protocol?.toUpperCase() ?? "DESKTOP";
  const singleLineHeader = protocol === "vnc" || protocol === "rdp";
  const headerHeightClass = singleLineHeader ? "h-8" : "py-2";
  const headerPaddingClass = singleLineHeader ? "px-2 sm:px-3" : "px-3 sm:px-4";
  const leadingGapClass = singleLineHeader ? "gap-2" : "gap-3";
  const leadingIconClass = singleLineHeader ? "h-7 w-7 rounded-xl" : "h-9 w-9 rounded-2xl";
  const leadingGlyphClass = singleLineHeader ? "h-3.5 w-3.5" : "h-4.5 w-4.5";
  const controlWrapClass = singleLineHeader ? "ml-2 gap-1" : "ml-3 gap-2";
  const controlButtonClass = singleLineHeader ? "rounded p-1" : "rounded p-1.5";
  const controlIconClass = singleLineHeader ? "h-3.5 w-3.5" : "h-4 w-4";
  const maximizeIconClass = singleLineHeader ? "h-3 w-3" : "h-3.5 w-3.5";
  const compactMetaWrapClass = singleLineHeader
    ? "flex min-w-0 items-center gap-1.5 overflow-hidden whitespace-nowrap"
    : "flex min-w-0 items-center gap-2 overflow-hidden whitespace-nowrap";
  const compactBadgeWrapClass = singleLineHeader
    ? "flex shrink-0 items-center gap-1 text-[10px] uppercase tracking-[0.14em] text-[color:var(--theme-text-secondary)]"
    : "flex shrink-0 items-center gap-2 text-[11px] uppercase tracking-[0.18em] text-[color:var(--theme-text-secondary)]";
  const compactBadgeClass = singleLineHeader ? "px-1.5 py-0 leading-none" : "px-2 py-0.5";
  const compactTextClass = singleLineHeader ? "min-w-0 truncate text-xs" : "min-w-0 truncate text-sm";
  const compactSummaryClass = singleLineHeader
    ? "ml-1.5 text-[10px] text-[color:var(--theme-text-secondary)]"
    : "ml-2 text-xs text-[color:var(--theme-text-secondary)]";
  const statsItems = useMemo(() => {
    if (!snapshot) {
      return [];
    }
    const actualRendererBackend =
      snapshot.transport.viewerRendererBackend ??
      snapshot.renderer.renderer ??
      "--";
    return [
      snapshot.state,
      `${actualRendererBackend} / ${snapshot.renderer.transport ?? "--"}`,
      snapshot.transport.effectiveEncoding ?? "--",
      idle ? `${rollingFps.toFixed(1)} FPS (${t("desktopSessionSidebar.idle")})` : `${rollingFps.toFixed(1)} FPS`,
      `${(snapshot.transport.decodeMsAvg ?? 0).toFixed(1)} ms`,
      `${(snapshot.transport.uploadMsAvg ?? 0).toFixed(1)} ms`,
    ];
  }, [idle, rollingFps, snapshot, t]);
  const statsSummary = statsItems.join(" / ");

  const startDragging = async (event: React.MouseEvent<HTMLElement>) => {
    if (!customTitleBar || event.button !== 0) {
      return;
    }
    if (isInteractiveTarget(event.target as HTMLElement | null)) {
      return;
    }
    try {
      if (appWindow) {
        await appWindow.startDragging();
        return;
      }
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().startDragging();
    } catch {
      // Ignore drag failures outside Tauri.
    }
  };

  const toggleMaximize = async () => {
    if (!customTitleBar) {
      return;
    }
    try {
      if (appWindow) {
        await appWindow.toggleMaximize();
        return;
      }
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().toggleMaximize();
    } catch {
      // Ignore maximize failures outside Tauri.
    }
  };

  const handleMinimize = async (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    try {
      if (appWindow) {
        await appWindow.minimize();
        return;
      }
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().minimize();
    } catch {
      // Ignore minimize failures outside Tauri.
    }
  };

  const handleMaximize = async (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    await toggleMaximize();
  };

  const handleClose = async (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    try {
      if (appWindow) {
        await appWindow.close();
        return;
      }
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().close();
    } catch {
      // Ignore close failures outside Tauri.
    }
  };

  return (
    <header
      data-tauri-drag-region={customTitleBar ? "" : undefined}
      onMouseDownCapture={(event) => {
        void startDragging(event);
      }}
      onDoubleClick={(event) => {
        if (isInteractiveTarget(event.target as HTMLElement | null)) {
          return;
        }
        void toggleMaximize();
      }}
      className={`app-toolbar-strip app-surface-dense relative z-20 flex shrink-0 select-none items-center justify-between overflow-hidden border-x-0 border-t-0 ${headerHeightClass} ${headerPaddingClass}`}
    >
      <div className="absolute inset-0 bg-[linear-gradient(180deg,color-mix(in_srgb,var(--theme-accent-primary)_9%,transparent),transparent_34%,color-mix(in_srgb,var(--theme-accent-secondary)_8%,transparent))]" />
      <div className={`relative z-10 flex min-w-0 items-center ${leadingGapClass}`}>
        <div className={`flex shrink-0 items-center justify-center border border-[color:color-mix(in_srgb,var(--theme-accent-primary)_20%,var(--theme-border-primary)_80%)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_14%,var(--theme-bg-secondary)_86%)] text-[color:var(--theme-text-primary)] ${leadingIconClass}`}>
          <Monitor className={leadingGlyphClass} />
        </div>
        <div className="min-w-0">
          {singleLineHeader ? (
            <div className={compactMetaWrapClass}>
              <div className={compactBadgeWrapClass}>
                <span className={`rounded-full border border-[color:color-mix(in_srgb,var(--theme-accent-primary)_20%,var(--theme-border-primary)_80%)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_12%,transparent)] text-[color:var(--theme-text-primary)] ${compactBadgeClass}`}>
                  {protocolLabel}
                </span>
                <span className={`rounded-full border ${compactBadgeClass} ${getStateTone(stateLabel)}`}>
                  {stateLabel}
                </span>
              </div>
              <div className={`${compactTextClass} text-[color:var(--theme-text-primary)]`}>
                <span className="font-medium">{headline}</span>
                {statsSummary ? (
                  <span className={compactSummaryClass}>
                    {statsSummary}
                  </span>
                ) : null}
              </div>
            </div>
          ) : (
            <>
              <div className="flex min-w-0 items-center gap-2 text-[11px] uppercase tracking-[0.18em] text-[color:var(--theme-text-secondary)]">
                <span className="rounded-full border border-[color:color-mix(in_srgb,var(--theme-accent-primary)_20%,var(--theme-border-primary)_80%)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_12%,transparent)] px-2 py-0.5 text-[color:var(--theme-text-primary)]">
                  {protocolLabel}
                </span>
                <span className={`rounded-full border px-2 py-0.5 ${getStateTone(stateLabel)}`}>
                  {stateLabel}
                </span>
              </div>
              <div className="mt-1 truncate text-sm font-medium text-[color:var(--theme-text-primary)]">
                {headline}
              </div>
              {statsItems.length > 0 ? (
                <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[color:var(--theme-text-secondary)]">
                  {statsItems.map((item, index) => (
                    <span key={`${index}-${item}`} className="truncate">
                      {item}
                    </span>
                  ))}
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>

      {customTitleBar ? (
        <div className={`relative z-10 flex shrink-0 items-center ${controlWrapClass}`}>
          <button
            data-no-window-drag
            type="button"
            onClick={handleMinimize}
            className={`group transition-colors hover:bg-[color:var(--theme-bg-tertiary)] ${controlButtonClass}`}
            title={t("titleBar.minimize")}
          >
            <Minus className={`${controlIconClass} text-[color:var(--theme-text-secondary)] transition-colors group-hover:text-[color:var(--theme-text-primary)]`} />
          </button>
          <button
            data-no-window-drag
            type="button"
            onClick={handleMaximize}
            className={`group transition-colors hover:bg-[color:var(--theme-bg-tertiary)] ${controlButtonClass}`}
            title={isMaximized ? t("titleBar.restore") : t("titleBar.maximize")}
          >
            <Square className={`${maximizeIconClass} text-[color:var(--theme-text-secondary)] transition-colors group-hover:text-[color:var(--theme-text-primary)]`} />
          </button>
          <button
            data-no-window-drag
            type="button"
            onClick={handleClose}
            className={`group transition-colors hover:bg-[color:var(--theme-error)] ${controlButtonClass}`}
            title={t("titleBar.close")}
          >
            <X className={`${controlIconClass} text-[color:var(--theme-text-secondary)] transition-colors group-hover:text-[color:var(--theme-bg-primary)]`} />
          </button>
        </div>
      ) : null}
    </header>
  );
}
