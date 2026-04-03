import type { TranslateFn } from "@i18n/messages";
import type { KnowledgeSource, KnowledgeSourceKind } from "@services/api/ai";
import { stringifyJson } from "./shared";

export type SourceFormState = {
  id: string;
  name: string;
  kind: KnowledgeSourceKind;
  location: string;
  connectionId: string;
  sessionId: string;
  enabled: boolean;
  configJson: string;
};

export function createEmptySourceForm(): SourceFormState {
  return {
    id: "",
    name: "",
    kind: "localPath",
    location: "",
    connectionId: "",
    sessionId: "",
    enabled: true,
    configJson: "{}",
  };
}

export function toSourceForm(source: KnowledgeSource | null): SourceFormState {
  if (!source) {
    return createEmptySourceForm();
  }

  return {
    id: source.id,
    name: source.name,
    kind: source.kind,
    location: source.location,
    connectionId: source.connectionId ?? "",
    sessionId: source.sessionId ?? "",
    enabled: source.enabled,
    configJson: stringifyJson(source.config),
  };
}

export function isPathSource(kind: KnowledgeSourceKind) {
  return kind === "localPath" || kind === "remotePath";
}

export function isRemotePathSource(kind: KnowledgeSourceKind) {
  return kind === "remotePath";
}

export function sourceKindLabel(kind: KnowledgeSourceKind, t: TranslateFn) {
  switch (kind) {
    case "localPath":
      return t("aiSettings.knowledgeKindLocalPath");
    case "remotePath":
      return t("aiSettings.knowledgeKindRemotePath");
    case "scripts":
      return t("aiSettings.knowledgeKindScripts");
    case "tasks":
      return t("aiSettings.knowledgeKindTasks");
    case "connections":
      return t("aiSettings.knowledgeKindConnections");
  }
}

export function sourceStatusLabel(status: string, t: TranslateFn) {
  switch (status) {
    case "indexing":
      return t("aiSettings.knowledgeStatusIndexing");
    case "indexed":
      return t("aiSettings.knowledgeStatusIndexed");
    case "degraded":
      return t("aiSettings.knowledgeStatusDegraded");
    case "failed":
      return t("aiSettings.knowledgeStatusFailed");
    default:
      return t("aiSettings.knowledgeStatusIdle");
  }
}
