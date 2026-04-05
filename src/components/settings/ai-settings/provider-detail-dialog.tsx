"use client";

import { Button } from "@components/ui/button";
import { useI18n } from "@hooks/app/use-i18n";
import type { ProviderProfile } from "@services/api/ai";
import {
  AiSettingsEditorDialog,
  AiSettingsFormSection,
  AiSettingsInlineNote,
  AiSettingsReadonlyField,
} from "./shared";
import { providerKindLabel } from "./provider-helpers";

type ProviderDetailDialogProps = {
  open: boolean;
  provider: ProviderProfile | null;
  onOpenChange: (open: boolean) => void;
};

function readConfigString(config: Record<string, unknown>, key: string) {
  const value = config[key];
  return typeof value === "string" ? value : "";
}

function readConfigBool(config: Record<string, unknown>, key: string) {
  return config[key] === true;
}

function readConfigList(config: Record<string, unknown>, key: string) {
  const value = config[key];
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

export function AIProviderDetailDialog({
  open,
  provider,
  onOpenChange,
}: ProviderDetailDialogProps) {
  const { t } = useI18n();

  if (!provider) {
    return null;
  }

  const isCodex = provider.kind === "codex";
  const codexLoadError = readConfigString(provider.config, "loadError");
  const authConfigured = readConfigBool(provider.config, "authConfigured") || provider.hasSecret;
  const authState = authConfigured
    ? t("aiSettings.providerCodexAuthReady")
    : t("aiSettings.providerCodexAuthMissing");
  const mcpTools = readConfigList(provider.config, "mcpTools").join(", ");

  return (
    <AiSettingsEditorDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("aiSettings.providerDetail", { name: provider.name })}
      footer={
        <div className="flex justify-end">
          <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            {t("aiSettings.close")}
          </Button>
        </div>
      }
    >
      <div className="grid gap-4">
        <AiSettingsFormSection title={t("aiSettings.sectionBasic")}>
          <div className="grid gap-3 md:grid-cols-2">
            <AiSettingsReadonlyField label={t("aiSettings.providerName")} value={provider.name} />
            <AiSettingsReadonlyField
              label={t("aiSettings.providerKind")}
              value={providerKindLabel(provider.kind, t)}
            />
          </div>
        </AiSettingsFormSection>

        <AiSettingsFormSection title={t("aiSettings.sectionModels")}>
          <div className="grid gap-3 md:grid-cols-2">
            <AiSettingsReadonlyField
              label={t("aiSettings.providerDefaultModel")}
              value={provider.defaultModel}
            />
            {isCodex ? (
              <AiSettingsReadonlyField
                label={t("aiSettings.providerCodexReasoning")}
                value={readConfigString(provider.config, "modelReasoningEffort")}
              />
            ) : (
              <AiSettingsReadonlyField
                label={t("aiSettings.providerDefaultEmbeddingModel")}
                value={provider.defaultEmbeddingModel}
              />
            )}
          </div>
        </AiSettingsFormSection>

        {!isCodex ? (
          <AiSettingsFormSection title={t("aiSettings.sectionConnection")}>
            <div className="grid gap-3">
              <AiSettingsReadonlyField
                label={t("aiSettings.providerBaseUrl")}
                value={provider.baseUrl}
                monospace
              />
            </div>
          </AiSettingsFormSection>
        ) : null}

        {isCodex ? (
          <AiSettingsFormSection title={t("aiSettings.sectionStatus")}>
            <div className="grid gap-3 md:grid-cols-2">
              <AiSettingsReadonlyField
                label={t("aiSettings.providerCodexCliPath")}
                value={readConfigString(provider.config, "cliPath")}
                monospace
              />
              <AiSettingsReadonlyField
                label={t("aiSettings.providerCodexCliVersion")}
                value={readConfigString(provider.config, "cliVersion")}
              />
            </div>

            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <AiSettingsReadonlyField
                label={t("aiSettings.providerCodexCliAvailable")}
                value={
                  readConfigBool(provider.config, "cliAvailable")
                    ? t("aiSettings.on")
                    : t("aiSettings.off")
                }
              />
              <AiSettingsReadonlyField
                label={t("aiSettings.providerCodexConfigPath")}
                value={readConfigString(provider.config, "configPath")}
                monospace
              />
            </div>

            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <AiSettingsReadonlyField
                label={t("aiSettings.providerCodexAuthPath")}
                value={readConfigString(provider.config, "authPath")}
                monospace
              />
              <AiSettingsReadonlyField
                label={t("aiSettings.providerCodexHome")}
                value={readConfigString(provider.config, "codexHome")}
                monospace
              />
            </div>

            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <AiSettingsReadonlyField
                label={t("aiSettings.providerCodexModelProvider")}
                value={readConfigString(provider.config, "modelProvider")}
              />
              <AiSettingsReadonlyField
                label={t("aiSettings.providerCodexReasoning")}
                value={readConfigString(provider.config, "modelReasoningEffort")}
              />
            </div>

            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <AiSettingsReadonlyField
                label={t("aiSettings.providerCodexDefaultProfile")}
                value={readConfigString(provider.config, "defaultProfile")}
              />
              <AiSettingsReadonlyField
                label={t("aiSettings.providerCodexSandboxMode")}
                value={readConfigString(provider.config, "sandboxMode")}
              />
            </div>

            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <AiSettingsReadonlyField
                label={t("aiSettings.providerCodexApprovalPolicy")}
                value={readConfigString(provider.config, "approvalPolicy")}
              />
              <AiSettingsReadonlyField
                label={t("aiSettings.providerCodexAuth")}
                value={authState}
              />
            </div>

            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <AiSettingsReadonlyField
                label={t("aiSettings.providerCodexMcpBridge")}
                value={
                  readConfigBool(provider.config, "mcpBridgeRegistered")
                    ? t("aiSettings.providerCodexMcpBridgeReady")
                    : t("aiSettings.providerCodexMcpBridgeMissing")
                }
              />
              <AiSettingsReadonlyField
                label={t("aiSettings.providerCodexMcpCommand")}
                value={readConfigString(provider.config, "mcpBridgeCommand")}
                monospace
              />
            </div>

            <div className="mt-3 grid gap-3">
              <AiSettingsReadonlyField
                label={t("aiSettings.providerCodexMcpTools")}
                value={mcpTools}
              />
            </div>

            {codexLoadError ? (
              <AiSettingsInlineNote tone="warning">
                <div className="font-medium">{t("aiSettings.providerCodexLoadError")}</div>
                <div className="mt-1 break-words text-[11px] leading-5 text-[var(--theme-text-secondary)]">
                  {codexLoadError}
                </div>
              </AiSettingsInlineNote>
            ) : null}
          </AiSettingsFormSection>
        ) : null}
      </div>
    </AiSettingsEditorDialog>
  );
}
