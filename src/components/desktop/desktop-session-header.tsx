"use client";

import { useMemo } from "react";
import { useI18n } from "@hooks/app/use-i18n";
import type {
  DesktopProtocol,
  DesktopSessionDescriptor,
  DesktopSessionSnapshot,
} from "@services/api/desktop-sessions";
import { WindowSessionHeaderShell } from "@components/window/window-session-header-shell";
import { useRollingFrameRate } from "./use-rolling-frame-rate";

type DesktopSessionHeaderProps = {
  protocol: DesktopProtocol | null;
  descriptor: DesktopSessionDescriptor | null;
  snapshot: DesktopSessionSnapshot | null;
  title: string;
  errorMessage?: string | null;
};

export function DesktopSessionHeader({
  protocol,
  descriptor,
  snapshot,
  title,
  errorMessage,
}: DesktopSessionHeaderProps) {
  const { t } = useI18n();
  const { rollingFps, idle } = useRollingFrameRate(snapshot);

  const stateLabel = useMemo(() => {
    if (snapshot?.state) {
      return snapshot.state;
    }
    if (errorMessage) {
      return "error";
    }
    if (descriptor) {
      return "connecting";
    }
    return "idle";
  }, [descriptor, errorMessage, snapshot?.state]);

  const endpoint = useMemo(() => {
    const host = snapshot?.metadata.host ?? descriptor?.host ?? "";
    const port = snapshot?.metadata.port ?? descriptor?.port ?? null;
    if (host && typeof port === "number") {
      return `${host}:${port}`;
    }
    return title;
  }, [descriptor?.host, descriptor?.port, snapshot?.metadata.host, snapshot?.metadata.port, title]);

  const routeLabel = useMemo(() => {
    const nextLabel =
      snapshot?.metadata.routeLabel?.trim() ||
      descriptor?.displayName?.trim() ||
      title.trim();
    if (!nextLabel || nextLabel === endpoint) {
      return "";
    }
    return nextLabel;
  }, [descriptor?.displayName, endpoint, snapshot?.metadata.routeLabel, title]);

  const headline = routeLabel ? `${endpoint} (${routeLabel})` : endpoint;

  const statsItems = useMemo(() => {
    if (!snapshot) {
      return [];
    }
    const actualRendererBackend =
      snapshot.transport.viewerRendererBackend ??
      snapshot.renderer.renderer ??
      "--";
    return [
      snapshot.state,
      `${actualRendererBackend} / ${snapshot.renderer.transport ?? "--"}`,
      snapshot.transport.effectiveEncoding ?? "--",
      idle ? `${rollingFps.toFixed(1)} FPS (${t("desktopSessionSidebar.idle")})` : `${rollingFps.toFixed(1)} FPS`,
      `${(snapshot.transport.decodeMsAvg ?? 0).toFixed(1)} ms`,
      `${(snapshot.transport.uploadMsAvg ?? 0).toFixed(1)} ms`,
    ];
  }, [idle, rollingFps, snapshot, t]);

  return (
    <WindowSessionHeaderShell
      protocolLabel={protocol?.toUpperCase() ?? t("desktopSession.protocolDesktop")}
      stateLabel={stateLabel}
      headline={headline}
      statsItems={statsItems}
      singleLine={protocol === "vnc" || protocol === "rdp"}
    />
  );
}
