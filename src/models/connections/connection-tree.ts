import type {
  ConnectionConfigDraft,
  ConnectionNode,
  ConnectionTreeRow,
} from "@models/connections/connection-types";
import {
  generateNodeId,
  isConfigNode,
  isFolderNode,
  normalizeHost,
  normalizeMoshSshPort,
  normalizeName,
  normalizePort,
  normalizeProxyPort,
  normalizeProxyType,
  normalizeRemark,
  normalizeText,
  normalizeTunnelPort,
} from "@models/connections/connection-tree-shared";

export {
  CONNECTIONS_STORAGE_KEY,
  defaultPortByProtocol,
  generateNodeId,
  isConfigNode,
  isFolderNode,
} from "@models/connections/connection-tree-shared";
export {
  deserializeConnectionNodes,
  serializeConnectionNodes,
} from "@models/connections/connection-tree-codec";
export { createSeedNodes } from "@models/connections/connection-tree-seeds";

export function createFolderNode(
  name: string,
  parentId: string | null,
) {
  const now = Date.now();
  return {
    id: generateNodeId("folder"),
    kind: "folder" as const,
    parentId,
    name: normalizeName(name),
    createdAt: now,
    updatedAt: now,
  };
}

export function createConfigNode(
  draft: ConnectionConfigDraft,
  parentId: string | null,
) {
  const now = Date.now();
  return {
    id: generateNodeId("conn"),
    kind: "config" as const,
    parentId,
    name: normalizeName(draft.name),
    protocol: draft.protocol,
    host: normalizeHost(draft.host),
    port: normalizePort(draft.port, draft.protocol),
    remark: normalizeRemark(draft.remark),
    sshAuthMode: draft.sshAuthMode,
    username: draft.username.trim(),
    password: draft.password,
    privateKey: draft.privateKey,
    privateKeyPassphrase: draft.privateKeyPassphrase,
    terminalEncoding: normalizeText(draft.terminalEncoding) || "utf-8",
    terminalType: normalizeText(draft.terminalType) || "xterm-256color",
    startupCommand:
      typeof draft.startupCommand === "string"
        ? draft.startupCommand.trim()
        : "",
    proxyType: normalizeProxyType(draft.proxyType),
    proxyHost: normalizeHost(draft.proxyHost),
    proxyPort: normalizeProxyPort(draft.proxyPort),
    proxyUsername: draft.proxyUsername.trim(),
    proxyPassword: draft.proxyPassword,
    tunnelEnabled: Boolean(draft.tunnelEnabled),
    tunnelHost: normalizeHost(draft.tunnelHost),
    tunnelPort: normalizeTunnelPort(draft.tunnelPort),
    rdpResolution: normalizeText(draft.rdpResolution) || "1920x1080",
    rdpFullscreen: Boolean(draft.rdpFullscreen),
    rdpMapClipboard: Boolean(draft.rdpMapClipboard),
    rdpLocalDrives: Boolean(draft.rdpLocalDrives),
    rdpSmartAcceleration: Boolean(draft.rdpSmartAcceleration),
    sshAgentForward: Boolean(draft.sshAgentForward),
    sshCompression: Boolean(draft.sshCompression),
    sshStrictHostKey: Boolean(draft.sshStrictHostKey),
    sshX11Forward: Boolean(draft.sshX11Forward),
    sshKeepaliveSeconds: Math.max(
      0,
      Math.min(3600, Math.round(Number(draft.sshKeepaliveSeconds) || 30)),
    ),
    moshSshPort: normalizeMoshSshPort(draft.moshSshPort),
    moshPredictMode: draft.moshPredictMode,
    moshServerCommand: draft.moshServerCommand,
    moshUdpPortRange: draft.moshUdpPortRange,
    serialDataBits: draft.serialDataBits,
    serialStopBits: draft.serialStopBits,
    serialParity: draft.serialParity,
    serialFlowControl: draft.serialFlowControl,
    serialLocalEcho: Boolean(draft.serialLocalEcho),
    serialRtsOnConnect: Boolean(draft.serialRtsOnConnect),
    serialDtrOnConnect: Boolean(draft.serialDtrOnConnect),
    rdpDomain: typeof draft.rdpDomain === "string" ? draft.rdpDomain.trim() : "",
    rdpColorDepth: draft.rdpColorDepth,
    rdpAudioMode: draft.rdpAudioMode,
    rdpAdminMode: Boolean(draft.rdpAdminMode),
    vncLabels: Array.isArray(draft.vncLabels)
      ? draft.vncLabels
          .map((label) => normalizeText(label))
          .filter((label) => label.length > 0)
      : [],
    vncAuthMode: draft.vncAuthMode,
    vncSecurityPolicy: draft.vncSecurityPolicy,
    vncLaunchWindowMode: draft.vncLaunchWindowMode,
    vncScalingMode: draft.vncScalingMode,
    vncScalePercent: Math.max(
      25,
      Math.min(300, Math.round(Number(draft.vncScalePercent) || 125)),
    ),
    vncPreserveAspectRatio: Boolean(draft.vncPreserveAspectRatio),
    vncKeyPassthrough: Boolean(draft.vncKeyPassthrough),
    vncCursorMode: draft.vncCursorMode,
    vncSessionPreset: draft.vncSessionPreset,
    vncTargetFps: Math.max(
      1,
      Math.min(60, Math.round(Number(draft.vncTargetFps) || 30)),
    ),
    vncBandwidthMode: draft.vncBandwidthMode,
    vncBandwidthLimitKib: Math.max(
      0,
      Math.round(Number(draft.vncBandwidthLimitKib) || 0),
    ),
    vncPreferredEncoding: draft.vncPreferredEncoding,
    vncColorLevel: draft.vncColorLevel,
    vncCompressionLevel: Math.max(
      0,
      Math.min(9, Math.round(Number(draft.vncCompressionLevel) || 6)),
    ),
    vncQualityLevel: Math.max(
      0,
      Math.min(9, Math.round(Number(draft.vncQualityLevel) || 6)),
    ),
    vncViewOnly: Boolean(draft.vncViewOnly),
    vncSharedSession: Boolean(draft.vncSharedSession),
    vncMapClipboard: Boolean(draft.vncMapClipboard),
    vncTlsServerName: normalizeText(draft.vncTlsServerName),
    createdAt: now,
    updatedAt: now,
  };
}

