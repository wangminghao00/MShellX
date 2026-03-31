"use client";

import { Activity, Clipboard, HardDriveUpload, Shield, X } from "lucide-react";
import { useI18n } from "@hooks/app/use-i18n";
import { Button } from "@components/ui/button";
import { Input, Textarea } from "@components/ui/input";
import {
  InfoTable,
  MetricCard,
  PanelFrame,
  SidebarSection,
  SubsectionTitle,
  formatBytes,
  formatHeartbeat,
  formatLatency,
  formatSurface,
  formatWorkerId,
  resolveStateTone,
} from "./desktop-session-sidebar-primitives";
import type {
  DesktopRuntimeEffective,
  SessionChatMessage,
  SessionSharedFile,
  SidebarInfoRow,
  StatusTone,
  ViewerStats,
} from "./desktop-session-sidebar-types";
import type { DesktopSessionSnapshot } from "@services/api/desktop-sessions";

type DesktopSessionOverviewPanelsProps = {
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
  runtimeEffective?: DesktopRuntimeEffective | null;
  remoteWidth: number;
  remoteHeight: number;
  rollingFpsLabel: string;
  specialKeys: Array<[string, string[]]>;
  onClipboardTextChange: (value: string) => void;
  onPushClipboard: () => void;
  onChatDraftChange: (value: string) => void;
  onSendChatMessage: () => void;
  onStageFiles: (files: FileList | null) => void;
  onRemoveSharedFile: (id: string) => void;
  onSendKeyCombo: (keys: string[]) => void;
  singleCard: boolean;
};

