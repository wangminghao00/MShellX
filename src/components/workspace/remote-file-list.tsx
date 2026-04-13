import {
  ArrowUp,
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
import { formatFileSize, formatModified } from "@utils/file-format";
import {
  iconForFile,
  type FilePanelLabels,
} from "@models/workspace/remote-files-shared";

type RemoteFileListProps = {
  labels: FilePanelLabels;
  currentPath: string;
  pathInput: string;
  nameQuery: string;
  filteredFiles: SftpFileInfo[];
  selectedPaths: string[];
  loading: boolean;
  showCurrentDirectoryDropHint: boolean;
  onPathInputChange: (value: string) => void;
  onNameQueryChange: (value: string) => void;
  nameQueryInputRef?: RefObject<HTMLInputElement | null>;
  onNavigatePath: () => void | Promise<void>;
  onNavigateParent: () => void | Promise<void>;
  actionsDisabled: boolean;
  onRefresh: () => void | Promise<void>;
  onCreateDir: () => void | Promise<void>;
  onCreateFile: () => void | Promise<void>;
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

const FILE_LIST_GRID_TEMPLATE =
  "32px minmax(280px, 2.4fr) 96px 88px 156px 132px 116px";
const FILE_LIST_MIN_WIDTH_PX = 940;

function inferFileTypeLabel(file: SftpFileInfo, labels: FilePanelLabels) {
  if (file.isDir) {
    return labels.dirType;
  }
  const ext = file.name.split(".").pop()?.trim();
  if (ext && ext.length > 0 && ext !== file.name) {
    return ext.toUpperCase();
  }
  return labels.fileType;
}

function formatPermissionBits(permissions: number) {
  if (!Number.isFinite(permissions) || permissions <= 0) {
    return "-";
  }
  const mode = permissions & 0o777;
  const symbols = ["r", "w", "x"];
  const rwx = [6, 3, 0]
    .map((shift) =>
      symbols
        .map((symbol, index) => (((mode >> (2 - index + shift)) & 1) === 1 ? symbol : "-"))
        .join(""),
    )
    .join("");
  return `${mode.toString(8).padStart(3, "0")} ${rwx}`;
}

function formatOwnerGroup(file: SftpFileInfo) {
  if (file.uid == null && file.gid == null) {
    return "-";
  }
  return `${file.uid ?? "-"}:${file.gid ?? "-"}`;
}

export function RemoteFileList({
  labels,
  currentPath,
  pathInput,
  nameQuery,
  filteredFiles,
  selectedPaths,
  loading,
  showCurrentDirectoryDropHint,
  onPathInputChange,
  onNameQueryChange,
  nameQueryInputRef,
  onNavigatePath,
  onNavigateParent,
  actionsDisabled,
  onRefresh,
  onCreateDir,
  onCreateFile,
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
        style={{ gridTemplateColumns: FILE_LIST_GRID_TEMPLATE }}
        className={cn(
          "group relative grid h-[42px] items-center gap-2 border-b border-[color:var(--theme-border-primary)] px-3 py-2 text-xs transition-all duration-200 hover:bg-[color:var(--theme-bg-hover)]",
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
        <span className="truncate whitespace-nowrap text-[color:var(--theme-text-secondary)]">
          {file.isDir ? "-" : formatFileSize(file.size)}
        </span>
        <span className="truncate whitespace-nowrap text-[color:var(--theme-text-secondary)]">
          {inferFileTypeLabel(file, labels)}
        </span>
        <span className="truncate whitespace-nowrap text-[color:var(--theme-text-secondary)]">
          {formatModified(file.modified)}
        </span>
        <span
          className="truncate whitespace-nowrap font-mono text-[11px] text-[color:var(--theme-text-secondary)]"
          title={formatPermissionBits(file.permissions)}
        >
          {formatPermissionBits(file.permissions)}
        </span>
        <span
          className="truncate whitespace-nowrap font-mono text-[11px] text-[color:var(--theme-text-secondary)]"
          title={formatOwnerGroup(file)}
        >
          {formatOwnerGroup(file)}
        </span>
      </div>
    );
  };

  return (
    <div className="relative flex h-full min-h-0 min-w-0 flex-1 flex-col bg-transparent">
      <div className="shrink-0 rounded-none border-b border-[color:color-mix(in_srgb,var(--theme-border-primary)_62%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_14%,transparent)]">
        <div className="flex items-center justify-between px-3 py-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <div className="shrink-0 whitespace-nowrap text-[12px] font-medium text-[color:var(--theme-text-secondary)]">
              {labels.fileList}
            </div>
            <Input
              value={pathInput}
              onChange={(event) => onPathInputChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void onNavigatePath();
              }}
              placeholder={labels.path}
              style={{ height: 24 }}
              className="w-[18rem] min-w-[9.25rem] rounded-md !px-2 !py-0 text-xs"
            />
            <Input
              ref={nameQueryInputRef}
              value={nameQuery}
              onChange={(event) => onNameQueryChange(event.target.value)}
              placeholder={labels.filter}
              style={{ height: 24 }}
              className="w-[6.75rem] min-w-[6.75rem] rounded-md !px-2 !py-0 text-xs"
            />
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => void onNavigateParent()}
              disabled={actionsDisabled || currentPath === "/"}
              className="h-6 w-6 text-[11px]"
              title={labels.back}
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </Button>
            <div className="flex shrink-0 items-center gap-0.5">
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => void onCreateDir()}
                disabled={actionsDisabled}
                className="h-6 w-6 text-[11px]"
                title={labels.mkdir}
              >
                <FolderPlus className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => void onCreateFile()}
                disabled={actionsDisabled}
                className="h-6 w-6 text-[11px]"
                title={labels.mkfile}
              >
                <FilePlus className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => void onRefresh()}
                disabled={actionsDisabled}
                className="h-6 w-6 text-[11px]"
                title={labels.refresh}
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>
      </div>
      <div className="min-h-0 min-w-0 flex-1 overflow-x-auto overflow-y-hidden">
        <div
          className="flex h-full min-h-0 flex-col"
          style={{ minWidth: FILE_LIST_MIN_WIDTH_PX }}
        >
          <div className="shrink-0 border-b border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_86%,transparent)] px-3 py-1">
            <div
              style={{ gridTemplateColumns: FILE_LIST_GRID_TEMPLATE }}
              className="grid items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-[color:var(--theme-text-secondary)]"
            >
              <span aria-hidden="true" />
              <span className="truncate whitespace-nowrap">{labels.nameCol}</span>
              <span className="truncate whitespace-nowrap">{labels.sizeCol}</span>
              <span className="truncate whitespace-nowrap">{labels.typeCol}</span>
              <span className="truncate whitespace-nowrap">{labels.modifiedCol}</span>
              <span className="truncate whitespace-nowrap">{labels.permissionsCol}</span>
              <span className="truncate whitespace-nowrap">{labels.ownerGroupCol}</span>
            </div>
          </div>

      {loading ? (
        <div className="space-y-2 px-3 py-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={`file-skeleton-${index}`}
              style={{ gridTemplateColumns: FILE_LIST_GRID_TEMPLATE }}
              className="app-surface-dense grid items-center gap-2 rounded-xl px-3 py-3 animate-pulse"
            >
              <div className="mx-auto h-4 w-4 rounded bg-[color:color-mix(in_srgb,var(--theme-border-primary)_82%,transparent)]" />
              <div className="h-3.5 w-2/5 rounded bg-[color:color-mix(in_srgb,var(--theme-border-primary)_82%,transparent)]" />
              <div className="h-3.5 w-4/5 rounded bg-[color:color-mix(in_srgb,var(--theme-border-primary)_82%,transparent)]" />
              <div className="h-3.5 w-3/5 rounded bg-[color:color-mix(in_srgb,var(--theme-border-primary)_82%,transparent)]" />
              <div className="h-3.5 w-4/5 rounded bg-[color:color-mix(in_srgb,var(--theme-border-primary)_82%,transparent)]" />
              <div className="h-3.5 w-3/5 rounded bg-[color:color-mix(in_srgb,var(--theme-border-primary)_82%,transparent)]" />
              <div className="h-3.5 w-2/5 rounded bg-[color:color-mix(in_srgb,var(--theme-border-primary)_82%,transparent)]" />
            </div>
          ))}
        </div>
      ) : !loading && filteredFiles.length === 0 ? (
        <div className="flex h-full min-h-0 flex-col px-4 py-6">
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
                className="h-7 rounded-md px-2 text-xs"
              />
            </div>
          ) : null}
          <div className="flex flex-1 min-h-[150px] flex-col items-center justify-center px-4 text-center">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-[color:color-mix(in_srgb,var(--theme-border-primary)_72%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_52%,transparent)]">
              <Folder className="h-5 w-5 text-[color:color-mix(in_srgb,var(--theme-accent-primary)_72%,var(--theme-accent-secondary)_28%)]" />
            </div>
            <div className="text-sm font-medium text-[color:var(--theme-text-primary)]">
              {emptyMessage}
            </div>
          </div>
        </div>
      ) : enableVirtualization ? (
        <div className="flex min-h-0 flex-1 min-w-0 flex-col overflow-hidden">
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
                className="h-7 rounded-md px-2 text-xs"
              />
            </div>
          ) : null}
          <FixedSizeVirtualList
            className="overflow-y-auto overflow-x-hidden"
            items={filteredFiles}
            rowHeight={44}
            keyExtractor={(file) => file.path}
            renderItem={(file) => renderRow(file)}
          />
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto bg-transparent">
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
                className="mb-2 h-7 rounded-md px-2 text-xs"
              />
            </div>
          ) : null}
          {filteredFiles.map((file) => renderRow(file))}
        </div>
      )}
        </div>
      </div>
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
