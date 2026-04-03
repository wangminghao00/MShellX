"use client";

import { useRouter } from "next/navigation";
import type { DragEvent, MutableRefObject, ReactNode } from "react";
import { motion, type Transition } from "framer-motion";
import {
  FolderTree,
  History,
  Search,
  Terminal,
  Trash2,
} from "lucide-react";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";
import { getProtocolLabel } from "@models/connections/connection-protocols";
import { cn } from "@utils/cn";
import { triggerWorkspaceRipple } from "./workspace-ripple";
import type {
  ConnectionTreeNode,
  RecentConnection,
} from "@models/workspace/workspace-page-model";

type WorkspaceHomeCardProps = {
  t: (key: string, params?: Record<string, string | number>) => string;
  transition: Transition;
  innerContainerRef: MutableRefObject<HTMLDivElement | null>;
  innerLeftWidth: number;
  startInnerResize: (event: React.MouseEvent<HTMLDivElement>) => void;
  isInnerResizing: boolean;
  connectionSearch: string;
  setConnectionSearch: (value: string) => void;
  recentSearch: string;
  setRecentSearch: (value: string) => void;
  normalizedConnectionSearch: string;
  filteredConnections: ConnectionTreeNode | null;
  renderTreeNode: (
    node: ConnectionTreeNode,
    level?: number,
    forceExpand?: boolean,
  ) => ReactNode;
  filteredRecentConnections: RecentConnection[];
  onDetachConnection: (connection: {
    id: string;
    name: string;
    ip?: string;
    protocol?: ConnectionTreeNode["protocol"];
  }) => Promise<boolean>;
  onConnectRecent: (connection: RecentConnection) => void;
  onDeleteRecent: (connection: RecentConnection) => void;
  onClearRecent: () => void;
};

