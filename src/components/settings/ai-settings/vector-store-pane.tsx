"use client";

import { useState } from "react";
import { useI18n } from "@hooks/app/use-i18n";
import type { VectorStoreProfile } from "@services/api/ai";
import { AiSettingsListPane, AiSettingsRecordCard, type NoticeState } from "./shared";
import { vectorKindLabel } from "./vector-store-helpers";
import { AIVectorStoreEditorDialog } from "./vector-store-editor-dialog";

export function AIVectorStoresPane({
  vectorStores,
  loading,
  onRefresh,
  onNotice,
}: {
  vectorStores: VectorStoreProfile[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onNotice: (notice: NoticeState | null) => void;
}) {
  const { t } = useI18n();
  const [mode, setMode] = useState<"create" | "edit" | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const editingVectorStore = editingId
    ? vectorStores.find((item) => item.id === editingId) ?? null
    : null;
  const dialogMode = mode === "edit" && !editingVectorStore ? null : mode;

  return (
    <>
      <AiSettingsListPane
        title={t("aiSettings.vectorTitle")}
        summary={
          vectorStores.length > 0
            ? t("aiSettings.vectorCount", { count: vectorStores.length })
            : t("aiSettings.vectorEmpty")
        }
        actionLabel={t("aiSettings.vectorNew")}
        actionDisabled={loading}
        empty={vectorStores.length === 0}
        emptyLabel={t("aiSettings.vectorEmpty")}
        onAction={() => {
          setEditingId(null);
          setMode("create");
        }}
        className="h-full"
        bodyClassName="min-h-0 flex-1 content-start overflow-y-auto pr-1"
      >
        {vectorStores.map((profile) => (
          <AiSettingsRecordCard
            key={profile.id}
            active={mode === "edit" && editingId === profile.id}
            title={profile.name}
            subtitle={`${vectorKindLabel(profile.kind, t)} · ${profile.collectionName}`}
            meta={profile.baseUrl}
            onSelect={() => {
              setEditingId(profile.id);
              setMode("edit");
            }}
          />
        ))}
      </AiSettingsListPane>

      <AIVectorStoreEditorDialog
        open={dialogMode !== null}
        mode={dialogMode ?? "create"}
        vectorStore={editingVectorStore}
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
