"use client";

import { useEffect, useState } from "react";
import { Save } from "lucide-react";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";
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
  patchAICodexConfigToml,
  saveAICodexConfig,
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
  parseIntegerField,
  requireNonEmpty,
  toErrorMessage,
  type NoticeState,
} from "./shared";
import {
  createEmptyProviderForm,
  toProviderForm,
  type ProviderFormState,
} from "./provider-helpers";
import {
  ProviderEditorCodex,
  type CodexDraftState,
  type CodexEditorMode,
  EMPTY_CODEX_CONFIG,
  EMPTY_CODEX_DRAFT,
} from "./provider-editor-codex";
import { parseProviderConfigJson, ProviderEditorNetwork } from "./provider-editor-network";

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

function createCodexDraft(provider: ProviderProfile | null): CodexDraftState {
  const providerName =
    provider && provider.kind === "codex" ? provider.name.trim() || "codex" : "codex";

  return {
    ...EMPTY_CODEX_DRAFT,
    formDraft: {
      ...EMPTY_CODEX_DRAFT.formDraft,
      providerName,
    },
  };
}

function codexDraftFromStatus(
  codexStatus: CodexConfig,
  fallbackName: string,
  mode: CodexEditorMode,
): CodexDraftState {
  const providerName = fallbackName.trim() || codexStatus.providerName.trim() || "codex";

  return {
    mode,
    source: "status",
    dirty: false,
    formDraft: {
      providerName,
      model: codexStatus.model,
      modelReasoningEffort: codexStatus.modelReasoningEffort,
      sandboxMode: codexStatus.sandboxMode,
      approvalPolicy: codexStatus.approvalPolicy,
      profile: codexStatus.defaultProfile,
    },
    fileDraft: {
      configToml: codexStatus.configToml,
      authJson: codexStatus.authJson,
    },
  };
}

function buildCodexProfileConfig(codexStatus: CodexConfig) {
  return {
    source: "codexCli",
    configPath: codexStatus.configPath,
    authPath: codexStatus.authPath,
    codexHome: codexStatus.codexHome,
    cliPath: codexStatus.cliPath,
    cliVersion: codexStatus.cliVersion,
    cliAvailable: codexStatus.cliAvailable,
    modelProvider: codexStatus.modelProvider,
    modelReasoningEffort: codexStatus.modelReasoningEffort,
    defaultProfile: codexStatus.defaultProfile,
    sandboxMode: codexStatus.sandboxMode,
    approvalPolicy: codexStatus.approvalPolicy,
    authConfigured: codexStatus.authConfigured,
    loadError: codexStatus.loadError,
  };
}

