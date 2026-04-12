"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "@components/ui/notify";
import { useI18n } from "@hooks/app/use-i18n";
import type { DesktopSocketClientMessage } from "@services/api/desktop-realtime";
import {
  type DesktopSessionSnapshot,
  importVncCustomCa,
  listVncCustomCas,
  listVncFingerprints,
  revokeVncCustomCa,
  revokeVncFingerprint,
  trustVncFingerprint,
  type VncCustomCaCertificate,
  type VncTrustedFingerprint,
} from "@services/api/desktop-sessions";
import { ensureApiArray, ensureApiSuccess } from "@services/client/tauri-client";
import { ignoreDesktopSessionGone } from "./desktop-session-errors";
import { resolveDesktopMessage } from "./desktop-session-helpers";
import type { SessionChatMessage, SessionSharedFile } from "./desktop-session-sidebar-types";

function encodeArrayBufferToBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return btoa(binary);
}

type UseDesktopSessionSidebarStateArgs = {
  protocol: "vnc" | "rdp";
  sessionId: string;
  snapshot: DesktopSessionSnapshot | null;
  legacyFileTransfer: boolean;
  pushEventLog: (message: string | null | undefined) => void;
  setStatusMessage: (message: string) => void;
  sendCommand: (frame: DesktopSocketClientMessage) => Promise<void>;
};

