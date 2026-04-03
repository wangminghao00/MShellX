"use client";

import { useState } from "react";
import { Upload } from "lucide-react";
import { Button } from "@components/ui/button";
import { useI18n } from "@hooks/app/use-i18n";
import type { ConnectionProfile } from "@models/connections/connection-profile";
import { syncAIKnowledgeSource, type KnowledgeSource } from "@services/api/ai";
import { ensureApiValue } from "@services/client/tauri-client";
import {
  AiSettingsListPane,
  AiSettingsRecordCard,
  toErrorMessage,
  type NoticeState,
} from "./shared";
import { sourceKindLabel, sourceStatusLabel } from "./knowledge-helpers";
import { AIKnowledgeSourceEditorDialog } from "./knowledge-editor-dialog";

export function AIKnowledgeSourcesPane({
  sources,
  connections,
  loading,
  onRefresh,
  onNotice,
}: {
  sources: KnowledgeSource[];
  connections: ConnectionProfile[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onNotice: (notice: NoticeState | null) => void;
}) {
  const { t } = useI18n();
  const [mode, setMode] = useState<"create" | "edit" | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const editingSource = editingId ? sources.find((item) => item.id === editingId) ?? null : null;
  const dialogMode = mode === "edit" && !editingSource ? null : mode;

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
        {sources.map((source) => (
          <AiSettingsRecordCard
            key={source.id}
            active={mode === "edit" && editingId === source.id}
            title={source.name}
            subtitle={`${sourceKindLabel(source.kind, t)} · ${sourceStatusLabel(source.status, t)}`}
            meta={source.location || undefined}
            actions={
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
            }
            onSelect={() => {
              setEditingId(source.id);
              setMode("edit");
            }}
          />
        ))}
      </AiSettingsListPane>

      <AIKnowledgeSourceEditorDialog
        open={dialogMode !== null}
        mode={dialogMode ?? "create"}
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
    </>
  );
}
