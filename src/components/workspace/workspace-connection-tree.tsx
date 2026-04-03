"use client";

import type { ReactNode } from "react";
import { ChevronDown, ChevronRight, Folder, Server } from "lucide-react";
import { getProtocolLabel } from "@models/connections/connection-protocols";
import type { ConnectionTreeNode } from "@models/workspace/workspace-page-model";
import { cn } from "@utils/cn";

type WorkspaceConnectionTreeProps = {
  node: ConnectionTreeNode;
  expandedFolders: string[];
  forceExpand: boolean;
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
  t,
  selectedNodeIp,
  onToggleFolder,
  onConnect,
  onDetachConnection,
  level,
}: WorkspaceConnectionTreeProps & { level: number }): ReactNode {
  const isExpanded = forceExpand || expandedFolders.includes(node.id);
  const hasChildren = (node.children?.length ?? 0) > 0;
  const indent = `${Math.max(level, 0) * 14}px`;
  const nodeGuide =
    level > 0 ? (
      <span className="ws-text-muted h-px w-2 shrink-0 bg-current" />
    ) : null;

  if (node.type === "server") {
    const protocolLabel = node.protocol
      ? getProtocolLabel(node.protocol, t)
      : null;
    return (
      <div
        key={node.id}
        className="ws-tree-node group flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-1.5 text-sm hover:bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_70%,transparent)] transition-colors"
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
            void onDetachConnection({ ...node, ip: node.ip ?? selectedNodeIp });
          }
        }}
        title={t("workspace.doubleClickConnect")}
      >
        {nodeGuide}
        {/* 占位符与文件夹的箭头对齐 */}
        <span className="h-4 w-3 shrink-0" />
        <Server className="ws-text-accent h-4 w-4 shrink-0" />
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="ws-text-primary min-w-0 flex-1 truncate text-sm font-medium">
            {node.name}
          </span>
          {protocolLabel ? (
            <span className="ws-tree-meta shrink-0 text-[11px]">
              {protocolLabel}
            </span>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div key={node.id}>
      <div
        className="ws-tree-node group flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1.5 text-sm hover:bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_70%,transparent)] transition-colors"
        onClick={() => onToggleFolder(node.id)}
        style={{ paddingLeft: indent }}
      >
        {nodeGuide}
        {/* 箭头与图标紧贴，无额外间隔 */}
        <span className="flex h-4 w-4 shrink-0 items-center justify-center">
          {hasChildren ? (
            isExpanded ? (
              <ChevronDown className="ws-text-muted h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="ws-text-muted h-3.5 w-3.5" />
            )
          ) : null}
        </span>
        <Folder className="ws-text-accent h-4 w-4 shrink-0" />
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
      </div>
      {isExpanded && hasChildren ? (
        <div className="space-y-0.5">
          {node.children!.map((child) =>
            renderNode({
              node: child,
              expandedFolders,
              forceExpand,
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
