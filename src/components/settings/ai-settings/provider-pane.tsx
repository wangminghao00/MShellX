"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { LoaderCircle, ToggleLeft, ToggleRight } from "lucide-react";
import { useAppDialog } from "@components/ui/app-dialog-provider";
import { useI18n } from "@hooks/app/use-i18n";
import {
  deleteAIProviderProfile,
  upsertAIProviderProfile,
  type ProviderProfile,
  type ProviderProfileInput,
} from "@services/api/ai";
import { ensureApiSuccess, ensureApiValue } from "@services/client/tauri-client";
import { cn } from "@utils/cn";
import {
  AiSettingsInlineNote,
  AiSettingsListPane,
  AiSettingsRecordCard,
  toErrorMessage,
  type NoticeState,
} from "./shared";

const AIProviderContextMenu = dynamic(
  () => import("./provider-context-menu").then((mod) => mod.AIProviderContextMenu),
  { ssr: false, loading: () => null },
);

const AIProviderDetailDialog = dynamic(
  () => import("./provider-detail-dialog").then((mod) => mod.AIProviderDetailDialog),
  { ssr: false, loading: () => null },
);

const AIProviderEditorDialog = dynamic(
  () => import("./provider-editor-dialog").then((mod) => mod.AIProviderEditorDialog),
  { ssr: false, loading: () => null },
);

function buildProviderInput(
  profile: ProviderProfile,
  overrides: Partial<ProviderProfileInput> = {},
): ProviderProfileInput {
  return {
    id: profile.id,
    name: profile.name,
    kind: profile.kind,
    baseUrl: profile.baseUrl,
    defaultModel: profile.defaultModel,
    defaultEmbeddingModel: profile.defaultEmbeddingModel,
    enabled: profile.enabled,
    timeoutMs: profile.timeoutMs,
    maxRetries: profile.maxRetries,
    apiKey: null,
    config: profile.config,
    ...overrides,
  };
}

