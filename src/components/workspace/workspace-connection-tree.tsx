"use client";

import type { ReactNode } from "react";
import { ChevronDown, ChevronRight, Folder, Server } from "lucide-react";
import type { ConnectionTreeNode } from "@models/workspace/workspace-page-model";
import { cn } from "@utils/cn";

type WorkspaceConnectionTreeProps = {
  node: ConnectionTreeNode;
  expandedFolders: string[];
  forceExpand: boolean;
  isEnglish: boolean;
  t: (key: string, params?: Record<string, string | number>) => string;
  selectedNodeIp: string;
  onToggleFolder: (folderId: string) => void;
  onConnect: (node: ConnectionTreeNode) => void;
  onDetachConnection?: (node: ConnectionTreeNode) => void;
};

function renderNode({
  node,
  expandedFolders,
  forceExpand,
  isEnglish,
  t,
  selectedNodeIp,
  onToggleFolder,
  onConnect,
  onDetachConnection,
  level,
}: WorkspaceConnectionTreeProps & { level: number }): ReactNode {
  const isExpanded = forceExpand || expandedFolders.includes(node.id);
  const hasChildren = (node.children?.length ?? 0) > 0;
  const indent = `${Math.max(level, 0) * 16}px`;
  const nodeGuide =
    level > 0 ? (
      <span className="ws-text-muted h-px w-2 shrink-0 bg-current" />
    ) : null;

  if (node.type === "server") {
    return (
      <div
        key={node.id}
        className="ws-tree-node group flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_70%,transparent)] transition-colors"
        style={{ paddingLeft: indent }}
        onDoubleClick={() =>
          onConnect({ ...node, ip: node.ip ?? selectedNodeIp })
        }
        draggable={Boolean(onDetachConnection)}
        onDragStart={(event) => {
          if (!onDetachConnection) {
            return;
          }
          event.dataTransfer.setData("text/plain", node.id);
          event.dataTransfer.effectAllowed = "move";
        }}
        onDragEnd={(event) => {
          if (!onDetachConnection) {
            return;
          }
          const insideWindow =
            event.clientX >= 0 &&
            event.clientY >= 0 &&
            event.clientX <= window.innerWidth &&
            event.clientY <= window.innerHeight;
          if (!insideWindow) {
            onDetachConnection({ ...node, ip: node.ip ?? selectedNodeIp });
          }
        }}
        title={t("workspace.doubleClickConnect")}
      >
        {nodeGuide}
        <Server className="ws-text-accent h-4 w-4" />
        <span className="ws-text-primary truncate text-sm font-medium">
          {node.name}
        </span>
      </div>
    );
  }

  return (
    <div key={node.id}>
      <div
        className="ws-tree-node group flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_70%,transparent)] transition-colors"
        onClick={() => onToggleFolder(node.id)}
        style={{ paddingLeft: indent }}
      >
        {nodeGuide}
        {hasChildren ? (
          isExpanded ? (
            <ChevronDown className="ws-text-muted h-4 w-4" />
          ) : (
            <ChevronRight className="ws-text-muted h-4 w-4" />
          )
        ) : null}
        <Folder className="ws-text-accent h-4 w-4" />
        <span
          className={cn(
            "font-medium",
            node.type === "root"
              ? "text-[var(--theme-text-primary)]"
              : "ws-text-secondary",
          )}
        >
          {node.name}
        </span>
        {hasChildren && node.type !== "root" ? (
          <span className="ml-auto text-xs text-[var(--theme-text-tertiary)]">
            {t("workspace.connectionsCount", {
              count: node.children!.filter((c) => c.type === "server").length,
            })}
          </span>
        ) : null}
      </div>
      {isExpanded && hasChildren ? (
        <div className="space-y-0.5">
          {node.children!.map((child) =>
            renderNode({
              node: child,
              expandedFolders,
              forceExpand,
              isEnglish,
              t,
              selectedNodeIp,
              onToggleFolder,
              onConnect,
              onDetachConnection,
              level: level + 1,
            }),
          )}
        </div>
      ) : null}
    </div>
  );
}

export function WorkspaceConnectionTree(props: WorkspaceConnectionTreeProps) {
  return renderNode({ ...props, level: 0 });
}
