"use client";

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import dynamic from "next/dynamic";
import { ChevronLeft, LayoutPanelLeft } from "lucide-react";
import { useI18n } from "@hooks/app/use-i18n";
import type {
  DesktopRecoveryAction,
  DesktopPerformanceProfile,
  DesktopSessionDescriptor,
} from "@services/api/desktop-sessions";
import { cn } from "@utils/cn";
import { registerDesktopActionDispatcher } from "@hooks/ai/page-context-adapter";
import type { DesktopRuntimeEffective } from "./desktop-session-sidebar";
import {
  SPECIAL_KEYS,
  getDesktopSessionText,
  resolveDesktopCanvasStyle,
  type BandwidthMode,
  type ScaleMode,
} from "./desktop-session-helpers";
import { useDesktopSessionActions } from "./use-desktop-session-actions";
import { useDesktopSessionCompanionTools } from "./use-desktop-session-companion-tools";
import { sendDesktopKeyCombo } from "./desktop-session-pointer";
import { useDesktopSessionSidebarState } from "./use-desktop-session-sidebar-state";
import { useVncViewerRuntime } from "./use-vnc-viewer-runtime";

const DesktopSessionSidebar = dynamic(
  () => import("./desktop-session-sidebar").then((mod) => mod.DesktopSessionSidebar),
  { ssr: false, loading: () => null },
);

const DesktopSessionSurface = dynamic(
  () => import("./desktop-session-surface").then((mod) => mod.DesktopSessionSurface),
  { ssr: false, loading: () => null },
);

const DesktopSessionToolbar = dynamic(
  () => import("./desktop-session-toolbar").then((mod) => mod.DesktopSessionToolbar),
  { ssr: false, loading: () => null },
);

type DesktopSessionViewProps = {
  sessionId: string;
  protocol: "vnc" | "rdp";
  viewerConfig?: DesktopSessionDescriptor["viewer"] | null;
  vncParams?: DesktopSessionDescriptor["vncParams"] | null;
  onReconnect?: () => void | Promise<void>;
  onDisconnect?: () => void | Promise<void>;
  onSnapshotChange?: (snapshot: import("@services/api/desktop-sessions").DesktopSessionSnapshot | null) => void;
};

function readVncBoolean(value: unknown, fallback = false) {
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "number") {
    return value !== 0;
  }
  if (typeof value === "string") {
    return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
  }
  return fallback;
}

