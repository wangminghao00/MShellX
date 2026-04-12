"use client";

import type { DragEvent as ReactDragEvent, MutableRefObject, RefObject } from "react";
import { PanelsTopLeft, Plus, Search, X } from "lucide-react";
import { Button } from "@components/ui/button";
import {
  getTerminalTabbarClasses,
} from "@components/terminal/terminal-appearance";
import { triggerWorkspaceRipple } from "./workspace-ripple";
import type {
  TerminalTab,
  TranslateFn,
} from "@models/workspace/workspace-right-panel-types";

type TabContextMenuState = {
  x: number;
  y: number;
  terminalId: number;
} | null;

type WorkspaceRightPanelTabbarProps = {
  t: TranslateFn;
  isEnglish: boolean;
  terminals: TerminalTab[];
  activeTerminalId: number | null;
  setActiveTerminalId: (id: number | null) => void;
  closeTerminal: (id: number) => void | Promise<void>;
  openHomeCard: () => void;
  activeSearchState: {
    isOpen: boolean;
  };
  toggleTerminalSearch: () => void;
  searchAvailable: boolean;
  sessionToolsOpen: boolean;
  sessionToolsAvailable: boolean;
  hasActiveTransfers: boolean;
  sessionToolsButtonRef: RefObject<HTMLButtonElement | null>;
  setSessionToolsOpen: (updater: boolean | ((prev: boolean) => boolean)) => void;
  updateSessionToolsAnchor: () => void;
  tabContextMenu: TabContextMenuState;
  setTabContextMenu: (value: TabContextMenuState) => void;
  contextTarget: TerminalTab | null;
  duplicateTerminal: (id: number) => void | Promise<void>;
  closeAllTerminals: () => void | Promise<void>;
  closeLeftTerminals: (id: number) => void | Promise<void>;
  closeRightTerminals: (id: number) => void | Promise<void>;
  handleTabDragStart: (
    event: ReactDragEvent<HTMLButtonElement>,
    terminal: TerminalTab,
  ) => void;
  handleTabDragEnd: (
    event: ReactDragEvent<HTMLButtonElement>,
    terminal: TerminalTab,
  ) => void;
  suppressTabClickRef: MutableRefObject<number | null>;
};

function getTerminalTabStatusDotStyle(status?: TerminalTab["status"]) {
  switch (status) {
    case "connected":
      return {
        backgroundColor: "#34d399",
        boxShadow: "0 0 8px rgba(52,211,153,0.52)",
      };
    case "connecting":
    case "reconnecting":
      return {
        backgroundColor: "#fbbf24",
        boxShadow: "0 0 8px rgba(251,191,36,0.52)",
      };
    case "closing":
      return {
        backgroundColor: "#60a5fa",
        boxShadow: "0 0 8px rgba(96,165,250,0.5)",
      };
    case "degraded":
      return {
        backgroundColor: "#f59e0b",
        boxShadow: "0 0 8px rgba(245,158,11,0.5)",
      };
    case "close_failed":
    case "error":
      return {
        backgroundColor: "#fb7185",
        boxShadow: "0 0 8px rgba(251,113,133,0.52)",
      };
    case "disconnected":
    case "idle":
    default:
      return {
        backgroundColor: "#94a3b8",
        boxShadow: "0 0 8px rgba(148,163,184,0.4)",
      };
  }
}

