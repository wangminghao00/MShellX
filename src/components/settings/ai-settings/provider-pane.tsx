"use client";

import { useState } from "react";
import { useAppDialog } from "@components/ui/app-dialog-provider";
import { Switch } from "@components/ui/switch";
import { useI18n } from "@hooks/app/use-i18n";
import {
  deleteAIProviderProfile,
  getAICodexConfig,
  saveAICodexConfig,
  upsertAIProviderProfile,
  type CodexConfig,
  type ProviderProfile,
  type ProviderProfileInput,
} from "@services/api/ai";
import { ensureApiSuccess, ensureApiValue } from "@services/client/tauri-client";
import { cn } from "@utils/cn";
import { AiSettingsListPane, AiSettingsRecordCard, toErrorMessage, type NoticeState } from "./shared";
import { AIProviderContextMenu } from "./provider-context-menu";
import { AIProviderDetailDialog } from "./provider-detail-dialog";
import { AIProviderEditorDialog } from "./provider-editor-dialog";

type CodexDraftPayload = {
  providerName: string;
  configToml: string;
  authJson: string;
};

function readConfigString(config: Record<string, unknown>, key: string, fallback = "") {
  const value = config[key];
  return typeof value === "string" ? value : fallback;
}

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

function buildCodexDraftPayload(profile: ProviderProfile, localConfig: CodexConfig): CodexDraftPayload {
  const configToml = readConfigString(profile.config, "configToml", localConfig.configToml);
  const authJson = readConfigString(profile.config, "authJson", localConfig.authJson || "{}");

  return {
    providerName: profile.name.trim() || localConfig.providerName.trim() || "codex",
    configToml: configToml.trim() ? configToml : localConfig.configToml,
    authJson: authJson.trim() ? authJson : localConfig.authJson || "{}",
  };
}

function buildCodexProfileConfig(
  profile: ProviderProfile,
  codexConfig: CodexConfig,
  draft: CodexDraftPayload,
) {
  return {
    ...profile.config,
    source: "codex",
    providerName: draft.providerName,
    configToml: draft.configToml,
    authJson: draft.authJson,
    configPath: codexConfig.configPath,
    authPath: codexConfig.authPath,
    codexHome: codexConfig.codexHome,
    modelProvider: codexConfig.modelProvider,
    wireApi: codexConfig.wireApi,
  };
}

export function AIProvidersPane({
  providers,
  loading,
  onRefresh,
  onNotice,
}: {
  providers: ProviderProfile[];
  loading: boolean;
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
      let nextCodexConfig: CodexConfig | null = null;
      let nextCodexDraft: CodexDraftPayload | null = null;

      if (provider.kind === "codex") {
        const localConfig = ensureApiValue(await getAICodexConfig());
        nextCodexDraft = buildCodexDraftPayload(provider, localConfig);
        nextCodexConfig = ensureApiValue(await saveAICodexConfig(nextCodexDraft));
      }

      const changedProviders = providers.filter((item) =>
        item.id === provider.id ? !item.enabled : item.enabled,
      );

      for (const item of changedProviders) {
        const isTarget = item.id === provider.id;
        if (isTarget && nextCodexConfig && nextCodexDraft) {
          await upsertAIProviderProfile(
            buildProviderInput(item, {
              name: nextCodexConfig.providerName.trim() || nextCodexDraft.providerName,
              enabled: true,
              baseUrl: nextCodexConfig.baseUrl.trim(),
              defaultModel: nextCodexConfig.model.trim(),
              config: buildCodexProfileConfig(item, nextCodexConfig, nextCodexDraft),
            }),
          ).then(ensureApiValue);
          continue;
        }

        await upsertAIProviderProfile(
          buildProviderInput(item, {
            enabled: isTarget,
          }),
        ).then(ensureApiValue);
      }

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
        {providers.map((provider) => (
          <AiSettingsRecordCard
            key={provider.id}
            active={mode === "edit" && editingId === provider.id}
            title={provider.name}
            align="center"
            className="pl-4 pr-3 py-2.5"
            actions={
              <div
                className="flex h-11 w-[4.5rem] items-center justify-center border-l border-[color:color-mix(in_srgb,var(--theme-border-primary)_62%,transparent)] pl-3"
                title={
                  provider.enabled
                    ? t("aiSettings.providerDisableAction")
                    : t("aiSettings.providerEnableAction")
                }
                onClick={(event) => event.stopPropagation()}
                onKeyDown={(event) => event.stopPropagation()}
              >
                <Switch
                  checked={provider.enabled}
                  disabled={loading || activatingId !== null}
                  className={cn(
                    provider.enabled
                      ? "bg-[color:var(--theme-success)]"
                      : "bg-[color:color-mix(in_srgb,var(--theme-bg-tertiary)_92%,transparent)]",
                  )}
                  onCheckedChange={(checked) => {
                    if (checked) {
                      void handleEnable(provider);
                    } else {
                      void handleDisable(provider);
                    }
                  }}
                />
              </div>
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

      <AIProviderEditorDialog
        open={dialogMode !== null}
        mode={dialogMode ?? "create"}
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

      <AIProviderDetailDialog
        open={detailProvider !== null}
        provider={detailProvider}
        onOpenChange={(open) => {
          if (!open) {
            setDetailId(null);
          }
        }}
      />

      <AIProviderContextMenu
        open={contextMenuProvider !== null}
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
    </>
  );
}