export function configDraftFromNode(node: Extract<ConnectionNode, { kind: "config" }>): ConnectionConfigDraft {
  return {
    name: node.name,
    protocol: node.protocol,
    host: node.host,
    port: node.port,
    remark: node.remark,
    sshAuthMode: node.sshAuthMode,
    username: node.username,
    password: node.password,
    privateKey: node.privateKey,
    privateKeyPassphrase: node.privateKeyPassphrase,
    terminalEncoding: node.terminalEncoding,
    terminalType: node.terminalType,
    startupCommand: node.startupCommand,
    proxyType: node.proxyType,
    proxyHost: node.proxyHost,
    proxyPort: node.proxyPort,
    proxyUsername: node.proxyUsername,
    proxyPassword: node.proxyPassword,
    tunnelEnabled: node.tunnelEnabled,
    tunnelHost: node.tunnelHost,
    tunnelPort: node.tunnelPort,
    rdpResolution: node.rdpResolution,
    rdpFullscreen: node.rdpFullscreen,
    rdpMapClipboard: node.rdpMapClipboard,
    rdpLocalDrives: node.rdpLocalDrives,
    rdpSmartAcceleration: node.rdpSmartAcceleration,
    sshAgentForward: node.sshAgentForward,
    sshCompression: node.sshCompression,
    sshStrictHostKey: node.sshStrictHostKey,
    sshX11Forward: node.sshX11Forward,
    sshKeepaliveSeconds: node.sshKeepaliveSeconds,
    moshSshPort: node.moshSshPort,
    moshPredictMode: node.moshPredictMode,
    moshServerCommand: node.moshServerCommand,
    moshUdpPortRange: node.moshUdpPortRange,
    serialDataBits: node.serialDataBits,
    serialStopBits: node.serialStopBits,
    serialParity: node.serialParity,
    serialFlowControl: node.serialFlowControl,
    serialLocalEcho: node.serialLocalEcho,
    serialRtsOnConnect: node.serialRtsOnConnect,
    serialDtrOnConnect: node.serialDtrOnConnect,
    rdpDomain: node.rdpDomain,
    rdpColorDepth: node.rdpColorDepth,
    rdpAudioMode: node.rdpAudioMode,
    rdpAdminMode: node.rdpAdminMode,
    vncLabels: node.vncLabels,
    vncAuthMode: node.vncAuthMode,
    vncSecurityPolicy: node.vncSecurityPolicy,
    vncLaunchWindowMode: node.vncLaunchWindowMode,
    vncScalingMode: node.vncScalingMode,
    vncScalePercent: node.vncScalePercent,
    vncPreserveAspectRatio: node.vncPreserveAspectRatio,
    vncKeyPassthrough: node.vncKeyPassthrough,
    vncCursorMode: node.vncCursorMode,
    vncSessionPreset: node.vncSessionPreset,
    vncTargetFps: node.vncTargetFps,
    vncBandwidthMode: node.vncBandwidthMode,
    vncBandwidthLimitKib: node.vncBandwidthLimitKib,
    vncPreferredEncoding: node.vncPreferredEncoding,
    vncColorLevel: node.vncColorLevel,
    vncCompressionLevel: node.vncCompressionLevel,
    vncQualityLevel: node.vncQualityLevel,
    vncViewOnly: node.vncViewOnly,
    vncSharedSession: node.vncSharedSession,
    vncMapClipboard: node.vncMapClipboard,
    vncTlsServerName: node.vncTlsServerName,
  };
}

