"use client";

import { ArrowLeftRight } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@components/ui/dialog";
import { useI18n } from "@hooks/app/use-i18n";
import { WorkspacePortForwardPanel } from "./workspace-port-forward-panel";

type WorkspacePortForwardDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isEnglish: boolean;
  sessionId?: string;
  connectionName?: string;
  connectionIp?: string;
};

export function WorkspacePortForwardDialog({
  open,
  onOpenChange,
  isEnglish,
  sessionId,
  connectionName,
  connectionIp,
}: WorkspacePortForwardDialogProps) {
  const { t } = useI18n();
  const subtitle = connectionName && connectionIp
    ? `${connectionName} / ${connectionIp}`
    : connectionName || connectionIp || "-";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="app-surface-overlay flex max-w-none flex-col overflow-hidden rounded-[18px] p-0 text-[color:var(--theme-text-primary)]"
        style={{
          width: "calc((100vw - 2rem) / 2)",
          maxWidth: "calc((100vw - 2rem) / 2)",
          height: "34.666rem",
        }}
      >
        <div className="border-b border-[color:var(--theme-border-primary)] px-3 py-2.5">
          <DialogTitle className="flex items-center gap-2 text-sm font-semibold">
            <ArrowLeftRight className="h-4 w-4 text-[var(--theme-accent-primary)]" />
            {t("workspaceForward.dialogTitle")}
          </DialogTitle>
          <DialogDescription className="mt-1 text-xs text-[color:var(--theme-text-secondary)]">
            {subtitle}
          </DialogDescription>
        </div>
        <div className="min-h-0 flex-1 p-3">
          <WorkspacePortForwardPanel
            key={sessionId ?? "no-session"}
            isEnglish={isEnglish}
            sessionId={sessionId}
            embedded
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
