import type {
  ConnectionConfigDraft,
  ConnectionNode,
  ConnectionTreeRow,
} from "@models/connections/connection-types";
import { normalizeVncConfig } from "@models/connections/vnc-params";
import {
  isConfigNode,
  isFolderNode,
} from "@models/connections/connection-tree-shared";

export {
  defaultPortByProtocol,
  isConfigNode,
  isFolderNode,
} from "@models/connections/connection-tree-shared";
export { deserializeConnectionNodes } from "@models/connections/connection-tree-codec";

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
    retryMaxAttempts: node.retryMaxAttempts,
    retryBackoffBaseMs: node.retryBackoffBaseMs,
    retryBackoffMaxMs: node.retryBackoffMaxMs,
    retryJitterRatio: node.retryJitterRatio,
    routeProbeTimeoutMs: node.routeProbeTimeoutMs,
    routeHealthWindowMs: node.routeHealthWindowMs,
    tunnelEnabled: node.tunnelEnabled,
    tunnelHost: node.tunnelHost,
    tunnelPort: node.tunnelPort,
    sshAgentForward: node.sshAgentForward,
    sshCompression: node.sshCompression,
    sshStrictHostKey: node.sshStrictHostKey,
    sshX11Forward: node.sshX11Forward,
    sshKeepaliveSeconds: node.sshKeepaliveSeconds,
    moshSshPort: node.moshSshPort,
    moshPredictMode: node.moshPredictMode,
    moshServerCommand: node.moshServerCommand,
    moshUdpPortRange: node.moshUdpPortRange,
    legacyLoginMode: node.legacyLoginMode,
    serialDataBits: node.serialDataBits,
    serialStopBits: node.serialStopBits,
    serialParity: node.serialParity,
    serialFlowControl: node.serialFlowControl,
    serialLocalEcho: node.serialLocalEcho,
    serialRtsOnConnect: node.serialRtsOnConnect,
    serialDtrOnConnect: node.serialDtrOnConnect,
    rdp: {
      securityMode: "autoSecure",
      legacyRdpSecurityEnabled: false,
      tlsValidation: node.sshStrictHostKey
        ? "systemOrTrustStore"
        : "insecureNoValidation",
      resolution: node.rdpResolution,
      fullscreen: node.rdpFullscreen,
      dynamicResize: true,
      mapClipboard: node.rdpMapClipboard,
      localDrives: node.rdpLocalDrives,
      printerRedirect: false,
      smartAcceleration: node.rdpSmartAcceleration,
      targetFps: 30,
      domain: node.rdpDomain,
      backupTargets: "",
      colorDepth: node.rdpColorDepth,
      audioMode: node.rdpAudioMode,
      adminMode: node.rdpAdminMode,
      autoReconnect: true,
      connectTimeoutMs: 8000,
      healthCheckMs: 5000,
    },
    vnc: normalizeVncConfig(node.vnc),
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
