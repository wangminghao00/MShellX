"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@components/ui/button";
import { listConnectionProfiles } from "@services/api/connections";
import {
  listAIKnowledgeSources,
  listAIProviderProfiles,
  listAIVectorStoreProfiles,
  type KnowledgeSource,
  type ProviderProfile,
  type VectorStoreProfile,
} from "@services/api/ai";
import { ensureApiArray } from "@services/client/tauri-client";
import { useI18n } from "@hooks/app/use-i18n";
import type { ConnectionProfile } from "@models/connections/connection-profile";
import { AIKnowledgeSourcesPane } from "./ai-settings/knowledge-pane";
import { AIProvidersPane } from "./ai-settings/provider-pane";
import { toErrorMessage, type NoticeState } from "./ai-settings/shared";
import { AIVectorStoresPane } from "./ai-settings/vector-store-pane";

type DashboardState = {
  providers: ProviderProfile[];
  vectorStores: VectorStoreProfile[];
  sources: KnowledgeSource[];
  connections: ConnectionProfile[];
};

const EMPTY_STATE: DashboardState = {
  providers: [],
  vectorStores: [],
  sources: [],
  connections: [],
};

export function AiSettingsPanel() {
  const { t } = useI18n();
  const [state, setState] = useState<DashboardState>(EMPTY_STATE);
  const [loading, setLoading] = useState(false);

  const handleNotice = useCallback((notice: NoticeState | null) => {
    if (!notice) {
      return;
    }

    if (notice.tone === "error") {
      toast.error(notice.message);
      return;
    }

    toast.success(notice.message);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [providers, vectorStores, sources, connections] = await Promise.all([
        listAIProviderProfiles(),
        listAIVectorStoreProfiles(),
        listAIKnowledgeSources(),
        listConnectionProfiles(),
      ]);

      setState({
        providers: ensureApiArray(providers),
        vectorStores: ensureApiArray(vectorStores),
        sources: ensureApiArray(sources),
        connections: ensureApiArray(connections),
      });
    } catch (error) {
      handleNotice({
        tone: "error",
        message: toErrorMessage(error, t("aiSettings.operationFailed")),
      });
    } finally {
      setLoading(false);
    }
  }, [handleNotice, t]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <div className="space-y-4 xl:flex xl:h-full xl:min-h-0 xl:flex-col xl:overflow-hidden xl:pr-1">
      <section className="rounded-[24px] border border-[color:color-mix(in_srgb,var(--theme-border-primary)_72%,transparent)] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--theme-bg-secondary)_78%,transparent),color-mix(in_srgb,var(--theme-bg-primary)_52%,transparent))] px-4 py-4 shadow-[0_10px_26px_color-mix(in_srgb,var(--theme-shadow-color)_5%,transparent)] sm:px-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-base font-semibold text-[var(--theme-text-primary)]">
              {t("aiSettings.title")}
            </div>
            <div className="mt-1 text-xs leading-5 text-[var(--theme-text-secondary)]">
              {t("aiSettings.subtitle")}
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="rounded-2xl px-3.5"
            onClick={() => {
              void refresh();
            }}
            disabled={loading}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            {t("aiSettings.refresh")}
          </Button>
        </div>

        <div className="mt-4 flex flex-wrap gap-2.5 text-[11px]">
          <div className="rounded-full border border-[color:color-mix(in_srgb,var(--theme-border-primary)_70%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_54%,transparent)] px-3 py-1.5 text-[var(--theme-text-secondary)]">
            {t("aiSettings.providersCount", { count: state.providers.length })}
          </div>
          <div className="rounded-full border border-[color:color-mix(in_srgb,var(--theme-border-primary)_70%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_54%,transparent)] px-3 py-1.5 text-[var(--theme-text-secondary)]">
            {t("aiSettings.knowledgeCount", { count: state.sources.length })}
          </div>
          <div className="rounded-full border border-[color:color-mix(in_srgb,var(--theme-border-primary)_70%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_54%,transparent)] px-3 py-1.5 text-[var(--theme-text-secondary)]">
            {t("aiSettings.vectorCount", { count: state.vectorStores.length })}
          </div>
        </div>
      </section>

      <div className="grid gap-3 xl:min-h-0 xl:flex-1 xl:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]">
        <div className="min-w-0 xl:min-h-0">
          <AIProvidersPane
            providers={state.providers}
            loading={loading}
            onRefresh={refresh}
            onNotice={handleNotice}
          />
        </div>

        <div className="grid gap-3 xl:min-h-0 xl:grid-rows-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="min-w-0 xl:min-h-0">
            <AIKnowledgeSourcesPane
              sources={state.sources}
              connections={state.connections}
              loading={loading}
              onRefresh={refresh}
              onNotice={handleNotice}
            />
          </div>

          <div className="min-w-0 xl:min-h-0">
            <AIVectorStoresPane
              vectorStores={state.vectorStores}
              loading={loading}
              onRefresh={refresh}
              onNotice={handleNotice}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