export function WorkspaceHomeCard({
  t,
  transition,
  innerContainerRef,
  innerLeftWidth,
  startInnerResize,
  isInnerResizing,
  connectionSearch,
  setConnectionSearch,
  recentSearch,
  setRecentSearch,
  normalizedConnectionSearch,
  filteredConnections,
  renderTreeNode,
  filteredRecentConnections,
  onDetachConnection,
  onConnectRecent,
  onDeleteRecent,
  onClearRecent,
}: WorkspaceHomeCardProps) {
  const router = useRouter();
  const handleDetachConnection = (
    event: DragEvent<HTMLDivElement>,
    connection: {
      id: string;
      name: string;
      ip?: string;
      protocol?: ConnectionTreeNode["protocol"];
    },
  ) => {
    const insideWindow =
      event.clientX >= 0 &&
      event.clientY >= 0 &&
      event.clientX <= window.innerWidth &&
      event.clientY <= window.innerHeight;
    if (!insideWindow) {
      void onDetachConnection(connection);
    }
  };

  return (
    <motion.div
      key="workspace-empty"
      initial={{ opacity: 0, y: 8, scale: 0.995 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -8, scale: 0.995 }}
      transition={transition}
      className="flex h-full overflow-hidden"
    >
      <div
        ref={innerContainerRef}
        className="flex h-full w-full overflow-hidden"
      >
        <div
          className="flex shrink-0 flex-col p-0"
          style={{ width: `${innerLeftWidth}px` }}
        >
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="app-interactive-surface app-surface-card relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl rounded-r-none p-3">
              <div className="relative z-10 mb-2 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => router.push("/connections")}
                  className="flex items-center gap-2 text-sm font-medium text-[var(--theme-text-primary)] hover:text-[var(--theme-accent-primary)] transition-colors"
                >
                  <FolderTree className="h-4 w-4 text-[var(--theme-accent-primary)]" />
                  {t("workspace.connectionManager")}
                </button>
              </div>
              <label className="relative z-10 mb-2 block">
                <Search className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--theme-text-tertiary)]" />
                <Input
                  variant="outline"
                  type="search"
                  value={connectionSearch}
                  onChange={(event) => setConnectionSearch(event.target.value)}
                  placeholder={t("workspace.searchConnections")}
                  className="h-9 border-[color:color-mix(in_srgb,var(--theme-border-primary)_72%,transparent)] bg-transparent pl-8 text-xs text-[color:var(--theme-text-primary)]"
                />
              </label>
              <div className="relative z-10 min-h-0 flex-1 space-y-0.5 overflow-y-auto rounded-l-xl rounded-r-none border border-[color:color-mix(in_srgb,var(--theme-border-primary)_32%,transparent)] bg-transparent p-1.5">
                {filteredConnections ? (
                  renderTreeNode(
                    filteredConnections,
                    0,
                    Boolean(normalizedConnectionSearch),
                  )
                ) : (
                  <div className="px-3 py-2 text-xs text-[var(--theme-text-tertiary)]">
                    {t("workspace.noMatchingConnections")}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        <div
          role="separator"
          aria-orientation="vertical"
          onMouseDown={startInnerResize}
          className={cn(
            "group relative z-10 w-[2px] shrink-0 cursor-col-resize",
            isInnerResizing ? "ws-separator-active" : "",
          )}
        >
          <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-current opacity-0 transition-opacity group-hover:opacity-50" />
        </div>

        <div className="flex min-w-0 flex-1 flex-col items-center justify-center bg-transparent p-8">
          <div className="w-full max-w-2xl px-8 py-10 text-center">
            <div className="mb-6 flex justify-center">
              <div className="app-surface-card relative flex h-16 w-16 items-center justify-center rounded-full border-[color:var(--theme-border-primary)]">
                <span
                  className="absolute inset-[-14px] rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,var(--theme-accent-primary)_22%,transparent),transparent_62%)] blur-xl opacity-25"
                  aria-hidden
                />
                <div className="app-surface-dense flex h-12 w-12 items-center justify-center rounded-2xl border-[color:var(--theme-border-primary)]">
                  <Terminal className="h-6 w-6" />
                </div>
              </div>
            </div>
            <h2 className="mb-2 text-xl font-semibold text-[var(--theme-text-primary)]">
              {t("workspace.welcomeTitle")}
            </h2>
            <p className="mb-8 text-sm text-[var(--theme-text-tertiary)]">
              {t("workspace.welcomeDesc")}
            </p>

            <div className="mx-auto w-full max-w-xl p-1 text-left">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-xs font-medium text-[var(--theme-text-primary)]">
                  <History className="h-4 w-4 text-[var(--theme-accent-primary)]" />
                  {t("workspace.quickStart")}
                </h3>
                <div className="flex items-center gap-2">
                  <span className="rounded-full border border-[color:var(--theme-border-primary)] px-2 py-0.5 text-[10px] text-[var(--theme-text-secondary)]">
                    {filteredRecentConnections.length}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={onClearRecent}
                    onMouseDown={triggerWorkspaceRipple}
                    title={t("workspace.clearHistory")}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <label className="relative mb-3 block text-left">
                <Search className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--theme-text-tertiary)]" />
                <Input
                  variant="outline"
                  type="search"
                  value={recentSearch}
                  onChange={(event) => setRecentSearch(event.target.value)}
                  placeholder={t("workspace.searchQuickStart")}
                  className="h-9 border-[color:color-mix(in_srgb,var(--theme-border-primary)_72%,transparent)] bg-transparent pl-8 text-xs text-[color:var(--theme-text-primary)]"
                />
              </label>
              <div className="divide-y divide-[color:color-mix(in_srgb,var(--theme-border-primary)_72%,transparent)]">
                {filteredRecentConnections.length > 0 ? (
                  filteredRecentConnections.map((conn) => (
                    <div
                      key={conn.id}
                      className="app-interactive-surface ws-list-item group flex cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2.5 text-xs"
                      onDoubleClick={() => onConnectRecent(conn)}
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.setData("text/plain", conn.id);
                        event.dataTransfer.effectAllowed = "move";
                      }}
                      onDragEnd={(event) =>
                        handleDetachConnection(event, {
                          id: conn.id,
                          name: conn.name,
                          ip: conn.ip,
                          protocol: conn.protocol,
                        })
                      }
                      title={t("workspace.doubleClickConnect")}
                    >
                      <History className="h-4 w-4 shrink-0 text-[var(--theme-accent-primary)]" />
                      <div className="min-w-0 flex flex-1 items-center gap-2">
                        <span className="min-w-0 flex-1 truncate font-medium text-[var(--theme-text-primary)]">
                          {conn.name}
                        </span>
                        <span className="shrink-0 rounded-full border border-[color:color-mix(in_srgb,var(--theme-border-primary)_72%,transparent)] px-1.5 py-0.5 text-[10px] text-[var(--theme-text-secondary)]">
                          {getProtocolLabel(conn.protocol, t)}
                        </span>
                        <span className="max-w-[9rem] truncate font-mono text-[0.6875rem] text-[var(--theme-text-tertiary)]">
                          {conn.ip}
                        </span>
                      </div>
                      <span className="shrink-0 text-[0.6875rem] text-[var(--theme-accent-primary)]">
                        {conn.lastConnect}
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={(event) => {
                          event.stopPropagation();
                          onConnectRecent(conn);
                        }}
                        className="h-6 rounded-full px-2 text-[10px]"
                      >
                        {t("workspace.connect")}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={(event) => {
                          event.stopPropagation();
                          onDeleteRecent(conn);
                        }}
                        onMouseDown={triggerWorkspaceRipple}
                        title={t("workspace.deleteHistory")}
                        className="h-6 w-6"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))
                ) : (
                  <div className="px-2.5 py-3 text-left text-xs text-[var(--theme-text-tertiary)]">
                    {t("workspace.noMatchingHistory")}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
