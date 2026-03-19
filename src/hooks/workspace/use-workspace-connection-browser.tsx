"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  getConnectionTree,
  listRecentConnections,
  type RecentConnectionItem,
} from "@services/api/connections";
import {
  formatRelativeTime,
  mapWorkspaceTreeNode,
  type ConnectionTreeNode,
  type RecentConnection,
} from "@models/workspace/workspace-page-model";
import { WorkspaceConnectionTree } from "@components/workspace/workspace-connection-tree";

function dedupeRecentConnections(
  recent: RecentConnectionItem[],
  isEnglish: boolean,
): RecentConnection[] {
  const seen = new Set<string>();
  const next: RecentConnection[] = [];
  for (const item of recent) {
    if (seen.has(item.id)) {
      continue;
    }
    seen.add(item.id);
    next.push({
      id: item.id,
      name: item.name,
      ip: item.host,
      lastConnect: formatRelativeTime(item.updatedAt, isEnglish),
    });
  }
  return next;
}
type UseWorkspaceConnectionBrowserArgs = {
  enabled?: boolean;
  isEnglish: boolean;
  selectedNodeIp: string;
  t: (key: string, params?: Record<string, string | number>) => string;
  connectToTerminal: (
    nodeId: string,
    nodeName: string,
    nodeIp: string,
    options?: { duplicate?: boolean },
  ) => Promise<void>;
};

export function useWorkspaceConnectionBrowser({
  enabled = true,
  isEnglish,
  selectedNodeIp,
  t,
  connectToTerminal,
}: UseWorkspaceConnectionBrowserArgs) {
  const [connectionTree, setConnectionTree] = useState<ConnectionTreeNode[]>([]);
  const [recentConnections, setRecentConnections] = useState<RecentConnection[]>(
    [],
  );
  const [expandedFolders, setExpandedFolders] = useState<string[]>(["root"]);
  const [connectionSearch, setConnectionSearch] = useState("");
  const [recentSearch, setRecentSearch] = useState("");

  useEffect(() => {
    if (!enabled) {
      return;
    }
    let cancelled = false;

    const loadConnections = async () => {
      try {
        const [tree, recent] = await Promise.all([
          getConnectionTree(),
          listRecentConnections(),
        ]);
        if (cancelled) return;
        setConnectionTree(tree.map(mapWorkspaceTreeNode));
        setRecentConnections(dedupeRecentConnections(recent, isEnglish));
        setExpandedFolders((prev) =>
          prev.length > 0 ? prev : ["root", ...tree.map((item) => item.id)],
        );
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : t("workspace.connectionManager"),
        );
      }
    };

    void loadConnections();
    return () => {
      cancelled = true;
    };
  }, [enabled, isEnglish, t]);

  const normalizedConnectionSearch = connectionSearch.trim().toLowerCase();
  const normalizedRecentSearch = recentSearch.trim().toLowerCase();

  const localizedConnections = useMemo<ConnectionTreeNode>(
    () => ({
      id: "root",
      name: t("workspace.rootFolder"),
      type: "root",
      children: connectionTree,
    }),
    [connectionTree, t],
  );

  const filteredConnections = useMemo(() => {
    if (!normalizedConnectionSearch) return localizedConnections;

    const filterNode = (
      node: ConnectionTreeNode,
    ): ConnectionTreeNode | null => {
      const matchedSelf = node.name
        .toLowerCase()
        .includes(normalizedConnectionSearch);
      const filteredChildren = node.children
        ?.map(filterNode)
        .filter((child): child is ConnectionTreeNode => child !== null);
      if (node.type === "root") {
        if (!matchedSelf && (filteredChildren?.length ?? 0) === 0) return null;
        return { ...node, children: filteredChildren };
      }
      if (matchedSelf || (filteredChildren?.length ?? 0) > 0) {
        return { ...node, children: filteredChildren };
      }
      return null;
    };

    return filterNode(localizedConnections);
  }, [localizedConnections, normalizedConnectionSearch]);

  const filteredRecentConnections = useMemo(() => {
    if (!normalizedRecentSearch) return recentConnections;
    return recentConnections.filter((connection) => {
      const name = connection.name.toLowerCase();
      const ip = connection.ip.toLowerCase();
      return (
        name.includes(normalizedRecentSearch) ||
        ip.includes(normalizedRecentSearch)
      );
    });
  }, [normalizedRecentSearch, recentConnections]);

  const toggleFolder = useCallback((folderId: string) => {
    setExpandedFolders((prev) =>
      prev.includes(folderId)
        ? prev.filter((id) => id !== folderId)
        : [...prev, folderId],
    );
  }, []);

  const openDetachedConnectionWindow = useCallback(
    async (connection: { id: string; name: string; ip?: string }) => {
      if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) {
        return false;
      }

      try {
        const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
        const label = `workspace-${connection.id}-${Date.now()}`;
        const detachedWindow = new WebviewWindow(label, {
          url: `/workspace?connection=${encodeURIComponent(connection.id)}&detached=1`,
          title: connection.name,
          width: 1440,
          height: 960,
          minWidth: 1080,
          minHeight: 720,
          center: true,
          focus: true,
          resizable: true,
          devtools: process.env.NODE_ENV !== "production",
        });

        void detachedWindow.once("tauri://error", (event) => {
          toast.error(
            typeof event.payload === "string"
              ? event.payload
              : isEnglish
                ? "Failed to open detached workspace window."
                : "打开独立工作区窗口失败。",
          );
        });
        return true;
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : isEnglish
              ? "Failed to open detached workspace window."
              : "打开独立工作区窗口失败。",
        );
        return false;
      }
    },
    [isEnglish],
  );

  const renderTreeNode = useCallback(
    (
      node: ConnectionTreeNode,
      level?: number,
      forceExpand = false,
    ): ReactNode => {
      void level;
      return (
        <WorkspaceConnectionTree
          node={node}
          expandedFolders={expandedFolders}
          forceExpand={forceExpand}
          isEnglish={isEnglish}
          t={t}
          selectedNodeIp={selectedNodeIp}
          onToggleFolder={toggleFolder}
          onConnect={(target) =>
            connectToTerminal(
              target.id,
              target.name,
              target.ip ?? selectedNodeIp,
            )
          }
          onDetachConnection={(target) =>
            openDetachedConnectionWindow({
              id: target.id,
              name: target.name,
              ip: target.ip ?? selectedNodeIp,
            })
          }
        />
      );
    },
    [
      connectToTerminal,
      expandedFolders,
      isEnglish,
      openDetachedConnectionWindow,
      selectedNodeIp,
      t,
      toggleFolder,
    ],
  );

  return {
    connectionSearch,
    connectionTree,
    filteredConnections,
    filteredRecentConnections,
    normalizedConnectionSearch,
    openDetachedConnectionWindow,
    recentSearch,
    renderTreeNode,
    setConnectionSearch,
    setRecentConnections,
    setRecentSearch,
  };
}
