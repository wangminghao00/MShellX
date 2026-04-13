"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "@components/ui/notify";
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

type LoadingState = {
  providers: boolean;
  vectorStores: boolean;
  sources: boolean;
  connections: boolean;
};

type SectionErrors = {
  providers: string | null;
  vectorStores: string | null;
  sources: string | null;
  connections: string | null;
};

const EMPTY_STATE: DashboardState = {
  providers: [],
  vectorStores: [],
  sources: [],
  connections: [],
};

const EMPTY_LOADING: LoadingState = {
  providers: false,
  vectorStores: false,
  sources: false,
  connections: false,
};

const EMPTY_ERRORS: SectionErrors = {
  providers: null,
  vectorStores: null,
  sources: null,
  connections: null,
};

export function AiSettingsPanel() {
  const { t } = useI18n();
  const [state, setState] = useState<DashboardState>(EMPTY_STATE);
  const [loading, setLoading] = useState<LoadingState>(EMPTY_LOADING);
  const [errors, setErrors] = useState<SectionErrors>(EMPTY_ERRORS);

  const loadingAny = useMemo(
    () => Object.values(loading).some(Boolean),
    [loading],
  );

  const handleNotice = useCallback((notice: NoticeState | null) => {
    if (!notice) {
      return;
    }
    if (!notice.message.trim()) {
      return;
    }

    if (notice.tone === "error") {
      toast.error(notice.message);
      return;
    }

    toast.success(notice.message);
  }, []);

  const refreshProviders = useCallback(async () => {
    setLoading((current) => ({ ...current, providers: true }));
    try {
      const providers = ensureApiArray(await listAIProviderProfiles());
      setState((current) => ({ ...current, providers }));
      setErrors((current) => ({ ...current, providers: null }));
    } catch (error) {
      setErrors((current) => ({
        ...current,
        providers: toErrorMessage(error, t("aiSettings.operationFailed")),
      }));
    } finally {
      setLoading((current) => ({ ...current, providers: false }));
    }
  }, [t]);

  const refreshVectorStores = useCallback(async () => {
    setLoading((current) => ({ ...current, vectorStores: true }));
    try {
      const vectorStores = ensureApiArray(await listAIVectorStoreProfiles());
      setState((current) => ({ ...current, vectorStores }));
      setErrors((current) => ({ ...current, vectorStores: null }));
    } catch (error) {
      setErrors((current) => ({
        ...current,
        vectorStores: toErrorMessage(error, t("aiSettings.operationFailed")),
      }));
    } finally {
      setLoading((current) => ({ ...current, vectorStores: false }));
    }
  }, [t]);

  const refreshSources = useCallback(async () => {
    setLoading((current) => ({ ...current, sources: true }));
    try {
      const sources = ensureApiArray(await listAIKnowledgeSources());
      setState((current) => ({ ...current, sources }));
      setErrors((current) => ({ ...current, sources: null }));
    } catch (error) {
      setErrors((current) => ({
        ...current,
        sources: toErrorMessage(error, t("aiSettings.operationFailed")),
      }));
    } finally {
      setLoading((current) => ({ ...current, sources: false }));
    }
  }, [t]);

  const refreshConnections = useCallback(async () => {
    setLoading((current) => ({ ...current, connections: true }));
    try {
      const connections = ensureApiArray(await listConnectionProfiles());
      setState((current) => ({ ...current, connections }));
      setErrors((current) => ({ ...current, connections: null }));
    } catch (error) {
      setErrors((current) => ({
        ...current,
        connections: toErrorMessage(error, t("aiSettings.operationFailed")),
      }));
    } finally {
      setLoading((current) => ({ ...current, connections: false }));
    }
  }, [t]);

  const refreshKnowledgeSection = useCallback(async () => {
    await Promise.allSettled([refreshSources(), refreshConnections()]);
  }, [refreshConnections, refreshSources]);

  const refreshAll = useCallback(async () => {
    await Promise.allSettled([
      refreshProviders(),
      refreshVectorStores(),
      refreshKnowledgeSection(),
    ]);
  }, [refreshKnowledgeSection, refreshProviders, refreshVectorStores]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  return (
    <div className="space-y-4 xl:flex xl:h-full xl:min-h-0 xl:flex-col xl:pr-1">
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
              void refreshAll();
            }}
            disabled={loadingAny}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingAny ? "animate-spin" : ""}`} />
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

      <div className="grid gap-3 xl:h-full xl:min-h-0 xl:flex-1 xl:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]">
        <div className="min-w-0 xl:h-full xl:min-h-0">
          <AIProvidersPane
            providers={state.providers}
            loading={loading.providers}
            errorMessage={errors.providers}
            onRefresh={refreshProviders}
            onNotice={handleNotice}
          />
        </div>

        <div className="grid gap-3 xl:h-full xl:min-h-0 xl:grid-rows-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="min-w-0 xl:h-full xl:min-h-0">
            <AIKnowledgeSourcesPane
              sources={state.sources}
              connections={state.connections}
              loading={loading.sources || loading.connections}
              errorMessage={errors.sources ?? errors.connections}
              onRefresh={refreshKnowledgeSection}
              onNotice={handleNotice}
            />
          </div>

          <div className="min-w-0 xl:h-full xl:min-h-0">
            <AIVectorStoresPane
              vectorStores={state.vectorStores}
              loading={loading.vectorStores}
              errorMessage={errors.vectorStores}
              onRefresh={refreshVectorStores}
              onNotice={handleNotice}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
