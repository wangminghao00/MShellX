"use client";

import { Button } from "@components/ui/button";
import { useI18n } from "@hooks/app/use-i18n";

type WorkspaceFilePanelStateCardProps = {
  isEnglish: boolean;
  mode: "empty-session" | "load-error";
  message?: string;
  onPrimaryAction?: () => void;
  onSecondaryAction?: () => void;
  onTertiaryAction?: () => void;
};

export function WorkspaceFilePanelStateCard({
  mode,
  message,
  onPrimaryAction,
  onSecondaryAction,
  onTertiaryAction,
}: WorkspaceFilePanelStateCardProps) {
  const { t } = useI18n();
  if (mode === "empty-session") {
    return (
      <div className="flex h-full items-center justify-center px-4 py-4">
        <div className="app-surface-card flex max-w-md flex-col gap-3 rounded-[18px] px-5 py-5 text-center">
          <div className="text-sm font-medium text-[var(--theme-text-primary)]">
            {t("workspaceFilePanelState.emptyTitle")}
          </div>
          <div className="text-xs text-[var(--theme-text-secondary)]">
            {t("workspaceFilePanelState.emptyDesc")}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {onPrimaryAction ? (
              <Button type="button" size="sm" className="h-8 rounded-full px-3" onClick={onPrimaryAction}>
                {t("workspaceFilePanelState.reconnect")}
              </Button>
            ) : null}
            {onSecondaryAction ? (
              <Button type="button" size="sm" variant="secondary" className="h-8 rounded-full px-3" onClick={onSecondaryAction}>
                {t("workspaceFilePanelState.openConnections")}
              </Button>
            ) : null}
            {onTertiaryAction ? (
              <Button type="button" size="sm" variant="ghost" className="h-8 rounded-full px-3" onClick={onTertiaryAction}>
                {t("workspaceFilePanelState.newConnection")}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full items-center justify-center px-4 py-4">
      <div className="flex max-w-md flex-col gap-3 rounded-[18px] border border-[color:color-mix(in_srgb,var(--theme-error)_36%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-error)_12%,var(--theme-bg-secondary)_88%)] px-5 py-5 text-center shadow-[var(--app-panel-shadow)] backdrop-blur-xl">
        <div className="text-sm font-medium text-[color:var(--theme-error)]">
          {t("workspaceFilePanelState.errorTitle")}
        </div>
        <div className="text-xs text-[color:color-mix(in_srgb,var(--theme-error)_82%,var(--theme-text-secondary)_18%)]">
          {message || t("workspaceFilePanelState.errorFallback")}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {onPrimaryAction ? (
            <Button type="button" size="sm" className="h-8 rounded-full px-3" onClick={onPrimaryAction}>
              {t("workspaceFilePanelState.retry")}
            </Button>
          ) : null}
          {onSecondaryAction ? (
            <Button type="button" size="sm" variant="secondary" className="h-8 rounded-full px-3" onClick={onSecondaryAction}>
              {t("workspaceFilePanelState.reconnectSession")}
            </Button>
          ) : null}
          {onTertiaryAction ? (
            <Button type="button" size="sm" variant="ghost" className="h-8 rounded-full px-3" onClick={onTertiaryAction}>
              {t("workspaceFilePanelState.openConnections")}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