export function AIProvidersPane({
  providers,
  loading,
  errorMessage,
  onRefresh,
  onNotice,
}: {
  providers: ProviderProfile[];
  loading: boolean;
  errorMessage?: string | null;
  onRefresh: () => Promise<void>;
  onNotice: (notice: NoticeState | null) => void;
}) {
  const { t } = useI18n();
  const { confirm } = useAppDialog();
  const [mode, setMode] = useState<"create" | "edit" | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [activatingId, setActivatingId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; providerId: string } | null>(
    null,
  );

  const editingProvider = editingId
    ? providers.find((item) => item.id === editingId) ?? null
    : null;
  const dialogMode = mode === "edit" && !editingProvider ? null : mode;
  const detailProvider = detailId ? providers.find((item) => item.id === detailId) ?? null : null;
  const contextMenuProvider = contextMenu
    ? providers.find((item) => item.id === contextMenu.providerId) ?? null
    : null;

  async function handleEnable(provider: ProviderProfile) {
    if (provider.enabled || activatingId) {
      return;
    }

    setActivatingId(provider.id);
    onNotice(null);

    try {
      await upsertAIProviderProfile(
        buildProviderInput(provider, {
          enabled: true,
        }),
      ).then(ensureApiValue);

      await onRefresh();
      onNotice({
        tone: "success",
        message: t("aiSettings.providerActivated", { name: provider.name }),
      });
    } catch (error) {
      onNotice({
        tone: "error",
        message: toErrorMessage(error, t("aiSettings.operationFailed")),
      });
    } finally {
      setActivatingId(null);
    }
  }

  async function handleDisable(provider: ProviderProfile) {
    if (!provider.enabled || activatingId) {
      return;
    }

    setActivatingId(provider.id);
    onNotice(null);

    try {
      await upsertAIProviderProfile(
        buildProviderInput(provider, {
          enabled: false,
        }),
      ).then(ensureApiValue);

      await onRefresh();
      onNotice({
        tone: "success",
        message: t("aiSettings.providerDeactivated", { name: provider.name }),
      });
    } catch (error) {
      onNotice({
        tone: "error",
        message: toErrorMessage(error, t("aiSettings.operationFailed")),
      });
    } finally {
      setActivatingId(null);
    }
  }

  async function handleDelete(provider: ProviderProfile) {
    const confirmed = await confirm({
      title: t("aiSettings.providerDeleteTitle"),
      message: t("aiSettings.providerDeleteMessage", { name: provider.name }),
      confirmText: t("aiSettings.providerDelete"),
      destructive: true,
    });

    if (!confirmed) {
      return;
    }

    setActivatingId(provider.id);
    onNotice(null);

    try {
      ensureApiSuccess(await deleteAIProviderProfile(provider.id));
      await onRefresh();
      onNotice({ tone: "success", message: t("aiSettings.providerDeleted") });
      if (editingId === provider.id) {
        setEditingId(null);
        setMode(null);
      }
      if (detailId === provider.id) {
        setDetailId(null);
      }
    } catch (error) {
      onNotice({
        tone: "error",
        message: toErrorMessage(error, t("aiSettings.operationFailed")),
      });
    } finally {
      setActivatingId(null);
    }
  }

  function handleContextAction(
    action: "edit" | "detail" | "toggleEnabled" | "delete",
    provider: ProviderProfile,
  ) {
    if (action === "edit") {
      setEditingId(provider.id);
      setMode("edit");
      return;
    }

    if (action === "detail") {
      setDetailId(provider.id);
      return;
    }

    if (action === "toggleEnabled") {
      if (provider.enabled) {
        void handleDisable(provider);
      } else {
        void handleEnable(provider);
      }
      return;
    }

    void handleDelete(provider);
  }

  return (
    <>
      <AiSettingsListPane
        title={t("aiSettings.providersTitle")}
        summary={
          providers.length > 0
            ? t("aiSettings.providersCount", { count: providers.length })
            : t("aiSettings.providersEmpty")
        }
        actionLabel={t("aiSettings.providerNew")}
        actionDisabled={loading || activatingId !== null}
        empty={providers.length === 0}
        emptyLabel={t("aiSettings.providersEmpty")}
        onAction={() => {
          setEditingId(null);
          setMode("create");
        }}
        className="h-full"
        bodyClassName="min-h-0 flex-1 content-start overflow-y-auto pr-1"
      >
        {errorMessage ? <AiSettingsInlineNote tone="warning">{errorMessage}</AiSettingsInlineNote> : null}
        {providers.map((provider) => (
          <AiSettingsRecordCard
            key={provider.id}
            active={mode === "edit" && editingId === provider.id}
            title={provider.name}
            align="center"
            className="pl-4 pr-3 py-2.5"
            actions={
              <button
                type="button"
                className="flex h-11 w-[4.5rem] items-center justify-center border-l border-[color:color-mix(in_srgb,var(--theme-border-primary)_62%,transparent)] pl-3 focus-visible:outline-none"
                title={
                  provider.enabled
                    ? t("aiSettings.providerDisableAction")
                    : t("aiSettings.providerEnableAction")
                }
                aria-label={
                  provider.enabled
                    ? t("aiSettings.providerDisableAction")
                    : t("aiSettings.providerEnableAction")
                }
                disabled={loading || activatingId !== null}
                onClick={(event) => {
                  event.stopPropagation();
                  if (provider.enabled) {
                    void handleDisable(provider);
                  } else {
                    void handleEnable(provider);
                  }
                }}
              >
                <span
                  className={cn(
                    "inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors",
                    provider.enabled
                      ? "bg-[color:color-mix(in_srgb,var(--theme-success)_14%,transparent)] text-[var(--theme-success)]"
                      : "bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_12%,transparent)] text-[var(--theme-text-secondary)]",
                    (loading || activatingId !== null) && "opacity-60",
                  )}
                >
                  {activatingId === provider.id ? (
                    <LoaderCircle className="h-5 w-5 animate-spin" />
                  ) : (
                    provider.enabled ? (
                      <ToggleRight className="h-5 w-5" />
                    ) : (
                      <ToggleLeft className="h-5 w-5" />
                    )
                  )}
                </span>
              </button>
            }
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setContextMenu({
                x: event.clientX,
                y: event.clientY,
                providerId: provider.id,
              });
            }}
            onSelect={() => {
              setEditingId(provider.id);
              setMode("edit");
            }}
          />
        ))}
      </AiSettingsListPane>

      {dialogMode !== null ? (
        <AIProviderEditorDialog
          open
          mode={dialogMode}
          provider={editingProvider}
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

      {detailProvider ? (
        <AIProviderDetailDialog
          open
          provider={detailProvider}
          onOpenChange={(open) => {
            if (!open) {
              setDetailId(null);
            }
          }}
        />
      ) : null}

      {contextMenuProvider ? (
        <AIProviderContextMenu
          open
          x={contextMenu?.x ?? 0}
          y={contextMenu?.y ?? 0}
          provider={contextMenuProvider}
          labels={{
            edit: t("aiSettings.providerContextEdit"),
            detail: t("aiSettings.providerContextDetail"),
            enable: t("aiSettings.providerEnableAction"),
            disable: t("aiSettings.providerDisableAction"),
            delete: t("aiSettings.providerContextDelete"),
          }}
          onClose={() => setContextMenu(null)}
          onAction={handleContextAction}
        />
      ) : null}
    </>
  );
}
