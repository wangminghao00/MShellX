"use client";

import { Minus, Square, X } from "lucide-react";
import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@hooks/app/use-i18n";
import { cancelApplicationExit, exitApplication } from "@services/api/system";
import { ensureApiSuccess } from "@services/client/tauri-client";
import { useHostEnvironmentStore } from "@stores/system/use-host-environment-store";
import type { Window } from "@tauri-apps/api/window";
import { Button } from "@components/ui/button";

export function TitleBar() {
  const hostEnvironment = useHostEnvironmentStore((state) => state.environment);
  const [appWindow, setAppWindow] = useState<Window | null>(null);
  const [isMaximized, setIsMaximized] = useState(false);
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);
  const closeConfirmRef = useRef<HTMLDivElement | null>(null);
  const exitInFlightRef = useRef(false);
  const { t } = useI18n();
  const trayEnabled = hostEnvironment.hostCapabilities.tray;
  const customTitleBar = hostEnvironment.hostCapabilities.customTitleBar;

  useEffect(() => {
    let unlistenResize: (() => void) | null = null;
    let unlistenCloseRequested: (() => void) | null = null;
    let mounted = true;

    const initTauri = async () => {
      try {
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        const window = getCurrentWindow();
        if (!mounted) {
          return;
        }
        setAppWindow(window);

        unlistenResize = await window.onResized(async () => {
          const maximized = await window.isMaximized();
          if (mounted) {
            setIsMaximized(maximized);
          }
        });
        unlistenCloseRequested = await window.onCloseRequested((event) => {
          if (exitInFlightRef.current) {
            return;
          }
          event.preventDefault();
          if (mounted) {
            setCloseConfirmOpen(true);
          }
        });

        const maximized = await window.isMaximized();
        if (mounted) {
          setIsMaximized(maximized);
        }
      } catch {}
    };

    void initTauri();

    return () => {
      mounted = false;
      unlistenResize?.();
      unlistenCloseRequested?.();
    };
  }, []);

  const handleMinimize = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      await appWindow?.minimize();
    } catch (error) {
      console.error("Failed to minimize window:", error);
    }
  };

  const handleMaximize = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      await appWindow?.toggleMaximize();
    } catch (error) {
      console.error("Failed to maximize window:", error);
    }
  };

  const handleClose = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setCloseConfirmOpen(true);
  };

  const handleHideToTray = async () => {
    setCloseConfirmOpen(false);
    try {
      if (appWindow) {
        await appWindow.hide();
        return;
      }
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().hide();
    } catch (error) {
      console.error("Failed to hide window to tray:", error);
    }
  };

  const handleConfirmClose = async () => {
    setCloseConfirmOpen(false);
    if (exitInFlightRef.current) {
      return;
    }
    exitInFlightRef.current = true;
    try {
      if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) {
        window.close();
        if (!window.closed) {
          exitInFlightRef.current = false;
        }
        return;
      }
      await exitApplication().then(ensureApiSuccess);
    } catch (error) {
      exitInFlightRef.current = false;
      void cancelApplicationExit().catch(() => undefined);
      console.error("Failed to exit application:", error);
    }
  };

  const handleDragStart = async (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    if (event.button !== 0) {
      return;
    }
    if (target?.closest("button,[role='button'],a,input,textarea,select,[data-no-window-drag]")) {
      return;
    }
    try {
      if (appWindow) {
        await appWindow.startDragging();
        return;
      }
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().startDragging();
    } catch (error) {
      console.error("Failed to start window dragging:", error);
    }
  };

  useEffect(() => {
    if (!closeConfirmOpen) {
      return;
    }

    const handlePointerDown = (event: MouseEvent) => {
      if (closeConfirmRef.current?.contains(event.target as Node)) {
        return;
      }
      setCloseConfirmOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setCloseConfirmOpen(false);
      }
    };

    window.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [closeConfirmOpen]);

  const closeConfirmOverlay =
    closeConfirmOpen && typeof document !== "undefined"
      ? createPortal(
          <div
            data-no-window-drag
            className="fixed inset-0 z-[180] flex items-center justify-center bg-[var(--theme-overlay-bg)] backdrop-blur-md"
          >
            <div
              ref={closeConfirmRef}
              data-no-window-drag
              className="app-surface-overlay w-[min(92vw,24rem)] rounded-3xl p-5 shadow-[var(--app-panel-shadow)]"
              onMouseDown={(event) => {
                event.stopPropagation();
              }}
            >
              <div className="mb-1 text-center text-base font-semibold text-[color:var(--theme-text-primary)]">
                {t("titleBar.closeConfirmTitle")}
              </div>
              <div className="mb-4 text-center text-sm leading-6 text-[color:var(--theme-text-secondary)]">
                {trayEnabled ? t("titleBar.closeConfirmHint") : t("titleBar.closeConfirmHintNoTray")}
              </div>
              <div className="flex items-center justify-center gap-2">
                {trayEnabled ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="h-9 rounded-full px-4"
                    onClick={handleHideToTray}
                  >
                    {t("titleBar.minimizeToTray")}
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  className="h-9 rounded-full px-4"
                  onClick={handleConfirmClose}
                >
                  {t("titleBar.confirmExit")}
                </Button>
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  if (!customTitleBar) {
    return closeConfirmOverlay;
  }

  return (
    <>
      <div
        data-tauri-drag-region
        onMouseDownCapture={(event) => {
          void handleDragStart(event);
        }}
        className="app-toolbar-strip app-surface-dense relative z-20 flex h-10 select-none items-center justify-between overflow-visible rounded-none border-x-0 border-t-0 px-4"
      >
        <div
          className="pointer-events-none absolute inset-0 opacity-28"
          style={{
            backgroundImage: "var(--app-shell-bg-image)",
            backgroundSize: "cover",
            backgroundPosition: "center top",
          }}
        />
        <div
          className="pointer-events-none absolute inset-0 opacity-35"
          style={{
            backgroundImage: "var(--app-shell-bg-overlay)",
            backgroundSize: "cover",
            backgroundPosition: "center top",
          }}
        />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,color-mix(in_srgb,var(--theme-text-primary)_3%,transparent),transparent_32%,color-mix(in_srgb,var(--theme-text-primary)_2%,transparent))]" />
        <div className="pointer-events-none absolute left-5 top-[50%] z-10 flex -translate-y-1/2 items-center justify-start">
          <span className="text-sm font-bold tracking-wide text-[color:var(--theme-text-primary)]">MShellX</span>
        </div>
        <div className="pointer-events-auto relative z-10 ml-auto flex items-center gap-2">
          <div id="title-bar-global-shortcut-slot" data-no-window-drag className="flex items-center" />
          <button
            data-no-window-drag
            type="button"
            onClick={handleMinimize}
            className="group rounded p-1.5 transition-colors hover:bg-[color:var(--app-control-hover)]"
            title={t("titleBar.minimize")}
          >
            <Minus className="h-4 w-4 text-[color:var(--theme-text-secondary)] transition-colors group-hover:text-[color:var(--theme-text-primary)]" />
          </button>
          <button
            data-no-window-drag
            type="button"
            onClick={handleMaximize}
            className="group rounded p-1.5 transition-colors hover:bg-[color:var(--app-control-hover)]"
            title={isMaximized ? t("titleBar.restore") : t("titleBar.maximize")}
          >
            <Square className="h-3.5 w-3.5 text-[color:var(--theme-text-secondary)] transition-colors group-hover:text-[color:var(--theme-text-primary)]" />
          </button>
          <button
            data-no-window-drag
            type="button"
            onClick={handleClose}
            className="group rounded p-1.5 transition-colors hover:bg-[color:var(--theme-error)]"
            title={t("titleBar.close")}
          >
            <X className="h-4 w-4 text-[color:var(--theme-text-secondary)] transition-colors group-hover:text-[color:var(--theme-bg-primary)]" />
          </button>
        </div>
      </div>
      {closeConfirmOverlay}
    </>
  );
}



