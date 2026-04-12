import { useEffect, useMemo, useState } from "react";
import {
  getAICodexConfig,
  listAIProviderProfiles,
  type CodexConfig,
  type ProviderProfile,
} from "@services/api/ai";
import { logDebug, logInfo } from "@services/client/app-log";
import { ensureApiArray, ensureApiValue } from "@services/client/tauri-client";

function logAIAssistantRuntime(message: string, details?: Record<string, unknown>) {
  logDebug("ai-assistant-runtime", message, details);
}

function logAIAssistantRuntimeInfo(message: string, details?: Record<string, unknown>) {
  logInfo("ai-assistant-runtime", message, details);
}

function readConfigString(config: Record<string, unknown>, key: string) {
  const value = config[key];
  return typeof value === "string" ? value.trim() : "";
}

function providerPriority(provider: ProviderProfile) {
  switch (provider.kind) {
    case "codex":
      return 0;
    case "claudeCode":
      return 1;
    case "local":
      return 2;
    default:
      return 99;
  }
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
  if (!provider || provider.kind !== "codex") {
    return null;
  }
  const reasoning =
    readConfigString(provider.config, "modelReasoningEffort") ||
    readConfigString(provider.config, "reasoningEffort");
  return reasoning || null;
}

export function useAIAssistantRuntime(open: boolean) {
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
        const nextCodex =
          codexResult.status === "fulfilled" ? ensureApiValue(codexResult.value) : null;
        const nextCodexModels = normalizeCodexModelOptions(nextCodex);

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
        logAIAssistantRuntimeInfo("load providers failed", {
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
    () =>
      providers
        .filter((provider) => provider.enabled)
        .sort((left, right) => {
          const byPriority = providerPriority(left) - providerPriority(right);
          if (byPriority !== 0) {
            return byPriority;
          }
          if (left.updatedAt !== right.updatedAt) {
            return right.updatedAt - left.updatedAt;
          }
          return left.name.localeCompare(right.name);
        }),
    [providers],
  );

  return {
    providers: enabledProviders,
    runtimeLoading,
    providerDisabledReason: null,
    sendBlockedReason: null,
    codexModelOptions,
  };
}
