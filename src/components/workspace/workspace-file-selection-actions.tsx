"use client";

import { CloudDownload, Trash2 } from "lucide-react";
import { Button } from "@components/ui/button";

type WorkspaceFileSelectionActionsProps = {
  labels: { selected: string; batchDownload: string; batchDelete: string };
  selectedCount: number;
  onBatchDownload: () => void;
  onBatchDelete: () => void;
};

export function WorkspaceFileSelectionActions({ labels, selectedCount, onBatchDownload, onBatchDelete }: WorkspaceFileSelectionActionsProps) {
  if (selectedCount <= 0) return null;
  return (
    <>
      <span className="rounded-full border border-[var(--theme-border)] px-2 py-0.5 text-[10px] text-[var(--theme-text-secondary)]">
        {selectedCount} {labels.selected}
      </span>
      <Button variant="ghost" size="sm" onClick={onBatchDownload} className="h-6 px-2 text-[11px]">
        <CloudDownload className="h-3 w-3" />
        {labels.batchDownload}
      </Button>
      <Button variant="ghost" size="sm" onClick={onBatchDelete} className="h-6 px-2 text-[11px] text-[color:var(--theme-error)]">
        <Trash2 className="h-3 w-3" />
        {labels.batchDelete}
      </Button>
    </>
  );
}
