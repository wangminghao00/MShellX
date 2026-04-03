import type { TranslateFn } from "@i18n/messages";
import type { VectorStoreKind, VectorStoreProfile } from "@services/api/ai";
import { stringifyJson } from "./shared";

export type VectorStoreFormState = {
  id: string;
  name: string;
  kind: VectorStoreKind;
  baseUrl: string;
  collectionName: string;
  enabled: boolean;
  timeoutMs: string;
  maxRetries: string;
  apiKey: string;
  configJson: string;
};

export function createEmptyVectorStoreForm(): VectorStoreFormState {
  return {
    id: "",
    name: "",
    kind: "qdrant",
    baseUrl: "",
    collectionName: "",
    enabled: true,
    timeoutMs: "30000",
    maxRetries: "2",
    apiKey: "",
    configJson: "{}",
  };
}

export function toVectorStoreForm(profile: VectorStoreProfile | null): VectorStoreFormState {
  if (!profile) {
    return createEmptyVectorStoreForm();
  }

  return {
    id: profile.id,
    name: profile.name,
    kind: profile.kind,
    baseUrl: profile.baseUrl,
    collectionName: profile.collectionName,
    enabled: profile.enabled,
    timeoutMs: String(profile.timeoutMs),
    maxRetries: String(profile.maxRetries),
    apiKey: "",
    configJson: stringifyJson(profile.config),
  };
}

export function vectorKindLabel(kind: VectorStoreKind, t: TranslateFn) {
  return kind === "qdrant"
    ? t("aiSettings.vectorKindQdrant")
    : t("aiSettings.vectorKindWeaviate");
}