function readVncInteger(value: unknown, fallback = 0) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.trunc(value);
  }
  if (typeof value === "string") {
    const parsed = Number.parseInt(value.trim(), 10);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

function readVncString(value: unknown, fallback = "") {
  if (typeof value !== "string") {
    return fallback;
  }
  const trimmed = value.trim();
  return trimmed || fallback;
}

function formatRollingFpsLabel(
  value: number,
  idle: boolean,
  t: (key: string, params?: Record<string, string | number>) => string,
) {
  return idle ? `${value.toFixed(1)} FPS (${t("desktopSessionSidebar.idle")})` : `${value.toFixed(1)} FPS`;
}

export function DesktopSessionView({
  sessionId,
  protocol,
  viewerConfig,
  vncParams,
  onReconnect,
  onDisconnect,
  onSnapshotChange,
}: DesktopSessionViewProps) {
  const { t } = useI18n();
  const text = useMemo(() => getDesktopSessionText(t), [t]);
  const scaleMode: ScaleMode = viewerConfig?.scalingMode ?? "fit";
  const zoomInput = String(viewerConfig?.scalePercent ?? 125);
  const [, setProfileState] = useState<DesktopPerformanceProfile>("wanBalanced");
  const [targetFpsInput, setTargetFpsInput] = useState("30");
  const [bandwidthMode, setBandwidthMode] = useState<BandwidthMode>("auto");
  const [bandwidthLimitInput, setBandwidthLimitInput] = useState("0");
  const [clipboardText, setClipboardText] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [rendererBackendPreference, setRendererBackendPreference] =
    useState<"auto" | "webgl1" | "canvas2d">("auto");
  const [immersiveSidebarPreviewOpen, setImmersiveSidebarPreviewOpen] = useState(false);

  const preserveAspectRatio = viewerConfig?.preserveAspectRatio ?? true;
  const keyPassthrough = viewerConfig?.keyPassthrough ?? true;
  const showToolbar = viewerConfig?.showToolbar ?? true;
  const recordingControlEnabled = viewerConfig?.allowRecordingControl ?? true;
  const recordAllSessions = viewerConfig?.recordAllSessions ?? false;
  const recordingFrameRate = viewerConfig?.recordingFrameRate ?? 20;
  const printingEnabled = viewerConfig?.enableRemotePrinting ?? false;
  const scalePrintOutput = viewerConfig?.scalePrintOutput ?? true;
  const defaultPrinterPreferred = viewerConfig?.defaultPrinterPreferred ?? true;
  const chatEnabled = viewerConfig?.enableChat ?? false;
  const shareFilesEnabled = viewerConfig?.shareFiles ?? false;
  const legacyFileTransfer = viewerConfig?.useLegacyFileTransfer ?? false;
  const fetchDirHint = viewerConfig?.fetchDir ?? null;
  const clientClipboardEnabled =
    viewerConfig?.clientClipboard ?? (viewerConfig?.mapClipboard ?? false);
  const serverClipboardEnabled =
    viewerConfig?.serverClipboard ?? (viewerConfig?.mapClipboard ?? false);
  const clipboardAvailable = clientClipboardEnabled || serverClipboardEnabled;
  const managedPerformance = protocol === "rdp";
  const launchVncParams = vncParams ?? null;
  const audioVolume = Math.min(100, Math.max(0, readVncInteger(launchVncParams?.["AudioVolume"], 0)));
  const bumpScrollSpeed = Math.max(1, readVncInteger(launchVncParams?.["BumpScrollSpeed"], 10));
  const emulateMiddleButton = readVncBoolean(launchVncParams?.["Emulate3"], false);
  const fullScreenChangeResolution = readVncBoolean(
    launchVncParams?.["FullScreenChangeResolution"],
    false,
  );
  const menuKey = readVncString(launchVncParams?.["MenuKey"], "F8");
  const pointerCornerSnapThreshold = Math.max(
    0,
    readVncInteger(launchVncParams?.["PointerCornerSnapThreshold"], 30),
  );
  const pointerEventIntervalMs = Math.max(
    0,
    readVncInteger(launchVncParams?.["PointerEventInterval"], 0),
  );
  const scrollWheelThreshold = Math.max(
    1,
    readVncInteger(launchVncParams?.["ScrollWheelThreshold"], 120),
  );
  const sendMediaKeys = readVncBoolean(launchVncParams?.["SendMediaKeys"], true);
  const sendVolumeKeys = readVncBoolean(launchVncParams?.["SendVolumeKeys"], false);
  const specialKeys = useMemo(
    () =>
      menuKey && !SPECIAL_KEYS.some(([, keys]) => keys.length === 1 && keys[0] === menuKey)
        ? [[menuKey, [menuKey]] as [string, string[]], ...SPECIAL_KEYS]
        : SPECIAL_KEYS,
    [menuKey],
  );

  const runtime = useVncViewerRuntime({
    sessionId,
    protocol,
    viewerConfig,
    launchVncParams,
    fullScreenChangeResolution,
    audioVolume,
    scaleMode,
    managedPerformance,
    rendererBackendPreference,
    setRendererBackendPreference,
    setClipboardText,
    setProfileState,
    setTargetFpsInput,
    setBandwidthMode,
    setBandwidthLimitInput,
  });
  const {
    snapshot,
    eventLog,
    clearEventLog,
    pushEventLog,
    viewerStats,
    immersiveSidebarPinned,
    canvasMountKey,
    surfaceRef,
    canvasRef,
    cursorOverlayRef,
    cursorCanvasRef,
    pressedKeysRef,
    pendingPointerRef,
    pointerFlushFrameRef,
    pointerFlushTimeoutRef,
    lastPointerSentRef,
    mediaRecorderRef,
    recordingChunksRef,
    autoRecordingStartedRef,
    setImmersiveSidebarPinned,
    setStatusMessage,
    sendCommand,
    closeRealtimeSocket,
    markAutoRecordingStarted,
    sessionInteractive,
    displayPaused,
    effectiveRendererBackend,
    viewerPressureRecovering,
    rollingFps,
    rollingFpsIdle,
  } = runtime;
  const effectiveRecording = snapshot?.companion.tools.isRecording ?? isRecording;
  const trustActionRequired: DesktopRecoveryAction | null =
    protocol === "vnc" ? snapshot?.actionRequired ?? null : null;

  useEffect(() => {
    onSnapshotChange?.(snapshot);
  }, [onSnapshotChange, snapshot]);

  const {
    chatDraft,
    setChatDraft,
    chatMessages,
    sharedFiles,
    trustedFingerprints,
    customCaCertificates,
    trustBusy,
    onTrustFingerprint,
    onImportCustomCa,
    onRevokeFingerprint,
    onRevokeCustomCa,
    onSendChatMessage,
    onStageFiles,
    onRemoveSharedFile,
  } = useDesktopSessionSidebarState({
    protocol,
    sessionId,
    snapshot,
    legacyFileTransfer,
    pushEventLog,
    setStatusMessage,
    sendCommand,
  });

  const rollingFpsLabel = useMemo(
    () => formatRollingFpsLabel(rollingFps, rollingFpsIdle, t),
    [rollingFps, rollingFpsIdle, t],
  );

  const toggleViewerMenu = useCallback(() => {
    setImmersiveSidebarPinned((current) => {
      const next = !current;
      setStatusMessage(
        next
          ? t("desktopSessionView.menuOpenedWithKey", { key: menuKey })
          : t("desktopSessionView.menuHiddenWithKey", { key: menuKey }),
      );
      return next;
    });
  }, [menuKey, setImmersiveSidebarPinned, setStatusMessage, t]);

  const handleReconnectSession = useCallback(() => {
    closeRealtimeSocket();
    void onReconnect?.();
  }, [closeRealtimeSocket, onReconnect]);

  const handleDisconnectSession = useCallback(() => {
    void onDisconnect?.();
  }, [onDisconnect]);

  const remoteWidth = snapshot?.metadata.width ?? viewerStats.surface.width;
  const remoteHeight = snapshot?.metadata.height ?? viewerStats.surface.height;
  const baseCanvasStyle = resolveDesktopCanvasStyle(
    scaleMode,
    remoteWidth,
    remoteHeight,
    zoomInput,
    preserveAspectRatio,
  );
  const immersiveCanvasStyle: CSSProperties =
    scaleMode === "fill"
      ? {
          width: "100%",
          height: "100%",
          objectFit: preserveAspectRatio ? "cover" : "fill",
        }
      : baseCanvasStyle;

  const {
    onRefresh,
    onFullRefresh,
    onTogglePause,
    onReconnectAction,
    onDisconnectAction,
    handlePointerSend,
    handleWheelSend,
    handleKeyDownSend,
    handleKeyUpSend,
    onPushClipboard,
    releasePressedKeys,
  } = useDesktopSessionActions({
    snapshot,
    sessionInteractive,
    displayPaused,
    targetFpsInput,
    bandwidthMode,
    bandwidthLimitInput,
    clipboardText,
    pointerEventIntervalMs,
    pointerCornerSnapThreshold,
    scrollWheelThreshold,
    bumpScrollSpeed,
    remoteWidth,
    remoteHeight,
    canvasRef,
    surfaceRef,
    pendingPointerRef,
    pointerFlushFrameRef,
    pointerFlushTimeoutRef,
    lastPointerSentRef,
    pressedKeysRef,
    sendCommand,
    onReconnect: handleReconnectSession,
    onDisconnect: handleDisconnectSession,
    setProfileState,
    setStatusMessage,
  });

  const { onScreenshot, onPrint, onToggleRecording } = useDesktopSessionCompanionTools({
    protocol,
    sessionId,
    isRecording: effectiveRecording,
    recordingFrameRate,
    scalePrintOutput,
    defaultPrinterPreferred,
    canvasRef,
    mediaRecorderRef,
    recordingChunksRef,
    setStatusMessage,
    setIsRecording,
    sendCommand,
  });

  useEffect(() => {
    return registerDesktopActionDispatcher(
      { sessionId, protocol },
      async (actionKey, payload) => {
        if (actionKey === "desktop.refresh") {
          onRefresh();
          return { ok: true };
        }
        if (actionKey === "desktop.togglePause") {
          onTogglePause();
          return { ok: true };
        }
        if (actionKey === "desktop.sendCommand") {
          const command =
            payload && typeof payload === "object" && "command" in (payload as Record<string, unknown>)
              ? (payload as Record<string, unknown>).command
              : payload;
          if (!command || typeof command !== "object") {
            throw new Error("desktop.sendCommand requires object payload.command");
          }
          await sendCommand(command as Parameters<typeof sendCommand>[0]);
          return { ok: true };
        }
        throw new Error(`Unsupported desktop action \`${actionKey}\``);
      },
    );
  }, [onRefresh, onTogglePause, protocol, sendCommand, sessionId]);

  useEffect(() => {
    if (!recordAllSessions || effectiveRecording || autoRecordingStartedRef.current) {
      return;
    }
    if (!sessionInteractive || !canvasRef.current) {
      return;
    }
    markAutoRecordingStarted();
    onToggleRecording();
  }, [autoRecordingStartedRef, canvasRef, effectiveRecording, markAutoRecordingStarted, onToggleRecording, recordAllSessions, sessionInteractive]);

  useEffect(() => {
    window.addEventListener("blur", releasePressedKeys);
    return () => {
      window.removeEventListener("blur", releasePressedKeys);
      releasePressedKeys();
    };
  }, [releasePressedKeys]);

  const onSendKeyCombo = useCallback(
    (keys: string[]) => {
      sendDesktopKeyCombo(keys, ({ key, down }) =>
        sendCommand({ type: "key", key, down }),
      );
    },
    [sendCommand],
  );

  const runtimeEffective = useMemo<DesktopRuntimeEffective>(
    () => ({
      rendererBackend: effectiveRendererBackend ?? "--",
      effectiveEncoding: snapshot?.transport.effectiveEncoding ?? "--",
      viewerPressureState: snapshot?.transport.viewerPressureState ?? "healthy",
    }),
    [
      effectiveRendererBackend,
      snapshot?.transport.effectiveEncoding,
      snapshot?.transport.viewerPressureState,
    ],
  );

  const floatingToolbar = protocol === "vnc" && showToolbar;
  const immersiveLayout = protocol === "vnc";
  const immersiveBackdropEnabled =
    effectiveRendererBackend === "webgl2" && !viewerPressureRecovering;
  const immersiveSidebarOpen = immersiveSidebarPinned || immersiveSidebarPreviewOpen;

  return (
    <div
      className={`relative flex h-full min-h-0 flex-col ${
        floatingToolbar ? "" : "gap-4"
      } ${immersiveLayout ? "overflow-hidden bg-black" : ""}`}
    >
      {floatingToolbar ? (
        <DesktopSessionToolbar
          text={text}
          displayPaused={displayPaused}
          isRecording={effectiveRecording}
          recordingControlEnabled={recordingControlEnabled}
          eventLog={eventLog}
          onRefresh={onRefresh}
          onFullRefresh={onFullRefresh}
          onTogglePause={onTogglePause}
          onReconnect={onReconnectAction}
          onDisconnect={onDisconnectAction}
          onScreenshot={onScreenshot}
          onPrint={onPrint}
          printingEnabled={printingEnabled}
          onToggleRecording={onToggleRecording}
          onClearEventLog={clearEventLog}
          floating
          className="absolute inset-x-0 top-1 z-30 flex justify-center pt-1"
        />
      ) : (
        <DesktopSessionToolbar
          text={text}
          displayPaused={displayPaused}
          isRecording={effectiveRecording}
          recordingControlEnabled={recordingControlEnabled}
          eventLog={eventLog}
          onRefresh={onRefresh}
          onFullRefresh={onFullRefresh}
          onTogglePause={onTogglePause}
          onReconnect={onReconnectAction}
          onDisconnect={onDisconnectAction}
          onScreenshot={onScreenshot}
          onPrint={onPrint}
          printingEnabled={printingEnabled}
          onToggleRecording={onToggleRecording}
          onClearEventLog={clearEventLog}
        />
      )}

      {immersiveLayout ? (
        <div className="relative min-h-0 flex-1 overflow-hidden">
          <DesktopSessionSurface
            protocol={protocol}
            sessionInteractive={sessionInteractive}
            sessionId={sessionId}
            snapshot={snapshot}
            remoteWidth={remoteWidth}
            remoteHeight={remoteHeight}
            canvasStyle={immersiveCanvasStyle}
            canvasKey={canvasMountKey}
            keyPassthrough={keyPassthrough}
            emulateMiddleButton={emulateMiddleButton}
            sendMediaKeys={sendMediaKeys}
            sendVolumeKeys={sendVolumeKeys}
            menuKey={menuKey}
            surfaceRef={surfaceRef}
            canvasRef={canvasRef}
            cursorOverlayRef={cursorOverlayRef}
            cursorCanvasRef={cursorCanvasRef}
            pressedKeysRef={pressedKeysRef}
            onPointerSend={handlePointerSend}
            onWheelSend={handleWheelSend}
            onKeyDownSend={handleKeyDownSend}
            onKeyUpSend={handleKeyUpSend}
            onMenuKey={toggleViewerMenu}
            immersive
            backdropEnabled={immersiveBackdropEnabled}
          />

          <div
            className={cn(
              "absolute right-3 top-3 bottom-3 z-20 flex items-stretch justify-end transition-[width] duration-200 ease-out",
              immersiveSidebarOpen
                ? "w-[min(26rem,38vw)]"
                : "w-12",
            )}
            onMouseLeave={() => {
              if (!immersiveSidebarPinned) {
                setImmersiveSidebarPreviewOpen(false);
              }
            }}
          >
            <div
              className={cn(
                "min-w-0 flex-1 transition-all duration-200 ease-out",
                immersiveSidebarOpen
                  ? "pointer-events-auto translate-x-0 opacity-100"
                  : "pointer-events-none translate-x-4 opacity-0",
              )}
            >
              <DesktopSessionSidebar
                snapshot={snapshot}
                clipboardText={clipboardText}
                clipboardEditable={clientClipboardEnabled}
                clipboardPushEnabled={clientClipboardEnabled && clipboardAvailable}
                keyboardEnabled={snapshot?.capabilities.keyboardInput ?? false}
                chatEnabled={chatEnabled}
                chatDraft={chatDraft}
                chatMessages={chatMessages}
                shareFilesEnabled={shareFilesEnabled}
                legacyFileTransfer={legacyFileTransfer}
                fetchDirHint={fetchDirHint}
                sharedFiles={sharedFiles}
                viewerStats={viewerStats}
                runtimeEffective={runtimeEffective}
                remoteWidth={remoteWidth}
                remoteHeight={remoteHeight}
                rollingFpsLabel={rollingFpsLabel}
                specialKeys={specialKeys}
                onClipboardTextChange={setClipboardText}
                onPushClipboard={onPushClipboard}
                onChatDraftChange={setChatDraft}
                onSendChatMessage={onSendChatMessage}
                onStageFiles={onStageFiles}
                onRemoveSharedFile={onRemoveSharedFile}
                onSendKeyCombo={onSendKeyCombo}
                showTrustTools={true}
                trustActionRequired={trustActionRequired}
                trustedFingerprints={trustedFingerprints}
                customCaCertificates={customCaCertificates}
                trustBusy={trustBusy}
                onTrustFingerprint={onTrustFingerprint}
                onImportCustomCa={onImportCustomCa}
                onRevokeFingerprint={onRevokeFingerprint}
                onRevokeCustomCa={onRevokeCustomCa}
                variant="singleCard"
                className="h-full"
              />
            </div>
            <div className="ml-2 flex w-12 shrink-0 items-center justify-center">
              <button
                type="button"
                onClick={toggleViewerMenu}
                onMouseEnter={() => setImmersiveSidebarPreviewOpen(true)}
                onFocus={() => setImmersiveSidebarPreviewOpen(true)}
                title={t("desktopSessionView.viewerMenuTitle", { key: menuKey })}
                className="group flex h-28 w-12 items-center justify-center rounded-full border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_84%,transparent)] text-[color:var(--theme-text-secondary)] shadow-[0_14px_32px_color-mix(in_srgb,black_18%,transparent)] backdrop-blur-md transition-colors duration-200 hover:bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_92%,transparent)] focus:bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_92%,transparent)]"
              >
                <div className="flex flex-col items-center gap-2">
                  <LayoutPanelLeft className="h-4 w-4" />
                  <ChevronLeft
                    className={cn(
                      "h-4 w-4 transition-transform duration-200 group-hover:-translate-x-0.5 group-focus:-translate-x-0.5",
                      immersiveSidebarPinned ? "rotate-180" : "",
                    )}
                  />
                </div>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
          <DesktopSessionSurface
            protocol={protocol}
            sessionInteractive={sessionInteractive}
            sessionId={sessionId}
            snapshot={snapshot}
            remoteWidth={remoteWidth}
            remoteHeight={remoteHeight}
            canvasStyle={baseCanvasStyle}
            canvasKey={canvasMountKey}
            keyPassthrough={keyPassthrough}
            emulateMiddleButton={emulateMiddleButton}
            sendMediaKeys={sendMediaKeys}
            sendVolumeKeys={sendVolumeKeys}
            menuKey={menuKey}
            surfaceRef={surfaceRef}
            canvasRef={canvasRef}
            cursorOverlayRef={cursorOverlayRef}
            cursorCanvasRef={cursorCanvasRef}
            pressedKeysRef={pressedKeysRef}
            onPointerSend={handlePointerSend}
            onWheelSend={handleWheelSend}
            onKeyDownSend={handleKeyDownSend}
            onKeyUpSend={handleKeyUpSend}
            onMenuKey={toggleViewerMenu}
          />

          <DesktopSessionSidebar
            snapshot={snapshot}
            clipboardText={clipboardText}
            clipboardEditable={clientClipboardEnabled}
            clipboardPushEnabled={clientClipboardEnabled && clipboardAvailable}
            keyboardEnabled={snapshot?.capabilities.keyboardInput ?? false}
            chatEnabled={chatEnabled}
            chatDraft={chatDraft}
            chatMessages={chatMessages}
            shareFilesEnabled={shareFilesEnabled}
            legacyFileTransfer={legacyFileTransfer}
            fetchDirHint={fetchDirHint}
            sharedFiles={sharedFiles}
            viewerStats={viewerStats}
            runtimeEffective={runtimeEffective}
            remoteWidth={remoteWidth}
            remoteHeight={remoteHeight}
            rollingFpsLabel={rollingFpsLabel}
            specialKeys={specialKeys}
            onClipboardTextChange={setClipboardText}
            onPushClipboard={onPushClipboard}
            onChatDraftChange={setChatDraft}
            onSendChatMessage={onSendChatMessage}
            onStageFiles={onStageFiles}
            onRemoveSharedFile={onRemoveSharedFile}
            onSendKeyCombo={onSendKeyCombo}
            showTrustTools={false}
            trustActionRequired={trustActionRequired}
            trustedFingerprints={trustedFingerprints}
            customCaCertificates={customCaCertificates}
            trustBusy={trustBusy}
            onTrustFingerprint={onTrustFingerprint}
            onImportCustomCa={onImportCustomCa}
            onRevokeFingerprint={onRevokeFingerprint}
            onRevokeCustomCa={onRevokeCustomCa}
          />
        </div>
      )}
    </div>
  );
}
