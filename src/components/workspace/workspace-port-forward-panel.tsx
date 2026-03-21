"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, Plus, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";
import { useSSH } from "@hooks/runtime/use-ssh";
import { cn } from "@utils/cn";
import { useI18n } from "@hooks/app/use-i18n";

type WorkspacePortForwardPanelProps = {
  isEnglish: boolean;
  sessionId?: string;
  embedded?: boolean;
  compact?: boolean;
};

type ForwardMode = "local" | "remote";

type ForwardDraft = {
  localHost: string;
  localPort: string;
  remoteHost: string;
  remotePort: string;
};

const DEFAULT_DRAFT: ForwardDraft = {
  localHost: "127.0.0.1",
  localPort: "3307",
  remoteHost: "127.0.0.1",
  remotePort: "3306",
};

export function WorkspacePortForwardPanel({
  sessionId,
  embedded = false,
  compact = false,
}: WorkspacePortForwardPanelProps) {
  const { t } = useI18n();
  const { startLocalForward, startRemoteForward, stopForward, refreshForwards, forwards, forwarding } = useSSH();
  const [mode, setMode] = useState<ForwardMode>("local");
  const [draft, setDraft] = useState<ForwardDraft>(DEFAULT_DRAFT);

  const labels = useMemo(
    () => ({
      title: t("workspaceForward.dialogTitle"),
      empty: t("workspaceForward.empty"),
      create: t("workspaceForward.create"),
      refresh: t("workspaceForward.refresh"),
      sessionHint: t("workspaceForward.sessionHint"),
      local: t("workspaceForward.local"),
      remote: t("workspaceForward.remote"),
      localHost: t("workspaceForward.localHost"),
      localPort: t("workspaceForward.localPort"),
      remoteHost: t("workspaceForward.remoteHost"),
      remotePort: t("workspaceForward.remotePort"),
      activeCount: t("workspaceForward.activeCount"),
      stop: t("workspaceForward.stop"),
      directionLocal: t("workspaceForward.directionLocal"),
      directionRemote: t("workspaceForward.directionRemote"),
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
    () => (sessionId ? forwards.filter((item) => item.sessionId === sessionId) : forwards),
    [forwards, sessionId]
  );

  const counts = useMemo(
    () => ({
      total: items.length,
      local: items.filter((item) => item.direction === "local").length,
      remote: items.filter((item) => item.direction === "remote").length,
    }),
    [items]
  );

  const reload = async () => {
    await refreshForwards(sessionId);
  };

  const handleCreate = async () => {
    if (!sessionId) {
      toast.info(labels.sessionHint);
      return;
    }

    const localPort = Number(draft.localPort);
    const remotePort = Number(draft.remotePort);
    if (!Number.isFinite(localPort) || !Number.isFinite(remotePort)) {
      toast.error(t("workspaceForward.invalidPort"));
      return;
    }

    try {
      if (mode === "local") {
        await startLocalForward({
          sessionId,
          localHost: draft.localHost.trim() || "127.0.0.1",
          localPort,
          remoteHost: draft.remoteHost.trim() || "127.0.0.1",
          remotePort,
        });
      } else {
        await startRemoteForward({
          sessionId,
          remoteHost: draft.remoteHost.trim() || "127.0.0.1",
          remotePort,
          localHost: draft.localHost.trim() || "127.0.0.1",
          localPort,
        });
      }

      await reload();
      toast.success(t("workspaceForward.started"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    }
  };

  const handleStop = async (forwardId: string) => {
    if (!sessionId) {
      toast.info(labels.sessionHint);
      return;
    }

    try {
      await stopForward(sessionId, forwardId);
      await reload();
      toast.success(t("workspaceForward.stopped"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <section
      className={cn(
        embedded
          ? "px-0 py-0"
          : "rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-secondary)]/50 p-3 shadow-2xl",
      )}
    >
      <div className={cn("flex items-center justify-between gap-2", compact ? "mb-2.5" : "mb-3")}>
        <div className="flex items-center gap-2 text-sm font-semibold text-[var(--theme-text-primary)]">
          <ArrowLeftRight className="h-4 w-4 text-[var(--theme-accent-primary)]" />
          {labels.title}
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => void reload()} className="h-8 px-2 text-xs">
            <RefreshCw className={cn("h-3.5 w-3.5", forwarding ? "animate-spin" : "")} />
            {labels.refresh}
          </Button>
        </div>
      </div>

      <div className={cn("grid grid-cols-3 gap-2 text-[11px]", compact ? "mb-2.5" : "mb-3")}>
        <div className={cn("rounded-xl bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] text-center", compact ? "px-2 py-1.5" : "px-3 py-2")}>
          <div className="text-[var(--theme-text-secondary)]">{labels.activeCount}</div>
          <div className="mt-1 font-semibold text-[var(--theme-text-primary)]">{counts.total}</div>
        </div>
        <div className={cn("rounded-xl bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] text-center", compact ? "px-2 py-1.5" : "px-3 py-2")}>
          <div className="text-[var(--theme-text-secondary)]">{labels.local}</div>
          <div className="mt-1 font-semibold text-[var(--theme-text-primary)]">{counts.local}</div>
        </div>
        <div className={cn("rounded-xl bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] text-center", compact ? "px-2 py-1.5" : "px-3 py-2")}>
          <div className="text-[var(--theme-text-secondary)]">{labels.remote}</div>
          <div className="mt-1 font-semibold text-[var(--theme-text-primary)]">{counts.remote}</div>
        </div>
      </div>

      <div className={cn("flex gap-2", compact ? "mb-2.5" : "mb-3")}>
        <Button
          variant={mode === "local" ? "default" : "ghost"}
          size="sm"
          onClick={() => setMode("local")}
          className="h-8 px-2 text-xs"
        >
          {labels.local}
        </Button>
        <Button
          variant={mode === "remote" ? "default" : "ghost"}
          size="sm"
          onClick={() => setMode("remote")}
          className="h-8 px-2 text-xs"
        >
          {labels.remote}
        </Button>
      </div>

      <div className={cn("grid gap-2", compact ? "grid-cols-1" : "md:grid-cols-2")}>
        <label className="text-xs text-[var(--theme-text-secondary)]">
          <div className="mb-1">{labels.localHost}</div>
          <Input
            value={draft.localHost}
            onChange={(event) => setDraft((prev) => ({ ...prev, localHost: event.target.value }))}
            className="h-9 text-xs"
          />
        </label>
        <label className="text-xs text-[var(--theme-text-secondary)]">
          <div className="mb-1">{labels.localPort}</div>
          <Input
            value={draft.localPort}
            onChange={(event) => setDraft((prev) => ({ ...prev, localPort: event.target.value }))}
            className="h-9 text-xs"
          />
        </label>
        <label className="text-xs text-[var(--theme-text-secondary)]">
          <div className="mb-1">{labels.remoteHost}</div>
          <Input
            value={draft.remoteHost}
            onChange={(event) => setDraft((prev) => ({ ...prev, remoteHost: event.target.value }))}
            className="h-9 text-xs"
          />
        </label>
        <label className="text-xs text-[var(--theme-text-secondary)]">
          <div className="mb-1">{labels.remotePort}</div>
          <Input
            value={draft.remotePort}
            onChange={(event) => setDraft((prev) => ({ ...prev, remotePort: event.target.value }))}
            className="h-9 text-xs"
          />
        </label>
      </div>

      <div className={cn("flex justify-end", compact ? "mt-2.5" : "mt-3")}>
        <Button
          variant="default"
          size="sm"
          onClick={() => void handleCreate()}
          disabled={forwarding}
          className="h-9 px-3 text-xs"
        >
          <Plus className="h-3.5 w-3.5" />
          {labels.create}
        </Button>
      </div>

      <div className={cn("space-y-2 text-xs", compact ? "mt-3 max-h-[160px] overflow-y-auto pr-1" : "mt-4")}>
        {items.length > 0 ? (
          items.map((item) => (
            <div
              key={item.id}
              className={cn(
                "flex items-center justify-between rounded-xl bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)]",
                compact ? "px-2.5 py-2" : "px-3 py-2",
              )}
            >
              <div>
                <div className="font-medium text-[var(--theme-text-primary)]">
                  <span className="mr-2 rounded-full border border-[var(--theme-border)] px-2 py-0.5 text-[10px] uppercase text-[var(--theme-text-secondary)]">
                    {item.direction === "local" ? labels.directionLocal : labels.directionRemote}
                  </span>
                  {item.localHost}:{item.localPort}
                </div>
                <div className="mt-1 flex items-center gap-2 text-[var(--theme-text-secondary)]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>{item.remoteHost}:{item.remotePort}</span>
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void handleStop(item.id)}
                className="h-8 px-2 text-xs text-[color:var(--theme-error)]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {labels.stop}
              </Button>
            </div>
          ))
        ) : (
          <div className="text-[var(--theme-text-secondary)]">{labels.empty}</div>
        )}
      </div>
    </section>
  );
}
