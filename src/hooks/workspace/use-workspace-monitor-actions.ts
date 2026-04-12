import { useCallback } from "react";
import { toast } from "@components/ui/notify";
import type { TranslateFn } from "@i18n/messages";

type UseWorkspaceMonitorActionsArgs = {
  t: TranslateFn;
  killProcess: (pid: number) => Promise<boolean>;
  onProcessKilled?: () => void;
};

export function useWorkspaceMonitorActions({
  t,
  killProcess,
  onProcessKilled,
}: UseWorkspaceMonitorActionsArgs) {
  const handleKillProcess = useCallback(
    async (pid: number) => {
      const success = await killProcess(pid);
      if (success) {
        toast.success(t("workspace.processTerminated", { pid }));
        onProcessKilled?.();
      } else {
        toast.error(t("workspace.processTerminateFailed", { pid }));
      }
      return success;
    },
    [killProcess, onProcessKilled, t],
  );

  return {
    handleKillProcess,
  };
}
