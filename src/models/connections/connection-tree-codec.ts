import type {
  ConnectionNode,
  ConnectionTreeExportPayload,
} from "@models/connections/connection-types";
import {
  isFolderNode,
  normalizeBoolean,
  normalizeHost,
  normalizeMoshSshPort,
  normalizePort,
  normalizeProxyPort,
  normalizeProxyType,
  normalizeRemark,
  normalizeText,
  normalizeTunnelPort,
  protocolFromUnknown,
} from "@models/connections/connection-tree-shared";

function parseVncLabels(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw
    .map((value) => (typeof value === "string" ? normalizeText(value) : ""))
    .filter((value) => value.length > 0);
}

function parseNode(raw: unknown): ConnectionNode | null {
  if (!raw || typeof raw !== "object") return null;
  const source = raw as Record<string, unknown>;
  if (typeof source.id !== "string") return null;
  if (source.kind !== "folder" && source.kind !== "config") return null;
  if (typeof source.name !== "string") return null;
  if (
    source.parentId !== null &&
    typeof source.parentId !== "string" &&
    source.parentId !== undefined
  ) {
    return null;
  }

  const createdAt = Number(source.createdAt);
  const updatedAt = Number(source.updatedAt);
  const base = {
    id: source.id,
    name: source.name.trim(),
    parentId: (source.parentId as string | null | undefined) ?? null,
    createdAt: Number.isFinite(createdAt) ? createdAt : Date.now(),
    updatedAt: Number.isFinite(updatedAt) ? updatedAt : Date.now(),
  };

  if (source.kind === "folder") {
    if (!base.name) return null;
    return { ...base, kind: "folder" };
  }

  const protocol = protocolFromUnknown(source.protocol);
  if (!protocol) return null;
  if (typeof source.host !== "string") return null;
  if (!base.name || !source.host.trim()) return null;

  return {
    ...base,
    kind: "config",
    protocol,
    host: source.host.trim(),
    port: normalizePort(source.port, protocol),
    remark: typeof source.remark === "string" ? normalizeRemark(source.remark) : "",
    sshAuthMode:
      source.sshAuthMode === "privateKey" ||
      source.sshAuthMode === "keyboardInteractive"
        ? source.sshAuthMode
        : "password",
    username: typeof source.username === "string" ? source.username.trim() : "",
    password: typeof source.password === "string" ? source.password : "",
    privateKey: typeof source.privateKey === "string" ? source.privateKey : "",
    privateKeyPassphrase: typeof source.privateKeyPassphrase === "string" ? source.privateKeyPassphrase : "",
    terminalEncoding:
      typeof source.terminalEncoding === "string"
        ? normalizeText(source.terminalEncoding) || "utf-8"
        : "utf-8",
    terminalType:
      typeof source.terminalType === "string"
        ? normalizeText(source.terminalType) || "xterm-256color"
        : "xterm-256color",
    startupCommand:
      typeof source.startupCommand === "string"
        ? source.startupCommand.trim()
        : "",
    proxyType: normalizeProxyType(source.proxyType),
    proxyHost: typeof source.proxyHost === "string" ? normalizeHost(source.proxyHost) : "",
    proxyPort: normalizeProxyPort(source.proxyPort),
    proxyUsername:
      typeof source.proxyUsername === "string" ? source.proxyUsername.trim() : "",
    proxyPassword: typeof source.proxyPassword === "string" ? source.proxyPassword : "",
    tunnelEnabled: normalizeBoolean(source.tunnelEnabled, false),
    tunnelHost: typeof source.tunnelHost === "string" ? normalizeHost(source.tunnelHost) : "",
    tunnelPort: normalizeTunnelPort(source.tunnelPort),
    rdpResolution:
      typeof source.rdpResolution === "string"
        ? normalizeText(source.rdpResolution) || "1920x1080"
        : "1920x1080",
    rdpFullscreen: normalizeBoolean(source.rdpFullscreen, false),
    rdpMapClipboard: normalizeBoolean(source.rdpMapClipboard, true),
    rdpLocalDrives: normalizeBoolean(source.rdpLocalDrives, false),
    rdpSmartAcceleration: normalizeBoolean(source.rdpSmartAcceleration, true),
    sshAgentForward: normalizeBoolean(source.sshAgentForward, false),
    sshCompression: normalizeBoolean(source.sshCompression, false),
    sshStrictHostKey: normalizeBoolean(source.sshStrictHostKey, false),
    sshX11Forward: normalizeBoolean(source.sshX11Forward, false),
    sshKeepaliveSeconds: Math.max(
      0,
      Math.min(3600, Math.round(Number(source.sshKeepaliveSeconds) || 30)),
    ),
    moshSshPort: normalizeMoshSshPort(source.moshSshPort),
    moshPredictMode:
      source.moshPredictMode === "always" || source.moshPredictMode === "never"
        ? source.moshPredictMode
        : "adaptive",
    moshServerCommand:
      typeof source.moshServerCommand === "string" ? source.moshServerCommand : "",
    moshUdpPortRange:
      typeof source.moshUdpPortRange === "string" ? source.moshUdpPortRange.trim() : "",
    serialDataBits:
      source.serialDataBits === 5 ||
      source.serialDataBits === 6 ||
      source.serialDataBits === 7
        ? source.serialDataBits
        : 8,
    serialStopBits:
      source.serialStopBits === "1.5" || source.serialStopBits === "2"
        ? source.serialStopBits
        : "1",
    serialParity:
      source.serialParity === "odd" ||
      source.serialParity === "even" ||
      source.serialParity === "mark" ||
      source.serialParity === "space"
        ? source.serialParity
        : "none",
    serialFlowControl:
      source.serialFlowControl === "xon-xoff" ||
      source.serialFlowControl === "rts-cts" ||
      source.serialFlowControl === "dsr-dtr"
        ? source.serialFlowControl
        : "none",
    serialLocalEcho: normalizeBoolean(source.serialLocalEcho, false),
    serialRtsOnConnect: normalizeBoolean(source.serialRtsOnConnect, true),
    serialDtrOnConnect: normalizeBoolean(source.serialDtrOnConnect, true),
    rdpDomain: typeof source.rdpDomain === "string" ? source.rdpDomain.trim() : "",
    rdpColorDepth:
      source.rdpColorDepth === "16" || source.rdpColorDepth === "24"
        ? source.rdpColorDepth
        : "32",
    rdpAudioMode:
      source.rdpAudioMode === "local" || source.rdpAudioMode === "mute"
        ? source.rdpAudioMode
        : "redirect",
    rdpAdminMode: normalizeBoolean(source.rdpAdminMode, false),
    vncLabels: parseVncLabels(source.vncLabels),
    vncAuthMode:
      source.vncAuthMode === "none" ||
      source.vncAuthMode === "vncPassword" ||
      source.vncAuthMode === "userPass" ||
      source.vncAuthMode === "realvncRa2" ||
      source.vncAuthMode === "realvncRa2ne" ||
      source.vncAuthMode === "ultraMsLogonII" ||
      source.vncAuthMode === "appleArd"
        ? source.vncAuthMode
        : "auto",
    vncSecurityPolicy:
      source.vncSecurityPolicy === "preferEncrypted" ||
      source.vncSecurityPolicy === "requireEncrypted" ||
      source.vncSecurityPolicy === "requireX509" ||
      source.vncSecurityPolicy === "preferUnencrypted"
        ? source.vncSecurityPolicy
        : "serverChoice",
    vncLaunchWindowMode:
      source.vncLaunchWindowMode === "maximized"
        ? source.vncLaunchWindowMode
        : "normal",
    vncScalingMode:
      source.vncScalingMode === "fill" ||
      source.vncScalingMode === "actual" ||
      source.vncScalingMode === "custom"
        ? source.vncScalingMode
        : "fit",
    vncScalePercent: Math.max(
      25,
      Math.min(300, Math.round(Number(source.vncScalePercent) || 125)),
    ),
    vncPreserveAspectRatio: normalizeBoolean(source.vncPreserveAspectRatio, true),
    vncKeyPassthrough: normalizeBoolean(source.vncKeyPassthrough, true),
    vncCursorMode:
      source.vncCursorMode === "local" || source.vncCursorMode === "dot"
        ? source.vncCursorMode
        : "remote",
    vncSessionPreset:
      source.vncSessionPreset === "lan1080p60" ||
      source.vncSessionPreset === "qhd60" ||
      source.vncSessionPreset === "custom"
        ? source.vncSessionPreset
        : "wanBalanced",
    vncTargetFps: Math.max(
      1,
      Math.min(60, Math.round(Number(source.vncTargetFps) || 30)),
    ),
    vncBandwidthMode:
      source.vncBandwidthMode === "manual" || source.vncBandwidthMode === "unlimited"
        ? source.vncBandwidthMode
        : "auto",
    vncBandwidthLimitKib: Math.max(
      0,
      Math.round(Number(source.vncBandwidthLimitKib) || 0),
    ),
    vncPreferredEncoding:
      source.vncPreferredEncoding === "tight" ||
      source.vncPreferredEncoding === "zrle" ||
      source.vncPreferredEncoding === "hextile" ||
      source.vncPreferredEncoding === "raw"
        ? source.vncPreferredEncoding
        : "auto",
    vncColorLevel:
      source.vncColorLevel === "high" ||
      source.vncColorLevel === "medium" ||
      source.vncColorLevel === "low"
        ? source.vncColorLevel
        : "full",
    vncCompressionLevel: Math.max(
      0,
      Math.min(9, Math.round(Number(source.vncCompressionLevel) || 6)),
    ),
    vncQualityLevel: Math.max(
      0,
      Math.min(9, Math.round(Number(source.vncQualityLevel) || 6)),
    ),
    vncViewOnly: normalizeBoolean(source.vncViewOnly, false),
    vncSharedSession: normalizeBoolean(source.vncSharedSession, true),
    vncMapClipboard: normalizeBoolean(source.vncMapClipboard, true),
    vncTlsServerName:
      typeof source.vncTlsServerName === "string" ? source.vncTlsServerName.trim() : "",
  };
}