export function useDesktopSessionSidebarState({
  protocol,
  sessionId,
  snapshot,
  legacyFileTransfer,
  pushEventLog,
  setStatusMessage,
  sendCommand,
}: UseDesktopSessionSidebarStateArgs) {
  const { t } = useI18n();
  const [chatDraft, setChatDraft] = useState("");
  const [trustedFingerprints, setTrustedFingerprints] = useState<VncTrustedFingerprint[]>([]);
  const [customCaCertificates, setCustomCaCertificates] = useState<VncCustomCaCertificate[]>([]);
  const [trustBusy, setTrustBusy] = useState(false);
  const chatMessages: SessionChatMessage[] = snapshot?.companion?.chatMessages ?? [];
  const sharedFiles: SessionSharedFile[] = snapshot?.companion?.sharedFiles ?? [];
  const usesServerKeyTrust =
    snapshot?.metadata.security?.transport?.includes("rsa-aes") ?? false;

  const reportTrustError = useCallback((error: unknown) => {
    const rawMessage = error instanceof Error ? error.message : String(error);
    const message = resolveDesktopMessage(t, rawMessage);
    setStatusMessage(message);
    pushEventLog(message);
    toast.error(message);
  }, [pushEventLog, setStatusMessage, t]);

  const refreshTrustState = useCallback(async () => {
    if (protocol !== "vnc") {
      setTrustedFingerprints([]);
      setCustomCaCertificates([]);
      return;
    }
    try {
      const [fingerprints, customCas] = await Promise.all([
        listVncFingerprints(sessionId),
        listVncCustomCas(sessionId),
      ]);
      setTrustedFingerprints(ensureApiArray(fingerprints));
      setCustomCaCertificates(ensureApiArray(customCas));
    } catch (error) {
      ignoreDesktopSessionGone(error);
    }
  }, [protocol, sessionId]);

  useEffect(() => {
    let cancelled = false;

    const loadInitialTrustState = async () => {
      if (protocol !== "vnc") {
        await Promise.resolve();
        if (!cancelled) {
          setTrustedFingerprints([]);
          setCustomCaCertificates([]);
        }
        return;
      }
      try {
        const [fingerprints, customCas] = await Promise.all([
          listVncFingerprints(sessionId),
          listVncCustomCas(sessionId),
        ]);
        if (!cancelled) {
          setTrustedFingerprints(ensureApiArray(fingerprints));
          setCustomCaCertificates(ensureApiArray(customCas));
        }
      } catch (error) {
        if (!cancelled) {
          ignoreDesktopSessionGone(error);
        }
      }
    };

    void loadInitialTrustState();
    return () => {
      cancelled = true;
    };
  }, [protocol, sessionId]);

  const onTrustFingerprint = useCallback(() => {
    if (protocol !== "vnc") {
      return;
    }
    setTrustBusy(true);
    void trustVncFingerprint(sessionId)
      .then(ensureApiSuccess)
      .then(async () => {
        const message = t(
          usesServerKeyTrust
            ? "desktop.status.vncTrustApprovedServerKey"
            : "desktop.status.vncTrustApprovedCertificate",
        );
        setStatusMessage(message);
        pushEventLog(message);
        await refreshTrustState();
      })
      .catch(reportTrustError)
      .finally(() => {
        setTrustBusy(false);
      });
  }, [
    protocol,
    pushEventLog,
    refreshTrustState,
    reportTrustError,
    sessionId,
    setStatusMessage,
    t,
    usesServerKeyTrust,
  ]);

  const onImportCustomCa = useCallback((files: FileList | null) => {
    const file = files?.item(0);
    if (!file || protocol !== "vnc") {
      return;
    }
    setTrustBusy(true);
    void file.arrayBuffer()
      .then((buffer) =>
        importVncCustomCa({
          sessionId,
          displayName: file.name,
          certificateBase64: encodeArrayBufferToBase64(buffer),
        }),
      )
      .then(ensureApiArray)
      .then(async (records) => {
        setCustomCaCertificates(records);
        const message = t("desktop.status.vncCustomCaImported", {
          displayName: file.name.trim(),
        });
        setStatusMessage(message);
        pushEventLog(message);
        await refreshTrustState();
      })
      .catch(reportTrustError)
      .finally(() => {
        setTrustBusy(false);
      });
  }, [protocol, pushEventLog, refreshTrustState, reportTrustError, sessionId, setStatusMessage, t]);

  const onRevokeFingerprint = useCallback((fingerprintSha256: string) => {
    if (protocol !== "vnc") {
      return;
    }
    setTrustBusy(true);
    void revokeVncFingerprint({ sessionId, fingerprintSha256 })
      .then(ensureApiSuccess)
      .then(async () => {
        const message = t(
          usesServerKeyTrust
            ? "desktop.status.vncTrustRevokedServerKey"
            : "desktop.status.vncTrustRevokedCertificate",
        );
        setStatusMessage(message);
        pushEventLog(message);
        await refreshTrustState();
      })
      .catch(reportTrustError)
      .finally(() => {
        setTrustBusy(false);
      });
  }, [
    protocol,
    pushEventLog,
    refreshTrustState,
    reportTrustError,
    sessionId,
    setStatusMessage,
    t,
    usesServerKeyTrust,
  ]);

  const onRevokeCustomCa = useCallback((fingerprintSha256: string) => {
    if (protocol !== "vnc") {
      return;
    }
    setTrustBusy(true);
    void revokeVncCustomCa({ sessionId, fingerprintSha256 })
      .then(ensureApiSuccess)
      .then(async () => {
        const message = t("desktop.status.vncCustomCaRevoked");
        setStatusMessage(message);
        pushEventLog(message);
        await refreshTrustState();
      })
      .catch(reportTrustError)
      .finally(() => {
        setTrustBusy(false);
      });
  }, [protocol, pushEventLog, refreshTrustState, reportTrustError, sessionId, setStatusMessage, t]);

  const onSendChatMessage = useCallback(() => {
    const textValue = chatDraft.trim();
    if (!textValue) {
      return;
    }
    void sendCommand({
      type: "companion.chat.send",
      text: textValue,
    }).catch(reportTrustError);
    setChatDraft("");
  }, [chatDraft, reportTrustError, sendCommand]);

  const onStageFiles = useCallback((files: FileList | null) => {
    if (!files || files.length === 0) {
      return;
    }
    const nextFiles = Array.from(files).map((file) => ({
      name: file.name,
      size: file.size,
      mimeType: file.type || null,
    }));
    void sendCommand({
      type: "companion.files.stage",
      files: legacyFileTransfer ? nextFiles.slice(0, 1) : nextFiles,
      legacyMode: legacyFileTransfer,
    }).catch(reportTrustError);
  }, [legacyFileTransfer, reportTrustError, sendCommand]);

  const onRemoveSharedFile = useCallback((id: string) => {
    void sendCommand({
      type: "companion.files.remove",
      fileId: id,
    }).catch(reportTrustError);
  }, [reportTrustError, sendCommand]);

  return {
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
  };
}
