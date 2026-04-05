"use client";

import type { Dispatch, SetStateAction } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@components/ui/button";
import { Textarea } from "@components/ui/input";
import type { TranslateFn } from "@i18n/messages";
import type { CodexConfig } from "@services/api/ai";
import {
  AiSettingsFormField,
  AiSettingsFormSection,
  AiSettingsInlineNote,
  AiSettingsReadonlyField,
} from "./shared";

export type CodexDraftState = {
  providerName: string;
  configToml: string;
  authJson: string;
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
  mcpBridgeRegistered: false,
  mcpBridgeCommand: "",
  mcpTools: [],
  authConfigured: false,
  loadError: "",
};

export const EMPTY_CODEX_DRAFT: CodexDraftState = {
  providerName: "codex",
  configToml: "",
  authJson: "{}",
};

type ProviderEditorCodexProps = {
  busy: boolean;
  codexLoading: boolean;
  codexStatus: CodexConfig;
  draft: CodexDraftState;
  t: TranslateFn;
  onDraftChange: Dispatch<SetStateAction<CodexDraftState>>;
  onReload: () => void;
};

export function ProviderEditorCodex({
  busy,
  codexLoading,
  codexStatus,
  draft,
  t,
  onDraftChange,
  onReload,
}: ProviderEditorCodexProps) {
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
              disabled={busy || codexLoading}
              onClick={onReload}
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

          <div className="grid gap-3 md:grid-cols-2">
            <AiSettingsReadonlyField
              label={t("aiSettings.providerCodexAuth")}
              value={
                codexStatus.authConfigured
                  ? t("aiSettings.providerCodexAuthReady")
                  : t("aiSettings.providerCodexAuthMissing")
              }
            />
            <AiSettingsReadonlyField
              label={t("aiSettings.providerCodexMcpBridge")}
              value={
                codexStatus.mcpBridgeRegistered
                  ? t("aiSettings.providerCodexMcpBridgeReady")
                  : t("aiSettings.providerCodexMcpBridgeMissing")
              }
            />
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <AiSettingsReadonlyField
              label={t("aiSettings.providerCodexMcpCommand")}
              value={codexStatus.mcpBridgeCommand}
              monospace
            />
            <AiSettingsReadonlyField
              label={t("aiSettings.providerCodexMcpTools")}
              value={codexStatus.mcpTools.join(", ")}
            />
          </div>
        </div>
      </AiSettingsFormSection>

      <AiSettingsFormSection title={t("aiSettings.sectionLocalFiles")}>
        <div className="grid gap-4">
          <AiSettingsInlineNote>
            {t("aiSettings.providerCodexWriteHint")}
          </AiSettingsInlineNote>

          <AiSettingsFormField label={t("aiSettings.providerConfigToml")}>
            <Textarea
              value={draft.configToml}
              onChange={(event) =>
                onDraftChange((current) => ({
                  ...current,
                  configToml: event.target.value,
                }))
              }
              className="min-h-[220px] font-mono text-[12px] leading-6"
            />
          </AiSettingsFormField>

          <AiSettingsFormField label={t("aiSettings.providerAuthJson")}>
            <Textarea
              value={draft.authJson}
              onChange={(event) =>
                onDraftChange((current) => ({
                  ...current,
                  authJson: event.target.value,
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