export function DesktopSessionOverviewPanels({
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
  runtimeEffective = null,
  remoteWidth,
  remoteHeight,
  rollingFpsLabel,
  specialKeys,
  onClipboardTextChange,
  onPushClipboard,
  onChatDraftChange,
  onSendChatMessage,
  onStageFiles,
  onRemoveSharedFile,
  onSendKeyCombo,
  singleCard,
}: DesktopSessionOverviewPanelsProps) {
  const { t } = useI18n();
  const extrasVisible = chatEnabled || shareFilesEnabled;
  const viewerAttached = snapshot?.transport.viewerAttached;
  const viewerState =
    viewerAttached === undefined
      ? "--"
      : viewerAttached
        ? t("desktopSessionSidebar.attached")
        : t("desktopSessionSidebar.detached");
  const viewerTone =
    viewerAttached === undefined ? "neutral" : viewerAttached ? "good" : "warn";
  const workerState = snapshot?.workerState ?? "--";
  const endpoint = `${snapshot?.metadata.host ?? "--"}:${snapshot?.metadata.port ?? "--"}`;
  const channelSummary = snapshot?.channelStates.length
    ? snapshot.channelStates
        .map((channel) =>
          `${channel.name}:${
            channel.ready
              ? t("desktopSessionSidebar.ready")
              : channel.enabled
                ? t("desktopSessionSidebar.pending")
                : t("desktopSessionSidebar.off")
          }`,
        )
        .join(", ")
    : "--";

  const overviewMetrics: Array<{
    label: string;
    value: string;
    tone?: StatusTone;
    className?: string;
    valueClassName?: string;
  }> = [
    {
      label: t("desktopSessionSidebar.endpoint"),
      value: endpoint,
      className: "sm:col-span-2",
      valueClassName: "break-all",
    },
    {
      label: t("desktopSessionSidebar.surface"),
      value: formatSurface(remoteWidth, remoteHeight),
    },
    {
      label: t("desktopSessionSidebar.encoding"),
      value: snapshot?.transport.effectiveEncoding ?? "--",
    },
    {
      label: t("desktopSessionSidebar.rollingFps"),
      value: rollingFpsLabel,
    },
    {
      label: t("desktopSessionSidebar.viewer"),
      value: viewerState,
      tone: viewerTone,
    },
    {
      label: t("desktopSessionSidebar.runtime"),
      value: workerState,
      tone: resolveStateTone(workerState),
    },
  ];

  const overviewRows: SidebarInfoRow[] = [
    {
      label: t("desktopSessionSidebar.renderBytes"),
      value: formatBytes(snapshot?.metrics.renderBytes ?? 0),
    },
    {
      label: t("desktopSessionSidebar.backendQueue"),
      value: `${snapshot?.transport.queueDepth ?? 0} / ${snapshot?.transport.backlog ?? 0}`,
    },
    {
      label: t("desktopSessionSidebar.viewerQueue"),
      value: String(snapshot?.transport.viewerQueueDepth ?? viewerStats.queuedRecords),
    },
    {
      label: t("desktopSessionSidebar.drops"),
      value: `${snapshot?.transport.droppedFrames ?? 0} / ${snapshot?.transport.viewerDroppedFrames ?? viewerStats.droppedRecords}`,
    },
  ];

  const connectionRows: SidebarInfoRow[] = [
    {
      label: t("desktopSessionSidebar.negotiatedSecurity"),
      value:
        snapshot?.negotiatedSecurity ??
        snapshot?.metadata.security?.securityLabel ??
        "--",
      tone: resolveStateTone(snapshot?.lastFailureKind === "trust" ? "pending" : "ready"),
    },
    {
      label: t("desktopSessionSidebar.transportLabel"),
      value: snapshot?.metadata.security?.transport ?? "--",
    },
    {
      label: t("desktopSessionSidebar.validation"),
      value: snapshot?.metadata.security?.tlsValidation ?? "--",
      tone:
        snapshot?.metadata.security?.tlsValidation?.toLowerCase().includes("insecure")
          ? "danger"
          : "neutral",
    },
    {
      label: t("desktopSessionSidebar.route"),
      value: snapshot?.routeState.label ?? "--",
    },
    {
      label: t("desktopSessionSidebar.routeState"),
      value: `${snapshot?.routeState.kind ?? "--"} / ${snapshot?.routeState.switchCount ?? 0}`,
    },
    {
      label: t("desktopSessionSidebar.channels"),
      value: channelSummary,
      breakAll: true,
    },
    {
      label: "Remote Resize",
      value: snapshot?.capabilities.remoteResize
        ? snapshot?.capabilities.remoteResizeMode ?? "fallback"
        : "disabled",
      tone: resolveStateTone(
        snapshot?.capabilities.remoteResizeMode === "protocol"
          ? "ready"
          : snapshot?.capabilities.remoteResizeMode === "fallback" ||
              snapshot?.capabilities.remoteResizeMode === "probing"
            ? "pending"
            : "off",
      ),
    },
  ];

  const telemetryRows: SidebarInfoRow[] = [
    {
      label: t("desktopSessionSidebar.rendererBackend"),
      value: String(runtimeEffective?.rendererBackend ?? "--"),
    },
    {
      label: t("desktopSessionSidebar.viewerPressure"),
      value: String(
        runtimeEffective?.viewerPressureState
          ? t(`desktopSessionSidebar.${runtimeEffective.viewerPressureState}`)
          : "--",
      ),
      tone: resolveStateTone(runtimeEffective?.viewerPressureState),
    },
    {
      label: t("desktopSessionSidebar.decode"),
      value: formatLatency(snapshot?.transport.decodeMsAvg ?? 0),
    },
    {
      label: t("desktopSessionSidebar.upload"),
      value: formatLatency(snapshot?.transport.uploadMsAvg ?? 0),
    },
    {
      label: t("desktopSessionSidebar.averageFps"),
      value: `${(snapshot?.metrics.averageFps ?? 0).toFixed(1)} FPS`,
    },
    {
      label: t("desktopSessionSidebar.surfaceGeneration"),
      value: String(snapshot?.surfaceGeneration ?? 0),
    },
  ];

  const runtimeRows: SidebarInfoRow[] = [
    {
      label: t("desktopSessionSidebar.state"),
      value: snapshot?.state ?? "--",
      tone: resolveStateTone(snapshot?.state),
    },
    {
      label: t("desktopSessionSidebar.runtime"),
      value: snapshot?.transport.workerRuntime ?? "--",
    },
    {
      label: t("desktopSessionSidebar.generation"),
      value: String(snapshot?.transport.workerGeneration ?? 0),
    },
    {
      label: t("desktopSessionSidebar.heartbeat"),
      value: formatHeartbeat(snapshot?.transport.workerHeartbeatAt, t),
      tone: resolveStateTone(snapshot?.transport.workerHeartbeatAt ? "ready" : "pending"),
    },
    {
      label: t("desktopSessionSidebar.restarts"),
      value: String(snapshot?.transport.restartCount ?? 0),
    },
    {
      label: t("desktopSessionSidebar.stalls"),
      value: String(snapshot?.transport.stallCount ?? 0),
    },
    {
      label: t("desktopSessionSidebar.viewer"),
      value: viewerState,
      tone: viewerTone,
    },
    {
      label: t("desktopSessionSidebar.workerId"),
      value: formatWorkerId(snapshot?.transport.workerId),
      monospace: true,
      breakAll: true,
    },
    {
      label: t("desktopSessionSidebar.lastError"),
      value: snapshot?.lastError ?? "--",
      breakAll: true,
    },
    {
      label: "Recording",
      value: snapshot?.companion.tools.isRecording ? "active" : "idle",
      tone: resolveStateTone(snapshot?.companion.tools.isRecording ? "running" : "off"),
    },
    {
      label: "Last Screenshot",
      value: snapshot?.companion.tools.lastScreenshotAt
        ? formatHeartbeat(snapshot.companion.tools.lastScreenshotAt, t)
        : "--",
    },
    {
      label: "Last Print",
      value: snapshot?.companion.tools.lastPrintPreviewAt
        ? formatHeartbeat(snapshot.companion.tools.lastPrintPreviewAt, t)
        : "--",
    },
  ];

  return (
    <>
      <SidebarSection
        title={t("desktopSessionSidebar.overview")}
        icon={Activity}
        singleCard={singleCard}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {overviewMetrics.map((metric) => (
            <MetricCard
              key={metric.label}
              label={metric.label}
              value={metric.value}
              tone={metric.tone}
              className={metric.className}
              valueClassName={metric.valueClassName}
            />
          ))}
        </div>
        <PanelFrame>
          <SubsectionTitle title={t("desktopSessionSidebar.telemetryDetails")} />
          <div className="mt-3">
            <InfoTable rows={overviewRows} />
          </div>
        </PanelFrame>
      </SidebarSection>

      <SidebarSection
        title={t("desktopSessionSidebar.controls")}
        icon={Clipboard}
        singleCard={singleCard}
      >
        <PanelFrame>
          <SubsectionTitle title={t("desktopSessionSidebar.clipboardOverrides")} />
          <div className="mt-3 grid gap-3">
            <Textarea
              value={clipboardText}
              onChange={(event) => onClipboardTextChange(event.target.value)}
              disabled={!clipboardEditable}
              placeholder={t("desktopSessionSidebar.clipboardText")}
              rows={3}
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
          </div>
        </PanelFrame>
        <PanelFrame>
          <SubsectionTitle title={t("desktopSessionSidebar.quickKeys")} />
          <div className="mt-3 flex flex-wrap gap-2">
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
        </PanelFrame>
      </SidebarSection>

      {extrasVisible ? (
        <SidebarSection
          title={t("desktopSessionSidebar.sessionExtras")}
          icon={HardDriveUpload}
          singleCard={singleCard}
        >
          {chatEnabled ? (
            <PanelFrame>
              <SubsectionTitle title={t("desktopSessionSidebar.sessionChat")} />
              <div className="mt-3 space-y-3">
                <div className="max-h-44 space-y-2 overflow-auto rounded-2xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_78%,transparent)] p-3">
                  {chatMessages.length === 0 ? (
                    <div className="text-xs text-[color:var(--theme-text-secondary)]">
                      {t("desktopSessionSidebar.chatEmpty")}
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
                  placeholder={t("desktopSessionSidebar.chatPlaceholder")}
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
                    {t("desktopSessionSidebar.sendNote")}
                  </Button>
                </div>
              </div>
            </PanelFrame>
          ) : null}

          {shareFilesEnabled ? (
            <PanelFrame>
              <SubsectionTitle
                title={t("desktopSessionSidebar.sessionFiles")}
                description={
                  legacyFileTransfer
                    ? t("desktopSessionSidebar.sessionFilesLegacyHint")
                    : t("desktopSessionSidebar.sessionFilesHint")
                }
              />
              <div className="mt-3 space-y-3">
                {fetchDirHint ? (
                  <div className="text-xs text-[color:var(--theme-text-secondary)]">
                    {t("desktopSessionSidebar.fetchDir")}: {fetchDirHint}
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
                      {t("desktopSessionSidebar.stagedFilesEmpty")}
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
                            {formatBytes(file.size)}
                            {file.mimeType ? ` / ${file.mimeType}` : ""}
                          </div>
                        </div>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          className="rounded-full"
                          onClick={() => onRemoveSharedFile(file.id)}
                          aria-label={`${t("desktopSessionSidebar.remove")} ${file.name}`}
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </PanelFrame>
          ) : null}
        </SidebarSection>
      ) : null}

      <SidebarSection
        title={t("desktopSessionSidebar.healthDiagnostics")}
        icon={Shield}
        singleCard={singleCard}
      >
        <PanelFrame>
          <SubsectionTitle title={t("desktopSessionSidebar.connectionHealth")} />
          <div className="mt-3">
            <InfoTable rows={connectionRows} />
          </div>
        </PanelFrame>
        <PanelFrame>
          <SubsectionTitle title={t("desktopSessionSidebar.telemetryDetails")} />
          <div className="mt-3">
            <InfoTable rows={telemetryRows} />
          </div>
        </PanelFrame>
        <PanelFrame>
          <SubsectionTitle title={t("desktopSessionSidebar.runtimeHealth")} />
          <div className="mt-3">
            <InfoTable rows={runtimeRows} />
          </div>
        </PanelFrame>
      </SidebarSection>
    </>
  );
}
