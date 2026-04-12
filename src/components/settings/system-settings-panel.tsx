"use client";

import { useCallback, useMemo, useState } from "react";
import { useI18n } from "@hooks/app/use-i18n";
import { useAppDialog } from "@hooks/app/use-app-dialog";
import { useConfigStore } from "@stores/config/use-config-store";
import { useHostEnvironmentStore } from "@stores/system/use-host-environment-store";
import { toast } from "@components/ui/notify";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";
import { MONITOR_REFRESH_INTERVALS, type AppConfig } from "@models/config";
import {
  SettingsChoice,
  SettingsGroup,
  SettingsPane,
  SettingsToggle,
} from "./settings-primitives";

function isTauriRuntime() {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function clearWebviewBrowsingData() {
  if (!isTauriRuntime()) {
    return;
  }

  const { getCurrentWebview } = await import("@tauri-apps/api/webview");
  await getCurrentWebview().clearAllBrowsingData();
}

function clearStorage(storage: Storage | null | undefined) {
  storage?.clear();
}

async function clearCacheStorage() {
  if (typeof window === "undefined" || !("caches" in window)) {
    return;
  }

  const keys = await window.caches.keys();
  await Promise.all(
    keys.map((key) =>
      window.caches.delete(key).then(() => undefined)
    ),
  );
}

function deleteIndexedDb(name: string) {
  return new Promise<void>((resolve) => {
    const request = window.indexedDB.deleteDatabase(name);
    const finalize = () => resolve();
    request.onsuccess = finalize;
    request.onerror = finalize;
    request.onblocked = finalize;
  });
}

async function clearIndexedDb() {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return;
  }

  const indexedDb = window.indexedDB as IDBFactory & {
    databases?: () => Promise<Array<{ name?: string | null }>>;
  };

  if (typeof indexedDb.databases !== "function") {
    return;
  }

  const databases = await indexedDb.databases();
  await Promise.all(
    databases
      .map((entry) => entry.name?.trim() ?? "")
      .filter((name) => name.length > 0)
      .map((name) => deleteIndexedDb(name)),
  );
}

type LanguageOption = {
  value: AppConfig["language"];
  label: string;
  accent: string;
};

