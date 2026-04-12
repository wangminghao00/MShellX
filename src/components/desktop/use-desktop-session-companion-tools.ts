"use client";

import { useCallback } from "react";
import { useI18n } from "@hooks/app/use-i18n";
import type { DesktopSocketClientMessage } from "@services/api/desktop-realtime";

type UseDesktopSessionCompanionToolsArgs = {
  protocol: "vnc" | "rdp";
  sessionId: string;
  isRecording: boolean;
  recordingFrameRate: number;
  scalePrintOutput: boolean;
  defaultPrinterPreferred: boolean;
  canvasRef: React.MutableRefObject<HTMLCanvasElement | null>;
  mediaRecorderRef: React.MutableRefObject<MediaRecorder | null>;
  recordingChunksRef: React.MutableRefObject<Blob[]>;
  setStatusMessage: (value: string) => void;
  setIsRecording: (value: boolean) => void;
  sendCommand: (frame: DesktopSocketClientMessage) => Promise<void>;
};

export function useDesktopSessionCompanionTools({
  protocol,
  sessionId,
  isRecording,
  recordingFrameRate,
  scalePrintOutput,
  defaultPrinterPreferred,
  canvasRef,
  mediaRecorderRef,
  recordingChunksRef,
  setStatusMessage,
  setIsRecording,
  sendCommand,
}: UseDesktopSessionCompanionToolsArgs) {
  const { t } = useI18n();

  const onScreenshot = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${protocol}-${Date.now()}.png`;
      anchor.click();
      URL.revokeObjectURL(url);
      void sendCommand({ type: "companion.screenshot" }).catch(() => undefined);
    }, "image/png");
  }, [canvasRef, protocol, sendCommand]);

  const onPrint = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL("image/png");
    const printWindow = window.open("", "_blank", "noopener,noreferrer,width=1080,height=860");
    if (!printWindow) {
      setStatusMessage(t("desktopSessionView.printPreviewOpenFailed"));
      return;
    }
    const protocolLabel = protocol.toUpperCase();
    const printTitle = t("desktopSessionView.printWindowTitle", { protocol: protocolLabel });
    const printImageAlt = t("desktopSessionView.printImageAlt", { protocol: protocolLabel });
    const imageStyle = scalePrintOutput
      ? "width:100%;height:auto;display:block;"
      : "width:auto;height:auto;max-width:none;display:block;";
    printWindow.document.write(`<!doctype html>
<html>
  <head>
    <title>${printTitle}</title>
    <style>
      :root { color-scheme: light; }
      body { margin: 0; padding: 24px; background: #fff; }
      .frame { display: flex; justify-content: center; align-items: flex-start; }
      img { ${imageStyle} }
      @media print {
        body { padding: 0; }
        .frame { display: block; }
        img { ${scalePrintOutput ? "width:100%;height:auto;" : "width:auto;height:auto;"} }
      }
    </style>
  </head>
  <body>
    <div class="frame">
      <img src="${dataUrl}" alt="${printImageAlt}" />
    </div>
    <script>
      window.addEventListener("load", () => {
        window.focus();
        window.print();
      });
      window.addEventListener("afterprint", () => window.close());
    </script>
  </body>
</html>`);
    printWindow.document.close();
    setStatusMessage(
      defaultPrinterPreferred
        ? t("desktopSessionView.printPreviewOpenedDefaultPrinter")
        : t("desktopSessionView.printPreviewOpenedSelectPrinter"),
    );
    void sendCommand({ type: "companion.print.preview" }).catch(() => undefined);
  }, [
    canvasRef,
    defaultPrinterPreferred,
    protocol,
    scalePrintOutput,
    sendCommand,
    setStatusMessage,
    t,
  ]);

  const onToggleRecording = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof canvas.captureStream !== "function") return;
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      void sendCommand({ type: "companion.recording", recording: false }).catch(() => undefined);
      return;
    }
    const recorder = new MediaRecorder(
      canvas.captureStream(Math.min(60, Math.max(1, recordingFrameRate))),
      {
        mimeType: "video/webm;codecs=vp9,opus",
      },
    );
    recordingChunksRef.current = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        recordingChunksRef.current.push(event.data);
      }
    };
    recorder.onstop = () => {
      const blob = new Blob(recordingChunksRef.current, { type: "video/webm" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${protocol}-${Date.now()}.webm`;
      anchor.click();
      URL.revokeObjectURL(url);
      mediaRecorderRef.current = null;
      recordingChunksRef.current = [];
    };
    mediaRecorderRef.current = recorder;
    recorder.start();
    setIsRecording(true);
    void sendCommand({ type: "companion.recording", recording: true }).catch(() => undefined);
  }, [
    canvasRef,
    isRecording,
    mediaRecorderRef,
    protocol,
    recordingChunksRef,
    recordingFrameRate,
    sendCommand,
    sessionId,
    setIsRecording,
  ]);

  return {
    onScreenshot,
    onPrint,
    onToggleRecording,
  };
}
