"use client";

import { Clipboard, MessageSquareMore, Paperclip, X } from "lucide-react";
import { cn } from "@utils/cn";
import { useI18n } from "@hooks/app/use-i18n";
import { type DesktopSessionSnapshot } from "@services/api/desktop-sessions";
import { Button } from "@components/ui/button";
import { Input, Textarea } from "@components/ui/input";

type ViewerStats = {
  droppedRecords: number;
  queuedRecords: number;
  surface: { width: number; height: number };
};

export type SessionChatMessage = {
  id: string;
  text: string;
  createdAt: number;
};

export type SessionSharedFile = {
  id: string;
  name: string;
  size: number;
  type: string;
};

type DesktopSessionSidebarProps = {
  snapshot: DesktopSessionSnapshot | null;
  clipboardText: string;
  clipboardEditable: boolean;
  clipboardPushEnabled: boolean;
  keyboardEnabled: boolean;
  chatEnabled: boolean;
  chatDraft: string;
  chatMessages: SessionChatMessage[];
  shareFilesEnabled: boolean;
  legacyFileTransfer: boolean;
  fetchDirHint?: string | null;
  sharedFiles: SessionSharedFile[];
  viewerStats: ViewerStats;
  remoteWidth: number;
  remoteHeight: number;
  specialKeys: Array<[string, string[]]>;
  onClipboardTextChange: (value: string) => void;
  onPushClipboard: () => void;
  onChatDraftChange: (value: string) => void;
  onSendChatMessage: () => void;
  onStageFiles: (files: FileList | null) => void;
  onRemoveSharedFile: (id: string) => void;
  onSendKeyCombo: (keys: string[]) => void;
  variant?: "stacked" | "singleCard";
  className?: string;
};

function formatBytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let next = value;
  let index = 0;
  while (next >= 1024 && index < units.length - 1) {
    next /= 1024;
    index += 1;
  }
  return `${next.toFixed(next >= 100 || index === 0 ? 0 : 1)} ${units[index]}`;
}

function formatLatency(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0.0 ms";
  return `${value.toFixed(1)} ms`;
}

function formatHeartbeat(
  value: number | null | undefined,
  t: (key: string, params?: Record<string, string | number>) => string,
) {
  if (!value || !Number.isFinite(value)) return "--";
  const ageSeconds = Math.max(0, Math.floor((Date.now() - value) / 1000));
  if (ageSeconds < 5) return t("desktopSessionSidebar.justNow");
  if (ageSeconds < 60) return t("desktopSessionSidebar.secondsAgo", { count: ageSeconds });
  if (ageSeconds < 3600) {
    const minutes = Math.floor(ageSeconds / 60);
    return t("desktopSessionSidebar.minutesAgo", { count: minutes });
  }
  const hours = Math.floor(ageSeconds / 3600);
  return t("desktopSessionSidebar.hoursAgo", { count: hours });
}

function formatWorkerId(value: string | null | undefined) {
  if (!value) return "--";
  return value.length <= 18 ? value : `${value.slice(0, 8)}...${value.slice(-6)}`;
}

function formatJsonBlock(value: Record<string, unknown> | null | undefined) {
  if (!value || Object.keys(value).length === 0) {
    return "{}";
  }
  return JSON.stringify(value, null, 2);
}

