import { useCallback } from "react";
import { toast } from "sonner";
import {
  clearConnectionHistory,
  deleteConnectionHistory,
  listRecentConnections,
  type RecentConnectionItem,
} from "@services/api/connections";
import { ensureApiArray, ensureApiSuccess } from "@services/client/tauri-client";
import {
  formatRelativeTime,
  type RecentConnection,
} from "@models/workspace/workspace-page-model";
import type { Locale, TranslateFn } from "@i18n/messages";

type UseWorkspaceRecentHistoryActionsArgs = {
  locale: Locale;
  t: TranslateFn;
  setRecentConnections: (items: RecentConnection[]) => void;
};

export function useWorkspaceRecentHistoryActions({
  locale,
  t,
  setRecentConnections,
}: UseWorkspaceRecentHistoryActionsArgs) {
  const removeRecentConnection = useCallback(
    async (connection: RecentConnection) => {
      try {
        ensureApiSuccess(await deleteConnectionHistory(connection.id));
        const recent = ensureApiArray(await listRecentConnections());
        setRecentConnections(
          recent.map((item: RecentConnectionItem) => ({
            id: item.id,
            name: item.name,
            ip: item.host,
            lastConnect: formatRelativeTime(item.updatedAt, locale),
          }))
        );
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : t("workspace.historyDeleteFailed"),
        );
      }
    },
    [locale, setRecentConnections, t]
  );

  const clearRecentConnections = useCallback(async () => {
    try {
      ensureApiSuccess(await clearConnectionHistory());
      setRecentConnections([]);
      toast.success(t("workspace.historyCleared"));
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("workspace.historyClearFailed"),
      );
    }
  }, [setRecentConnections, t]);

  return {
    removeRecentConnection,
    clearRecentConnections,
  };
}
