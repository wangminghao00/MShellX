"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Clock3,
  Copy,
  FolderClosed,
  HardDrive,
  Network,
  PencilLine,
  PlugZap,
  ScrollText,
  Server,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { Button } from "@components/ui/button";
import { useI18n } from "@hooks/app/use-i18n";
import { createLocaleDateTimeFormatter } from "@i18n/format";
import type { ConnectionProfile } from "@models/connections/connection-profile";
import {
  getAuthModeLabel,
  getProtocolCapabilityTags,
  getProtocolEndpointSummary,
  isRuntimeConnectableProtocol,
  resolveNodeAuthMode,
} from "@models/connections/connection-protocol-presentation";
import { isConfigNode, isFolderNode } from "@models/connections/connection-tree";
import { getProtocolLabel, isSshLikeProtocol } from "@models/connections/connection-protocols";
import type { ProtocolCapabilityRegistry } from "@models/connections/connection-capabilities";
import { getConnectionCapabilityRegistry } from "@services/api/connections";
import { ensureApiValue } from "@services/client/tauri-client";
import { cn } from "@utils/cn";
import type { ConnectionNode } from "@models/connections/connection-types";

type ConnectionDetailsPanelProps = {
  selectedNode: ConnectionNode | null;
  selectedProfile: ConnectionProfile | null;
  selectedChildrenCount: number;
  selectedDescendantsCount: number;
  hasClipboard: boolean;
  onConnect: (nodeId: string, nodeName: string) => void;
  onEdit: (node: ConnectionNode) => void;
  onDelete: (node: ConnectionNode) => void;
  onCopyConfig: (node: ConnectionNode) => void;
  onPasteConfig: () => void;
};

function DetailField({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="app-surface-dense rounded-[14px] p-3">
      <div className="text-[11px] uppercase tracking-[0.14em] text-[color:var(--theme-text-tertiary)]">
        {label}
      </div>
      <div
        className={cn(
          "mt-1 break-all text-sm text-[color:var(--theme-text-primary)]",
          mono ? "font-mono" : "",
        )}
      >
        {value || "--"}
      </div>
    </div>
  );
}

function resolveTlsValidationLabel(
  value: string,
  text: {
    tlsValidationSystem: string;
    tlsValidationInsecure: string;
  },
) {
  if (value === "systemOrTrustStore") {
    return text.tlsValidationSystem;
  }
  if (value === "insecureNoValidation") {
    return text.tlsValidationInsecure;
  }
  return value;
}

function resolveSerialParityLabel(
  value: string,
  text: {
    serialParityNone: string;
    serialParityOdd: string;
    serialParityEven: string;
    serialParityMark: string;
    serialParitySpace: string;
  },
) {
  if (value === "odd") return text.serialParityOdd;
  if (value === "even") return text.serialParityEven;
  if (value === "mark") return text.serialParityMark;
  if (value === "space") return text.serialParitySpace;
  return text.serialParityNone;
}

function resolveSerialFlowControlLabel(
  value: string,
  text: {
    serialFlowControlNone: string;
    serialFlowControlXonXoff: string;
    serialFlowControlRtsCts: string;
    serialFlowControlDsrDtr: string;
  },
) {
  if (value === "xon-xoff") return text.serialFlowControlXonXoff;
  if (value === "rts-cts") return text.serialFlowControlRtsCts;
  if (value === "dsr-dtr") return text.serialFlowControlDsrDtr;
  return text.serialFlowControlNone;
}

function resolveVncAuthModeLabel(
  params: Record<string, unknown>,
  text: {
    vncAuthModeUserPass: string;
    vncAuthModePassword: string;
    vncAuthModeAuto: string;
  },
) {
  if (typeof params["UserName"] === "string" && params["UserName"]) {
    return text.vncAuthModeUserPass;
  }
  if (typeof params["Password"] === "string" && params["Password"]) {
    return text.vncAuthModePassword;
  }
  return text.vncAuthModeAuto;
}

