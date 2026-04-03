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

function readConfigBoolean(config: Record<string, unknown>, key: string) {
  return config[key] === true;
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
  const codexCliAvailable = readConfigBoolean(provider.config, "cliAvailable");
  const codexCliError = readConfigString(provider.config, "cliError");
  const authState = provider.hasSecret
    ? t("aiSettings.providerCodexAuthReady")
    : t("aiSettings.providerCodexAuthMissing");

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

        <AiSettingsFormSection title={t("aiSettings.sectionConnection")}>
          <div className="grid gap-3">
            <AiSettingsReadonlyField
              label={t("aiSettings.providerBaseUrl")}
              value={provider.baseUrl}
              monospace
            />
          </div>
        </AiSettingsFormSection>

        {isCodex ? (
          <AiSettingsFormSection title={t("aiSettings.sectionStatus")}>
            <div className="grid gap-3 md:grid-cols-2">
              <AiSettingsReadonlyField
                label={t("aiSettings.providerCodexConfigPath")}
                value={readConfigString(provider.config, "configPath")}
                monospace
              />
              <AiSettingsReadonlyField
                label={t("aiSettings.providerCodexAuthPath")}
                value={readConfigString(provider.config, "authPath")}
                monospace
              />
            </div>

            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <AiSettingsReadonlyField
                label={t("aiSettings.providerCodexModelProvider")}
                value={readConfigString(provider.config, "modelProvider")}
              />
              <AiSettingsReadonlyField
                label={t("aiSettings.providerCodexCliStatus")}
                value={
                  codexCliAvailable
                    ? t("aiSettings.providerCodexCliReady")
                    : t("aiSettings.providerCodexCliMissing")
                }
              />
            </div>

            <div className="mt-3 grid gap-3 md:grid-cols-2">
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
                label={t("aiSettings.providerCodexAuth")}
                value={authState}
              />
            </div>

            {!codexCliAvailable && codexCliError ? (
              <AiSettingsInlineNote tone="warning">
                <div className="font-medium">{t("aiSettings.providerCodexCliMissing")}</div>
                <div className="mt-1 break-words text-[11px] leading-5 text-[var(--theme-text-secondary)]">
                  {codexCliError}
                </div>
              </AiSettingsInlineNote>
            ) : null}
          </AiSettingsFormSection>
        ) : null}
      </div>
    </AiSettingsEditorDialog>
  );
}
