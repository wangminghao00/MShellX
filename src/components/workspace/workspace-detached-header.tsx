"use client";

import { useMemo } from "react";
import { useI18n } from "@hooks/app/use-i18n";
import { WindowSessionHeaderShell } from "@components/window/window-session-header-shell";
import { useWorkspaceLaunchStore } from "@stores/workspace/use-workspace-launch-store";
import { useWorkspaceStore } from "@stores/workspace/use-workspace-store";

function normalizeStateLabel(state: string | undefined, transferState: string | undefined) {
  if (transferState === "failedRecovering") {
    return "failedRecovering";
  }
  if (transferState === "transferring") {
    return "transferring";
  }
  return state ?? "idle";
}

export function WorkspaceDetachedHeader() {
  const { t } = useI18n();
  const terminals = useWorkspaceStore((state) => state.terminals);
  const activeTerminalId = useWorkspaceStore((state) => state.activeTerminalId);
  const launchContext = useWorkspaceLaunchStore((state) => state.context);

  const activeTerminal = useMemo(() => {
    if (activeTerminalId !== null) {
      return terminals.find((terminal) => terminal.id === activeTerminalId) ?? null;
    }
    return terminals[0] ?? null;
  }, [activeTerminalId, terminals]);

  const headline = useMemo(() => {
    const fallbackLabel = t("workspace.detachedWindow");
    if (activeTerminal) {
      const name = activeTerminal.nodeName?.trim() || fallbackLabel;
      const endpoint = activeTerminal.nodeIp?.trim();
      return endpoint ? `${endpoint} (${name})` : name;
    }
    if (launchContext?.kind === "openConnectionInNewProcess") {
      const name = launchContext.nodeName.trim() || fallbackLabel;
      const endpoint = launchContext.nodeIp?.trim();
      return endpoint ? `${endpoint} (${name})` : name;
    }
    return fallbackLabel;
  }, [activeTerminal, launchContext, t]);

  const statsItems = useMemo(() => {
    const protocol = activeTerminal?.protocol?.toUpperCase() ?? t("workspace.detachedLauncher");
    return [t("workspace.detachedTabs", { count: terminals.length }), protocol];
  }, [activeTerminal?.protocol, t, terminals.length]);

  return (
    <WindowSessionHeaderShell
      protocolLabel={t("workspace.detachedProtocolLabel")}
      stateLabel={normalizeStateLabel(activeTerminal?.status, activeTerminal?.transferState)}
      headline={headline}
      statsItems={statsItems}
      singleLine
    />
  );
}
