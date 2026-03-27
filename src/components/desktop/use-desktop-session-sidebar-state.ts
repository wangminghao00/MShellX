"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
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
  legacyFileTransfer: boolean;
  pushEventLog: (message: string | null | undefined) => void;
  setStatusMessage: (message: string) => void;
};

export function useDesktopSessionSidebarState({
  protocol,
  sessionId,
  legacyFileTransfer,
  pushEventLog,
  setStatusMessage,
}: UseDesktopSessionSidebarStateArgs) {
  const [chatDraft, setChatDraft] = useState("");
  const [chatMessages, setChatMessages] = useState<SessionChatMessage[]>([]);
  const [sharedFiles, setSharedFiles] = useState<SessionSharedFile[]>([]);
  const [trustedFingerprints, setTrustedFingerprints] = useState<VncTrustedFingerprint[]>([]);
  const [customCaCertificates, setCustomCaCertificates] = useState<VncCustomCaCertificate[]>([]);
  const [trustBusy, setTrustBusy] = useState(false);

  const reportTrustError = useCallback((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    setStatusMessage(message);
    pushEventLog(message);
    toast.error(message);
  }, [pushEventLog, setStatusMessage]);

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
        setStatusMessage("VNC fingerprint approved; reconnect requested.");
        pushEventLog("VNC fingerprint approved; reconnect requested.");
        await refreshTrustState();
      })
      .catch(reportTrustError)
      .finally(() => {
        setTrustBusy(false);
      });
  }, [protocol, pushEventLog, refreshTrustState, reportTrustError, sessionId, setStatusMessage]);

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
        setStatusMessage("VNC custom CA imported; reconnect to retry.");
        pushEventLog("VNC custom CA imported; reconnect to retry.");
        await refreshTrustState();
      })
      .catch(reportTrustError)
      .finally(() => {
        setTrustBusy(false);
      });
  }, [protocol, pushEventLog, refreshTrustState, reportTrustError, sessionId, setStatusMessage]);

  const onRevokeFingerprint = useCallback((fingerprintSha256: string) => {
    if (protocol !== "vnc") {
      return;
    }
    setTrustBusy(true);
    void revokeVncFingerprint({ sessionId, fingerprintSha256 })
      .then(ensureApiSuccess)
      .then(async () => {
        pushEventLog(`Revoked VNC fingerprint ${fingerprintSha256}.`);
        await refreshTrustState();
      })
      .catch(reportTrustError)
      .finally(() => {
        setTrustBusy(false);
      });
  }, [protocol, pushEventLog, refreshTrustState, reportTrustError, sessionId]);

  const onRevokeCustomCa = useCallback((fingerprintSha256: string) => {
    if (protocol !== "vnc") {
      return;
    }
    setTrustBusy(true);
    void revokeVncCustomCa({ sessionId, fingerprintSha256 })
      .then(ensureApiSuccess)
      .then(async () => {
        pushEventLog(`Removed imported VNC custom CA ${fingerprintSha256}.`);
        await refreshTrustState();
      })
      .catch(reportTrustError)
      .finally(() => {
        setTrustBusy(false);
      });
  }, [protocol, pushEventLog, refreshTrustState, reportTrustError, sessionId]);

  const onSendChatMessage = useCallback(() => {
    const textValue = chatDraft.trim();
    if (!textValue) {
      return;
    }
    setChatMessages((current) => [
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        text: textValue,
        createdAt: Date.now(),
      },
      ...current,
    ]);
    setChatDraft("");
  }, [chatDraft]);

  const onStageFiles = useCallback((files: FileList | null) => {
    if (!files || files.length === 0) {
      return;
    }
    const nextFiles = Array.from(files).map((file) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: file.name,
      size: file.size,
      type: file.type,
    }));
    setSharedFiles((current) =>
      legacyFileTransfer ? [...nextFiles.slice(0, 1), ...current] : [...nextFiles, ...current],
    );
  }, [legacyFileTransfer]);

  const onRemoveSharedFile = useCallback((id: string) => {
    setSharedFiles((current) => current.filter((file) => file.id !== id));
  }, []);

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