export function ConnectionDetailsPanel({
  selectedNode,
  selectedProfile,
  selectedChildrenCount,
  selectedDescendantsCount,
  hasClipboard,
  onConnect,
  onEdit,
  onDelete,
  onCopyConfig,
  onPasteConfig,
}: ConnectionDetailsPanelProps) {
  const { t, locale } = useI18n();
  const [capabilityRegistry, setCapabilityRegistry] = useState<ProtocolCapabilityRegistry>([]);

  useEffect(() => {
    let cancelled = false;
    void getConnectionCapabilityRegistry()
      .then(ensureApiValue)
      .then((registry) => {
        if (cancelled) return;
        setCapabilityRegistry(registry);
      })
      .catch(() => {
        if (cancelled) return;
        setCapabilityRegistry([]);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const dateFormatter = useMemo(
    () =>
      createLocaleDateTimeFormatter(locale, {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }),
    [locale],
  );
  const text = useMemo(
    () => ({
      title: t("connectionDetails.title"),
      subtitle: t("connectionDetails.subtitle"),
      emptyTitle: t("connectionDetails.emptyTitle"),
      emptyDesc: t("connectionDetails.emptyDesc"),
      directChildren: t("connectionDetails.directChildren"),
      descendants: t("connectionDetails.descendants"),
      createdAt: t("connectionDetails.createdAt"),
      updatedAt: t("connectionDetails.updatedAt"),
      name: t("connectionDetails.name"),
      protocol: t("connectionDetails.protocol"),
      endpoint: t("connectionDetails.endpoint"),
      username: t("connectionDetails.username"),
      remark: t("connectionDetails.remark"),
      authMode: t("connectionDetails.authMode"),
      encoding: t("connectionDetails.encoding"),
      proxy: t("connectionDetails.proxy"),
      tunnel: t("connectionDetails.tunnel"),
      resolution: t("connectionDetails.resolution"),
      display: t("connectionDetails.display"),
      clipboard: t("connectionDetails.clipboard"),
      drives: t("connectionDetails.drives"),
      acceleration: t("connectionDetails.acceleration"),
      capabilities: t("connectionDetails.capabilities"),
      folderSummary: t("connectionDetails.folderSummary"),
      connectionSummary: t("connectionDetails.connectionSummary"),
      modifyHint: t("connectionDetails.modifyHint"),
      edit: t("connectionDetails.edit"),
      connect: t("connectionDetails.connect"),
      copy: t("connectionDetails.copy"),
      paste: t("connectionDetails.paste"),
      delete: t("connectionDetails.delete"),
      none: t("connectionDetails.none"),
      enabled: t("connectionDetails.enabled"),
      disabled: t("connectionDetails.disabled"),
      fullScreen: t("connectionDetails.fullScreen"),
      windowed: t("connectionDetails.windowed"),
      maximized: t("connectionDetails.maximized"),
      folder: t("connectionDetails.folder"),
      backupTargets: t("connectionDetails.backupTargets"),
      targetFps: t("connectionDetails.targetFps"),
      tlsValidation: t("connectionDetails.tlsValidation"),
      tlsValidationSystem: t("connectionDetails.tlsValidationSystemOrTrustStore"),
      tlsValidationInsecure: t("connectionDetails.tlsValidationInsecureNoValidation"),
      dynamicResize: t("connectionDetails.dynamicResize"),
      printerRedirect: t("connectionDetails.printerRedirect"),
      autoReconnect: t("connectionDetails.autoReconnect"),
      connectTimeout: t("connectionDetails.connectTimeout"),
      healthCheck: t("connectionDetails.healthCheck"),
      legacySecurity: t("connectionDetails.legacySecurity"),
      vncEncoding: t("connectionDetails.vncEncoding"),
      vncColor: t("connectionDetails.vncColor"),
      vncSharedSession: t("connectionDetails.vncSharedSession"),
      vncAuthModeLabel: t("connectionDetails.vncAuthModeLabel"),
      vncAuthModeUserPass: t("connectionDetails.vncAuthModeUserPass"),
      vncAuthModePassword: t("connectionDetails.vncAuthModePassword"),
      vncAuthModeAuto: t("connectionDetails.vncAuthModeAuto"),
      vncEncryption: t("connectionDetails.vncEncryption"),
      vncQuality: t("connectionDetails.vncQuality"),
      vncRecordFps: t("connectionDetails.vncRecordFps"),
      vncTlsName: t("connectionDetails.vncTlsName"),
      dataBits: t("connectionDetails.dataBits"),
      parity: t("connectionDetails.parity"),
      flowControl: t("connectionDetails.flowControl"),
      localEcho: t("connectionDetails.localEcho"),
      serialParityNone: t("connectionDetails.serialParityNone"),
      serialParityOdd: t("connectionDetails.serialParityOdd"),
      serialParityEven: t("connectionDetails.serialParityEven"),
      serialParityMark: t("connectionDetails.serialParityMark"),
      serialParitySpace: t("connectionDetails.serialParitySpace"),
      serialFlowControlNone: t("connectionDetails.serialFlowControlNone"),
      serialFlowControlXonXoff: t("connectionDetails.serialFlowControlXonXoff"),
      serialFlowControlRtsCts: t("connectionDetails.serialFlowControlRtsCts"),
      serialFlowControlDsrDtr: t("connectionDetails.serialFlowControlDsrDtr"),
      canonicalVncParams: t("connectionDetails.canonicalVncParams"),
    }),
    [t],
  );

  if (!selectedNode) {
    return (
      <aside className="app-surface-card flex h-full min-h-[24rem] flex-col rounded-[18px] p-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-[14px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_68%,transparent)] text-[var(--theme-accent-primary)]">
            <Server className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[color:var(--theme-text-primary)]">
              {text.title}
            </h2>
            <p className="text-xs text-[color:var(--theme-text-secondary)]">
              {text.subtitle}
            </p>
          </div>
        </div>

        <div className="app-surface-dense mt-3 flex flex-1 flex-col items-center justify-center rounded-[14px] border-dashed px-6 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-[14px] bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_72%,transparent)] text-[color:var(--theme-text-secondary)]">
            <FolderClosed className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-[color:var(--theme-text-primary)]">
            {text.emptyTitle}
          </h3>
          <p className="mt-2 max-w-sm text-sm leading-6 text-[color:var(--theme-text-secondary)]">
            {text.emptyDesc}
          </p>
        </div>
      </aside>
    );
  }

  const folder = isFolderNode(selectedNode);
  const config = isConfigNode(selectedNode);
  const invalid = !folder && !config;
  const authMode = config
    ? getAuthModeLabel(
        selectedNode.protocol,
        resolveNodeAuthMode(selectedNode),
        t,
      )
    : text.none;
  const endpoint = config
    ? getProtocolEndpointSummary(selectedNode, t)
    : folder
      ? text.folder
      : text.none;
  const proxySummary =
    config && selectedNode.proxyType !== "none"
      ? `${selectedNode.proxyType.toUpperCase()} · ${selectedNode.proxyHost || "--"}:${selectedNode.proxyPort}`
      : text.none;
  const tunnelSummary =
    config &&
    isSshLikeProtocol(selectedNode.protocol) &&
    selectedNode.tunnelEnabled
      ? `${selectedNode.tunnelHost || "--"}:${selectedNode.tunnelPort}`
      : text.none;
  const capabilityTags = config
    ? getProtocolCapabilityTags(capabilityRegistry, selectedNode.protocol, t)
    : [];
  const connectable = config
    ? isRuntimeConnectableProtocol(selectedNode.protocol)
    : false;

  return (
    <aside className="app-surface-card flex h-full min-h-[24rem] flex-col overflow-hidden rounded-[18px] p-3">
      <div className="app-surface-dense rounded-[14px] px-4 py-4">
        <div className="flex items-start gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-[14px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_68%,transparent)] text-[var(--theme-accent-primary)]">
            {folder ? (
              <FolderClosed className="h-5 w-5" />
            ) : (
              <Server className="h-5 w-5" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-base font-semibold text-[color:var(--theme-text-primary)]">
                {selectedNode.name}
              </h2>
              <span className="rounded-full border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_72%,transparent)] px-2.5 py-1 text-[11px] text-[color:var(--theme-text-secondary)]">
                {folder
                  ? text.folder
                  : config
                    ? getProtocolLabel(selectedNode.protocol, t)
                    : text.none}
              </span>
            </div>
            <p className="mt-1 text-xs text-[color:var(--theme-text-secondary)]">
              {folder ? text.folderSummary : invalid ? text.emptyDesc : text.connectionSummary}
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {config ? (
            <Button
              size="sm"
              disabled={!connectable}
              onClick={() => onConnect(selectedNode.id, selectedNode.name)}
            >
              <PlugZap className="h-4 w-4" />
              {text.connect}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="outline"
            onClick={() => onEdit(selectedNode)}
          >
            <PencilLine className="h-4 w-4" />
            {text.edit}
          </Button>
          {config ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => onCopyConfig(selectedNode)}
            >
              <Copy className="h-4 w-4" />
              {text.copy}
            </Button>
          ) : null}
          {folder ? (
            <Button
              size="sm"
              variant="outline"
              disabled={!hasClipboard}
              onClick={onPasteConfig}
            >
              <Copy className="h-4 w-4" />
              {text.paste}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="outline"
            className="border-[color:color-mix(in_srgb,var(--theme-error)_36%,transparent)] text-[color:var(--theme-error)] hover:bg-[color:color-mix(in_srgb,var(--theme-error)_14%,var(--theme-bg-secondary)_86%)] hover:text-[color:var(--theme-error)]"
            onClick={() => onDelete(selectedNode)}
          >
            <Trash2 className="h-4 w-4" />
            {text.delete}
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-1 py-3">
        <div className="app-surface-dense mb-3 rounded-[14px] p-4">
          <div className="flex items-center gap-2 text-xs text-[color:var(--theme-text-secondary)]">
            <ShieldCheck className="h-4 w-4 text-[var(--theme-accent-primary)]" />
            <span>{text.modifyHint}</span>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <DetailField
            label={text.createdAt}
            value={dateFormatter.format(new Date(selectedNode.createdAt))}
          />
          <DetailField
            label={text.updatedAt}
            value={dateFormatter.format(new Date(selectedNode.updatedAt))}
          />
          {folder ? (
            <>
              <DetailField
                label={text.directChildren}
                value={String(selectedChildrenCount)}
              />
              <DetailField
                label={text.descendants}
                value={String(selectedDescendantsCount)}
              />
            </>
          ) : null}
          {config ? (
            <>
              <DetailField label={text.name} value={selectedNode.name} />
              <DetailField
                label={text.protocol}
                value={getProtocolLabel(selectedNode.protocol, t)}
              />
              <DetailField label={text.endpoint} value={endpoint} mono />
              <DetailField
                label={text.username}
                value={
                  selectedNode.protocol === "serial"
                    ? text.none
                    : selectedNode.username || text.none
                }
              />
              <DetailField label={text.authMode} value={authMode} />
              <DetailField
                label={text.encoding}
                value={
                  isSshLikeProtocol(selectedNode.protocol)
                    ? selectedNode.terminalEncoding || "utf-8"
                    : text.none
                }
              />
              <DetailField
                label={text.proxy}
                value={proxySummary}
                mono={selectedNode.proxyType !== "none"}
              />
              <DetailField
                label={text.tunnel}
                value={tunnelSummary}
                mono={tunnelSummary !== text.none}
              />
              {selectedNode.protocol === "rdp" ? (
                <>
                  <DetailField
                    label={text.resolution}
                    value={selectedNode.rdpResolution || "1920x1080"}
                  />
                  <DetailField
                    label={text.display}
                    value={
                      selectedNode.rdpFullscreen
                        ? text.fullScreen
                        : text.windowed
                    }
                  />
                  <DetailField
                    label={text.clipboard}
                    value={
                      selectedNode.rdpMapClipboard
                        ? text.enabled
                        : text.disabled
                    }
                  />
                  <DetailField
                    label={text.drives}
                    value={
                      selectedNode.rdpLocalDrives ? text.enabled : text.disabled
                    }
                  />
                  <DetailField
                    label={text.acceleration}
                    value={
                      selectedNode.rdpSmartAcceleration
                        ? text.enabled
                        : text.disabled
                    }
                  />
                  {selectedProfile?.protocol === "rdp" && selectedProfile.rdp ? (
                    <>
                      <DetailField
                        label={text.targetFps}
                        value={String(selectedProfile.rdp.graphics.targetFps)}
                      />
                      <DetailField
                        label={text.tlsValidation}
                        value={resolveTlsValidationLabel(
                          selectedProfile.rdp.security.tlsValidation,
                          text,
                        )}
                      />
                      <DetailField
                        label={text.dynamicResize}
                        value={
                          selectedProfile.rdp.display.dynamicResize
                            ? text.enabled
                            : text.disabled
                        }
                      />
                      <DetailField
                        label={text.printerRedirect}
                        value={
                          selectedProfile.rdp.channels.printerRedirect
                            ? text.enabled
                            : text.disabled
                        }
                      />
                      <DetailField
                        label={text.autoReconnect}
                        value={
                          selectedProfile.rdp.highAvailability.autoReconnect
                            ? text.enabled
                            : text.disabled
                        }
                      />
                      <DetailField
                        label={text.connectTimeout}
                        value={`${selectedProfile.rdp.highAvailability.connectTimeoutMs} ms`}
                      />
                      <DetailField
                        label={text.healthCheck}
                        value={`${selectedProfile.rdp.highAvailability.healthCheckMs} ms`}
                      />
                      <DetailField
                        label={text.legacySecurity}
                        value={
                          selectedProfile.rdp.security.legacyRdpSecurityEnabled
                            ? text.enabled
                            : text.disabled
                        }
                      />
                      <DetailField
                        label={text.backupTargets}
                        value={selectedProfile.rdp.endpoint.backupTargets || text.none}
                        mono
                      />
                    </>
                  ) : null}
                </>
              ) : null}
              {selectedNode.protocol === "vnc" ? (
                <>
                  <DetailField
                    label={text.display}
                    value={
                      selectedNode.vnc.params["FullScreen"] === true
                        ? text.maximized
                        : text.windowed
                    }
                  />
                  <DetailField
                    label={text.clipboard}
                    value={
                      selectedNode.vnc.params["ClientCutText"] === true ||
                      selectedNode.vnc.params["ServerCutText"] === true
                        ? text.enabled
                        : text.disabled
                    }
                  />
                  <DetailField
                    label={text.vncEncoding}
                    value={String(selectedNode.vnc.params["PreferredEncoding"] ?? text.none)}
                  />
                  <DetailField
                    label={text.vncColor}
                    value={String(selectedNode.vnc.params["ColorLevel"] ?? text.none)}
                  />
                  <DetailField
                    label={text.vncSharedSession}
                    value={selectedNode.vnc.params["Shared"] === true ? text.enabled : text.disabled}
                  />
                  <DetailField
                    label={text.vncAuthModeLabel}
                    value={resolveVncAuthModeLabel(selectedNode.vnc.params, text)}
                  />
                  <DetailField
                    label={text.vncEncryption}
                    value={String(selectedNode.vnc.params["Encryption"] ?? text.none)}
                  />
                  <DetailField
                    label={text.vncQuality}
                    value={String(selectedNode.vnc.params["Quality"] ?? text.none)}
                  />
                  <DetailField
                    label={text.vncRecordFps}
                    value={String(selectedNode.vnc.params["SessionRecordEncodingFrameRate"] ?? text.none)}
                  />
                  <DetailField
                    label={text.vncTlsName}
                    value={String(selectedNode.vnc.params["AuthCertificate"] ?? text.none)}
                    mono
                  />
                </>
              ) : null}
              {selectedNode.protocol === "serial" ? (
                <>
                  <DetailField
                    label={text.dataBits}
                    value={String(selectedNode.serialDataBits)}
                  />
                  <DetailField
                    label={text.parity}
                    value={resolveSerialParityLabel(selectedNode.serialParity, text)}
                  />
                  <DetailField
                    label={text.flowControl}
                    value={resolveSerialFlowControlLabel(
                      selectedNode.serialFlowControl,
                      text,
                    )}
                  />
                  <DetailField
                    label={text.localEcho}
                    value={selectedNode.serialLocalEcho ? text.enabled : text.disabled}
                  />
                </>
              ) : null}
            </>
          ) : null}
        </div>

        {config ? (
          <div className="app-surface-dense mt-4 rounded-[14px] p-4">
            <div className="mb-2 flex items-center gap-2 text-xs text-[color:var(--theme-text-secondary)]">
              <Network className="h-4 w-4" />
              <span>{text.capabilities}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {capabilityTags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_72%,transparent)] px-2.5 py-1 text-[11px] text-[color:var(--theme-text-secondary)]"
                >
                  {tag}
                </span>
              ))}
            </div>
          </div>
        ) : null}

        {config && selectedNode.remark ? (
          <div className="app-surface-dense mt-4 rounded-[14px] p-4">
            <div className="mb-2 flex items-center gap-2 text-xs text-[color:var(--theme-text-secondary)]">
              <ScrollText className="h-4 w-4" />
              <span>{text.remark}</span>
            </div>
            <p className="break-words text-sm leading-6 text-[color:var(--theme-text-primary)]">
              {selectedNode.remark}
            </p>
          </div>
        ) : null}

        {config && selectedNode.protocol === "vnc" ? (
          <div className="app-surface-dense mt-4 rounded-[14px] p-4">
            <div className="mb-2 flex items-center gap-2 text-xs text-[color:var(--theme-text-secondary)]">
              <ScrollText className="h-4 w-4" />
              <span>{text.canonicalVncParams}</span>
            </div>
            <pre className="overflow-auto whitespace-pre-wrap break-all rounded-[12px] bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_72%,transparent)] p-3 text-xs leading-6 text-[color:var(--theme-text-primary)]">
              {JSON.stringify(selectedNode.vnc.params, null, 2)}
            </pre>
          </div>
        ) : null}

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="app-surface-dense rounded-[14px] p-4">
            <div className="flex items-center gap-2 text-xs text-[color:var(--theme-text-secondary)]">
              <HardDrive className="h-4 w-4" />
              <span>{text.directChildren}</span>
            </div>
            <div className="mt-2 text-2xl font-semibold text-[color:var(--theme-text-primary)]">
              {folder ? selectedChildrenCount : 0}
            </div>
          </div>
          <div className="app-surface-dense rounded-[14px] p-4">
            <div className="flex items-center gap-2 text-xs text-[color:var(--theme-text-secondary)]">
              <Network className="h-4 w-4" />
              <span>{text.descendants}</span>
            </div>
            <div className="mt-2 text-2xl font-semibold text-[color:var(--theme-text-primary)]">
              {folder ? selectedDescendantsCount : 0}
            </div>
          </div>
          <div className="app-surface-dense rounded-[14px] p-4">
            <div className="flex items-center gap-2 text-xs text-[color:var(--theme-text-secondary)]">
              <Clock3 className="h-4 w-4" />
              <span>{text.updatedAt}</span>
            </div>
            <div className="mt-2 text-sm font-medium text-[color:var(--theme-text-primary)]">
              {dateFormatter.format(new Date(selectedNode.updatedAt))}
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
