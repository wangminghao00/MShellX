"use client";

import { useEffect, useState } from "react";
import { RefreshCw, Save } from "lucide-react";
import { Button } from "@components/ui/button";
import { Input, Textarea } from "@components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@components/ui/select";
import { useI18n } from "@hooks/app/use-i18n";
import {
  getAICodexConfig,
  upsertAIProviderProfile,
  type CodexConfig,
  type ProviderKind,
  type ProviderProfile,
} from "@services/api/ai";
import { ensureApiValue } from "@services/client/tauri-client";
import {
  AI_SETTINGS_SELECT_TRIGGER_CLASSNAME,
  AiSettingsEditorDialog,
  AiSettingsFormField,
  AiSettingsFormSection,
  AiSettingsInlineNote,
  AiSettingsReadonlyField,
  normalizeOptionalString,
  parseIntegerField,
  parseJsonObject,
  requireNonEmpty,
  toErrorMessage,
  type NoticeState,
} from "./shared";
import { createEmptyProviderForm, toProviderForm, type ProviderFormState } from "./provider-helpers";

const EMPTY_CODEX_CONFIG: CodexConfig = {
  providerName: "",
  codexHome: "",
  configPath: "",
  authPath: "",
  configToml: "",
  authJson: "{}",
  model: "",
  modelReasoningEffort: "",
  modelProvider: "",
  baseUrl: "",
  wireApi: "responses",
  cliPath: "",
  cliVersion: "",
  cliAvailable: false,
  cliError: "",
  hasOpenaiApiKey: false,
  hasAnthropicApiKey: false,
  loadError: "",
};

type CodexDraftState = {
  providerName: string;
  configToml: string;
  authJson: string;
};

const EMPTY_CODEX_DRAFT: CodexDraftState = {
  providerName: "codex",
  configToml: "",
  authJson: "{}",
};

function resolveCodexProviderName(codexConfig: Pick<CodexConfig, "providerName">, fallback: string) {
  return codexConfig.providerName.trim() || fallback.trim() || "codex";
}

function readProfileConfigString(
  config: Record<string, unknown> | undefined,
  key: string,
  fallback = "",
) {
  const value = config?.[key];
  return typeof value === "string" ? value : fallback;
}

function createCodexDraft(provider: ProviderProfile | null): CodexDraftState {
  if (!provider || provider.kind !== "codex") {
    return EMPTY_CODEX_DRAFT;
  }

  return {
    providerName: provider.name.trim() || "codex",
    configToml: readProfileConfigString(provider.config, "configToml"),
    authJson: readProfileConfigString(provider.config, "authJson", "{}"),
  };
}

function seedCodexDraftFromLocal(
  draft: CodexDraftState,
  codexStatus: CodexConfig,
  fallbackName: string,
): CodexDraftState {
  const authJson = draft.authJson.trim();
  return {
    providerName: draft.providerName.trim() || resolveCodexProviderName(codexStatus, fallbackName),
    configToml: draft.configToml.trim() ? draft.configToml : codexStatus.configToml,
    authJson: authJson && authJson !== "{}" ? draft.authJson : codexStatus.authJson,
  };
}

function buildCodexProfileConfig(codexStatus: CodexConfig, draft: CodexDraftState) {
  return {
    source: "codex",
    providerName: draft.providerName.trim() || "codex",
    configToml: draft.configToml,
    authJson: draft.authJson,
    configPath: codexStatus.configPath,
    authPath: codexStatus.authPath,
    codexHome: codexStatus.codexHome,
    modelProvider: codexStatus.modelProvider,
    wireApi: codexStatus.wireApi,
  };
}

type ProviderEditorDialogProps = {
  open: boolean;
  mode: "create" | "edit";
  provider: ProviderProfile | null;
  onOpenChange: (open: boolean) => void;
  onRefresh: () => Promise<void>;
  onNotice: (notice: NoticeState | null) => void;
};

function buildProviderDialogTitle(
  mode: "create" | "edit",
  provider: ProviderProfile | null,
  t: ReturnType<typeof useI18n>["t"],
) {
  if (mode === "edit" && provider) {
    return t("aiSettings.providerEdit", { name: provider.name });
  }

  return t("aiSettings.providerCreate");
}

