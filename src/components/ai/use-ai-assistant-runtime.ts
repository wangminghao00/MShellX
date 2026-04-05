import { useEffect, useMemo, useState } from "react";
import type { TranslateFn } from "@i18n/messages";
import {
  getAICodexConfig,
  listAIProviderProfiles,
  type CodexConfig,
  type ProviderProfile,
} from "@services/api/ai";
import { logInfo } from "@services/client/app-log";
import { ensureApiArray, ensureApiValue } from "@services/client/tauri-client";

function logAIAssistantRuntime(message: string, details?: Record<string, unknown>) {
  logInfo("ai-assistant-runtime", message, details);
}

function readConfigString(config: Record<string, unknown>, key: string) {
  const value = config[key];
  return typeof value === "string" ? value.trim() : "";
}

function normalizeCodexModelOptions(config: CodexConfig | null): string[] {
  if (!config) {
    return [];
  }

  const result: string[] = [];
  const add = (value: string) => {
    const normalized = value.trim();
    if (!normalized || result.includes(normalized)) {
      return;
    }
    result.push(normalized);
  };

  for (const model of config.modelOptions ?? []) {
    add(model);
  }
  add(config.model);
  return result;
}

export function resolveProviderReasoning(provider: ProviderProfile | null) {
  if (!provider) {
    return null;
  }
  const reasoning =
    readConfigString(provider.config, "modelReasoningEffort") ||
    readConfigString(provider.config, "reasoningEffort");
  return reasoning || null;
}

export function useAIAssistantRuntime(open: boolean, t: TranslateFn) {
  const [providers, setProviders] = useState<ProviderProfile[]>([]);
  const [codexModelOptions, setCodexModelOptions] = useState<string[]>([]);
  const [runtimeLoading, setRuntimeLoading] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }

    let cancelled = false;

    async function loadProviders() {
      logAIAssistantRuntime("load providers requested");
      setRuntimeLoading(true);
      try {
        const [providersResult, codexResult] = await Promise.allSettled([
          listAIProviderProfiles(),
          getAICodexConfig(),
        ]);
        const next =
          providersResult.status === "fulfilled" ? ensureApiArray(providersResult.value) : [];
        const nextCodexModels =
          codexResult.status === "fulfilled"
            ? normalizeCodexModelOptions(ensureApiValue(codexResult.value))
            : [];

        if (!cancelled) {
          logAIAssistantRuntime("load providers succeeded", {
            count: next.length,
            enabledCount: next.filter((provider) => provider.enabled).length,
            providers: next.map((provider) => ({
              id: provider.id,
              kind: provider.kind,
              enabled: provider.enabled,
            })),
            codexModels: nextCodexModels,
          });
          setProviders(next);
          setCodexModelOptions(nextCodexModels);
        }
      } catch (error) {
        logAIAssistantRuntime("load providers failed", {
          error: error instanceof Error ? error.message : String(error),
        });
        if (!cancelled) {
          setProviders([]);
          setCodexModelOptions([]);
        }
      } finally {
        if (!cancelled) {
          setRuntimeLoading(false);
        }
      }
    }

    void loadProviders();

    return () => {
      cancelled = true;
    };
  }, [open]);

  const enabledProviders = useMemo(
    () => providers.filter((provider) => provider.enabled),
    [providers],
  );

  const activeProvider = useMemo(
    () => enabledProviders[0] ?? null,
    [enabledProviders],
  );

  const sendBlockedReason =
    enabledProviders.length === 0 ? t("aiAssistant.errorNoChatProvider") : null;

  return {
    providers: enabledProviders,
    runtimeLoading,
    providerDisabledReason: sendBlockedReason,
    sendBlockedReason,
    codexModelOptions,
    activeProvider,
  };
}