function compareNodes(a: ConnectionNode, b: ConnectionNode): number {
  if (a.kind !== b.kind) {
    return a.kind === "folder" ? -1 : 1;
  }
  return a.name.localeCompare(b.name);
}

export function buildChildrenMap(
  nodes: ConnectionNode[],
): Map<string | null, ConnectionNode[]> {
  const map = new Map<string | null, ConnectionNode[]>();
  for (const node of nodes) {
    const bucket = map.get(node.parentId) ?? [];
    bucket.push(node);
    map.set(node.parentId, bucket);
  }
  for (const [parent, bucket] of map.entries()) {
    map.set(parent, [...bucket].sort(compareNodes));
  }
  return map;
}

function includesQuery(node: ConnectionNode, query: string): boolean {
  const lowerName = node.name.toLowerCase();
  if (lowerName.includes(query)) return true;
  if (!isConfigNode(node)) return false;
  return (
    node.host.toLowerCase().includes(query) ||
    node.protocol.toLowerCase().includes(query) ||
    node.username.toLowerCase().includes(query)
  );
}

function collectVisibleSet(nodes: ConnectionNode[], query: string): Set<string> {
  const visible = new Set<string>();
  const nodeMap = new Map(nodes.map((node) => [node.id, node]));

  for (const node of nodes) {
    if (!includesQuery(node, query)) continue;
    let cursor: ConnectionNode | undefined = node;
    while (cursor) {
      visible.add(cursor.id);
      cursor = cursor.parentId ? nodeMap.get(cursor.parentId) : undefined;
    }
  }

  return visible;
}

export function buildVisibleTreeRows(
  nodes: ConnectionNode[],
  expandedIds: Set<string>,
  query: string,
): ConnectionTreeRow[] {
  const rows: ConnectionTreeRow[] = [];
  const childrenMap = buildChildrenMap(nodes);
  const normalizedQuery = query.trim().toLowerCase();
  const hasQuery = normalizedQuery.length > 0;
  const visibleSet = hasQuery ? collectVisibleSet(nodes, normalizedQuery) : null;

  const walk = (parentId: string | null, depth: number) => {
    const children = childrenMap.get(parentId) ?? [];
    for (const node of children) {
      if (visibleSet && !visibleSet.has(node.id)) continue;
      const descendants = childrenMap.get(node.id) ?? [];
      const hasChildren = descendants.length > 0;
      const expanded = hasQuery ? true : expandedIds.has(node.id);
      rows.push({ node, depth, hasChildren, expanded });
      if (isFolderNode(node) && hasChildren && expanded) {
        walk(node.id, depth + 1);
      }
    }
  };

  walk(null, 0);
  return rows;
}

export function collectNodeIdsForDelete(
  nodes: ConnectionNode[],
  rootIds: string[],
): Set<string> {
  const childrenMap = buildChildrenMap(nodes);
  const deleting = new Set<string>();
  const stack = [...rootIds];
  while (stack.length > 0) {
    const currentId = stack.pop() as string;
    if (deleting.has(currentId)) continue;
    deleting.add(currentId);
    const children = childrenMap.get(currentId) ?? [];
    for (const child of children) {
      stack.push(child.id);
    }
  }
  return deleting;
}

export function resolveFolderTargetId(
  nodes: ConnectionNode[],
  fromNodeId: string | null,
): string | null {
  if (!fromNodeId) return null;
  const nodeMap = new Map(nodes.map((item) => [item.id, item]));
  const source = nodeMap.get(fromNodeId);
  if (!source) return null;
  if (isFolderNode(source)) return source.id;
  const parent = source.parentId ? nodeMap.get(source.parentId) : undefined;
  return isFolderNode(parent) ? parent.id : null;
}
