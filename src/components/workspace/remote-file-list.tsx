import {
  CheckSquare,
  FilePlus,
  Folder,
  FolderPlus,
  RefreshCw,
  Square,
} from "lucide-react";
import type { RefObject } from "react";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";
import { FixedSizeVirtualList } from "@components/ui/fixed-size-virtual-list";
import type { SftpFileInfo } from "@models/runtime/sftp";
import { cn } from "@utils/cn";
import {
  formatFileSize,
  formatModified,
  iconForFile,
  sortIndicator,
  type FilePanelLabels,
  type SortKey,
} from "@models/workspace/remote-files-shared";

type RemoteFileListProps = {
  labels: FilePanelLabels;
  pathInput: string;
  nameQuery: string;
  filteredFiles: SftpFileInfo[];
  selectedPaths: string[];
  loading: boolean;
  sortKey: SortKey;
  sortAsc: boolean;
  selectedCount: number;
  allVisibleSelected: boolean;
  showCurrentDirectoryDropHint: boolean;
  onSortChange: (key: SortKey) => void;
  onPathInputChange: (value: string) => void;
  onNameQueryChange: (value: string) => void;
  nameQueryInputRef?: RefObject<HTMLInputElement | null>;
  onNavigatePath: () => void | Promise<void>;
  actionsDisabled: boolean;
  onRefresh: () => void | Promise<void>;
  onCreateDir: () => void | Promise<void>;
  onCreateFile: () => void | Promise<void>;
  onToggleSelectAllVisible: () => void;
  onToggleSelected: (path: string) => void;
  onOpenFile: (file: SftpFileInfo) => void | Promise<void>;
  onOpenContextMenu: (args: { x: number; y: number; file: SftpFileInfo }) => void;
  emptyMessage: string;
  inlineDraft: {
    kind: "folder" | "file";
    basePath: string;
    value: string;
  } | null;
  onInlineDraftChange: (value: string) => void;
  onInlineDraftCommit: () => void;
  onInlineDraftCancel: () => void;
};

