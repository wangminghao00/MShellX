"use client";

import { Button } from "@components/ui/button";
import type { buildWorkspaceFilePanelLabels } from "@models/workspace/workspace-file-panel-labels";
import {
  WorkspaceTerminalCommandStrip,
  type WorkspaceTerminalCommandStripProps,
} from "./workspace-terminal-command-strip";

type WorkspaceFilePanelLabels = ReturnType<typeof buildWorkspaceFilePanelLabels>;

type WorkspaceFilePanelToolbarProps = {
  labels: WorkspaceFilePanelLabels;
  panelMode: "files" | "scripts";
  setPanelMode: (mode: "files" | "scripts") => void;
  terminalCommandStripProps?: WorkspaceTerminalCommandStripProps | null;
};

export function WorkspaceFilePanelToolbar({
  labels,
  panelMode,
  setPanelMode,
  terminalCommandStripProps,
}: WorkspaceFilePanelToolbarProps) {
  return (
    <div className="app-surface-dense flex shrink-0 flex-col gap-1 rounded-none border-x-0 border-t-0 bg-transparent px-3 py-1.5 shadow-none">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <div className="inline-flex items-center gap-1">
          <Button
            type="button"
            size="sm"
            variant={panelMode === "files" ? "secondary" : "ghost"}
            className={[
              "h-6 min-w-[60px] rounded-md px-2 text-[11px] shadow-none",
              panelMode === "files"
                ? "border border-[color:color-mix(in_srgb,var(--theme-border-primary)_44%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_18%,transparent)]"
                : "border border-transparent bg-transparent",
            ].join(" ")}
            onClick={() => setPanelMode("files")}
          >
            {labels.filesTab}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={panelMode === "scripts" ? "secondary" : "ghost"}
            className={[
              "h-6 min-w-[60px] rounded-md px-2 text-[11px] shadow-none",
              panelMode === "scripts"
                ? "border border-[color:color-mix(in_srgb,var(--theme-border-primary)_44%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_18%,transparent)]"
                : "border border-transparent bg-transparent",
            ].join(" ")}
            onClick={() => setPanelMode("scripts")}
          >
            {labels.scriptsTab}
          </Button>
        </div>

        {terminalCommandStripProps ? (
          <div className="ml-auto flex min-w-0 flex-1 justify-end">
            <WorkspaceTerminalCommandStrip
              {...terminalCommandStripProps}
              className="max-w-full"
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