export function SystemSettingsPanel() {
  const { config, updateConfig } = useConfigStore();
  const hostEnvironment = useHostEnvironmentStore((state) => state.environment);
  const { t } = useI18n();
  const { confirm } = useAppDialog();
  const [clearingFrontendCache, setClearingFrontendCache] = useState(false);
  const performanceModeEnabled = !config.lowPerfMode;
  const downloadPlaceholderPath =
    hostEnvironment.hostPaths.downloadsDir.trim() ||
    (hostEnvironment.hostPlatform === "windows"
      ? "C:\\Users\\me\\Downloads"
      : "/Users/me/Downloads");

  const languageOptions = useMemo<LanguageOption[]>(
    () => [
      { value: "zh-CN", label: t("common.languageZh"), accent: "var(--theme-accent-primary)" },
      { value: "zh-TW", label: t("common.languageTw"), accent: "var(--theme-accent-secondary)" },
      { value: "en-US", label: t("common.languageEn"), accent: "var(--theme-success)" },
    ],
    [t],
  );

  const monitorIntervalOptions = useMemo(
    () =>
      MONITOR_REFRESH_INTERVALS.map((interval) => ({
        value: interval,
        label: `${interval}ms`,
        description:
          interval <= 2000
            ? t("systemSettings.higherRefreshCost")
            : interval === 5000
              ? t("systemSettings.recommendedBaseline")
              : t("systemSettings.lowestMonitoringCost"),
      })),
    [t],
  );

  const currentDownloadPathLabel =
    config.defaultDownloadPath || t("systemSettings.defaultDownloadEmpty");
  const handleClearFrontendCache = useCallback(async () => {
    const confirmed = await confirm({
      title: t("systemSettings.clearFrontendCacheConfirmTitle"),
      message: t("systemSettings.clearFrontendCacheConfirmMessage"),
      confirmText: t("systemSettings.clearFrontendCacheConfirmAction"),
      cancelText: t("common.cancel"),
      destructive: true,
    });

    if (!confirmed) {
      return;
    }

    setClearingFrontendCache(true);

    try {
      const warnings: string[] = [];

      await clearWebviewBrowsingData().catch((error) => {
        warnings.push(error instanceof Error ? error.message : String(error));
      });

      try {
        clearStorage(window.localStorage);
      } catch (error) {
        warnings.push(error instanceof Error ? error.message : String(error));
      }

      try {
        clearStorage(window.sessionStorage);
      } catch (error) {
        warnings.push(error instanceof Error ? error.message : String(error));
      }

      await clearCacheStorage().catch((error) => {
        warnings.push(error instanceof Error ? error.message : String(error));
      });

      await clearIndexedDb().catch((error) => {
        warnings.push(error instanceof Error ? error.message : String(error));
      });

      if (warnings.length > 0) {
        console.error("Clear frontend cache failed:", warnings);
        toast.error(t("systemSettings.clearFrontendCacheFailed"));
        return;
      }

      toast.success(t("systemSettings.clearFrontendCacheSuccess"));
      window.setTimeout(() => {
        window.location.reload();
      }, 180);
    } catch (error) {
      console.error("Clear frontend cache failed:", error);
      toast.error(t("systemSettings.clearFrontendCacheFailed"));
    } finally {
      setClearingFrontendCache(false);
    }
  }, [confirm, t]);

  return (
    <div className="grid gap-3 xl:h-full xl:min-h-0 xl:grid-cols-[minmax(0,1.28fr)_288px]">
      <div className="min-w-0 space-y-3 xl:min-h-0 xl:overflow-x-hidden xl:overflow-y-auto xl:pr-1">
        <SettingsPane>
          <SettingsGroup
            title={t("settings.sectionSystem")}
            subtitle={t("systemSettings.manageDefaults")}
          >
            <div className="grid gap-3 xl:grid-cols-[0.95fr_1.05fr]">
              <div className="space-y-3">
                <SettingsGroup title={t("theme.language")}>
                  <div className="grid gap-2 sm:grid-cols-3 xl:grid-cols-1">
                    {languageOptions.map((option) => (
                      <SettingsChoice
                        key={option.value}
                        active={config.language === option.value}
                        label={option.label}
                        onClick={() => updateConfig({ language: option.value })}
                        accent={option.accent}
                      />
                    ))}
                  </div>
                </SettingsGroup>

                <SettingsGroup title={t("ai.title")}>
                  <SettingsToggle
                    label={t("systemSettings.enableFloatingAiEntry")}
                    description={t("systemSettings.enableFloatingAiEntryDesc")}
                    value={config.aiAssistantEnabled}
                    onToggle={() =>
                      updateConfig({ aiAssistantEnabled: !config.aiAssistantEnabled })
                    }
                  />
                </SettingsGroup>
              </div>

              <SettingsGroup title={t("systemSettings.defaultDownloadPath")}>
                <div className="space-y-2">
                  <div className="mb-2 text-[12px] text-[color:var(--theme-text-secondary)]">
                    {t("systemSettings.defaultDownloadPathDesc")}
                  </div>
                  <Input
                    value={config.defaultDownloadPath}
                    onChange={(event) =>
                      updateConfig({ defaultDownloadPath: event.target.value })
                    }
                    placeholder={t("systemSettings.defaultDownloadPlaceholder", {
                      path: downloadPlaceholderPath,
                    })}
                    className="h-10 rounded-xl border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] text-xs"
                  />
                  <div className="text-[11px] text-[color:var(--theme-text-secondary)]">
                    {currentDownloadPathLabel}
                  </div>
                </div>
              </SettingsGroup>
            </div>
          </SettingsGroup>
        </SettingsPane>

        <SettingsPane>
          <SettingsGroup
            title={t("systemSettings.cacheMaintenance")}
            subtitle={t("systemSettings.cacheMaintenanceDesc")}
          >
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="destructive"
                size="sm"
                loading={clearingFrontendCache}
                onClick={() => {
                  void handleClearFrontendCache();
                }}
              >
                {clearingFrontendCache
                  ? t("systemSettings.clearingFrontendCache")
                  : t("systemSettings.clearFrontendCache")}
              </Button>
            </div>
          </SettingsGroup>
        </SettingsPane>
      </div>

      <aside className="app-surface-card rounded-[18px] p-3 xl:min-h-0 xl:overflow-y-auto">
        <div className="space-y-3">
          <SettingsGroup
            title={t("systemSettings.runtimeConfig")}
            subtitle={t("systemSettings.runtimeConfigDesc")}
          >
            <div className="space-y-3">
              <SettingsToggle
                label={t("systemSettings.lowPerformanceMode")}
                description={t("systemSettings.lowPerformanceModeDesc")}
                value={performanceModeEnabled}
                onToggle={() => updateConfig({ lowPerfMode: !config.lowPerfMode })}
              />

              <SettingsGroup title={t("systemSettings.monitorInterval")}>
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
                  {monitorIntervalOptions.map((option) => (
                    <SettingsChoice
                      key={option.value}
                      active={config.monitorRefreshInterval === option.value}
                      label={option.label}
                      description={option.description}
                      onClick={() =>
                        updateConfig({ monitorRefreshInterval: option.value })
                      }
                      accent="var(--theme-accent-primary)"
                    />
                  ))}
                </div>
              </SettingsGroup>
            </div>
          </SettingsGroup>
        </div>
      </aside>
    </div>
  );
}
