"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, Plus, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";
import { useSSH } from "@hooks/runtime/use-ssh";
import { cn } from "@utils/cn";

type WorkspacePortForwardPanelProps = {
  isEnglish: boolean;
  sessionId?: string;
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

export function WorkspacePortForwardPanel({ isEnglish, sessionId }: WorkspacePortForwardPanelProps) {
  const { startLocalForward, startRemoteForward, stopForward, refreshForwards, forwards, forwarding } = useSSH();
  const [mode, setMode] = useState<ForwardMode>("local");
  const [draft, setDraft] = useState<ForwardDraft>(DEFAULT_DRAFT);

  const labels = useMemo(
    () => ({
      title: isEnglish ? "Port Forwarding" : "端口转发",
      empty: isEnglish ? "No active forwards." : "暂无活动转发。",
      create: isEnglish ? "Create Forward" : "创建转发",
      refresh: isEnglish ? "Refresh" : "刷新",
      sessionHint: isEnglish ? "Open an SSH session first." : "请先打开 SSH 会话。",
      local: isEnglish ? "Local" : "本地",
      remote: isEnglish ? "Remote" : "远程",
      localHost: isEnglish ? "Local Host" : "本地主机",
      localPort: isEnglish ? "Local Port" : "本地端口",
      remoteHost: isEnglish ? "Remote Host" : "远程主机",
      remotePort: isEnglish ? "Remote Port" : "远程端口",
      activeCount: isEnglish ? "Active" : "活动中",
      stop: isEnglish ? "Stop" : "停止",
      directionLocal: isEnglish ? "Local Forward" : "本地转发",
      directionRemote: isEnglish ? "Remote Forward" : "远程转发",
    }),
    [isEnglish]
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
      toast.error(isEnglish ? "Ports must be valid numbers." : "端口必须是有效数字。",
      );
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
      toast.success(isEnglish ? "Port forward started." : "端口转发已启动。");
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
      toast.success(isEnglish ? "Port forward stopped." : "端口转发已停止。");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <section className="rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-secondary)]/50 p-3 shadow-2xl">
      <div className="mb-3 flex items-center justify-between gap-2">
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

      <div className="mb-3 grid grid-cols-3 gap-2 text-[11px]">
        <div className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-tertiary)] px-3 py-2 text-center">
          <div className="text-[var(--theme-text-secondary)]">{labels.activeCount}</div>
          <div className="mt-1 font-semibold text-[var(--theme-text-primary)]">{counts.total}</div>
        </div>
        <div className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-tertiary)] px-3 py-2 text-center">
          <div className="text-[var(--theme-text-secondary)]">{labels.local}</div>
          <div className="mt-1 font-semibold text-[var(--theme-text-primary)]">{counts.local}</div>
        </div>
        <div className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-tertiary)] px-3 py-2 text-center">
          <div className="text-[var(--theme-text-secondary)]">{labels.remote}</div>
          <div className="mt-1 font-semibold text-[var(--theme-text-primary)]">{counts.remote}</div>
        </div>
      </div>

      <div className="mb-3 flex gap-2">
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

      <div className="grid gap-2 md:grid-cols-2">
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

      <div className="mt-3 flex justify-end">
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

      <div className="mt-4 space-y-2 text-xs">
        {items.length > 0 ? (
          items.map((item) => (
            <div key={item.id} className="flex items-center justify-between rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-tertiary)] px-3 py-2">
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