export function WorkspaceRightPanelTabbar({
  t,
  terminals,
  activeTerminalId,
  setActiveTerminalId,
  closeTerminal,
  openHomeCard,
  activeSearchState,
  toggleTerminalSearch,
  searchAvailable,
  sessionToolsOpen,
  sessionToolsAvailable,
  hasActiveTransfers,
  sessionToolsButtonRef,
  setSessionToolsOpen,
  updateSessionToolsAnchor,
  tabContextMenu,
  setTabContextMenu,
  contextTarget,
  duplicateTerminal,
  closeAllTerminals,
  closeLeftTerminals,
  closeRightTerminals,
  handleTabDragStart,
  handleTabDragEnd,
  suppressTabClickRef,
}: WorkspaceRightPanelTabbarProps) {
  const tabbar = getTerminalTabbarClasses();

  return (
    <>
      <div
        className={[
          tabbar.wrapper,
          "app-surface-dense rounded-none px-2 py-1",
        ].join(" ")}
      >
        <div className={tabbar.glow} />
        <div className={tabbar.tabsRow}>
          {terminals.length === 0 ? (
            <div className={tabbar.emptyTab}>
              <span>{t("workspace.newCard")}</span>
            </div>
          ) : null}

          {terminals.map((terminal) => {
            const dotStyle = getTerminalTabStatusDotStyle(terminal.status);
            const dotPulse =
              terminal.status === "connecting" ||
              terminal.status === "reconnecting" ||
              terminal.status === "degraded" ||
              terminal.status === "closing";

            return (
              <div
                key={terminal.id}
                className={[
                  tabbar.tabBase,
                  activeTerminalId === terminal.id
                    ? tabbar.tabActive
                    : tabbar.tabIdle,
                ].join(" ")}
                onContextMenu={(event) => {
                  event.preventDefault();
                  setTabContextMenu({
                    x: event.clientX,
                    y: event.clientY,
                    terminalId: terminal.id,
                  });
                }}
              >
                <button
                  type="button"
                  draggable={terminal.kind === "terminal" && terminal.transferState !== "transferring"}
                  onClick={() => {
                    if (suppressTabClickRef.current === terminal.id) {
                      suppressTabClickRef.current = null;
                      return;
                    }
                    setActiveTerminalId(terminal.id);
                  }}
                  onMouseDown={triggerWorkspaceRipple}
                  onDragStart={(event) => handleTabDragStart(event, terminal)}
                  onDragEnd={(event) => handleTabDragEnd(event, terminal)}
                  className={tabbar.tabButton}
                >
                  <span
                    className={[
                      "h-1.5 w-1.5 shrink-0 rounded-full",
                      dotPulse ? "animate-pulse" : "",
                    ].join(" ")}
                    style={dotStyle}
                  />
                  <span className="truncate">{terminal.nodeName}</span>
                </button>
                <button
                  type="button"
                  disabled={terminal.transferState === "transferring"}
                  onClick={() => closeTerminal(terminal.id)}
                  onMouseDown={triggerWorkspaceRipple}
                  className={tabbar.tabClose}
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })}

          <Button
            variant="ghost"
            size="icon-sm"
            onClick={openHomeCard}
            onMouseDown={triggerWorkspaceRipple}
            aria-label={t("workspace.newTerminal")}
            title={t("workspace.newTerminal")}
            className="h-7 w-7 rounded-md"
          >
            <Plus className="h-3.5 w-3.5" />
          </Button>
        </div>

        <div className={tabbar.actionsRow}>
          {searchAvailable ? (
            <Button
              variant={activeSearchState.isOpen ? "secondary" : "ghost"}
              size="icon-sm"
              onClick={toggleTerminalSearch}
              onMouseDown={triggerWorkspaceRipple}
              aria-label={t("workspaceRightPanel.searchTerminalOutput")}
              title={t("workspaceRightPanel.searchTerminalOutput")}
              className="h-7 w-7 rounded-md"
            >
              <Search className="h-3.5 w-3.5" />
            </Button>
          ) : null}
          <Button
            ref={sessionToolsButtonRef}
            variant={sessionToolsOpen ? "secondary" : "ghost"}
            size="icon-sm"
            onClick={() => {
              if (!sessionToolsAvailable) return;
              setSessionToolsOpen((value) => {
                const next = !value;
                if (next) {
                  updateSessionToolsAnchor();
                }
                return next;
              });
            }}
            onMouseDown={triggerWorkspaceRipple}
            aria-label={t("workspaceRightPanel.sessionTools")}
            title={t("workspaceRightPanel.sessionTools")}
            disabled={!sessionToolsAvailable}
            className={[
              "relative h-7 w-7 rounded-md",
              hasActiveTransfers
                ? "bg-[color:color-mix(in_srgb,var(--theme-warning)_16%,var(--theme-bg-secondary)_84%)] text-[color:var(--theme-warning)] shadow-[0_0_0_1px_color-mix(in_srgb,var(--theme-warning)_40%,transparent)]"
                : "text-[var(--theme-text-secondary)]",
            ].join(" ")}
          >
            <PanelsTopLeft className="h-3.5 w-3.5" />
            {hasActiveTransfers ? (
              <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[color:var(--theme-warning)] shadow-[0_0_10px_color-mix(in_srgb,var(--theme-warning)_72%,transparent)]" />
            ) : null}
          </Button>
        </div>
      </div>

      {tabContextMenu && contextTarget ? (
        <div
          className="ws-panel-surface-strong fixed z-50 min-w-44 rounded-xl p-1.5"
          style={{ left: tabContextMenu.x, top: tabContextMenu.y }}
          onMouseDown={(event) => event.stopPropagation()}
        >
          {contextTarget.kind !== "launcher" ? (
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-full justify-start px-2 text-xs"
              onClick={() => {
                setTabContextMenu(null);
                void duplicateTerminal(contextTarget.id);
              }}
            >
              {t("workspaceRightPanel.newSameConnectionTerminal")}
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-full justify-start px-2 text-xs"
              onClick={() => {
                setTabContextMenu(null);
                openHomeCard();
              }}
            >
              {t("workspaceRightPanel.newLauncherTab")}
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-full justify-start px-2 text-xs"
            onClick={() => {
              setTabContextMenu(null);
              void closeAllTerminals();
            }}
          >
            {t("workspace.closeAll")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-full justify-start px-2 text-xs"
            onClick={() => {
              setTabContextMenu(null);
              void closeLeftTerminals(contextTarget.id);
            }}
          >
            {t("workspace.closeLeft")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-full justify-start px-2 text-xs"
            onClick={() => {
              setTabContextMenu(null);
              void closeRightTerminals(contextTarget.id);
            }}
          >
            {t("workspace.closeRight")}
          </Button>
        </div>
      ) : null}
    </>
  );
}