export function DesktopSessionSidebar({
  snapshot,
  clipboardText,
  clipboardEditable,
  clipboardPushEnabled,
  keyboardEnabled,
  chatEnabled,
  chatDraft,
  chatMessages,
  shareFilesEnabled,
  legacyFileTransfer,
  fetchDirHint,
  sharedFiles,
  viewerStats,
  remoteWidth,
  remoteHeight,
  specialKeys,
  onClipboardTextChange,
  onPushClipboard,
  onChatDraftChange,
  onSendChatMessage,
  onStageFiles,
  onRemoveSharedFile,
  onSendKeyCombo,
  variant = "stacked",
  className,
}: DesktopSessionSidebarProps) {
  const { t } = useI18n();
  const singleCard = variant === "singleCard";
  const hasVncDiagnostics = Boolean(
    snapshot?.metadata.vncParams || snapshot?.metadata.resolvedVncParams,
  );
  const hasSecurityDiagnostics = Boolean(
    snapshot?.metadata.security ||
      snapshot?.negotiatedSecurity ||
      snapshot?.channelStates.length ||
      snapshot?.routeState.kind ||
      snapshot?.routeState.label,
  );
  const sectionClass = singleCard
    ? "border-b border-[color:color-mix(in_srgb,var(--theme-border-primary)_82%,transparent)] pb-5 last:border-b-0 last:pb-0"
    : "rounded-3xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_88%,transparent)] p-4";
  const sectionBodyClass = singleCard ? "mt-3 grid gap-3" : "grid gap-3";
  const sectionTitleClass = singleCard
    ? "flex items-center gap-2 text-sm font-semibold text-[color:var(--theme-text-primary)]"
    : "mb-3 flex items-center gap-2 text-sm font-semibold text-[color:var(--theme-text-primary)]";

  return (
    <div
      className={cn(
        singleCard
          ? "flex h-full min-h-0 flex-col overflow-hidden rounded-[30px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_78%,var(--theme-bg-secondary)_22%)] shadow-[0_20px_50px_color-mix(in_srgb,black_18%,transparent)] backdrop-blur-md"
          : "flex min-h-0 flex-col gap-4 overflow-auto",
        className,
      )}
    >
      <div className={cn(singleCard ? "min-h-0 flex-1 overflow-auto px-5 py-5" : "")}>
      <section className={sectionClass}>
        <div className={sectionTitleClass}>
          <Clipboard className="h-4 w-4" />
          {t("desktopSessionSidebar.clipboardOverrides")}
        </div>
        <div className={sectionBodyClass}>
          <Input
            value={clipboardText}
            onChange={(event) => onClipboardTextChange(event.target.value)}
            disabled={!clipboardEditable}
            placeholder={t("desktopSessionSidebar.clipboardText")}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              className="rounded-2xl"
              disabled={!clipboardPushEnabled}
              onClick={onPushClipboard}
            >
              {t("desktopSessionSidebar.pushClipboard")}
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {specialKeys.map(([label, keys]) => (
              <Button
                key={label}
                size="sm"
                variant="outline"
                className="rounded-2xl"
                disabled={!keyboardEnabled}
                onClick={() => onSendKeyCombo(keys)}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
      </section>

      <section className={cn(sectionClass, singleCard ? "mt-5" : "")}>
        <div className={cn(sectionTitleClass, singleCard ? "" : "mb-3")}>
          {t("desktopSessionSidebar.telemetry")}
        </div>
        <div className="grid gap-2 text-sm text-[color:var(--theme-text-secondary)]">
          <div>{snapshot?.metadata.host ?? "--"}:{snapshot?.metadata.port ?? "--"}</div>
          <div>{remoteWidth} x {remoteHeight}</div>
          <div>{formatBytes(snapshot?.metrics.renderBytes ?? 0)}</div>
          <div>{(snapshot?.metrics.averageFps ?? 0).toFixed(1)} FPS</div>
          <div>
            {t("desktopSessionSidebar.encoding")}: {snapshot?.transport.effectiveEncoding ?? "--"}
          </div>
          <div>
            {t("desktopSessionSidebar.backendQueue")}: {snapshot?.transport.queueDepth ?? 0}
            {" / "}
            {snapshot?.transport.backlog ?? 0}
          </div>
          <div>
            {t("desktopSessionSidebar.viewerQueue")}: {snapshot?.transport.viewerQueueDepth ?? viewerStats.queuedRecords}
          </div>
          <div>
            {t("desktopSessionSidebar.drops")}: {snapshot?.transport.droppedFrames ?? 0}
            {" / "}
            {snapshot?.transport.viewerDroppedFrames ?? viewerStats.droppedRecords}
          </div>
        </div>
      </section>

      {chatEnabled ? (
        <section className={cn(sectionClass, singleCard ? "mt-5" : "")}>
          <div className={cn(sectionTitleClass, singleCard ? "" : "mb-3")}>
            <MessageSquareMore className="h-4 w-4" />
            Session Chat
          </div>
          <div className={sectionBodyClass}>
            <div className="max-h-44 space-y-2 overflow-auto rounded-2xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_78%,transparent)] p-3">
              {chatMessages.length === 0 ? (
                <div className="text-xs text-[color:var(--theme-text-secondary)]">
                  No session chat messages yet.
                </div>
              ) : (
                chatMessages.map((message) => (
                  <div
                    key={message.id}
                    className="rounded-2xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_84%,transparent)] px-3 py-2 text-sm text-[color:var(--theme-text-primary)]"
                  >
                    <div>{message.text}</div>
                    <div className="mt-1 text-[11px] text-[color:var(--theme-text-secondary)]">
                      {new Date(message.createdAt).toLocaleTimeString()}
                    </div>
                  </div>
                ))
              )}
            </div>
            <Textarea
              value={chatDraft}
              onChange={(event) => onChatDraftChange(event.target.value)}
              placeholder="Add a session note or operator message"
              rows={3}
            />
            <div className="flex justify-end">
              <Button
                size="sm"
                variant="secondary"
                className="rounded-2xl"
                onClick={onSendChatMessage}
                disabled={!chatDraft.trim()}
              >
                Send Note
              </Button>
            </div>
          </div>
        </section>
      ) : null}

      {shareFilesEnabled ? (
        <section className={cn(sectionClass, singleCard ? "mt-5" : "")}>
          <div className={cn(sectionTitleClass, singleCard ? "" : "mb-3")}>
            <Paperclip className="h-4 w-4" />
            Session Files
          </div>
          <div className={sectionBodyClass}>
            <div className="text-xs text-[color:var(--theme-text-secondary)]">
              {legacyFileTransfer
                ? "Legacy transfer mode stages one file per action."
                : "Stage local files for this session workspace."}
            </div>
            {fetchDirHint ? (
              <div className="text-xs text-[color:var(--theme-text-secondary)]">
                Fetch dir: {fetchDirHint}
              </div>
            ) : null}
            <Input
              type="file"
              multiple={!legacyFileTransfer}
              onChange={(event) => {
                onStageFiles(event.target.files);
                event.currentTarget.value = "";
              }}
            />
            <div className="max-h-44 space-y-2 overflow-auto rounded-2xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_78%,transparent)] p-3">
              {sharedFiles.length === 0 ? (
                <div className="text-xs text-[color:var(--theme-text-secondary)]">
                  No staged files yet.
                </div>
              ) : (
                sharedFiles.map((file) => (
                  <div
                    key={file.id}
                    className="flex items-start justify-between gap-3 rounded-2xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_84%,transparent)] px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm text-[color:var(--theme-text-primary)]">
                        {file.name}
                      </div>
                      <div className="text-[11px] text-[color:var(--theme-text-secondary)]">
                        {formatBytes(file.size)}{file.type ? ` / ${file.type}` : ""}
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      className="rounded-full"
                      onClick={() => onRemoveSharedFile(file.id)}
                      aria-label={`Remove ${file.name}`}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      ) : null}

      {hasVncDiagnostics ? (
        <section className={cn(sectionClass, singleCard ? "mt-5" : "")}>
          <div className={cn(sectionTitleClass, singleCard ? "" : "mb-3")}>
            VNC Diagnostics
          </div>
          <div className="grid gap-3">
            <div>
              <div className="mb-2 text-xs uppercase tracking-[0.14em] text-[color:var(--theme-text-secondary)]">
                Canonical Params
              </div>
              <pre className="overflow-auto rounded-2xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_78%,transparent)] p-3 text-xs leading-5 text-[color:var(--theme-text-secondary)]">
                {formatJsonBlock(snapshot?.metadata.vncParams ?? null)}
              </pre>
            </div>
            <div>
              <div className="mb-2 text-xs uppercase tracking-[0.14em] text-[color:var(--theme-text-secondary)]">
                Resolved Launch Params
              </div>
              <pre className="overflow-auto rounded-2xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_78%,transparent)] p-3 text-xs leading-5 text-[color:var(--theme-text-secondary)]">
                {formatJsonBlock(snapshot?.metadata.resolvedVncParams ?? null)}
              </pre>
            </div>
          </div>
        </section>
      ) : null}

      {hasSecurityDiagnostics ? (
        <section className={cn(sectionClass, singleCard ? "mt-5" : "")}>
          <div className={cn(sectionTitleClass, singleCard ? "" : "mb-3")}>
            {t("desktopSessionSidebar.security")}
          </div>
          <div className="grid gap-2 text-sm text-[color:var(--theme-text-secondary)]">
            <div>
              {t("desktopSessionSidebar.negotiatedSecurity")}: {snapshot?.negotiatedSecurity ?? snapshot?.metadata.security?.securityLabel ?? "--"}
            </div>
            <div>
              {t("desktopSessionSidebar.transportLabel")}: {snapshot?.metadata.security?.transport ?? "--"}
            </div>
            <div>
              {t("desktopSessionSidebar.validation")}: {snapshot?.metadata.security?.tlsValidation ?? "--"}
            </div>
            <div>
              {t("desktopSessionSidebar.route")}: {snapshot?.routeState.label ?? "--"}
            </div>
            <div>
              {t("desktopSessionSidebar.routeState")}: {snapshot?.routeState.kind ?? "--"} / {snapshot?.routeState.switchCount ?? 0}
            </div>
            <div>
              {t("desktopSessionSidebar.surfaceGeneration")}: {snapshot?.surfaceGeneration ?? 0}
            </div>
            <div className="break-all">
              {t("desktopSessionSidebar.channels")}: {snapshot?.channelStates.length
                ? snapshot.channelStates
                    .map((channel) => `${channel.name}:${channel.ready ? "ready" : channel.enabled ? "pending" : "off"}`)
                    .join(", ")
                : "--"}
            </div>
          </div>
        </section>
      ) : null}

      <section className={cn(sectionClass, singleCard ? "mt-5" : "")}>
        <div className={cn(sectionTitleClass, singleCard ? "" : "mb-3")}>
          {t("desktopSessionSidebar.workerHa")}
        </div>
        <div className="grid gap-2 text-sm text-[color:var(--theme-text-secondary)]">
          <div>
            {t("desktopSessionSidebar.state")}: {snapshot?.workerState ?? "--"}
          </div>
          <div>
            {t("desktopSessionSidebar.runtime")}: {snapshot?.transport.workerRuntime ?? "--"}
          </div>
          <div>
            {t("desktopSessionSidebar.generation")}: {snapshot?.transport.workerGeneration ?? 0}
          </div>
          <div>
            {t("desktopSessionSidebar.heartbeat")}: {formatHeartbeat(snapshot?.transport.workerHeartbeatAt, t)}
          </div>
          <div>
            {t("desktopSessionSidebar.restarts")}: {snapshot?.transport.restartCount ?? 0}
          </div>
          <div>
            {t("desktopSessionSidebar.stalls")}: {snapshot?.transport.stallCount ?? 0}
          </div>
          <div>
            {t("desktopSessionSidebar.viewer")}: {snapshot?.transport.viewerAttached ? t("desktopSessionSidebar.attached") : t("desktopSessionSidebar.detached")}
          </div>
          <div>
            {t("desktopSessionSidebar.decode")}: {formatLatency(snapshot?.transport.decodeMsAvg ?? 0)}
          </div>
          <div>
            {t("desktopSessionSidebar.upload")}: {formatLatency(snapshot?.transport.uploadMsAvg ?? 0)}
          </div>
          <div className="break-all">
            {t("desktopSessionSidebar.workerId")}: {formatWorkerId(snapshot?.transport.workerId)}
          </div>
        </div>
      </section>
      </div>
    </div>
  );
}
