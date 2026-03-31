"use client";

import { CloudDownload, FileText, Folder, Info, Pencil, RefreshCw, Save, Trash2, X } from "lucide-react";
import { createPortal } from "react-dom";
import { Button } from "@components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@components/ui/dialog";
import type { SftpFileInfo } from "@models/runtime/sftp";

const CONTEXT_MENU_MARGIN = 12;
const TREE_CONTEXT_MENU_WIDTH = 176;
const FILE_CONTEXT_MENU_WIDTH = 160;
const TREE_CONTEXT_MENU_HEIGHT_ROOT = 118;
const TREE_CONTEXT_MENU_HEIGHT_NODE = 188;

function getViewportConstrainedPosition(
  x: number,
  y: number,
  width: number,
  height: number,
) {
  if (typeof window === "undefined") {
    return { left: x, top: y };
  }

  const maxLeft = Math.max(CONTEXT_MENU_MARGIN, window.innerWidth - width - CONTEXT_MENU_MARGIN);
  const maxTop = Math.max(CONTEXT_MENU_MARGIN, window.innerHeight - height - CONTEXT_MENU_MARGIN);

  return {
    left: Math.min(Math.max(x, CONTEXT_MENU_MARGIN), maxLeft),
    top: Math.min(Math.max(y, CONTEXT_MENU_MARGIN), maxTop),
  };
}

type Labels = {
  editorTitle: string;
  editorSave: string;
  editorClose: string;
  editorUnsaved: string;
  open: string;
  refreshFolder: string;
  createInside: string;
  rename: string;
  remove: string;
  download: string;
  info: string;
};

type RemoteFileEditorState = {
  path: string;
  name: string;
  content: string;
  dirty: boolean;
  loading: boolean;
  saving: boolean;
};

type RemoteEditorOverlayProps = {
  labels: Labels;
  remoteFileEditor: RemoteFileEditorState;
  onSave: () => void;
  onClose: () => void;
  onChange: (value: string) => void;
};

export function RemoteEditorOverlay({ labels, remoteFileEditor, onSave, onClose, onChange }: RemoteEditorOverlayProps) {
  return (
    <Dialog open onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent
        showClose={false}
        className="h-[min(76vh,720px)] w-[min(94vw,1080px)] max-w-none overflow-hidden p-0 text-[color:var(--theme-text-primary)]"
      >
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex items-center gap-2 border-b border-[color:var(--theme-border-primary)] px-4 py-3">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <FileText className="h-4 w-4 shrink-0 text-[var(--theme-accent-primary)]" />
              <div className="min-w-0">
                <DialogTitle className="truncate text-sm font-medium">
                  {labels.editorTitle} · {remoteFileEditor.name}
                </DialogTitle>
                <DialogDescription className="truncate text-[11px]">
                  {remoteFileEditor.path}
                  {remoteFileEditor.dirty ? ` · ${labels.editorUnsaved}` : ""}
                </DialogDescription>
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onSave}
              disabled={remoteFileEditor.loading || remoteFileEditor.saving || !remoteFileEditor.dirty}
              className="h-8 px-2.5 text-[11px]"
              title={labels.editorSave}
            >
              <Save className="h-3.5 w-3.5" />
              {labels.editorSave}
            </Button>
            <Button type="button" variant="ghost" size="icon-sm" onClick={onClose} className="h-8 w-8" title={labels.editorClose}>
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
          <textarea
            value={remoteFileEditor.content}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={(event) => {
              if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
                event.preventDefault();
                if (remoteFileEditor.loading || remoteFileEditor.saving) return;
                onSave();
              }
            }}
            readOnly={remoteFileEditor.loading || remoteFileEditor.saving}
            className="min-h-0 flex-1 resize-none bg-transparent px-4 py-3 text-xs leading-6 text-[var(--theme-text-primary)] outline-none"
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

type TreeContextMenuProps = {
  labels: Labels;
  treeContextMenu: { x: number; y: number; path: string };
  onOpenPath: (path: string) => void;
  onRefreshPath: (path: string) => void;
  onCreateInside: (path: string) => void;
  onRenamePath: (path: string) => void;
  onDeletePath: (path: string) => void;
};

