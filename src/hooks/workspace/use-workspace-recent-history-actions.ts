import { useCallback } from "react";
import { toast } from "sonner";
import {
  clearConnectionHistory,
  deleteConnectionHistory,
  listRecentConnections,
  type RecentConnectionItem,
} from "@services/api/connections";
import {
  formatRelativeTime,
  type RecentConnection,
} from "@models/workspace/workspace-page-model";

type UseWorkspaceRecentHistoryActionsArgs = {
  isEnglish: boolean;
  setRecentConnections: (items: RecentConnection[]) => void;
};

export function useWorkspaceRecentHistoryActions({ isEnglish, setRecentConnections }: UseWorkspaceRecentHistoryActionsArgs) {
  const removeRecentConnection = useCallback(
    async (connection: RecentConnection) => {
      try {
        await deleteConnectionHistory(connection.id);
        const recent = await listRecentConnections();
        setRecentConnections(
          recent.map((item: RecentConnectionItem) => ({
            id: item.id,
            name: item.name,
            ip: item.host,
            lastConnect: formatRelativeTime(item.updatedAt, isEnglish),
          }))
        );
      } catch (error) {
        toast.error(error instanceof Error ? error.message : (isEnglish ? "Delete history failed" : "删除历史失败"));
      }
    },
    [isEnglish, setRecentConnections]
  );

  const clearRecentConnections = useCallback(async () => {
    try {
      await clearConnectionHistory();
      setRecentConnections([]);
      toast.success(isEnglish ? "History cleared." : "历史记录已清空。");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : (isEnglish ? "Clear history failed" : "清空历史失败"));
    }
  }, [isEnglish, setRecentConnections]);

  return {
    removeRecentConnection,
    clearRecentConnections,
  };
}
