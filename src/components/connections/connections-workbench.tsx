"use client";

import { Download, FolderPlus, FolderTree, Plus, Search, Trash2, Upload } from "lucide-react";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";
import { ConnectionDetailsPanel } from "./connection-details-panel";
import { ConnectionTree } from "./connection-tree";
import type { ConnectionPageText } from "@models/connections/connection-page-text";
import type { ConnectionProfile } from "@models/connections/connection-profile";
import type { ConnectionNode } from "@models/connections/connection-types";

type ConnectionsWorkbenchProps = {
  labels: ConnectionPageText;
  isEnglish: boolean;
  foldersCount: number;
  connectionsCount: number;
  query: string;
  setQuery: (value: string) => void;
  onImport: () => void;
  onExport: () => void;
  nodes: ConnectionNode[];
  expandedSet: Set<string>;
  checkedSet: Set<string>;
  selectedId: string | null;
  onToggleExpand: (id: string) => void;
  onToggleChecked: (id: string) => void;
  onSelect: (id: string) => void;
  onEditNode: (node: ConnectionNode) => void;
  onDeleteNode: (node: ConnectionNode) => void;
  onContextMenu: (event: React.MouseEvent<HTMLDivElement>, node: ConnectionNode) => void;
  onBlankContextMenu: (event: React.MouseEvent<HTMLDivElement>) => void;
  onConnectNode: (nodeId: string, nodeName: string) => void;
  onAddFolder: () => void;
  onAddConfig: () => void;
  onDeleteSelected: () => void;
  checkedCount: number;
  selectedNode: ConnectionNode | null;
  selectedProfile: ConnectionProfile | null;
  selectedChildrenCount: number;
  selectedDescendantsCount: number;
  hasClipboard: boolean;
  onCopyConfig: (node: ConnectionNode) => void;
  onPasteConfig: () => void;
};

export function ConnectionsWorkbench({
  labels,
  isEnglish,
  foldersCount,
  connectionsCount,
  query,
  setQuery,
  onImport,
  onExport,
  nodes,
  expandedSet,
  checkedSet,
  selectedId,
  onToggleExpand,
  onToggleChecked,
  onSelect,
  onEditNode,
  onDeleteNode,
  onContextMenu,
  onBlankContextMenu,
  onConnectNode,
  onAddFolder,
  onAddConfig,
  onDeleteSelected,
  checkedCount,
  selectedNode,
  selectedProfile,
  selectedChildrenCount,
  selectedDescendantsCount,
  hasClipboard,
  onCopyConfig,
  onPasteConfig,
}: ConnectionsWorkbenchProps) {
  return (
    <div className="grid h-full min-h-0 gap-3 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
      <aside className="min-h-0 border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_38%,transparent)]">
        <div className="flex h-full min-h-0 flex-col">
          <section className="border-b border-[color:var(--theme-border-primary)] px-4 py-3">
            <div className="flex items-start gap-3">
              <FolderTree className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[color:var(--theme-accent-primary)]" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-[color:var(--theme-text-primary)]">{labels.title}</div>
                <div className="mt-1 text-xs leading-5 text-[color:var(--theme-text-secondary)]">{labels.subtitle}</div>
              </div>
              <div className="flex shrink-0 items-center gap-2 text-[11px] text-[color:var(--theme-text-secondary)]">
                <span>{isEnglish ? `Folders ${foldersCount}` : `目录 ${foldersCount}`}</span>
                <span>·</span>
                <span>{isEnglish ? `Connections ${connectionsCount}` : `连接 ${connectionsCount}`}</span>
              </div>
            </div>
          </section>

          <section className="border-b border-[color:var(--theme-border-primary)] px-4 py-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[color:var(--theme-text-tertiary)]" />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={labels.searchPlaceholder}
                className="h-10 border-[color:var(--theme-border-primary)] bg-[color:var(--theme-bg-secondary)] pl-10"
              />
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="outline" onClick={onImport} className="h-9">
                <Upload className="h-4 w-4" />
                {labels.import}
              </Button>
              <Button variant="outline" onClick={onExport} className="h-9">
                <Download className="h-4 w-4" />
                {labels.export}
              </Button>
              <Button variant="outline" onClick={onAddFolder} className="h-9">
                <FolderPlus className="h-4 w-4" />
                {labels.addNode}
              </Button>
              <Button onClick={onAddConfig} className="h-9">
                <Plus className="h-4 w-4" />
                {labels.addConfig}
              </Button>
            </div>
          </section>

          <section className="min-h-0 flex flex-1 flex-col">
            <div className="flex items-center justify-between border-b border-[color:var(--theme-border-primary)] px-4 py-2.5">
              <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-[color:var(--theme-text-secondary)]">
                {isEnglish ? "Tree" : "连接树"}
              </div>
              <span className="text-[11px] text-[color:var(--theme-text-secondary)]">
                {labels.selectedCount(checkedCount)}
              </span>
            </div>

            <div className="min-h-0 flex-1">
              <ConnectionTree
                nodes={nodes}
                expandedIds={expandedSet}
                checkedIds={checkedSet}
                selectedId={selectedId}
                query={query}
                isEnglish={isEnglish}
                onToggleExpand={onToggleExpand}
                onToggleChecked={onToggleChecked}
                onSelect={onSelect}
                onContextMenu={onContextMenu}
                onBlankContextMenu={onBlankContextMenu}
                onConfigDoubleClick={(node) => onConnectNode(node.id, node.name)}
              />
            </div>
          </section>

          <section className="border-t border-[color:var(--theme-border-primary)] px-4 py-3">
            <div className="flex flex-wrap gap-2">
              <Button variant="destructive" disabled={checkedCount === 0} onClick={onDeleteSelected} className="ml-auto h-9">
                <Trash2 className="h-4 w-4" />
                {labels.deleteSelected}
              </Button>
            </div>
          </section>
        </div>
      </aside>

      <section className="min-h-0">
        <ConnectionDetailsPanel
          isEnglish={isEnglish}
          selectedNode={selectedNode}
          selectedProfile={selectedProfile}
          selectedChildrenCount={selectedChildrenCount}
          selectedDescendantsCount={selectedDescendantsCount}
          hasClipboard={hasClipboard}
          onConnect={onConnectNode}
          onEdit={onEditNode}
          onDelete={onDeleteNode}
          onAddFolder={onAddFolder}
          onAddConfig={onAddConfig}
          onCopyConfig={onCopyConfig}
          onPasteConfig={onPasteConfig}
        />
      </section>
    </div>
  );
}