export function TreeContextMenu({ labels, treeContextMenu, onOpenPath, onRefreshPath, onCreateInside, onRenamePath, onDeletePath }: TreeContextMenuProps) {
  if (typeof document === "undefined") {
    return null;
  }

  const position = getViewportConstrainedPosition(
    treeContextMenu.x,
    treeContextMenu.y,
    TREE_CONTEXT_MENU_WIDTH,
    treeContextMenu.path === "/" ? TREE_CONTEXT_MENU_HEIGHT_ROOT : TREE_CONTEXT_MENU_HEIGHT_NODE,
  );

  return createPortal(
    <div
      className="app-surface-floating fixed z-[80] min-w-40 rounded-xl p-1.5"
      style={{ left: position.left, top: position.top }}
      onMouseDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.stopPropagation()}
    >
      <Button variant="ghost" size="sm" onClick={() => onOpenPath(treeContextMenu.path)} className="h-8 w-full justify-start px-2 text-xs">
        <Folder className="h-3.5 w-3.5" />
        {labels.open}
      </Button>
      <Button variant="ghost" size="sm" onClick={() => onRefreshPath(treeContextMenu.path)} className="h-8 w-full justify-start px-2 text-xs">
        <RefreshCw className="h-3.5 w-3.5" />
        {labels.refreshFolder}
      </Button>
      <Button variant="ghost" size="sm" onClick={() => onCreateInside(treeContextMenu.path)} className="h-8 w-full justify-start px-2 text-xs">
        <Folder className="h-3.5 w-3.5" />
        {labels.createInside}
      </Button>
      {treeContextMenu.path !== "/" ? (
        <Button variant="ghost" size="sm" onClick={() => onRenamePath(treeContextMenu.path)} className="h-8 w-full justify-start px-2 text-xs">
          <Pencil className="h-3.5 w-3.5" />
          {labels.rename}
        </Button>
      ) : null}
      {treeContextMenu.path !== "/" ? (
        <Button variant="ghost" size="sm" onClick={() => onDeletePath(treeContextMenu.path)} className="h-8 w-full justify-start px-2 text-xs text-[color:var(--theme-error)]">
          <Trash2 className="h-3.5 w-3.5" />
          {labels.remove}
        </Button>
      ) : null}
    </div>,
    document.body
  );
}

type FileContextMenuProps = {
  labels: Labels;
  contextMenu: { x: number; y: number; file: SftpFileInfo };
  showSelectedActions: boolean;
  onOpen: (file: SftpFileInfo) => void;
  onDownload: (file: SftpFileInfo) => void;
  onBatchDownload: () => void;
  onStat: (file: SftpFileInfo) => void;
  onRename: (file: SftpFileInfo) => void;
  onDelete: (file: SftpFileInfo) => void;
  onBatchDelete: () => void;
  onClose: () => void;
};

function getFileContextMenuHeight(file: SftpFileInfo, showSelectedActions: boolean) {
  const itemCount = 4 + (file.isDir ? 0 : 1) + (showSelectedActions ? 2 : 0);
  const dividerHeight = showSelectedActions ? 10 : 0;
  return 12 + itemCount * 32 + dividerHeight;
}

export function FileContextMenu({
  labels,
  contextMenu,
  showSelectedActions,
  onOpen,
  onDownload,
  onBatchDownload,
  onStat,
  onRename,
  onDelete,
  onBatchDelete,
  onClose,
}: FileContextMenuProps) {
  if (typeof document === "undefined") {
    return null;
  }

  const position = getViewportConstrainedPosition(
    contextMenu.x,
    contextMenu.y,
    FILE_CONTEXT_MENU_WIDTH,
    getFileContextMenuHeight(contextMenu.file, showSelectedActions),
  );

  const runAction = (action: () => void) => {
    onClose();
    action();
  };

  return createPortal(
    <div
      className="app-surface-floating fixed z-[80] min-w-36 rounded-xl p-1.5"
      style={{ left: position.left, top: position.top }}
      onMouseDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.stopPropagation()}
    >
      {showSelectedActions ? (
        <>
          <Button variant="ghost" size="sm" onClick={() => runAction(onBatchDownload)} className="h-8 w-full justify-start px-2 text-xs">
            <CloudDownload className="h-3.5 w-3.5" />
            {labels.download}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => runAction(onBatchDelete)} className="h-8 w-full justify-start px-2 text-xs text-[color:var(--theme-error)]">
            <Trash2 className="h-3.5 w-3.5" />
            {labels.remove}
          </Button>
          <div className="mx-1 my-1 h-px bg-[color:color-mix(in_srgb,var(--theme-border-primary)_72%,transparent)]" />
        </>
      ) : null}
      <Button variant="ghost" size="sm" onClick={() => runAction(() => onOpen(contextMenu.file))} className="h-8 w-full justify-start px-2 text-xs">
        {contextMenu.file.isDir ? <Folder className="h-3.5 w-3.5" /> : <FileText className="h-3.5 w-3.5" />}
        {labels.open}
      </Button>
      {!showSelectedActions && !contextMenu.file.isDir ? (
        <Button variant="ghost" size="sm" onClick={() => runAction(() => onDownload(contextMenu.file))} className="h-8 w-full justify-start px-2 text-xs">
          <CloudDownload className="h-3.5 w-3.5" />
          {labels.download}
        </Button>
      ) : null}
      <Button variant="ghost" size="sm" onClick={() => runAction(() => onStat(contextMenu.file))} className="h-8 w-full justify-start px-2 text-xs">
        <Info className="h-3.5 w-3.5" />
        {labels.info}
      </Button>
      <Button variant="ghost" size="sm" onClick={() => runAction(() => onRename(contextMenu.file))} className="h-8 w-full justify-start px-2 text-xs">
        <Pencil className="h-3.5 w-3.5" />
        {labels.rename}
      </Button>
      {!showSelectedActions ? (
        <Button variant="ghost" size="sm" onClick={() => runAction(() => onDelete(contextMenu.file))} className="h-8 w-full justify-start px-2 text-xs text-[color:var(--theme-error)]">
          <Trash2 className="h-3.5 w-3.5" />
          {labels.remove}
        </Button>
      ) : null}
    </div>,
    document.body
  );
}
