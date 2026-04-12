"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { Upload } from "lucide-react";
import { Button } from "@components/ui/button";
import { Switch } from "@components/ui/switch";
import { useI18n } from "@hooks/app/use-i18n";
import type { ConnectionProfile } from "@models/connections/connection-profile";
import {
  syncAIKnowledgeSource,
  upsertAIKnowledgeSource,
  type KnowledgeSource,
  type KnowledgeSourceInput,
} from "@services/api/ai";
import { ensureApiValue } from "@services/client/tauri-client";
import {
  AiSettingsInlineNote,
  AiSettingsListPane,
  AiSettingsRecordCard,
  toErrorMessage,
  type NoticeState,
} from "./shared";
import { sourceKindLabel, sourceStatusLabel } from "./knowledge-helpers";

const AIKnowledgeSourceEditorDialog = dynamic(
  () => import("./knowledge-editor-dialog").then((mod) => mod.AIKnowledgeSourceEditorDialog),
  { ssr: false, loading: () => null },
);

export function AIKnowledgeSourcesPane({
  sources,
  connections,
  loading,
  errorMessage,
  onRefresh,
  onNotice,
}: {
  sources: KnowledgeSource[];
  connections: ConnectionProfile[];
  loading: boolean;
  errorMessage?: string | null;
  onRefresh: () => Promise<void>;
  onNotice: (notice: NoticeState | null) => void;
}) {
  const { t } = useI18n();
  const [mode, setMode] = useState<"create" | "edit" | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [switchingId, setSwitchingId] = useState<string | null>(null);

  const editingSource = editingId ? sources.find((item) => item.id === editingId) ?? null : null;
  const dialogMode = mode === "edit" && !editingSource ? null : mode;

  function toSourceInput(source: KnowledgeSource, enabled: boolean): KnowledgeSourceInput {
    return {
      id: source.id,
      name: source.name,
      kind: source.kind,
      location: source.location,
      connectionId: source.connectionId ?? null,
      sessionId: source.sessionId ?? null,
      enabled,
      config: source.config,
    };
  }

  async function handleQuickSync(sourceId: string) {
    setSyncingId(sourceId);
    onNotice(null);

    try {
      await syncAIKnowledgeSource(sourceId).then(ensureApiValue);
      await onRefresh();
      onNotice({ tone: "success", message: t("aiSettings.knowledgeSynced") });
    } catch (error) {
      onNotice({
        tone: "error",
        message: toErrorMessage(error, t("aiSettings.operationFailed")),
      });
    } finally {
      setSyncingId(null);
    }
  }

  async function handleToggle(source: KnowledgeSource, enabled: boolean) {
    if (source.enabled === enabled || switchingId) {
      return;
    }

    setSwitchingId(source.id);
    onNotice(null);
    try {
      await upsertAIKnowledgeSource(toSourceInput(source, enabled)).then(ensureApiValue);
      await onRefresh();
      onNotice({
        tone: "success",
        message: t("aiSettings.knowledgeSaved"),
      });
    } catch (error) {
      onNotice({
        tone: "error",
        message: toErrorMessage(error, t("aiSettings.operationFailed")),
      });
    } finally {
      setSwitchingId(null);
    }
  }

  return (
    <>
      <AiSettingsListPane
        title={t("aiSettings.knowledgeTitle")}
        summary={
          sources.length > 0
            ? t("aiSettings.knowledgeCount", { count: sources.length })
            : t("aiSettings.knowledgeEmpty")
        }
        actionLabel={t("aiSettings.knowledgeNew")}
        actionDisabled={loading}
        empty={sources.length === 0}
        emptyLabel={t("aiSettings.knowledgeEmpty")}
        onAction={() => {
          setEditingId(null);
          setMode("create");
        }}
        className="h-full"
        bodyClassName="min-h-0 flex-1 content-start overflow-y-auto pr-1"
      >
        {errorMessage ? <AiSettingsInlineNote tone="warning">{errorMessage}</AiSettingsInlineNote> : null}
        {sources.map((source) => (
          <AiSettingsRecordCard
            key={source.id}
            active={mode === "edit" && editingId === source.id}
            title={source.name}
            subtitle={`${sourceKindLabel(source.kind, t)} · ${sourceStatusLabel(source.status, t)}`}
            meta={source.location || undefined}
            actions={
              <div className="flex items-center gap-1.5">
                <Switch
                  checked={source.enabled}
                  disabled={loading || switchingId !== null}
                  onClick={(event) => event.stopPropagation()}
                  onCheckedChange={(checked) => {
                    void handleToggle(source, checked);
                  }}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="h-7 w-7"
                  disabled={loading || syncingId === source.id}
                  onClick={(event) => {
                    event.stopPropagation();
                    void handleQuickSync(source.id);
                  }}
                >
                  <Upload className="h-3.5 w-3.5" />
                </Button>
              </div>
            }
            onSelect={() => {
              setEditingId(source.id);
              setMode("edit");
            }}
          />
        ))}
      </AiSettingsListPane>

      {dialogMode !== null ? (
        <AIKnowledgeSourceEditorDialog
          open
          mode={dialogMode}
          source={editingSource}
          connections={connections}
          onOpenChange={(open) => {
            if (!open) {
              setMode(null);
              setEditingId(null);
            }
          }}
          onRefresh={onRefresh}
          onNotice={onNotice}
        />
      ) : null}
    </>
  );
}
