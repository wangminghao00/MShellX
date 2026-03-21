"use client";

import { useMemo } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  PencilLine,
  Server,
  Trash2,
} from "lucide-react";
import { motion } from "framer-motion";
import { cn } from "@utils/cn";
import { useTransition } from "@hooks/app/use-animation-config";
import {
  buildVisibleTreeRows,
  isConfigNode,
  isFolderNode,
} from "@models/connections/connection-tree";
import type {
  ConnectionConfigNode,
  ConnectionNode,
} from "@models/connections/connection-types";
import { FixedSizeVirtualList } from "@components/ui/fixed-size-virtual-list";

interface ConnectionTreeProps {
  nodes: ConnectionNode[];
  expandedIds: Set<string>;
  checkedIds: Set<string>;
  selectedId: string | null;
  query: string;
  isEnglish: boolean;
  onToggleExpand: (id: string) => void;
  onToggleChecked: (id: string) => void;
  onSelect: (id: string) => void;
  onEdit: (node: ConnectionNode) => void;
  onDelete: (node: ConnectionNode) => void;
  onContextMenu: (
    event: React.MouseEvent<HTMLDivElement>,
    node: ConnectionNode,
  ) => void;
  onBlankContextMenu: (event: React.MouseEvent<HTMLDivElement>) => void;
  onConfigDoubleClick: (node: ConnectionConfigNode) => void;
}

