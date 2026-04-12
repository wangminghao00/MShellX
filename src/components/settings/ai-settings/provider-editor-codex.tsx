"use client";

import type { Dispatch, SetStateAction } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@components/ui/button";
import { Input, Textarea } from "@components/ui/input";
import type { TranslateFn } from "@i18n/messages";
import type { CodexConfig } from "@services/api/ai";
import {
  AiSettingsFormField,
  AiSettingsFormSection,
  AiSettingsInlineNote,
  AiSettingsReadonlyField,
} from "./shared";

export type CodexEditorMode = "form" | "file";
export type CodexDraftSource = "status" | "form" | "file";

export type CodexFormDraftState = {
  providerName: string;
  model: string;
  modelReasoningEffort: string;
  sandboxMode: string;
  approvalPolicy: string;
  profile: string;
};

export type CodexFileDraftState = {
  configToml: string;
  authJson: string;
};

export type CodexDraftState = {
  mode: CodexEditorMode;
  source: CodexDraftSource;
  dirty: boolean;
  formDraft: CodexFormDraftState;
  fileDraft: CodexFileDraftState;
};

export const EMPTY_CODEX_CONFIG: CodexConfig = {
  providerName: "",
  codexHome: "",
  configPath: "",
  authPath: "",
  configToml: "",
  authJson: "{}",
  cliPath: "",
  cliVersion: "",
  cliAvailable: false,
  model: "",
  modelOptions: [],
  modelReasoningEffort: "",
  modelProvider: "",
  defaultProfile: "",
  sandboxMode: "",
  approvalPolicy: "",
  authConfigured: false,
  loadError: "",
};

export const EMPTY_CODEX_DRAFT: CodexDraftState = {
  mode: "form",
  source: "status",
  dirty: false,
  formDraft: {
    providerName: "codex",
    model: "",
    modelReasoningEffort: "",
    sandboxMode: "",
    approvalPolicy: "",
    profile: "",
  },
  fileDraft: {
    configToml: "",
    authJson: "{}",
  },
};

type ProviderEditorCodexProps = {
  busy: boolean;
  codexLoading: boolean;
  codexPatching: boolean;
  codexStatus: CodexConfig;
  draft: CodexDraftState;
  t: TranslateFn;
  onDraftChange: Dispatch<SetStateAction<CodexDraftState>>;
  onProviderNameChange: (providerName: string) => void;
  onModeChange: (mode: CodexEditorMode) => void;
  onReload: () => void;
};

