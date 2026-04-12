import type { TranslateFn } from "@i18n/messages";
import {
  isCapabilityAvailable,
  type ProtocolCapabilityRegistry,
} from "@models/connections/connection-capabilities";
import type {
  ConnectionConfigDraft,
  ConnectionConfigNode,
  ConnectionProtocol,
  SshAuthMode,
} from "@models/connections/connection-types";
import { getProtocolMeta, isSshLikeProtocol } from "@models/connections/connection-protocols";

export function getSupportedAuthModes(protocol: ConnectionProtocol): SshAuthMode[] {
  if (!isSshLikeProtocol(protocol)) {
    return ["password"];
  }
  if (protocol === "mosh") {
    return ["password", "privateKey"];
  }
  return ["password", "privateKey", "keyboardInteractive"];
}

export function normalizeAuthMode(protocol: ConnectionProtocol, mode: SshAuthMode): SshAuthMode {
  const supportedModes = getSupportedAuthModes(protocol);
  return supportedModes.includes(mode) ? mode : supportedModes[0];
}

export function getProtocolCapabilityTags(
  capabilityRegistry: ProtocolCapabilityRegistry,
  protocol: ConnectionProtocol,
  t: TranslateFn,
): string[] {
  const tags: string[] = [];
  const meta = getProtocolMeta(protocol);
  const supports = (capability: Parameters<typeof isCapabilityAvailable>[2]) =>
    isCapabilityAvailable(capabilityRegistry, protocol, capability);

  if (supports("terminal")) {
    tags.push(t("connectionEditor.protocolTagTerminal"));
  }
  if (supports("desktop")) {
    tags.push(t("connectionEditor.protocolTagDesktop"));
  }
  if (meta.family === "rdp" && supports("desktop")) {
    tags.push(t("connectionEditor.protocolTagDisplay"));
  }
  if (meta.family === "serial" && supports("terminal")) {
    tags.push(t("connectionEditor.protocolTagSerial"));
    tags.push(t("connectionEditor.protocolTagConsole"));
  }
  if (supports("portForward")) {
    tags.push(t("connectionEditor.protocolTagTunnel"));
  }

  if (supports("proxy")) {
    tags.push(t("connectionEditor.protocolTagProxy"));
  }
  return tags;
}

export function getAuthModeLabel(
  protocol: ConnectionProtocol,
  authMode: SshAuthMode,
  t: TranslateFn,
): string {
  if (protocol === "serial") {
    return t("connectionEditor.authModeLabelDirectSession");
  }
  if (!isSshLikeProtocol(protocol)) {
    if (protocol === "vnc") {
      return t("connectionEditor.authModeLabelPassword");
    }
    if (protocol === "telnet" || protocol === "rlogin") {
      return t("connectionEditor.authModeLabelUsernamePassword");
    }
    return t("connectionEditor.authModeLabelUsernamePassword");
  }
  if (authMode === "privateKey") {
    return t("connectionEditor.authModeLabelPrivateKey");
  }
  if (authMode === "keyboardInteractive") {
    return t("connectionEditor.authModeLabelKeyboardInteractive");
  }
  return t("connectionEditor.authModeLabelPassword");
}

export function resolveDraftAuthMode(draft: Pick<ConnectionConfigDraft, "protocol" | "sshAuthMode">): SshAuthMode {
  return normalizeAuthMode(draft.protocol, draft.sshAuthMode);
}

export function resolveNodeAuthMode(node: ConnectionConfigNode): SshAuthMode {
  if (!isSshLikeProtocol(node.protocol)) {
    return "password";
  }
  return normalizeAuthMode(node.protocol, node.sshAuthMode);
}

export function isRuntimeConnectableProtocol(protocol: ConnectionProtocol): boolean {
  return (
    protocol === "ssh" ||
    protocol === "mosh" ||
    protocol === "telnet" ||
    protocol === "rlogin" ||
    protocol === "serial" ||
    protocol === "rdp" ||
    protocol === "vnc"
  );
}

export function getProtocolEndpointSummary(
  node: ConnectionConfigNode,
  t: TranslateFn,
): string {
  if (node.protocol === "rdp") {
    return `${node.host}:${node.port} ? ${node.rdpResolution || "1920x1080"}`;
  }
  if (node.protocol === "vnc") {
    return `${node.host}:${node.port} ? ${t("connectionEditor.endpointSummaryViewer")}`;
  }
  if (node.protocol === "mosh") {
    return `${node.host}:${node.port} · ${t("connectionEditor.endpointSummaryRoamingShell")}`;
  }
  if (node.protocol === "telnet") {
    return `${node.host}:${node.port} · ${t("connectionEditor.endpointSummaryPlainTerminal")}`;
  }
  if (node.protocol === "rlogin") {
    return `${node.host}:${node.port} · ${t("connectionEditor.endpointSummaryLegacyLogin")}`;
  }
  if (node.protocol === "serial") {
    return `${node.host}${node.port ? ` · ${node.port} ${t("connectionEditor.endpointSummaryBaudSuffix")}` : ""}`;
  }
  return `${node.host}:${node.port}`;
}
