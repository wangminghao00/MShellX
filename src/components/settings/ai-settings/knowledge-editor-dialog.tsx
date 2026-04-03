"use client";

import { useEffect, useMemo, useState } from "react";
import { Save, Trash2, Upload } from "lucide-react";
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
import type { ConnectionProfile } from "@models/connections/connection-profile";
import {
  deleteAIKnowledgeSource,
  syncAIKnowledgeSource,
  upsertAIKnowledgeSource,
  type KnowledgeSource,
  type KnowledgeSourceKind,
} from "@services/api/ai";
import { ensureApiSuccess, ensureApiValue } from "@services/client/tauri-client";
import {
  AI_SETTINGS_SELECT_TRIGGER_CLASSNAME,
  AiSettingsEditorDialog,
  AiSettingsFormField,
  AiSettingsFormSection,
  AiSettingsInlineNote,
  SELECT_NONE,
  normalizeOptionalString,
  parseJsonObject,
  requireNonEmpty,
  toErrorMessage,
  type NoticeState,
  type TargetOption,
} from "./shared";
import {
  createEmptySourceForm,
  isPathSource,
  isRemotePathSource,
  toSourceForm,
  type SourceFormState,
} from "./knowledge-helpers";

type KnowledgeEditorDialogProps = {
  open: boolean;
  mode: "create" | "edit";
  source: KnowledgeSource | null;
  connections: ConnectionProfile[];
  onOpenChange: (open: boolean) => void;
  onRefresh: () => Promise<void>;
  onNotice: (notice: NoticeState | null) => void;
};

function buildKnowledgeDialogTitle(
  mode: "create" | "edit",
  source: KnowledgeSource | null,
  t: ReturnType<typeof useI18n>["t"],
) {
  if (mode === "edit" && source) {
    return t("aiSettings.knowledgeEdit", { name: source.name });
  }

  return t("aiSettings.knowledgeCreate");
}