export function ProviderEditorCodex({
  busy,
  codexLoading,
  codexPatching,
  codexStatus,
  draft,
  t,
  onDraftChange,
  onProviderNameChange,
  onModeChange,
  onReload,
}: ProviderEditorCodexProps) {
  const formDisabled = busy || codexLoading || codexPatching;

  return (
    <>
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
              disabled={busy || codexLoading || codexPatching}
              onClick={onReload}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${codexLoading ? "animate-spin" : ""}`}
              />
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
              label={t("aiSettings.providerCodexCliPath")}
              value={codexStatus.cliPath}
              monospace
            />
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <AiSettingsReadonlyField
              label={t("aiSettings.providerCodexCliVersion")}
              value={codexStatus.cliVersion}
            />
            <AiSettingsReadonlyField
              label={t("aiSettings.providerCodexCliAvailable")}
              value={codexStatus.cliAvailable ? t("aiSettings.on") : t("aiSettings.off")}
            />
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <AiSettingsReadonlyField
              label={t("aiSettings.providerCodexModel")}
              value={codexStatus.model}
            />
            <AiSettingsReadonlyField
              label={t("aiSettings.providerCodexModelProvider")}
              value={codexStatus.modelProvider}
            />
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <AiSettingsReadonlyField
              label={t("aiSettings.providerCodexReasoning")}
              value={codexStatus.modelReasoningEffort}
            />
            <AiSettingsReadonlyField
              label={t("aiSettings.providerCodexDefaultProfile")}
              value={codexStatus.defaultProfile}
            />
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <AiSettingsReadonlyField
              label={t("aiSettings.providerCodexSandboxMode")}
              value={codexStatus.sandboxMode}
            />
            <AiSettingsReadonlyField
              label={t("aiSettings.providerCodexApprovalPolicy")}
              value={codexStatus.approvalPolicy}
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

          <div className="grid gap-3">
            <AiSettingsReadonlyField
              label={t("aiSettings.providerCodexAuth")}
              value={
                codexStatus.authConfigured
                  ? t("aiSettings.providerCodexAuthReady")
                  : t("aiSettings.providerCodexAuthMissing")
              }
            />
          </div>
        </div>
      </AiSettingsFormSection>

      <AiSettingsFormSection
        title={t("aiSettings.sectionRuntime")}
        description={t("aiSettings.providerCodexFormHint")}
      >
        <div className="grid gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_40%,transparent)] px-3 py-2.5">
            <span className="text-xs text-[var(--theme-text-secondary)]">
              {t("aiSettings.providerCodexEditorMode")}
            </span>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant={draft.mode === "form" ? "secondary" : "ghost"}
                size="sm"
                className="h-8 px-3 text-[11px]"
                disabled={formDisabled}
                onClick={() => onModeChange("form")}
              >
                {t("aiSettings.providerCodexEditorModeForm")}
              </Button>
              <Button
                type="button"
                variant={draft.mode === "file" ? "secondary" : "ghost"}
                size="sm"
                className="h-8 px-3 text-[11px]"
                disabled={formDisabled}
                onClick={() => onModeChange("file")}
              >
                {t("aiSettings.providerCodexEditorModeFile")}
              </Button>
            </div>
          </div>

          {draft.mode === "form" ? (
            <div className="grid gap-3 md:grid-cols-2">
              <AiSettingsFormField label={t("aiSettings.providerName")}>
                <Input
                  value={draft.formDraft.providerName}
                  disabled={formDisabled}
                  onChange={(event) => {
                    const nextValue = event.target.value;
                    onProviderNameChange(nextValue);
                    onDraftChange((current) => ({
                      ...current,
                      source: "form",
                      dirty: true,
                      formDraft: {
                        ...current.formDraft,
                        providerName: nextValue,
                      },
                    }));
                  }}
                />
              </AiSettingsFormField>

              <AiSettingsFormField label={t("aiSettings.providerCodexModel")}>
                <Input
                  value={draft.formDraft.model}
                  list="ai-settings-codex-model-options"
                  disabled={formDisabled}
                  onChange={(event) =>
                    onDraftChange((current) => ({
                      ...current,
                      source: "form",
                      dirty: true,
                      formDraft: {
                        ...current.formDraft,
                        model: event.target.value,
                      },
                    }))
                  }
                />
                <datalist id="ai-settings-codex-model-options">
                  {codexStatus.modelOptions.map((option) => (
                    <option key={option} value={option} />
                  ))}
                </datalist>
              </AiSettingsFormField>

              <AiSettingsFormField label={t("aiSettings.providerCodexReasoning")}>
                <Input
                  value={draft.formDraft.modelReasoningEffort}
                  disabled={formDisabled}
                  onChange={(event) =>
                    onDraftChange((current) => ({
                      ...current,
                      source: "form",
                      dirty: true,
                      formDraft: {
                        ...current.formDraft,
                        modelReasoningEffort: event.target.value,
                      },
                    }))
                  }
                />
              </AiSettingsFormField>

              <AiSettingsFormField label={t("aiSettings.providerCodexSandboxMode")}>
                <Input
                  value={draft.formDraft.sandboxMode}
                  disabled={formDisabled}
                  onChange={(event) =>
                    onDraftChange((current) => ({
                      ...current,
                      source: "form",
                      dirty: true,
                      formDraft: {
                        ...current.formDraft,
                        sandboxMode: event.target.value,
                      },
                    }))
                  }
                />
              </AiSettingsFormField>

              <AiSettingsFormField label={t("aiSettings.providerCodexApprovalPolicy")}>
                <Input
                  value={draft.formDraft.approvalPolicy}
                  disabled={formDisabled}
                  onChange={(event) =>
                    onDraftChange((current) => ({
                      ...current,
                      source: "form",
                      dirty: true,
                      formDraft: {
                        ...current.formDraft,
                        approvalPolicy: event.target.value,
                      },
                    }))
                  }
                />
              </AiSettingsFormField>

              <AiSettingsFormField label={t("aiSettings.providerCodexDefaultProfile")}>
                <Input
                  value={draft.formDraft.profile}
                  disabled={formDisabled}
                  onChange={(event) =>
                    onDraftChange((current) => ({
                      ...current,
                      source: "form",
                      dirty: true,
                      formDraft: {
                        ...current.formDraft,
                        profile: event.target.value,
                      },
                    }))
                  }
                />
              </AiSettingsFormField>
            </div>
          ) : null}
        </div>
      </AiSettingsFormSection>

      <AiSettingsFormSection title={t("aiSettings.sectionLocalFiles")}>
        <div className="grid gap-4">
          <AiSettingsInlineNote>
            {t("aiSettings.providerCodexWriteHint")}
          </AiSettingsInlineNote>

          <AiSettingsFormField label={t("aiSettings.providerConfigToml")}>
            <Textarea
              value={draft.fileDraft.configToml}
              disabled={draft.mode !== "file" || formDisabled}
              onChange={(event) =>
                onDraftChange((current) => ({
                  ...current,
                  source: "file",
                  dirty: true,
                  fileDraft: {
                    ...current.fileDraft,
                    configToml: event.target.value,
                  },
                }))
              }
              className="min-h-[220px] font-mono text-[12px] leading-6"
            />
          </AiSettingsFormField>

          <AiSettingsFormField label={t("aiSettings.providerAuthJson")}>
            <Textarea
              value={draft.fileDraft.authJson}
              disabled={draft.mode !== "file" || formDisabled}
              onChange={(event) =>
                onDraftChange((current) => ({
                  ...current,
                  source: "file",
                  dirty: true,
                  fileDraft: {
                    ...current.fileDraft,
                    authJson: event.target.value,
                  },
                }))
              }
              className="min-h-[180px] font-mono text-[12px] leading-6"
            />
          </AiSettingsFormField>
        </div>
      </AiSettingsFormSection>
    </>
  );
}