export function RemoteFileList({
  labels,
  pathInput,
  nameQuery,
  filteredFiles,
  selectedPaths,
  loading,
  sortKey,
  sortAsc,
  selectedCount,
  allVisibleSelected,
  showCurrentDirectoryDropHint,
  onSortChange,
  onPathInputChange,
  onNameQueryChange,
  nameQueryInputRef,
  onNavigatePath,
  actionsDisabled,
  onRefresh,
  onCreateDir,
  onCreateFile,
  onToggleSelectAllVisible,
  onToggleSelected,
  onOpenFile,
  onOpenContextMenu,
  emptyMessage,
  inlineDraft,
  onInlineDraftChange,
  onInlineDraftCommit,
  onInlineDraftCancel,
}: RemoteFileListProps) {
  const enableVirtualization = filteredFiles.length > 100;

  const renderRow = (file: SftpFileInfo) => {
    const Icon = iconForFile(file);
    const isSelected = selectedPaths.includes(file.path);

    return (
      <div
        key={file.path}
        onContextMenu={(event) => {
          event.preventDefault();
          onOpenContextMenu({ x: event.clientX, y: event.clientY, file });
        }}
        onDoubleClick={() => void onOpenFile(file)}
        className={cn(
          "group relative grid h-[42px] grid-cols-[32px_minmax(220px,2fr)_120px_160px] items-center gap-2 border-b border-[color:var(--theme-border-primary)] px-3 py-2 text-xs transition-all duration-200 hover:bg-[color:var(--theme-bg-hover)]",
          isSelected
            ? "bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_10%,var(--theme-bg-secondary))]"
            : "",
        )}
      >
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => onToggleSelected(file.path)}
          className="flex h-auto w-auto items-center justify-center p-0"
        >
          {isSelected ? (
            <CheckSquare className="h-4 w-4 text-[var(--theme-accent-primary)]" />
          ) : (
            <Square className="h-4 w-4 text-[color:var(--theme-text-secondary)]" />
          )}
        </Button>
        <div
          className="flex min-w-0 items-center gap-2"
          title={file.isDir ? labels.openFolder : file.name}
        >
          <Icon
            className={cn(
              "h-4 w-4 shrink-0 transition-transform duration-150",
              file.isDir
                ? "text-[color:color-mix(in_srgb,var(--theme-accent-primary)_72%,var(--theme-accent-secondary)_28%)]"
                : "text-[color:var(--theme-text-secondary)]",
            )}
          />
          <span className="truncate text-[color:var(--theme-text-primary)]">
            {file.name}
          </span>
        </div>
        <span className="text-[color:var(--theme-text-secondary)]">
          {file.isDir ? "-" : formatFileSize(file.size)}
        </span>
        <span className="text-[color:var(--theme-text-secondary)]">
          {formatModified(file.modified)}
        </span>
      </div>
    );
  };

  return (
    <div className="relative flex min-h-0 flex-col bg-transparent">
      <div className="app-surface-dense shrink-0 rounded-none border-x-0 border-t-0">
        <div className="flex items-center justify-between px-3 py-2">
          <div className="flex items-center gap-2">
            <div className="text-[11px] font-medium uppercase tracking-[0.18em] text-[color:var(--theme-text-secondary)]">
              {labels.fileList}
            </div>
            {selectedCount > 0 ? (
              <span className="rounded-full border border-[color:color-mix(in_srgb,var(--theme-accent-primary)_35%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_12%,transparent)] px-1.5 py-0.5 text-[10px] text-[color:var(--theme-text-primary)]">
                {selectedCount} {labels.selected}
              </span>
            ) : null}
          </div>
          <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
            <Input
              value={pathInput}
              onChange={(event) => onPathInputChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void onNavigatePath();
              }}
              placeholder={labels.path}
              className="h-8 min-w-[14rem] flex-1 rounded-md px-2 text-xs"
            />
            <Input
              ref={nameQueryInputRef}
              value={nameQuery}
              onChange={(event) => onNameQueryChange(event.target.value)}
              placeholder={labels.filter}
              className="h-8 min-w-[10rem] rounded-md px-2 text-xs"
            />
            <div className="flex shrink-0 items-center gap-1">
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => void onCreateDir()}
                disabled={actionsDisabled}
                className="h-7 w-7 text-[11px]"
                title={labels.mkdir}
              >
                <FolderPlus className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => void onCreateFile()}
                disabled={actionsDisabled}
                className="h-7 w-7 text-[11px]"
                title={labels.mkfile}
              >
                <FilePlus className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => void onRefresh()}
                disabled={actionsDisabled}
                className="h-7 w-7 text-[11px]"
                title={labels.refresh}
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>
        <div className="grid shrink-0 grid-cols-[32px_minmax(220px,2fr)_120px_160px] items-center gap-2 px-3 py-2 text-[10px] tracking-wide text-[color:var(--theme-text-secondary)]">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onToggleSelectAllVisible}
            className="flex h-auto w-auto items-center justify-center p-0"
          >
            {allVisibleSelected ? (
              <CheckSquare className="h-4 w-4" />
            ) : (
              <Square className="h-4 w-4" />
            )}
          </Button>
          <Button
            variant="ghost"
            onClick={() => onSortChange("name")}
            className="flex h-auto items-center justify-start p-0 text-left transition-colors hover:text-[color:var(--theme-text-primary)]"
          >
            {labels.nameCol}
            {sortIndicator(sortKey === "name", sortAsc)}
          </Button>
          <Button
            variant="ghost"
            onClick={() => onSortChange("size")}
            className="flex h-auto items-center justify-start p-0 text-left transition-colors hover:text-[color:var(--theme-text-primary)]"
          >
            {labels.sizeCol}
            {sortIndicator(sortKey === "size", sortAsc)}
          </Button>
          <Button
            variant="ghost"
            onClick={() => onSortChange("modified")}
            className="flex h-auto items-center justify-start p-0 text-left transition-colors hover:text-[color:var(--theme-text-primary)]"
          >
            {labels.modifiedCol}
            {sortIndicator(sortKey === "modified", sortAsc)}
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-2 px-3 py-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={`file-skeleton-${index}`}
              className="app-surface-dense grid grid-cols-[32px_minmax(220px,2fr)_120px_160px] items-center gap-2 rounded-xl px-3 py-3 animate-pulse"
            >
              <div className="mx-auto h-4 w-4 rounded bg-[color:color-mix(in_srgb,var(--theme-border-primary)_82%,transparent)]" />
              <div className="h-3.5 w-2/5 rounded bg-[color:color-mix(in_srgb,var(--theme-border-primary)_82%,transparent)]" />
              <div className="h-3.5 w-3/5 rounded bg-[color:color-mix(in_srgb,var(--theme-border-primary)_82%,transparent)]" />
              <div className="h-3.5 w-4/5 rounded bg-[color:color-mix(in_srgb,var(--theme-border-primary)_82%,transparent)]" />
            </div>
          ))}
        </div>
      ) : !loading && filteredFiles.length === 0 ? (
        <div className="px-4 py-6">
          {inlineDraft ? (
            <div className="app-surface-dense mb-3 rounded-xl border border-[color:var(--theme-border-primary)] px-3 py-2">
              <div className="mb-1 text-[10px] text-[color:var(--theme-text-secondary)]">
                {inlineDraft.basePath}
              </div>
              <Input
                value={inlineDraft.value}
                autoFocus
                onChange={(event) => onInlineDraftChange(event.target.value)}
                onBlur={onInlineDraftCommit}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    onInlineDraftCommit();
                    return;
                  }
                  if (event.key === "Escape") {
                    event.preventDefault();
                    onInlineDraftCancel();
                  }
                }}
                className="h-8 rounded-md px-2 text-xs"
              />
            </div>
          ) : null}
          <div className="app-surface-card rounded-2xl border-dashed px-4 py-6 text-center">
            <div className="app-surface-dense mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border-transparent shadow-none">
              <Folder className="h-5 w-5 text-[color:color-mix(in_srgb,var(--theme-accent-primary)_72%,var(--theme-accent-secondary)_28%)]" />
            </div>
            <div className="text-sm font-medium text-[color:var(--theme-text-primary)]">
              {emptyMessage}
            </div>
          </div>
        </div>
      ) : enableVirtualization ? (
        <div className="min-h-0 flex-1 overflow-hidden">
          {inlineDraft ? (
            <div className="app-surface-dense mx-3 mt-3 rounded-xl border border-[color:var(--theme-border-primary)] px-3 py-2">
              <div className="mb-1 text-[10px] text-[color:var(--theme-text-secondary)]">
                {inlineDraft.basePath}
              </div>
              <Input
                value={inlineDraft.value}
                autoFocus
                onChange={(event) => onInlineDraftChange(event.target.value)}
                onBlur={onInlineDraftCommit}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    onInlineDraftCommit();
                    return;
                  }
                  if (event.key === "Escape") {
                    event.preventDefault();
                    onInlineDraftCancel();
                  }
                }}
                className="h-8 rounded-md px-2 text-xs"
              />
            </div>
          ) : null}
          <FixedSizeVirtualList
            items={filteredFiles}
            rowHeight={44}
            keyExtractor={(file) => file.path}
            renderItem={(file) => renderRow(file)}
          />
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto bg-transparent">
          {inlineDraft ? (
            <div className="app-surface-dense mx-3 mt-3 rounded-xl border border-[color:var(--theme-border-primary)] px-3 py-2">
              <div className="mb-1 text-[10px] text-[color:var(--theme-text-secondary)]">
                {inlineDraft.basePath}
              </div>
              <Input
                value={inlineDraft.value}
                autoFocus
                onChange={(event) => onInlineDraftChange(event.target.value)}
                onBlur={onInlineDraftCommit}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    onInlineDraftCommit();
                    return;
                  }
                  if (event.key === "Escape") {
                    event.preventDefault();
                    onInlineDraftCancel();
                  }
                }}
                className="mb-2 h-8 rounded-md px-2 text-xs"
              />
            </div>
          ) : null}
          {filteredFiles.map((file) => renderRow(file))}
        </div>
      )}
      {showCurrentDirectoryDropHint ? (
        <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden rounded-none border border-[color:color-mix(in_srgb,var(--theme-accent-primary)_24%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_8%,var(--theme-bg-secondary)_92%)] backdrop-blur-sm">
          <div className="flex h-full items-center justify-center px-6 text-center">
            <div className="rounded-2xl border border-[color:color-mix(in_srgb,var(--theme-accent-primary)_26%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_84%,transparent)] px-4 py-3 text-xs font-medium text-[var(--theme-text-primary)] shadow-[var(--app-panel-shadow)]">
              {labels.dropIntoCurrentFolderHint}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
