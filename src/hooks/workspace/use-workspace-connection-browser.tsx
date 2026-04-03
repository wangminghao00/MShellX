"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  getConnectionTree,
  listRecentConnections,
} from "@services/api/connections";
import { getProtocolLabel } from "@models/connections/connection-protocols";
import { ensureApiArray } from "@services/client/tauri-client";
import { spawnWorkspaceProcessForConnection } from "@services/runtime/open-workspace-window";
import {
  buildRecentConnections,
  mapWorkspaceTreeNode,
  type ConnectionTreeNode,
  type RecentConnection,
} from "@models/workspace/workspace-page-model";
import { WorkspaceConnectionTree } from "@components/workspace/workspace-connection-tree";
import type { Locale } from "@i18n/messages";
import { openDesktopProcess } from "@services/desktop/open-desktop-process";

type UseWorkspaceConnectionBrowserArgs = {
  enabled?: boolean;
  locale: Locale;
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
  locale,
  selectedNodeIp,
  t,
  connectToTerminal,
}: UseWorkspaceConnectionBrowserArgs) {
  const [connectionTree, setConnectionTree] = useState<ConnectionTreeNode[]>([]);
  const [recentConnections, setRecentConnections] = useState<RecentConnection[]>([]);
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
        const [treeResponse, recentResponse] = await Promise.all([
          getConnectionTree(),
          listRecentConnections(),
        ]);
        const tree = ensureApiArray(treeResponse);
        const recent = ensureApiArray(recentResponse);
        if (cancelled) return;
        setConnectionTree(tree.map(mapWorkspaceTreeNode));
        setRecentConnections(buildRecentConnections(recent, locale));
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
  }, [enabled, locale, t]);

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

    const filterNode = (node: ConnectionTreeNode): ConnectionTreeNode | null => {
      const protocolLabel = node.protocol
        ? getProtocolLabel(node.protocol, t).toLowerCase()
        : "";
      const protocolValue = node.protocol?.toLowerCase() ?? "";
      const matchedSelf =
        node.name.toLowerCase().includes(normalizedConnectionSearch) ||
        protocolLabel.includes(normalizedConnectionSearch) ||
        protocolValue.includes(normalizedConnectionSearch);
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
  }, [localizedConnections, normalizedConnectionSearch, t]);

  const filteredRecentConnections = useMemo(() => {
    if (!normalizedRecentSearch) return recentConnections;
    return recentConnections.filter((connection) => {
      const name = connection.name.toLowerCase();
      const ip = connection.ip.toLowerCase();
      const protocol = connection.protocol.toLowerCase();
      const protocolLabel = getProtocolLabel(connection.protocol, t).toLowerCase();
      return (
        name.includes(normalizedRecentSearch) ||
        ip.includes(normalizedRecentSearch) ||
        protocol.includes(normalizedRecentSearch) ||
        protocolLabel.includes(normalizedRecentSearch)
      );
    });
  }, [normalizedRecentSearch, recentConnections, t]);

  const toggleFolder = useCallback((folderId: string) => {
    setExpandedFolders((prev) =>
      prev.includes(folderId)
        ? prev.filter((id) => id !== folderId)
        : [...prev, folderId],
    );
  }, []);

  const openDetachedConnectionWindow = useCallback(
    async (connection: {
      id: string;
      name: string;
      ip?: string;
      protocol?: ConnectionTreeNode["protocol"];
    }) => {
      try {
        if (connection.protocol === "rdp" || connection.protocol === "vnc") {
          await openDesktopProcess({
            connectionId: connection.id,
            protocol: connection.protocol,
            preferredTitle: connection.name,
          });
          return true;
        }
        await spawnWorkspaceProcessForConnection({
          connectionId: connection.id,
          nodeName: connection.name,
          nodeIp: connection.ip ?? null,
          launchFailureMessage: t("connectionPage.detachedWorkspaceOpenFail"),
        });
        return true;
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : t("connectionPage.detachedWorkspaceOpenFail"),
        );
        return false;
      }
    },
    [t],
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
              protocol: target.protocol,
            })
          }
        />
      );
    },
    [
      connectToTerminal,
      expandedFolders,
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
