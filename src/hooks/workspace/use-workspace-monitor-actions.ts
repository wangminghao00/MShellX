import { useCallback, useState } from "react";
import { toast } from "sonner";

type UseWorkspaceMonitorActionsArgs = {
  isEnglish: boolean;
  killProcess: (pid: number) => Promise<boolean>;
};

export function useWorkspaceMonitorActions({ isEnglish, killProcess }: UseWorkspaceMonitorActionsArgs) {
  const [systemInfoOpen, setSystemInfoOpen] = useState(false);
  const [processManagerOpen, setProcessManagerOpen] = useState(false);

  const openSystemInfo = useCallback(() => setSystemInfoOpen(true), []);
  const openProcessManager = useCallback(() => setProcessManagerOpen(true), []);

  const handleKillProcess = useCallback(
    async (pid: number) => {
      const success = await killProcess(pid);
      if (success) {
        toast.success(isEnglish ? `Process ${pid} terminated.` : `进程 ${pid} 已终止。`);
      } else {
        toast.error(isEnglish ? `Failed to terminate process ${pid}.` : `终止进程 ${pid} 失败。`);
      }
      return success;
    },
    [isEnglish, killProcess]
  );

  return {
    systemInfoOpen,
    setSystemInfoOpen,
    processManagerOpen,
    setProcessManagerOpen,
    openSystemInfo,
    openProcessManager,
    handleKillProcess,
  };
}
