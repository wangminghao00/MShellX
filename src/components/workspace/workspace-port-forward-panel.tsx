"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeftRight,
  ChevronLeft,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { toast } from "@components/ui/notify";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";
import { useAppDialog } from "@hooks/app/use-app-dialog";
import { useSSH } from "@hooks/runtime/use-ssh";
import { cn } from "@utils/cn";
import { useI18n } from "@hooks/app/use-i18n";
import type {
  PortForwardInfo,
  PortForwardReplaceRequest,
} from "@services/api/port-forwards";

type WorkspacePortForwardPanelProps = {
  isEnglish: boolean;
  sessionId?: string;
  embedded?: boolean;
  compact?: boolean;
};

type ForwardMode = "local" | "remote";
type DirectionFilter = "all" | ForwardMode;

type ForwardDraft = {
  localHost: string;
  localPort: string;
  remoteHost: string;
  remotePort: string;
};

type EditorState =
  | {
      mode: "create";
      direction: ForwardMode;
      draft: ForwardDraft;
    }
  | {
      mode: "edit";
      direction: ForwardMode;
      forwardId: string;
      draft: ForwardDraft;
    };

const DEFAULT_DRAFT: ForwardDraft = {
  localHost: "127.0.0.1",
  localPort: "3307",
  remoteHost: "127.0.0.1",
  remotePort: "3306",
};

function toDraft(forward: PortForwardInfo): ForwardDraft {
  return {
    localHost: forward.localHost,
    localPort: String(forward.localPort),
    remoteHost: forward.remoteHost,
    remotePort: String(forward.remotePort),
  };
}

function normalizePort(value: string) {
  const parsed = Number(value.trim());
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 65535 ? parsed : null;
}

function buildForwardSummary(forward: PortForwardInfo) {
  const listen =
    forward.direction === "local"
      ? `${forward.localHost}:${forward.localPort}`
      : `${forward.remoteHost}:${forward.remotePort}`;
  const target =
    forward.direction === "local"
      ? `${forward.remoteHost}:${forward.remotePort}`
      : `${forward.localHost}:${forward.localPort}`;
  return { listen, target };
}