export function AIKnowledgeSourceEditorDialog({
  open,
  mode,
  source,
  connections,
  onOpenChange,
  onRefresh,
  onNotice,
}: KnowledgeEditorDialogProps) {
  const { t } = useI18n();
  const { confirm } = useAppDialog();
  const [form, setForm] = useState<SourceFormState>(() => createEmptySourceForm());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }

    setForm(toSourceForm(source));
  }, [open, source]);

  const connectionOptions = useMemo<TargetOption[]>(
    () =>
      connections.map((connection) => ({
        value: connection.nodeId,
        label: `${connection.name} (${connection.protocol})`,
      })),
    [connections],
  );

  const isPathBased = isPathSource(form.kind);
  const isRemote = isRemotePathSource(form.kind);
  const hasSavedSource = Boolean(source);

  async function handleSave() {
    setBusy(true);
    onNotice(null);

    try {
      const location = isPathBased
        ? requireNonEmpty(form.location, t("aiSettings.knowledgeLocation"), t)
        : form.location.trim();

      await upsertAIKnowledgeSource({
        id: normalizeOptionalString(form.id),
        name: requireNonEmpty(form.name, t("aiSettings.knowledgeName"), t),
        kind: form.kind,
        location,
        connectionId:
          isRemote && form.connectionId !== SELECT_NONE
            ? normalizeOptionalString(form.connectionId)
            : null,
        sessionId: isRemote ? normalizeOptionalString(form.sessionId) : null,
        enabled: form.enabled,
        config: parseJsonObject(form.configJson, t("aiSettings.knowledgeAdvancedConfig"), t),
      }).then(ensureApiValue);

      await onRefresh();
      onNotice({ tone: "success", message: t("aiSettings.knowledgeSaved") });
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
    if (!source) {
      return;
    }

    const confirmed = await confirm({
      title: t("aiSettings.knowledgeDeleteTitle"),
      message: t("aiSettings.knowledgeDeleteMessage", { name: source.name }),
      confirmText: t("aiSettings.knowledgeDelete"),
      destructive: true,
    });

    if (!confirmed) {
      return;
    }

    setBusy(true);
    onNotice(null);

    try {
      ensureApiSuccess(await deleteAIKnowledgeSource(source.id));
      await onRefresh();
      onNotice({ tone: "success", message: t("aiSettings.knowledgeDeleted") });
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

  async function handleSync() {
    if (!source) {
      return;
    }

    setBusy(true);
    onNotice(null);

    try {
      await syncAIKnowledgeSource(source.id).then(ensureApiValue);
      await onRefresh();
      onNotice({ tone: "success", message: t("aiSettings.knowledgeSynced") });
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
      title={buildKnowledgeDialogTitle(mode, source, t)}
      description={t("aiSettings.knowledgeSubtitle")}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          {hasSavedSource ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="min-w-[7rem]"
              disabled={busy}
              onClick={() => {
                void handleSync();
              }}
            >
              <Upload className="h-3.5 w-3.5" />
              {t("aiSettings.knowledgeSync")}
            </Button>
          ) : null}
          {hasSavedSource ? (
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
              {t("aiSettings.knowledgeDelete")}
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
            {t("aiSettings.knowledgeSave")}
          </Button>
        </div>
      }
    >
      <div className="grid gap-4">
        <AiSettingsFormSection title={t("aiSettings.sectionBasic")}>
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_220px_180px]">
            <AiSettingsFormField label={t("aiSettings.knowledgeName")}>
              <Input
                value={form.name}
                onChange={(event) =>
                  setForm((current) => ({ ...current, name: event.target.value }))
                }
              />
            </AiSettingsFormField>

            <AiSettingsFormField label={t("aiSettings.knowledgeKind")}>
              <Select
                value={form.kind}
                onValueChange={(value) =>
                  setForm((current) => ({
                    ...current,
                    kind: value as KnowledgeSourceKind,
                    location: isPathSource(value as KnowledgeSourceKind) ? current.location : "",
                    connectionId: value === "remotePath" ? current.connectionId : "",
                    sessionId: value === "remotePath" ? current.sessionId : "",
                  }))
                }
              >
                <SelectTrigger className={AI_SETTINGS_SELECT_TRIGGER_CLASSNAME}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="localPath">{t("aiSettings.knowledgeKindLocalPath")}</SelectItem>
                  <SelectItem value="remotePath">{t("aiSettings.knowledgeKindRemotePath")}</SelectItem>
                  <SelectItem value="scripts">{t("aiSettings.knowledgeKindScripts")}</SelectItem>
                  <SelectItem value="tasks">{t("aiSettings.knowledgeKindTasks")}</SelectItem>
                  <SelectItem value="connections">{t("aiSettings.knowledgeKindConnections")}</SelectItem>
                </SelectContent>
              </Select>
            </AiSettingsFormField>

            <AiSettingsFormField label={t("aiSettings.knowledgeEnabled")}>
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

        <AiSettingsFormSection title={t("aiSettings.sectionImport")}>
          {isPathBased ? (
            <div className="grid gap-3">
              <AiSettingsFormField
                label={t("aiSettings.knowledgeLocation")}
                hint={
                  isRemote
                    ? t("aiSettings.knowledgeLocationRemoteHint")
                    : t("aiSettings.knowledgeLocationLocalHint")
                }
              >
                <Input
                  value={form.location}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, location: event.target.value }))
                  }
                />
              </AiSettingsFormField>

              {isRemote ? (
                <div className="grid gap-3 md:grid-cols-2">
                  <AiSettingsFormField label={t("aiSettings.knowledgeConnection")}>
                    <Select
                      value={form.connectionId || SELECT_NONE}
                      onValueChange={(value) =>
                        setForm((current) => ({ ...current, connectionId: value }))
                      }
                    >
                      <SelectTrigger className={AI_SETTINGS_SELECT_TRIGGER_CLASSNAME}>
                        <SelectValue placeholder={t("aiSettings.knowledgeConnectionNone")} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={SELECT_NONE}>
                          {t("aiSettings.knowledgeConnectionNone")}
                        </SelectItem>
                        {connectionOptions.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </AiSettingsFormField>

                  <AiSettingsFormField
                    label={t("aiSettings.knowledgeSessionId")}
                    hint={t("aiSettings.knowledgeSessionHint")}
                  >
                    <Input
                      value={form.sessionId}
                      onChange={(event) =>
                        setForm((current) => ({ ...current, sessionId: event.target.value }))
                      }
                    />
                  </AiSettingsFormField>
                </div>
              ) : null}
            </div>
          ) : (
            <AiSettingsInlineNote>{t("aiSettings.knowledgeMetadataHint")}</AiSettingsInlineNote>
          )}
        </AiSettingsFormSection>

        <AiSettingsFormSection title={t("aiSettings.sectionAdvanced")}>
          <AiSettingsFormField label={t("aiSettings.knowledgeAdvancedConfig")}>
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
