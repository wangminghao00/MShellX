"use client";

import type { MutableRefObject, RefObject } from "react";
import { History, Plus, Search, X } from "lucide-react";
import { Button } from "@components/ui/button";
import {
  getTerminalStatusStyles,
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
  transferAvailable: boolean;
  hasActiveTransfers: boolean;
  transferButtonRef: RefObject<HTMLButtonElement | null>;
  setTransferPanelOpen: (updater: boolean | ((prev: boolean) => boolean)) => void;
  updateTransferPanelAnchor: () => void;
  tabContextMenu: TabContextMenuState;
  setTabContextMenu: (value: TabContextMenuState) => void;
  contextTarget: TerminalTab | null;
  duplicateTerminal: (id: number) => void | Promise<void>;
  closeAllTerminals: () => void | Promise<void>;
  closeLeftTerminals: (id: number) => void | Promise<void>;
  closeRightTerminals: (id: number) => void | Promise<void>;
  startTabDetachDrag: (
    event: React.MouseEvent<HTMLButtonElement>,
    terminal: TerminalTab,
  ) => void;
  suppressTabClickRef: MutableRefObject<number | null>;
};

export function WorkspaceRightPanelTabbar({
  t,
  isEnglish,
  terminals,
  activeTerminalId,
  setActiveTerminalId,
  closeTerminal,
  openHomeCard,
  activeSearchState,
  toggleTerminalSearch,
  searchAvailable,
  transferAvailable,
  hasActiveTransfers,
  transferButtonRef,
  setTransferPanelOpen,
  updateTransferPanelAnchor,
  tabContextMenu,
  setTabContextMenu,
  contextTarget,
  duplicateTerminal,
  closeAllTerminals,
  closeLeftTerminals,
  closeRightTerminals,
  startTabDetachDrag,
  suppressTabClickRef,
}: WorkspaceRightPanelTabbarProps) {
  const tabbar = getTerminalTabbarClasses();

  return (
    <>
      <div
        className={[
          tabbar.wrapper,
          "app-surface-dense rounded-none px-2 py-2",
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
            const statusStyle = getTerminalStatusStyles(terminal.status ?? "idle");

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
                  onClick={() => {
                    if (suppressTabClickRef.current === terminal.id) {
                      suppressTabClickRef.current = null;
                      return;
                    }
                    setActiveTerminalId(terminal.id);
                  }}
                  onMouseDown={triggerWorkspaceRipple}
                  onMouseDownCapture={(event) => startTabDetachDrag(event, terminal)}
                  className={tabbar.tabButton}
                >
                  <span
                    className={[
                      "h-1.5 w-1.5 shrink-0 rounded-full",
                      statusStyle.dot,
                    ].join(" ")}
                  />
                  <span className="truncate">{terminal.nodeName}</span>
                </button>
                <button
                  type="button"
                  onClick={() => closeTerminal(terminal.id)}
                  onMouseDown={triggerWorkspaceRipple}
                  className={tabbar.tabClose}
                >
                  <X className="h-3.5 w-3.5" />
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
          >
            <Plus className="h-4 w-4" />
          </Button>
        </div>

        <div className={tabbar.actionsRow}>
          {searchAvailable ? (
            <Button
              variant={activeSearchState.isOpen ? "secondary" : "ghost"}
              size="icon-sm"
              onClick={toggleTerminalSearch}
              onMouseDown={triggerWorkspaceRipple}
              aria-label={isEnglish ? "Search terminal output" : "搜索终端输出"}
              title={isEnglish ? "Search terminal output" : "搜索终端输出"}
            >
              <Search className="h-4 w-4" />
            </Button>
          ) : null}
          <Button
            ref={transferButtonRef}
            variant="ghost"
            size="icon-sm"
            onClick={() => {
              if (!transferAvailable) return;
              setTransferPanelOpen((value) => {
                const next = !value;
                if (next) {
                  updateTransferPanelAnchor();
                }
                return next;
              });
            }}
            onMouseDown={triggerWorkspaceRipple}
            aria-label={isEnglish ? "Transfer Records" : "传输记录"}
            title={isEnglish ? "Transfer Records" : "传输记录"}
            disabled={!transferAvailable}
            className={[
              "relative h-8 w-8",
              hasActiveTransfers
                ? "bg-[color:color-mix(in_srgb,var(--theme-warning)_16%,var(--theme-bg-secondary)_84%)] text-[color:var(--theme-warning)] shadow-[0_0_0_1px_color-mix(in_srgb,var(--theme-warning)_40%,transparent)]"
                : "text-[var(--theme-text-secondary)]",
            ].join(" ")}
          >
            <History
              className={[
                "h-4 w-4",
                hasActiveTransfers ? "text-[color:var(--theme-warning)]" : "",
              ].join(" ")}
            />
            {hasActiveTransfers ? (
              <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[color:var(--theme-warning)] shadow-[0_0_10px_color-mix(in_srgb,var(--theme-warning)_72%,transparent)]" />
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
              {isEnglish ? "New Same Connection Terminal" : "新开同连接终端"}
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
              {isEnglish ? "New Launcher Tab" : "新建启动标签"}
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
            {isEnglish ? "Close All" : "关闭所有"}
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
            {isEnglish ? "Close Left" : "关闭左侧"}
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
            {isEnglish ? "Close Right" : "关闭右侧"}
          </Button>
        </div>
      ) : null}
    </>
  );
}
