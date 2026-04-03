"use client";

import { useEffect, useState } from "react";
import { Save, Trash2 } from "lucide-react";
import { useAppDialog } from "@components/ui/app-dialog-provider";
import { Button } from "@components/ui/button";
import { Input, Textarea } from "@components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@components/ui/select";
import { Switch } from "@components/ui/switch";
import { useI18n } from "@hooks/app/use-i18n";
import {
  deleteAIVectorStoreProfile,
  upsertAIVectorStoreProfile,
  type VectorStoreKind,
  type VectorStoreProfile,
} from "@services/api/ai";
import { ensureApiSuccess, ensureApiValue } from "@services/client/tauri-client";
import {
  AI_SETTINGS_SELECT_TRIGGER_CLASSNAME,
  AiSettingsEditorDialog,
  AiSettingsFormField,
  AiSettingsFormSection,
  normalizeOptionalString,
  parseIntegerField,
  parseJsonObject,
  requireNonEmpty,
  toErrorMessage,
  type NoticeState,
} from "./shared";
import {
  createEmptyVectorStoreForm,
  toVectorStoreForm,
  type VectorStoreFormState,
} from "./vector-store-helpers";

type VectorStoreEditorDialogProps = {
  open: boolean;
  mode: "create" | "edit";
  vectorStore: VectorStoreProfile | null;
  onOpenChange: (open: boolean) => void;
  onRefresh: () => Promise<void>;
  onNotice: (notice: NoticeState | null) => void;
};

function buildVectorDialogTitle(
  mode: "create" | "edit",
  vectorStore: VectorStoreProfile | null,
  t: ReturnType<typeof useI18n>["t"],
) {
  if (mode === "edit" && vectorStore) {
    return t("aiSettings.vectorEdit", { name: vectorStore.name });
  }

  return t("aiSettings.vectorCreate");
}

export function AIVectorStoreEditorDialog({
  open,
  mode,
  vectorStore,
  onOpenChange,
  onRefresh,
  onNotice,
}: VectorStoreEditorDialogProps) {
  const { t } = useI18n();
  const { confirm } = useAppDialog();
  const [form, setForm] = useState<VectorStoreFormState>(() => createEmptyVectorStoreForm());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }

    setForm(toVectorStoreForm(vectorStore));
  }, [open, vectorStore]);

  async function handleSave() {
    setBusy(true);
    onNotice(null);

    try {
      await upsertAIVectorStoreProfile({
        id: normalizeOptionalString(form.id),
        name: requireNonEmpty(form.name, t("aiSettings.vectorName"), t),
        kind: form.kind,
        baseUrl: form.baseUrl.trim(),
        collectionName: requireNonEmpty(form.collectionName, t("aiSettings.vectorCollection"), t),
        enabled: form.enabled,
        timeoutMs: parseIntegerField(form.timeoutMs, t("aiSettings.vectorTimeout"), t, 1000),
        maxRetries: parseIntegerField(form.maxRetries, t("aiSettings.vectorRetries"), t, 0),
        apiKey: normalizeOptionalString(form.apiKey),
        config: parseJsonObject(form.configJson, t("aiSettings.vectorAdvancedConfig"), t),
      }).then(ensureApiValue);

      await onRefresh();
      onNotice({ tone: "success", message: t("aiSettings.vectorSaved") });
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

  async function handleDelete() {
    if (!vectorStore) {
      return;
    }

    const confirmed = await confirm({
      title: t("aiSettings.vectorDeleteTitle"),
      message: t("aiSettings.vectorDeleteMessage", { name: vectorStore.name }),
      confirmText: t("aiSettings.vectorDelete"),
      destructive: true,
    });

    if (!confirmed) {
      return;
    }

    setBusy(true);
    onNotice(null);

    try {
      ensureApiSuccess(await deleteAIVectorStoreProfile(vectorStore.id));
      await onRefresh();
      onNotice({ tone: "success", message: t("aiSettings.vectorDeleted") });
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

  return (
    <AiSettingsEditorDialog
      open={open}
      onOpenChange={onOpenChange}
      title={buildVectorDialogTitle(mode, vectorStore, t)}
      description={t("aiSettings.vectorSubtitle")}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          {vectorStore ? (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="min-w-[7rem]"
              disabled={busy}
              onClick={() => {
                void handleDelete();
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t("aiSettings.vectorDelete")}
            </Button>
          ) : null}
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
            disabled={busy}
            onClick={() => {
              void handleSave();
            }}
          >
            <Save className="h-3.5 w-3.5" />
            {t("aiSettings.vectorSave")}
          </Button>
        </div>
      }
    >
      <div className="grid gap-4">
        <AiSettingsFormSection title={t("aiSettings.sectionBasic")}>
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_220px_180px]">
            <AiSettingsFormField label={t("aiSettings.vectorName")}>
              <Input
                value={form.name}
                onChange={(event) =>
                  setForm((current) => ({ ...current, name: event.target.value }))
                }
              />
            </AiSettingsFormField>

            <AiSettingsFormField label={t("aiSettings.vectorKind")}>
              <Select
                value={form.kind}
                onValueChange={(value) =>
                  setForm((current) => ({ ...current, kind: value as VectorStoreKind }))
                }
              >
                <SelectTrigger className={AI_SETTINGS_SELECT_TRIGGER_CLASSNAME}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="qdrant">{t("aiSettings.vectorKindQdrant")}</SelectItem>
                  <SelectItem value="weaviate">{t("aiSettings.vectorKindWeaviate")}</SelectItem>
                </SelectContent>
              </Select>
            </AiSettingsFormField>

            <AiSettingsFormField label={t("aiSettings.vectorEnabled")}>
              <div className="flex h-10 items-center justify-between rounded-xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_82%,transparent)] px-3">
                <span className="text-sm text-[var(--theme-text-secondary)]">
                  {form.enabled ? t("aiSettings.on") : t("aiSettings.off")}
                </span>
                <Switch
                  checked={form.enabled}
                  onCheckedChange={(checked) =>
                    setForm((current) => ({ ...current, enabled: checked }))
                  }
                />
              </div>
            </AiSettingsFormField>
          </div>
        </AiSettingsFormSection>

        <AiSettingsFormSection title={t("aiSettings.sectionConnection")}>
          <div className="grid gap-3 md:grid-cols-2">
            <AiSettingsFormField label={t("aiSettings.vectorBaseUrl")}>
              <Input
                value={form.baseUrl}
                onChange={(event) =>
                  setForm((current) => ({ ...current, baseUrl: event.target.value }))
                }
              />
            </AiSettingsFormField>

            <AiSettingsFormField
              label={t("aiSettings.vectorApiKey")}
              hint={vectorStore?.hasSecret ? t("aiSettings.vectorApiKeyHint") : undefined}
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

          <div className="mt-3 grid gap-3">
            <AiSettingsFormField label={t("aiSettings.vectorCollection")}>
              <Input
                value={form.collectionName}
                onChange={(event) =>
                  setForm((current) => ({ ...current, collectionName: event.target.value }))
                }
              />
            </AiSettingsFormField>
          </div>
        </AiSettingsFormSection>

        <AiSettingsFormSection title={t("aiSettings.sectionAdvanced")}>
          <AiSettingsFormField label={t("aiSettings.vectorAdvancedConfig")}>
            <Textarea
              value={form.configJson}
              onChange={(event) =>
                setForm((current) => ({ ...current, configJson: event.target.value }))
              }
              className="min-h-[180px]"
            />
          </AiSettingsFormField>
        </AiSettingsFormSection>
      </div>
    </AiSettingsEditorDialog>
  );
}
