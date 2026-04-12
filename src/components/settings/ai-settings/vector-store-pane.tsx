"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { Switch } from "@components/ui/switch";
import { useI18n } from "@hooks/app/use-i18n";
import {
  upsertAIVectorStoreProfile,
  type VectorStoreProfile,
  type VectorStoreProfileInput,
} from "@services/api/ai";
import { ensureApiValue } from "@services/client/tauri-client";
import {
  AiSettingsInlineNote,
  AiSettingsListPane,
  AiSettingsRecordCard,
  toErrorMessage,
  type NoticeState,
} from "./shared";
import { vectorKindLabel } from "./vector-store-helpers";

const AIVectorStoreEditorDialog = dynamic(
  () => import("./vector-store-editor-dialog").then((mod) => mod.AIVectorStoreEditorDialog),
  { ssr: false, loading: () => null },
);

export function AIVectorStoresPane({
  vectorStores,
  loading,
  errorMessage,
  onRefresh,
  onNotice,
}: {
  vectorStores: VectorStoreProfile[];
  loading: boolean;
  errorMessage?: string | null;
  onRefresh: () => Promise<void>;
  onNotice: (notice: NoticeState | null) => void;
}) {
  const { t } = useI18n();
  const [mode, setMode] = useState<"create" | "edit" | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [switchingId, setSwitchingId] = useState<string | null>(null);

  const editingVectorStore = editingId
    ? vectorStores.find((item) => item.id === editingId) ?? null
    : null;
  const dialogMode = mode === "edit" && !editingVectorStore ? null : mode;

  function toVectorStoreInput(
    vectorStore: VectorStoreProfile,
    enabled: boolean,
  ): VectorStoreProfileInput {
    return {
      id: vectorStore.id,
      name: vectorStore.name,
      kind: vectorStore.kind,
      baseUrl: vectorStore.baseUrl,
      collectionName: vectorStore.collectionName,
      enabled,
      timeoutMs: vectorStore.timeoutMs,
      maxRetries: vectorStore.maxRetries,
      apiKey: null,
      config: vectorStore.config,
    };
  }

  async function handleToggle(vectorStore: VectorStoreProfile, enabled: boolean) {
    if (vectorStore.enabled === enabled || switchingId) {
      return;
    }

    setSwitchingId(vectorStore.id);
    onNotice(null);
    try {
      await upsertAIVectorStoreProfile(toVectorStoreInput(vectorStore, enabled)).then(
        ensureApiValue,
      );
      await onRefresh();
      onNotice({
        tone: "success",
        message: t("aiSettings.vectorSaved"),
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
        {errorMessage ? <AiSettingsInlineNote tone="warning">{errorMessage}</AiSettingsInlineNote> : null}
        {vectorStores.map((profile) => (
          <AiSettingsRecordCard
            key={profile.id}
            active={mode === "edit" && editingId === profile.id}
            title={profile.name}
            subtitle={`${vectorKindLabel(profile.kind, t)} · ${profile.collectionName}`}
            meta={profile.baseUrl}
            actions={
              <Switch
                checked={profile.enabled}
                disabled={loading || switchingId !== null}
                onClick={(event) => event.stopPropagation()}
                onCheckedChange={(checked) => {
                  void handleToggle(profile, checked);
                }}
              />
            }
            onSelect={() => {
              setEditingId(profile.id);
              setMode("edit");
            }}
          />
        ))}
      </AiSettingsListPane>

      {dialogMode !== null ? (
        <AIVectorStoreEditorDialog
          open
          mode={dialogMode}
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
      ) : null}
    </>
  );
}
