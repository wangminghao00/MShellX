"use client";

import type { Dispatch, SetStateAction } from "react";
import { Input, Textarea } from "@components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@components/ui/select";
import type { TranslateFn } from "@i18n/messages";
import type { ProviderProfile } from "@services/api/ai";
import {
  AI_SETTINGS_SELECT_TRIGGER_CLASSNAME,
  AiSettingsFormField,
  AiSettingsFormSection,
  parseJsonObject,
} from "./shared";
import type { ProviderFormState } from "./provider-helpers";

type ProviderEditorNetworkProps = {
  form: ProviderFormState;
  provider: ProviderProfile | null;
  t: TranslateFn;
  onFormChange: Dispatch<SetStateAction<ProviderFormState>>;
};

function safeConfigJson(raw: string) {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function updateConfigJson(raw: string, patch: Record<string, unknown>) {
  const next = {
    ...safeConfigJson(raw),
    ...patch,
  };
  return JSON.stringify(next, null, 2);
}

export function ProviderEditorNetwork({
  form,
  provider,
  t,
  onFormChange,
}: ProviderEditorNetworkProps) {
  const localTransport = (() => {
    const config = safeConfigJson(form.configJson);
    const value = config.transport;
    return value === "ollama" || value === "openaiCompatible" ? value : "auto";
  })();

  return (
    <>
      <AiSettingsFormSection title={t("aiSettings.sectionConnection")}>
        <div className="grid gap-3 md:grid-cols-2">
          <AiSettingsFormField label={t("aiSettings.providerBaseUrl")}>
            <Input
              value={form.baseUrl}
              onChange={(event) =>
                onFormChange((current) => ({ ...current, baseUrl: event.target.value }))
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
                onFormChange((current) => ({ ...current, apiKey: event.target.value }))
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
                onFormChange((current) => ({ ...current, defaultModel: event.target.value }))
              }
            />
          </AiSettingsFormField>

          <AiSettingsFormField label={t("aiSettings.providerDefaultEmbeddingModel")}>
            <Input
              value={form.defaultEmbeddingModel}
              onChange={(event) =>
                onFormChange((current) => ({
                  ...current,
                  defaultEmbeddingModel: event.target.value,
                }))
              }
            />
          </AiSettingsFormField>
        </div>
      </AiSettingsFormSection>

      {form.kind === "local" ? (
        <AiSettingsFormSection title={t("aiSettings.sectionRuntime")}>
          <AiSettingsFormField label={t("aiSettings.providerLocalTransport")}>
            <Select
              value={localTransport}
              onValueChange={(value) =>
                onFormChange((current) => ({
                  ...current,
                  configJson: updateConfigJson(current.configJson, {
                    transport: value,
                  }),
                }))
              }
            >
              <SelectTrigger className={AI_SETTINGS_SELECT_TRIGGER_CLASSNAME}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">{t("aiSettings.providerLocalTransportAuto")}</SelectItem>
                <SelectItem value="ollama">
                  {t("aiSettings.providerLocalTransportOllama")}
                </SelectItem>
                <SelectItem value="openaiCompatible">
                  {t("aiSettings.providerLocalTransportOpenAICompatible")}
                </SelectItem>
              </SelectContent>
            </Select>
          </AiSettingsFormField>
        </AiSettingsFormSection>
      ) : null}

      <AiSettingsFormSection title={t("aiSettings.sectionAdvanced")}>
        <AiSettingsFormField label={t("aiSettings.providerAdvancedConfig")}>
          <Textarea
            value={form.configJson}
            onChange={(event) =>
              onFormChange((current) => ({ ...current, configJson: event.target.value }))
            }
            className="min-h-[180px]"
          />
        </AiSettingsFormField>
      </AiSettingsFormSection>
    </>
  );
}

export function parseProviderConfigJson(raw: string, t: TranslateFn) {
  return parseJsonObject(raw, t("aiSettings.providerAdvancedConfig"), t);
}