function hasAncestorCycle(
  id: string,
  parentId: string | null,
  map: Map<string, ConnectionNode>,
): boolean {
  let cursor = parentId;
  const visited = new Set<string>([id]);
  while (cursor) {
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    const parent = map.get(cursor);
    if (!parent) return false;
    cursor = parent.parentId;
  }
  return false;
}

function normalizeImportedNodes(nodes: ConnectionNode[]): ConnectionNode[] {
  const deduped: ConnectionNode[] = [];
  const idSet = new Set<string>();
  for (const node of nodes) {
    if (idSet.has(node.id)) continue;
    deduped.push(node);
    idSet.add(node.id);
  }

  const nodeMap = new Map(deduped.map((node) => [node.id, node]));
  return deduped.map((node) => {
    const parent = node.parentId ? nodeMap.get(node.parentId) : undefined;
    if (!parent || !isFolderNode(parent) || hasAncestorCycle(node.id, node.parentId, nodeMap)) {
      return { ...node, parentId: null };
    }
    return node;
  });
}

export function deserializeConnectionNodes(input: unknown): ConnectionNode[] {
  if (!input || typeof input !== "object") return [];
  const source = input as { nodes?: unknown };
  const rawNodes = Array.isArray(source.nodes)
    ? source.nodes
    : Array.isArray(input)
      ? input
      : [];
  if (!Array.isArray(rawNodes)) return [];

  const parsedNodes = rawNodes
    .map(parseNode)
    .filter((node): node is ConnectionNode => node !== null);
  if (parsedNodes.length === 0) return [];
  return normalizeImportedNodes(parsedNodes);
}

export function serializeConnectionNodes(
  nodes: ConnectionNode[],
): ConnectionTreeExportPayload {
  return {
    version: 1,
    exportedAt: Date.now(),
    nodes,
  };
}