export function WorkspacePortForwardPanel({
  sessionId,
  embedded = false,
}: WorkspacePortForwardPanelProps) {
  const { t } = useI18n();
  const { confirm } = useAppDialog();
  const {
    startLocalForward,
    startRemoteForward,
    replaceForward,
    stopForward,
    refreshForwards,
    forwards,
    forwarding,
  } = useSSH();
  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [editorState, setEditorState] = useState<EditorState | null>(null);
  const activeEditedForwardId =
    editorState !== null && "forwardId" in editorState ? editorState.forwardId : null;

  const labels = useMemo(
    () => ({
      empty: t("workspaceForward.empty"),
      noMatches: t("workspaceForward.noMatchingForwards"),
      create: t("workspaceForward.create"),
      newForward: t("workspaceForward.newForward"),
      refresh: t("workspaceForward.refresh"),
      sessionHint: t("workspaceForward.sessionHint"),
      local: t("workspaceForward.local"),
      remote: t("workspaceForward.remote"),
      allDirections: t("workspaceForward.allDirections"),
      localHost: t("workspaceForward.localHost"),
      localPort: t("workspaceForward.localPort"),
      remoteHost: t("workspaceForward.remoteHost"),
      remotePort: t("workspaceForward.remotePort"),
      activeCount: t("workspaceForward.activeCount"),
      directionLocal: t("workspaceForward.directionLocal"),
      directionRemote: t("workspaceForward.directionRemote"),
      invalidPort: t("workspaceForward.invalidPort"),
      started: t("workspaceForward.started"),
      stopped: t("workspaceForward.stopped"),
      edit: t("workspaceForward.edit"),
      save: t("workspaceForward.save"),
      cancel: t("workspaceForward.cancel"),
      delete: t("workspaceForward.delete"),
      createTitle: t("workspaceForward.createTitle"),
      editTitle: t("workspaceForward.editTitle"),
      searchPlaceholder: t("workspaceForward.searchPlaceholder"),
      updated: t("workspaceForward.updated"),
      updateFailed: t("workspaceForward.updateFailed"),
      rollbackFailed: t("workspaceForward.rollbackFailed"),
    }),
    [t],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refreshForwards(sessionId).catch(() => undefined);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refreshForwards, sessionId]);

  const items = useMemo(
    () => (sessionId ? forwards.filter((item) => item.sessionId === sessionId) : []),
    [forwards, sessionId],
  );

  const filteredItems = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (directionFilter !== "all" && item.direction !== directionFilter) {
        return false;
      }

      if (!normalizedQuery) {
        return true;
      }

      const { listen, target } = buildForwardSummary(item);
      const haystack = [
        item.direction === "local" ? labels.directionLocal : labels.directionRemote,
        listen,
        target,
        item.localHost,
        item.remoteHost,
        String(item.localPort),
        String(item.remotePort),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [directionFilter, items, labels.directionLocal, labels.directionRemote, searchQuery]);

  const openCreate = (direction: ForwardMode = "local") => {
    setEditorState({
      mode: "create",
      direction,
      draft: DEFAULT_DRAFT,
    });
  };

  const openEdit = (forward: PortForwardInfo) => {
    setEditorState({
      mode: "edit",
      direction: forward.direction,
      forwardId: forward.id,
      draft: toDraft(forward),
    });
  };

  const updateDraft = (field: keyof ForwardDraft, value: string) => {
    setEditorState((prev) =>
      prev
        ? {
            ...prev,
            draft: {
              ...prev.draft,
              [field]: value,
            },
          }
        : prev,
    );
  };

  const reload = async () => {
    await refreshForwards(sessionId);
  };

  const handleSubmit = async () => {
    if (!sessionId) {
      toast.info(labels.sessionHint);
      return;
    }
    if (!editorState) {
      return;
    }

    const localPort = normalizePort(editorState.draft.localPort);
    const remotePort = normalizePort(editorState.draft.remotePort);
    if (!localPort || !remotePort) {
      toast.error(labels.invalidPort);
      return;
    }

    const request = {
      sessionId,
      localHost: editorState.draft.localHost.trim() || "127.0.0.1",
      localPort,
      remoteHost: editorState.draft.remoteHost.trim() || "127.0.0.1",
      remotePort,
    };

    try {
      if (editorState.mode === "create") {
        if (editorState.direction === "local") {
          await startLocalForward(request);
        } else {
          await startRemoteForward(request);
        }
        toast.success(labels.started);
      } else {
        const replaceRequest: PortForwardReplaceRequest = {
          ...request,
          forwardId: editorState.forwardId,
          direction: editorState.direction,
        };
        await replaceForward(replaceRequest);
        toast.success(labels.updated);
      }

      setEditorState(null);
      await reload();
    } catch (error) {
      const message = error instanceof Error ? error.message : labels.updateFailed;
      toast.error(message.includes("rollback") ? message : message || labels.rollbackFailed);
    }
  };

  const handleDelete = async (forward: PortForwardInfo) => {
    if (!sessionId) {
      toast.info(labels.sessionHint);
      return;
    }

    const { listen, target } = buildForwardSummary(forward);
    const confirmed = await confirm({
      title: labels.delete,
      message: t("workspaceForward.deleteConfirm", {
        target: `${listen} -> ${target}`,
      }),
      confirmText: labels.delete,
      cancelText: labels.cancel,
      destructive: true,
    });
    if (!confirmed) {
      return;
    }

    try {
      await stopForward(sessionId, forward.id);
      if (editorState?.mode === "edit" && editorState.forwardId === forward.id) {
        setEditorState(null);
      }
      await reload();
      toast.success(labels.stopped);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    }
  };

  const editorTitle =
    editorState?.mode === "edit" ? labels.editTitle : labels.createTitle;

  return (
    <section
      className={cn(
        "flex h-full min-h-0 flex-col",
        embedded
          ? "px-0 py-0"
          : "rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-secondary)]/50 p-3 shadow-2xl",
      )}
    >
      {editorState ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="h-8 w-8 shrink-0"
                onClick={() => setEditorState(null)}
                title={labels.cancel}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-[color:var(--theme-text-primary)]">
                  {editorTitle}
                </div>
                <div className="text-[11px] text-[color:var(--theme-text-secondary)]">
                  {editorState.mode === "edit"
                    ? `${labels.edit} · ${
                        editorState.direction === "local"
                          ? labels.directionLocal
                          : labels.directionRemote
                      }`
                    : `${labels.create} · ${
                        editorState.direction === "local"
                          ? labels.directionLocal
                          : labels.directionRemote
                      }`}
                </div>
              </div>
            </div>
            {editorState.mode === "edit" ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 px-2 text-xs text-[color:var(--theme-error)]"
                onClick={() => {
                  const current = items.find((item) => item.id === editorState.forwardId);
                  if (!current) {
                    return;
                  }
                  void handleDelete(current);
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {labels.delete}
              </Button>
            ) : null}
          </div>

          <div className="mt-3 app-surface-dense flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl p-3">
            <div className="inline-flex items-center gap-1 self-start rounded-lg border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] p-1">
              {(["local", "remote"] as const).map((item) => (
                <Button
                  key={item}
                  type="button"
                  variant={editorState.direction === item ? "secondary" : "ghost"}
                  size="sm"
                  className="h-7 px-2 text-[11px]"
                  onClick={() =>
                    setEditorState((prev) =>
                      prev
                        ? {
                            ...prev,
                            direction: item,
                          }
                        : prev,
                    )
                  }
                >
                  {item === "local" ? labels.local : labels.remote}
                </Button>
              ))}
            </div>

            <div className="mt-3 grid gap-3">
              <label className="text-xs text-[color:var(--theme-text-secondary)]">
                <div className="mb-1">{labels.localHost}</div>
                <Input
                  value={editorState.draft.localHost}
                  onChange={(event) => updateDraft("localHost", event.target.value)}
                  className="h-9 text-xs"
                />
              </label>
              <label className="text-xs text-[color:var(--theme-text-secondary)]">
                <div className="mb-1">{labels.localPort}</div>
                <Input
                  value={editorState.draft.localPort}
                  onChange={(event) => updateDraft("localPort", event.target.value)}
                  className="h-9 text-xs"
                />
              </label>
              <label className="text-xs text-[color:var(--theme-text-secondary)]">
                <div className="mb-1">{labels.remoteHost}</div>
                <Input
                  value={editorState.draft.remoteHost}
                  onChange={(event) => updateDraft("remoteHost", event.target.value)}
                  className="h-9 text-xs"
                />
              </label>
              <label className="text-xs text-[color:var(--theme-text-secondary)]">
                <div className="mb-1">{labels.remotePort}</div>
                <Input
                  value={editorState.draft.remotePort}
                  onChange={(event) => updateDraft("remotePort", event.target.value)}
                  className="h-9 text-xs"
                />
              </label>
            </div>

            <div className="mt-auto flex items-center justify-end gap-2 pt-3">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-9 px-3 text-xs"
                onClick={() => setEditorState(null)}
              >
                {labels.cancel}
              </Button>
              <Button
                type="button"
                variant="default"
                size="sm"
                className="h-9 px-3 text-xs"
                onClick={() => void handleSubmit()}
                disabled={forwarding}
              >
                {labels.save}
              </Button>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <span className="rounded-full border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] px-2.5 py-1 text-[11px] font-medium text-[var(--theme-text-secondary)]">
                {labels.activeCount}: {items.length}
              </span>
              {directionFilter !== "all" || searchQuery.trim() ? (
                <span className="truncate text-[11px] text-[color:var(--theme-text-secondary)]">
                  {filteredItems.length}
                </span>
              ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void reload()}
                className="h-8 px-2 text-xs"
              >
                <RefreshCw className={cn("h-3.5 w-3.5", forwarding ? "animate-spin" : "")} />
                {labels.refresh}
              </Button>
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={() => openCreate("local")}
                className="h-8 px-2 text-xs"
                disabled={!sessionId}
              >
                <Plus className="h-3.5 w-3.5" />
                {labels.newForward}
              </Button>
            </div>
          </div>

          <div className="mt-3 flex flex-col gap-2">
            <Input
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder={labels.searchPlaceholder}
              size="sm"
              leftIcon={<Search className="h-3.5 w-3.5" />}
              className="text-xs"
            />
            <div className="inline-flex items-center gap-1 rounded-lg border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] p-1">
              {(["all", "local", "remote"] as const).map((item) => (
                <Button
                  key={item}
                  type="button"
                  variant={directionFilter === item ? "secondary" : "ghost"}
                  size="sm"
                  className="h-7 px-2 text-[11px]"
                  onClick={() => setDirectionFilter(item)}
                >
                  {item === "all"
                    ? labels.allDirections
                    : item === "local"
                      ? labels.local
                      : labels.remote}
                </Button>
              ))}
            </div>
          </div>

          <div className="mt-3 min-h-0 flex-1">
            <div className="app-surface-dense min-h-0 h-full overflow-hidden rounded-xl p-2">
              <div className="h-full space-y-2 overflow-y-auto pr-1">
              {filteredItems.length > 0 ? (
                filteredItems.map((item) => {
                  const { listen, target } = buildForwardSummary(item);
                  const selected = activeEditedForwardId === item.id;
                  return (
                    <div
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      className={cn(
                        "w-full rounded-xl border px-3 py-3 text-left transition-colors",
                        selected
                          ? "border-[color:color-mix(in_srgb,var(--theme-accent-primary)_44%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_10%,transparent)]"
                          : "border-[color:color-mix(in_srgb,var(--theme-border-primary)_72%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_78%,transparent)] hover:bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_90%,transparent)]",
                      )}
                      onClick={() => openEdit(item)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          openEdit(item);
                        }
                      }}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="rounded-full border border-[color:var(--theme-border-primary)] px-2 py-0.5 text-[10px] uppercase text-[color:var(--theme-text-secondary)]">
                              {item.direction === "local"
                                ? labels.directionLocal
                                : labels.directionRemote}
                            </span>
                          </div>
                          <div className="mt-2 truncate text-sm font-medium text-[color:var(--theme-text-primary)]">
                            {listen}
                          </div>
                          <div className="mt-1 flex items-center gap-2 text-xs text-[color:var(--theme-text-secondary)]">
                            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">{target}</span>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            className="h-8 w-8"
                            onClick={(event) => {
                              event.stopPropagation();
                              openEdit(item);
                            }}
                            title={labels.edit}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            className="h-8 w-8 text-[color:var(--theme-error)]"
                            onClick={(event) => {
                              event.stopPropagation();
                              void handleDelete(item);
                            }}
                            title={labels.delete}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="flex h-full items-center justify-center px-4 text-center text-xs text-[color:var(--theme-text-secondary)]">
                  <div className="flex max-w-xs flex-col items-center gap-3 rounded-xl border border-[color:color-mix(in_srgb,var(--theme-border-primary)_68%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_68%,transparent)] px-5 py-6">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_14%,transparent)] text-[var(--theme-accent-primary)]">
                      <ArrowLeftRight className="h-4 w-4" />
                    </div>
                    <div>
                      {!sessionId
                        ? labels.sessionHint
                        : searchQuery.trim() || directionFilter !== "all"
                        ? labels.noMatches
                        : labels.empty}
                    </div>
                    {sessionId && !searchQuery.trim() && directionFilter === "all" ? (
                      <Button
                        type="button"
                        size="sm"
                        className="h-8 px-3 text-xs"
                        onClick={() => openCreate("local")}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {labels.newForward}
                      </Button>
                    ) : null}
                  </div>
                </div>
              )}
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
