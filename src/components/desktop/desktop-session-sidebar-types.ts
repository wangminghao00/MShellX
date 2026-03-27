"use client";

import type { ReactNode } from "react";
import type {
  DesktopRecoveryAction,
  DesktopSessionSnapshot,
  VncCustomCaCertificate,
  VncTrustedFingerprint,
} from "@services/api/desktop-sessions";

export type ViewerStats = {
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

export type DesktopRuntimeEffective = {
  rendererBackend: string;
  effectiveEncoding: string;
  viewerPressureState: string;
};

export type StatusTone = "neutral" | "good" | "warn" | "danger";

export type SidebarInfoRow = {
  label: string;
  value: ReactNode;
  tone?: StatusTone;
  monospace?: boolean;
  breakAll?: boolean;
};

export type DesktopSessionSidebarProps = {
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
  showTrustTools?: boolean;
  trustActionRequired?: DesktopRecoveryAction | null;
  trustedFingerprints?: VncTrustedFingerprint[];
  customCaCertificates?: VncCustomCaCertificate[];
  trustBusy?: boolean;
  onTrustFingerprint?: () => void;
  onImportCustomCa?: (files: FileList | null) => void;
  onRevokeFingerprint?: (fingerprintSha256: string) => void;
  onRevokeCustomCa?: (fingerprintSha256: string) => void;
  variant?: "stacked" | "singleCard";
  className?: string;
};