function toCodexTomlPatchInput(draft: CodexDraftState) {
  return {
    configToml: draft.fileDraft.configToml,
    formPatch: {
      providerName: draft.formDraft.providerName,
      model: draft.formDraft.model,
      modelReasoningEffort: draft.formDraft.modelReasoningEffort,
      sandboxMode: draft.formDraft.sandboxMode,
      approvalPolicy: draft.formDraft.approvalPolicy,
      profile: draft.formDraft.profile,
    },
  };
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
  const [codexPatching, setCodexPatching] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    setForm(toProviderForm(provider));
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
        setCodexDraft((current) => {
          if (current.dirty) {
            return current;
          }
          return codexDraftFromStatus(next, form.name, current.mode);
        });
        setForm((current) => ({
          ...current,
          name: current.name.trim() || next.providerName.trim() || "codex",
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
      setCodexDraft((current) => codexDraftFromStatus(next, form.name, current.mode));
      setForm((current) => ({
        ...current,
        name: current.name.trim() || next.providerName.trim() || "codex",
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

  async function renderCodexTomlFromFormDraft(nextDraft: CodexDraftState) {
    return ensureApiValue(await patchAICodexConfigToml(toCodexTomlPatchInput(nextDraft)));
  }

  async function handleCodexModeChange(nextMode: CodexEditorMode) {
    if (nextMode === codexDraft.mode) {
      return;
    }

    if (nextMode === "form") {
      setCodexDraft((current) => ({ ...current, mode: "form" }));
      return;
    }

    setCodexPatching(true);
    onNotice(null);
    try {
      const patchedToml = await renderCodexTomlFromFormDraft(codexDraft);
      setCodexDraft((current) => ({
        ...current,
        mode: "file",
        source: "form",
        dirty: current.dirty || current.fileDraft.configToml !== patchedToml,
        fileDraft: {
          ...current.fileDraft,
          configToml: patchedToml,
        },
      }));
    } catch (error) {
      onNotice({
        tone: "error",
        message: toErrorMessage(error, t("aiSettings.operationFailed")),
      });
    } finally {
      setCodexPatching(false);
    }
  }

  async function handleSave() {
    setBusy(true);
    onNotice(null);

    try {
      const providerName = requireNonEmpty(
        isCodex ? codexDraft.formDraft.providerName : form.name,
        t("aiSettings.providerName"),
        t,
      );
      let baseUrl = form.baseUrl.trim();
      let defaultModel = form.defaultModel.trim();
      let configPayload: Record<string, unknown>;

      if (isCodex) {
        let finalConfigToml = codexDraft.fileDraft.configToml;
        if (codexDraft.mode === "form") {
          setCodexPatching(true);
          finalConfigToml = await renderCodexTomlFromFormDraft(codexDraft);
          setCodexDraft((current) => ({
            ...current,
            source: "form",
            dirty: current.dirty || current.fileDraft.configToml !== finalConfigToml,
            fileDraft: {
              ...current.fileDraft,
              configToml: finalConfigToml,
            },
          }));
          setCodexPatching(false);
        }

        const nextCodexStatus = ensureApiValue(
          await saveAICodexConfig({
            providerName,
            configToml: finalConfigToml,
            authJson: codexDraft.fileDraft.authJson,
          }),
        );
        setCodexStatus(nextCodexStatus);
        setCodexDraft((current) => codexDraftFromStatus(nextCodexStatus, providerName, current.mode));
        setForm((current) => ({
          ...current,
          name: providerName,
        }));
        if (form.enabled && nextCodexStatus.loadError.trim()) {
          throw new Error(nextCodexStatus.loadError.trim());
        }
        if (form.enabled && !nextCodexStatus.cliAvailable) {
          throw new Error("Codex CLI is unavailable. Please verify `codex --version`.");
        }
        if (form.enabled && !nextCodexStatus.authConfigured) {
          throw new Error("Codex auth is not configured in ~/.codex/auth.json");
        }
        baseUrl = "";
        defaultModel = nextCodexStatus.model.trim();
        configPayload = buildCodexProfileConfig(nextCodexStatus);
      } else {
        defaultModel = requireNonEmpty(form.defaultModel, t("aiSettings.providerDefaultModel"), t);
        configPayload = parseProviderConfigJson(form.configJson, t);
      }

      await upsertAIProviderProfile({
        id: form.id || null,
        name: providerName,
        kind: form.kind,
        baseUrl,
        defaultModel,
        defaultEmbeddingModel: isCodex ? "" : form.defaultEmbeddingModel.trim(),
        enabled: form.enabled,
        timeoutMs: parseIntegerField(form.timeoutMs, t("aiSettings.providerTimeout"), t, 1000),
        maxRetries: parseIntegerField(form.maxRetries, t("aiSettings.providerRetries"), t, 0),
        apiKey: isCodex ? null : form.apiKey.trim() || null,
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
      setCodexPatching(false);
      setBusy(false);
    }
  }

  function handleKindChange(value: string) {
    const nextKind = value as ProviderKind;
    const nextProviderName = nextKind === "codex" ? form.name.trim() || "codex" : form.name;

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
        mode: "form",
        source: "form",
        dirty: true,
        formDraft: {
          ...current.formDraft,
          providerName: nextProviderName,
        },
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
            disabled={busy || codexLoading || codexPatching}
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
            <AiSettingsFormField label={t("aiSettings.providerName")}>
              <Input
                value={form.name}
                onChange={(event) => {
                  const nextValue = event.target.value;
                  setForm((current) => ({ ...current, name: nextValue }));
                  if (isCodex) {
                    setCodexDraft((current) => ({
                      ...current,
                      source: "form",
                      dirty: true,
                      formDraft: {
                        ...current.formDraft,
                        providerName: nextValue,
                      },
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
                  <SelectItem value="claudeCode">
                    {t("aiSettings.providerKindClaudeCode")}
                  </SelectItem>
                  <SelectItem value="local">{t("aiSettings.providerKindLocal")}</SelectItem>
                </SelectContent>
              </Select>
            </AiSettingsFormField>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <AiSettingsFormField label={t("aiSettings.providerTimeout")}>
              <Input
                value={form.timeoutMs}
                onChange={(event) =>
                  setForm((current) => ({ ...current, timeoutMs: event.target.value }))
                }
              />
            </AiSettingsFormField>

            <AiSettingsFormField label={t("aiSettings.providerRetries")}>
              <Input
                value={form.maxRetries}
                onChange={(event) =>
                  setForm((current) => ({ ...current, maxRetries: event.target.value }))
                }
              />
            </AiSettingsFormField>
          </div>
        </AiSettingsFormSection>

        {isCodex ? (
          <ProviderEditorCodex
            busy={busy}
            codexLoading={codexLoading}
            codexPatching={codexPatching}
            codexStatus={codexStatus}
            draft={codexDraft}
            t={t}
            onDraftChange={setCodexDraft}
            onProviderNameChange={(providerName) => {
              setForm((current) => ({ ...current, name: providerName }));
            }}
            onModeChange={(nextMode) => {
              void handleCodexModeChange(nextMode);
            }}
            onReload={() => {
              void handleReloadCodex();
            }}
          />
        ) : (
          <ProviderEditorNetwork
            form={form}
            provider={provider}
            t={t}
            onFormChange={setForm}
          />
        )}
      </div>
    </AiSettingsEditorDialog>
  );
}