export function AIProviderEditorDialog({
  open,
  mode,
  provider,
  onOpenChange,
  onRefresh,
  onNotice,
}: ProviderEditorDialogProps) {
  const { t } = useI18n();
  const [form, setForm] = useState<ProviderFormState>(() => createEmptyProviderForm());
  const [codexStatus, setCodexStatus] = useState<CodexConfig>(EMPTY_CODEX_CONFIG);
  const [codexDraft, setCodexDraft] = useState<CodexDraftState>(EMPTY_CODEX_DRAFT);
  const [codexLoading, setCodexLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }

    const nextForm = toProviderForm(provider);
    setForm(nextForm);
    setCodexStatus(EMPTY_CODEX_CONFIG);
    setCodexDraft(createCodexDraft(provider));
  }, [open, provider]);

  useEffect(() => {
    if (!open || form.kind !== "codex") {
      return;
    }

    let cancelled = false;

    async function loadCodexConfig() {
      setCodexLoading(true);

      try {
        const next = ensureApiValue(await getAICodexConfig());
        if (cancelled) {
          return;
        }

        setCodexStatus(next);
        setCodexDraft((current) => seedCodexDraftFromLocal(current, next, current.providerName));
        setForm((current) => ({
          ...current,
          name: current.name.trim() || resolveCodexProviderName(next, current.name),
        }));
      } catch (error) {
        if (!cancelled) {
          onNotice({
            tone: "error",
            message: toErrorMessage(error, t("aiSettings.operationFailed")),
          });
        }
      } finally {
        if (!cancelled) {
          setCodexLoading(false);
        }
      }
    }

    void loadCodexConfig();

    return () => {
      cancelled = true;
    };
  }, [form.kind, onNotice, open, t]);

  const isCodex = form.kind === "codex";
  async function handleReloadCodex() {
    setCodexLoading(true);
    onNotice(null);

    try {
      const next = ensureApiValue(await getAICodexConfig());
      setCodexStatus(next);
      setCodexDraft((current) => ({
        ...current,
        providerName: current.providerName.trim() || resolveCodexProviderName(next, current.providerName),
      }));
      setForm((current) => ({
        ...current,
        name: current.name.trim() || resolveCodexProviderName(next, current.name),
      }));
    } catch (error) {
      onNotice({
        tone: "error",
        message: toErrorMessage(error, t("aiSettings.operationFailed")),
      });
    } finally {
      setCodexLoading(false);
    }
  }

  async function handleSave() {
    setBusy(true);
    onNotice(null);

    try {
      const providerName = requireNonEmpty(form.name, t("aiSettings.providerName"), t);
      let baseUrl = form.baseUrl.trim();
      let defaultModel = form.defaultModel.trim();
      let configPayload: Record<string, unknown>;

      if (isCodex) {
        setCodexDraft((current) => ({
          ...current,
          providerName,
        }));

        baseUrl = codexStatus.baseUrl.trim();
        defaultModel = codexStatus.model.trim();
        configPayload = buildCodexProfileConfig(codexStatus, {
          ...codexDraft,
          providerName,
        });

        setForm((current) => ({
          ...current,
          name: providerName,
        }));
      } else {
        defaultModel = requireNonEmpty(form.defaultModel, t("aiSettings.providerDefaultModel"), t);
        configPayload = parseJsonObject(form.configJson, t("aiSettings.providerAdvancedConfig"), t);
      }

      await upsertAIProviderProfile({
        id: normalizeOptionalString(form.id),
        name: providerName,
        kind: form.kind,
        baseUrl,
        defaultModel,
        defaultEmbeddingModel: isCodex ? "" : form.defaultEmbeddingModel.trim(),
        enabled: form.enabled,
        timeoutMs: parseIntegerField(form.timeoutMs, t("aiSettings.providerTimeout"), t, 1000),
        maxRetries: parseIntegerField(form.maxRetries, t("aiSettings.providerRetries"), t, 0),
        apiKey: isCodex ? null : normalizeOptionalString(form.apiKey),
        config: configPayload,
      }).then(ensureApiValue);

      await onRefresh();
      onNotice({ tone: "success", message: t("aiSettings.providerSaved") });
      onOpenChange(false);
    } catch (error) {
      onNotice({
        tone: "error",
        message: toErrorMessage(error, t("aiSettings.operationFailed")),
      });
    } finally {
      setBusy(false);
    }
  }

  function handleKindChange(value: string) {
    const nextKind = value as ProviderKind;
    const nextProviderName =
      nextKind === "codex"
        ? form.name.trim() || codexDraft.providerName.trim() || "codex"
        : form.name === "codex"
          ? ""
          : form.name;

    setForm((current) => {
      const next = createEmptyProviderForm(nextKind);
      return {
        ...current,
        kind: nextKind,
        name: nextProviderName,
        baseUrl: nextKind === current.kind ? current.baseUrl : next.baseUrl,
        defaultModel: nextKind === current.kind ? current.defaultModel : next.defaultModel,
        defaultEmbeddingModel:
          nextKind === current.kind ? current.defaultEmbeddingModel : next.defaultEmbeddingModel,
        enabled: nextKind === current.kind ? current.enabled : next.enabled,
        timeoutMs: nextKind === current.kind ? current.timeoutMs : next.timeoutMs,
        maxRetries: nextKind === current.kind ? current.maxRetries : next.maxRetries,
        apiKey: "",
        configJson: nextKind === current.kind ? current.configJson : next.configJson,
      };
    });

    if (nextKind === "codex") {
      setCodexDraft((current) => ({
        ...current,
        providerName: nextProviderName,
      }));
    }
  }

  return (
    <AiSettingsEditorDialog
      open={open}
      onOpenChange={onOpenChange}
      title={buildProviderDialogTitle(mode, provider, t)}
      hideHeader
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-w-[7rem]"
            onClick={() => onOpenChange(false)}
          >
            {t("aiSettings.cancel")}
          </Button>
          <Button
            type="button"
            size="sm"
            className="min-w-[7rem]"
            disabled={busy || codexLoading}
            onClick={() => {
              void handleSave();
            }}
          >
            <Save className="h-3.5 w-3.5" />
            {t("aiSettings.providerSave")}
          </Button>
        </div>
      }
    >
      <div className="grid gap-4">
        <AiSettingsFormSection title={t("aiSettings.sectionBasic")}>
          <div className="grid gap-3 md:grid-cols-2">
            <AiSettingsFormField
              label={t("aiSettings.providerName")}
            >
              <Input
                value={form.name}
                onChange={(event) => {
                  const nextValue = event.target.value;
                  setForm((current) => ({ ...current, name: nextValue }));
                  if (isCodex) {
                    setCodexDraft((current) => ({
                      ...current,
                      providerName: nextValue,
                    }));
                  }
                }}
              />
            </AiSettingsFormField>

            <AiSettingsFormField label={t("aiSettings.providerKind")}>
              <Select value={form.kind} onValueChange={handleKindChange}>
                <SelectTrigger className={AI_SETTINGS_SELECT_TRIGGER_CLASSNAME}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="codex">{t("aiSettings.providerKindCodex")}</SelectItem>
                  <SelectItem value="openAi">{t("aiSettings.providerKindOpenAi")}</SelectItem>
                  <SelectItem value="claude">{t("aiSettings.providerKindClaude")}</SelectItem>
                  <SelectItem value="ollama">{t("aiSettings.providerKindOllama")}</SelectItem>
                </SelectContent>
              </Select>
            </AiSettingsFormField>
          </div>
        </AiSettingsFormSection>

        {isCodex ? (
          <AiSettingsFormSection
            title={t("aiSettings.sectionStatus")}
            description={t("aiSettings.providerCodexStatusHint")}
          >
            <div className="grid gap-3">
              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 px-3 text-[11px]"
                  disabled={busy || codexLoading}
                  onClick={() => {
                    void handleReloadCodex();
                  }}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${codexLoading ? "animate-spin" : ""}`} />
                  {t("aiSettings.providerReloadCodex")}
                </Button>
              </div>

              {codexStatus.loadError ? (
                <AiSettingsInlineNote tone="warning">
                  <div className="font-medium">{t("aiSettings.providerCodexLoadError")}</div>
                  <div className="mt-1 break-words text-[11px] leading-5 text-[var(--theme-text-secondary)]">
                    {codexStatus.loadError}
                  </div>
                </AiSettingsInlineNote>
              ) : null}

              <div className="grid gap-3 md:grid-cols-2">
                <AiSettingsReadonlyField
                  label={t("aiSettings.providerCodexHome")}
                  value={codexStatus.codexHome}
                  monospace
                />
                <AiSettingsReadonlyField
                  label={t("aiSettings.providerCodexModelProvider")}
                  value={codexStatus.modelProvider}
                />
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <AiSettingsReadonlyField
                  label={t("aiSettings.providerCodexModel")}
                  value={codexStatus.model}
                />
                <AiSettingsReadonlyField
                  label={t("aiSettings.providerCodexReasoning")}
                  value={codexStatus.modelReasoningEffort}
                />
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <AiSettingsReadonlyField
                  label={t("aiSettings.providerCodexConfigPath")}
                  value={codexStatus.configPath}
                  monospace
                />
                <AiSettingsReadonlyField
                  label={t("aiSettings.providerCodexAuthPath")}
                  value={codexStatus.authPath}
                  monospace
                />
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <AiSettingsReadonlyField
                  label={t("aiSettings.providerCodexCliPath")}
                  value={codexStatus.cliPath}
                  monospace
                />
                <AiSettingsReadonlyField
                  label={t("aiSettings.providerCodexCliVersion")}
                  value={codexStatus.cliVersion}
                />
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <AiSettingsReadonlyField
                  label={t("aiSettings.providerCodexEndpoint")}
                  value={codexStatus.baseUrl}
                  monospace
                />
                <AiSettingsReadonlyField
                  label={t("aiSettings.providerCodexAuth")}
                  value={
                    codexStatus.hasOpenaiApiKey || codexStatus.hasAnthropicApiKey
                      ? t("aiSettings.providerCodexAuthReady")
                      : t("aiSettings.providerCodexAuthMissing")
                  }
                />
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <AiSettingsReadonlyField
                  label={t("aiSettings.providerCodexCliStatus")}
                  value={
                    codexStatus.cliAvailable
                      ? t("aiSettings.providerCodexCliReady")
                      : t("aiSettings.providerCodexCliMissing")
                  }
                />
              </div>

              {!codexStatus.cliAvailable && codexStatus.cliError ? (
                <AiSettingsInlineNote tone="warning">
                  <div className="font-medium">{t("aiSettings.providerCodexCliMissing")}</div>
                  <div className="mt-1 break-words text-[11px] leading-5 text-[var(--theme-text-secondary)]">
                    {codexStatus.cliError}
                  </div>
                </AiSettingsInlineNote>
              ) : null}
            </div>
          </AiSettingsFormSection>
        ) : null}

        {isCodex ? (
          <AiSettingsFormSection title={t("aiSettings.sectionAdvanced")}>
            <div className="grid gap-4">
              <AiSettingsFormField label={t("aiSettings.providerConfigToml")}>
                <Textarea
                  value={codexDraft.configToml}
                  onChange={(event) =>
                    setCodexDraft((current) => ({
                      ...current,
                      configToml: event.target.value,
                    }))
                  }
                  className="min-h-[220px] font-mono text-[12px] leading-6"
                />
              </AiSettingsFormField>

              <AiSettingsFormField label={t("aiSettings.providerAuthJson")}>
                <Textarea
                  value={codexDraft.authJson}
                  onChange={(event) =>
                    setCodexDraft((current) => ({
                      ...current,
                      authJson: event.target.value,
                    }))
                  }
                  className="min-h-[180px] font-mono text-[12px] leading-6"
                />
              </AiSettingsFormField>
            </div>
          </AiSettingsFormSection>
        ) : null}

        {!isCodex ? (
          <>
            <AiSettingsFormSection title={t("aiSettings.sectionConnection")}>
              <div className="grid gap-3 md:grid-cols-2">
                <AiSettingsFormField label={t("aiSettings.providerBaseUrl")}>
                  <Input
                    value={form.baseUrl}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, baseUrl: event.target.value }))
                    }
                  />
                </AiSettingsFormField>

                <AiSettingsFormField
                  label={t("aiSettings.providerApiKey")}
                  hint={provider?.hasSecret ? t("aiSettings.providerApiKeyHint") : undefined}
                >
                  <Input
                    type="password"
                    value={form.apiKey}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, apiKey: event.target.value }))
                    }
                  />
                </AiSettingsFormField>
              </div>
            </AiSettingsFormSection>

            <AiSettingsFormSection title={t("aiSettings.sectionModels")}>
              <div className="grid gap-3 md:grid-cols-2">
                <AiSettingsFormField label={t("aiSettings.providerDefaultModel")}>
                  <Input
                    value={form.defaultModel}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, defaultModel: event.target.value }))
                    }
                  />
                </AiSettingsFormField>

                <AiSettingsFormField label={t("aiSettings.providerDefaultEmbeddingModel")}>
                  <Input
                    value={form.defaultEmbeddingModel}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        defaultEmbeddingModel: event.target.value,
                      }))
                    }
                  />
                </AiSettingsFormField>
              </div>
            </AiSettingsFormSection>
          </>
        ) : null}

        {!isCodex ? (
          <AiSettingsFormSection title={t("aiSettings.sectionAdvanced")}>
            <AiSettingsFormField label={t("aiSettings.providerAdvancedConfig")}>
              <Textarea
                value={form.configJson}
                onChange={(event) =>
                  setForm((current) => ({ ...current, configJson: event.target.value }))
                }
                className="min-h-[180px]"
              />
            </AiSettingsFormField>
          </AiSettingsFormSection>
        ) : null}
      </div>
    </AiSettingsEditorDialog>
  );
}
