import type { TranslateFn } from "@i18n/messages";
import type { ProviderKind, ProviderProfile } from "@services/api/ai";
import { stringifyJson } from "./shared";

export type ProviderFormState = {
  id: string;
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  defaultModel: string;
  defaultEmbeddingModel: string;
  enabled: boolean;
  timeoutMs: string;
  maxRetries: string;
  apiKey: string;
  configJson: string;
};

const DEFAULT_PROVIDER_RUNTIME = {
  enabled: false,
  timeoutMs: "30000",
  maxRetries: "2",
};

export function createEmptyProviderForm(kind: ProviderKind = "codex"): ProviderFormState {
  return {
    id: "",
    name: kind === "codex" ? "codex" : "",
    kind,
    baseUrl: "",
    defaultModel: "",
    defaultEmbeddingModel: "",
    enabled: DEFAULT_PROVIDER_RUNTIME.enabled,
    timeoutMs: DEFAULT_PROVIDER_RUNTIME.timeoutMs,
    maxRetries: DEFAULT_PROVIDER_RUNTIME.maxRetries,
    apiKey: "",
    configJson: "{}",
  };
}

export function toProviderForm(profile: ProviderProfile | null): ProviderFormState {
  if (!profile) {
    return createEmptyProviderForm();
  }

  return {
    id: profile.id,
    name: profile.name,
    kind: profile.kind,
    baseUrl: profile.baseUrl,
    defaultModel: profile.defaultModel,
    defaultEmbeddingModel: profile.defaultEmbeddingModel || "",
    enabled: profile.enabled,
    timeoutMs: String(profile.timeoutMs),
    maxRetries: String(profile.maxRetries),
    apiKey: "",
    configJson: stringifyJson(profile.config),
  };
}

export function providerKindLabel(kind: ProviderKind, t: TranslateFn) {
  switch (kind) {
    case "codex":
      return t("aiSettings.providerKindCodex");
    case "openAi":
      return t("aiSettings.providerKindOpenAi");
    case "claude":
      return t("aiSettings.providerKindClaude");
    case "ollama":
      return t("aiSettings.providerKindOllama");
  }
}

export function providerMeta(profile: ProviderProfile) {
  if (profile.kind !== "codex") {
    return profile.baseUrl;
  }

  const configPath = profile.config["configPath"];
  return typeof configPath === "string" && configPath.trim() ? configPath : "~/.codex";
}