export function ConnectionTree({
  nodes,
  expandedIds,
  checkedIds,
  selectedId,
  query,
  isEnglish,
  onToggleExpand,
  onToggleChecked,
  onSelect,
  onEdit,
  onDelete,
  onContextMenu,
  onBlankContextMenu,
  onConfigDoubleClick,
}: ConnectionTreeProps) {
  const rows = useMemo(
    () => buildVisibleTreeRows(nodes, expandedIds, query),
    [expandedIds, nodes, query],
  );
  const nodeMap = useMemo(
    () => new Map(nodes.map((node) => [node.id, node])),
    [nodes],
  );
  const transition = useTransition();
  const enableVirtualization = rows.length > 100;
  const enableRowAnimation = !enableVirtualization;

  const dateFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(isEnglish ? "en-US" : "zh-CN", {
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }),
    [isEnglish],
  );

  const labels = useMemo(
    () => ({
      empty: isEnglish ? "No matching connection records." : "没有匹配的连接记录。",
      nodeType: isEnglish ? "Folder" : "目录",
      rootNode: isEnglish ? "Root" : "根目录",
      edit: isEnglish ? "Edit" : "编辑",
      remove: isEnglish ? "Delete" : "删除",
      connectHint: isEnglish ? "Double-click to connect" : "双击连接",
    }),
    [isEnglish],
  );

  const renderRow = (row: (typeof rows)[number], index: number) => {
    const node = row.node;
    const checked = checkedIds.has(node.id);
    const selected = selectedId === node.id;
    const folder = isFolderNode(node);
    const config = isConfigNode(node);
    const parentNode = node.parentId ? nodeMap.get(node.parentId) ?? null : null;
    const nodeLabel = folder
      ? (parentNode?.name ?? labels.rootNode)
      : (parentNode?.name ?? labels.rootNode);
    const hostLabel = config ? node.host : "--";
    const typeLabel = folder ? labels.nodeType : config ? node.protocol.toUpperCase() : "--";
    const rowClassName = cn(
      "group grid h-[44px] grid-cols-[156px_minmax(0,1.05fr)_minmax(0,0.95fr)_88px_88px] items-center gap-2 border-b px-2.5 py-2 text-xs transition-colors last:border-b-0",
      selected
        ? "border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_8%,transparent)]"
        : "border-[color:var(--theme-border-primary)] bg-transparent hover:bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_72%,transparent)]",
    );

    const content = (
      <>
        <div
          className="flex min-w-0 items-center gap-1.5"
          style={{ paddingLeft: `${row.depth * 16}px` }}
        >
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onToggleChecked(node.id);
            }}
            className={cn(
              "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors",
              checked
                ? "border-[var(--theme-accent-primary)] bg-[var(--theme-accent-primary)] text-[color:var(--theme-bg-primary)]"
                : "border-[var(--theme-border)] bg-[var(--theme-bg-primary)] text-transparent hover:border-[var(--theme-accent-primary)]",
            )}
          >
            <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
          </button>

          {folder ? (
            row.hasChildren ? (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onToggleExpand(node.id);
                }}
                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--theme-text-secondary)] transition-colors hover:bg-[var(--theme-bg-tertiary)]"
              >
                {row.expanded ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
              </button>
            ) : (
              <span className="h-5 w-5 shrink-0" />
            )
          ) : (
            <span className="h-5 w-5 shrink-0" />
          )}

          {folder ? (
            row.expanded ? (
              <FolderOpen className="h-4 w-4 shrink-0 text-[var(--theme-accent-secondary)]" />
            ) : (
              <Folder className="h-4 w-4 shrink-0 text-[var(--theme-accent-secondary)]" />
            )
          ) : (
            <Server className="h-4 w-4 shrink-0 text-[var(--theme-accent-primary)]" />
          )}

          <span className="truncate text-[11px] text-[color:var(--theme-text-secondary)]">
            {nodeLabel}
          </span>

          <div className="ml-auto flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onEdit(node);
              }}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-[color:var(--theme-text-secondary)] transition-colors hover:bg-[color:var(--theme-bg-hover)] hover:text-[color:var(--theme-text-primary)]"
              aria-label={labels.edit}
            >
              <PencilLine className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onDelete(node);
              }}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-[color:var(--theme-error)] transition-colors hover:bg-[color:color-mix(in_srgb,var(--theme-error)_14%,transparent)]"
              aria-label={labels.remove}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <span className="truncate font-medium text-[color:var(--theme-text-primary)]">
          {node.name}
        </span>
        <span className="truncate font-mono text-[11px] text-[color:var(--theme-text-primary)]">
          {hostLabel}
        </span>
        <span className="truncate text-[11px] text-[color:var(--theme-text-secondary)]">
          {typeLabel}
        </span>
        <span className="truncate text-[11px] text-[color:var(--theme-text-tertiary)]">
          {dateFormatter.format(new Date(node.updatedAt))}
        </span>
      </>
    );

    if (enableRowAnimation) {
      return (
        <motion.div
          key={node.id}
          initial={{ opacity: 0, x: -8 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ ...transition, delay: index * 0.02 }}
          className={rowClassName}
          onClick={() => onSelect(node.id)}
          onDoubleClick={() => {
            if (config) {
              onConfigDoubleClick(node);
            }
          }}
          onContextMenu={(event) => {
            event.stopPropagation();
            onContextMenu(event, node);
          }}
          title={config ? labels.connectHint : undefined}
        >
          {content}
        </motion.div>
      );
    }

    return (
      <div
        key={node.id}
        className={rowClassName}
        onClick={() => onSelect(node.id)}
        onDoubleClick={() => {
          if (config) {
            onConfigDoubleClick(node);
          }
        }}
        onContextMenu={(event) => {
          event.stopPropagation();
          onContextMenu(event, node);
        }}
        title={config ? labels.connectHint : undefined}
      >
        {content}
      </div>
    );
  };

  return (
    <div
      className="flex h-full min-h-0 flex-col px-2 py-2"
      onContextMenu={onBlankContextMenu}
    >
      <div className="mb-1 grid shrink-0 grid-cols-[156px_minmax(0,1.05fr)_minmax(0,0.95fr)_88px_88px] gap-2 px-2 text-[11px] font-medium uppercase tracking-[0.14em] text-[color:var(--theme-text-secondary)]">
        <span>{isEnglish ? "Node" : "节点"}</span>
        <span>{isEnglish ? "Name" : "名称"}</span>
        <span>{isEnglish ? "IP" : "IP"}</span>
        <span>{isEnglish ? "Type" : "类型"}</span>
        <span>{isEnglish ? "Updated" : "更新时间"}</span>
      </div>

      {rows.length === 0 ? (
        <div className="border border-dashed border-[var(--theme-border)] px-4 py-10 text-center text-sm text-[var(--theme-text-secondary)]">
          {labels.empty}
        </div>
      ) : enableVirtualization ? (
        <FixedSizeVirtualList
          items={rows}
          rowHeight={52}
          className="pr-1"
          keyExtractor={(row) => row.node.id}
          renderItem={(row, index) => (
            <div className="h-full py-0.5">{renderRow(row, index)}</div>
          )}
        />
      ) : (
        <div className="min-h-0 flex-1 overflow-auto pr-1">
          <div className="space-y-1">{rows.map((row, index) => renderRow(row, index))}</div>
        </div>
      )}
    </div>
  );
}
