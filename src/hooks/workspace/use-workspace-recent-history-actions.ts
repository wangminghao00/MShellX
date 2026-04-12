import { useCallback } from "react";
import { toast } from "@components/ui/notify";
import { ensureApiArray, ensureApiSuccess } from "@services/client/tauri-client";
import {
  buildRecentConnections,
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
  const loadConnectionsApi = useCallback(
    () => import("@services/api/connections"),
    [],
  );

  const removeRecentConnection = useCallback(
    async (connection: RecentConnection) => {
      try {
        const { deleteConnectionHistory, listRecentConnections } =
          await loadConnectionsApi();
        ensureApiSuccess(await deleteConnectionHistory(connection.id));
        const recent = ensureApiArray(await listRecentConnections());
        setRecentConnections(buildRecentConnections(recent, locale));
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : t("workspace.historyDeleteFailed"),
        );
      }
    },
    [loadConnectionsApi, locale, setRecentConnections, t],
  );

  const clearRecentConnections = useCallback(async () => {
    try {
      const { clearConnectionHistory } = await loadConnectionsApi();
      ensureApiSuccess(await clearConnectionHistory());
      setRecentConnections([]);
      toast.success(t("workspace.historyCleared"));
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("workspace.historyClearFailed"),
      );
    }
  }, [loadConnectionsApi, setRecentConnections, t]);

  return {
    removeRecentConnection,
    clearRecentConnections,
  };
}
