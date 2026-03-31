import { Folder, LoaderCircle } from "lucide-react";
import { cn } from "@utils/cn";
import type {
  DirectoryNode,
  FilePanelLabels,
} from "@models/workspace/remote-files-shared";
import { FixedSizeVirtualList } from "@components/ui/fixed-size-virtual-list";

type RemoteFileTreeProps = {
  labels: FilePanelLabels;
  directoryTree: Record<string, DirectoryNode>;
  expandedDirectories: string[];
  visibleDirectoryPaths: string[];
  currentPath: string;
  dragTargetPath: string | null;
  onDragTargetChange: (path: string | null) => void;
  onDropFilesToDirectory: (path: string, files: FileList | null) => void;
  onToggleDirectory: (path: string) => void | Promise<void>;
  onNavigate: (path: string) => void | Promise<void>;
  onOpenContextMenu: (args: { x: number; y: number; path: string }) => void;
};

export function RemoteFileTree({
  labels,
  directoryTree,
  expandedDirectories,
  visibleDirectoryPaths,
  currentPath,
  dragTargetPath,
  onDragTargetChange,
  onDropFilesToDirectory,
  onToggleDirectory,
  onNavigate,
  onOpenContextMenu,
}: RemoteFileTreeProps) {
  const enableVirtualization = visibleDirectoryPaths.length > 100;
  const TREE_INDENT = 12;
  const TREE_DISCLOSURE_SLOT = 14;

  const renderRow = (path: string) => {
    const node = directoryTree[path];
    if (!node) return null;
    const depth = path === "/" ? 0 : path.split("/").filter(Boolean).length;
    const isExpanded = expandedDirectories.includes(path);
    const isActive = currentPath === path;
    const isDragTarget = dragTargetPath === path;
    const hasChildren = node.children.length > 0 || !node.loaded;

    return (
      <div
        key={path}
        className="group relative"
        onContextMenu={(event) => {
          event.preventDefault();
          onOpenContextMenu({ x: event.clientX, y: event.clientY, path });
        }}
        onDragOver={(event) => {
          if (!Array.from(event.dataTransfer.types).includes("Files")) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
          onDragTargetChange(path);
        }}
        onDragLeave={(event) => {
          if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
          onDragTargetChange(null);
        }}
        onDrop={(event) => {
          if (!Array.from(event.dataTransfer.types).includes("Files")) return;
          event.preventDefault();
          event.stopPropagation();
          onDragTargetChange(null);
          onDropFilesToDirectory(path, event.dataTransfer.files);
        }}
      >
        <div
          className={cn(
            "relative flex h-7 items-center rounded-md pr-2 text-xs transition-all duration-200 hover:bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_72%,transparent)]",
            isDragTarget
              ? "z-10 scale-[1.01] border border-[color:color-mix(in_srgb,var(--theme-accent-primary)_36%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_14%,var(--theme-bg-secondary))] shadow-[0_8px_24px_color-mix(in_srgb,var(--theme-accent-primary)_16%,transparent)]"
              : "",
            isActive
              ? "bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_8%,var(--theme-bg-secondary))] text-[color:var(--theme-text-primary)]"
              : "text-[color:var(--theme-text-secondary)]",
          )}
          style={{ paddingLeft: `${8 + depth * TREE_INDENT}px` }}
          data-sftp-drop-target="dir"
          data-sftp-drop-path={path}
        >
          <button
            type="button"
            onClick={() => void onToggleDirectory(path)}
            className="flex h-[14px] shrink-0 items-center justify-center rounded-sm border-0 bg-transparent p-0 text-[color:color-mix(in_srgb,var(--theme-text-secondary)_90%,transparent)] outline-none transition hover:text-[color:var(--theme-text-primary)]"
            style={{ width: `${TREE_DISCLOSURE_SLOT}px` }}
          >
            {node.loading ? (
              <LoaderCircle className="h-[9px] w-[9px] animate-spin" strokeWidth={1.6} />
            ) : hasChildren ? (
              <svg
                viewBox="0 0 10 10"
                aria-hidden="true"
                className={cn("h-[7px] w-[7px] transition-transform", isExpanded ? "rotate-90" : "")}
              >
                <path
                  d="M3 2.25L7 5L3 7.75"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ) : (
              <span className="block h-[7px] w-[7px]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => void onNavigate(path)}
            className="flex min-w-0 flex-1 items-center justify-start gap-1.5 border-0 bg-transparent p-0 text-left font-normal text-inherit outline-none"
          >
            <Folder
              className={cn(
                "h-3.5 w-3.5 shrink-0 transition-transform duration-150",
                isActive
                  ? "text-[var(--theme-accent-primary)]"
                  : "text-[color:color-mix(in_srgb,var(--theme-accent-primary)_72%,var(--theme-accent-secondary)_28%)]",
                isDragTarget ? "scale-110 text-[var(--theme-accent-primary)]" : "",
              )}
            />
            <span className="truncate text-[13px] font-normal leading-none tracking-[0.01em]">
              {path === "/" ? "/" : node.name}
            </span>
          </button>

          {isDragTarget ? (
            <div className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded-full border border-[color:color-mix(in_srgb,var(--theme-accent-primary)_28%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_14%,var(--theme-bg-secondary)_86%)] px-2 py-0.5 text-[10px] font-medium text-[var(--theme-accent-primary)] shadow-[var(--app-panel-shadow)]">
              {labels.dropIntoFolderHint}
            </div>
          ) : null}

        </div>
      </div>
    );
  };

  return (
    <aside className="app-surface-dense flex min-h-0 flex-col overflow-hidden rounded-none border-y-0 border-l-0 py-3 pr-2 pl-0">
      {visibleDirectoryPaths.length === 1 &&
      (directoryTree["/"]?.children.length ?? 0) === 0 &&
      !directoryTree["/"]?.loading ? (
        <div className="py-3 pr-2 pl-0 text-xs text-[color:var(--theme-text-secondary)]">
          {labels.treeEmpty}
        </div>
      ) : enableVirtualization ? (
        <FixedSizeVirtualList
          items={visibleDirectoryPaths}
          rowHeight={34}
          keyExtractor={(path) => path}
          renderItem={(path) => renderRow(path)}
        />
      ) : (
        <div className="min-h-0 flex-1 overflow-auto">
          <div className="space-y-0.5">{visibleDirectoryPaths.map((path) => renderRow(path))}</div>
        </div>
      )}
    </aside>
  );
}
