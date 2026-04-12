import {
  parseShCommands,
  type ScriptRecord,
} from "@models/scripts/script-model";

export type ScriptNodeType = "folder" | "script";

export type WorkspaceScriptNode = {
  id: string;
  name: string;
  type: ScriptNodeType;
  parentId: string | null;
  content: string;
  createdAt: number;
  updatedAt: number;
};

export type WorkspaceScriptSeedLabels = {
  samplesFolder: string;
  healthCheckSample: string;
};

export function isWorkspaceScriptNode(value: unknown): value is WorkspaceScriptNode {
  if (!value || typeof value !== "object") return false;
  const node = value as Partial<WorkspaceScriptNode>;
  return (
    typeof node.id === "string" &&
    typeof node.name === "string" &&
    (node.type === "folder" || node.type === "script") &&
    (typeof node.parentId === "string" || node.parentId === null) &&
    typeof node.content === "string" &&
    typeof node.createdAt === "number" &&
    Number.isFinite(node.createdAt) &&
    typeof node.updatedAt === "number" &&
    Number.isFinite(node.updatedAt)
  );
}

export function defaultWorkspaceScriptNodes(
  labels: WorkspaceScriptSeedLabels,
): WorkspaceScriptNode[] {
  const now = Date.now();
  const folderId = "script-folder-samples";
  return [
    {
      id: folderId,
      name: labels.samplesFolder,
      type: "folder",
      parentId: null,
      content: "",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "script-sample-healthcheck",
      name: labels.healthCheckSample,
      type: "script",
      parentId: folderId,
      content: "uname -a\nuptime\nfree -h\ndf -h",
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function toSharedScriptRecords(nodes: WorkspaceScriptNode[]): ScriptRecord[] {
  return nodes
    .filter((node) => node.type === "script")
    .map((node) => ({
      id: node.id,
      name: node.name,
      type: "shell" as const,
      commands: parseShCommands(node.content),
      createdAt: node.createdAt,
      updatedAt: node.updatedAt,
    }));
}

function fromSharedScriptRecords(records: ScriptRecord[]): WorkspaceScriptNode[] {
  return records.map((record) => ({
    id: record.id,
    name: record.name,
    type: "script" as const,
    parentId: null,
    content: record.commands.join("\n"),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }));
}

export function buildWorkspaceNodes(
  storedNodes: WorkspaceScriptNode[],
  sharedScripts: ScriptRecord[],
  labels: WorkspaceScriptSeedLabels,
): WorkspaceScriptNode[] {
  const folderNodes = storedNodes.filter((node) => node.type === "folder");
  const storedScriptMap = new Map(
    storedNodes
      .filter(
        (node): node is WorkspaceScriptNode & { type: "script" } =>
          node.type === "script",
      )
      .map((node) => [node.id, node]),
  );
  const sharedNodes = fromSharedScriptRecords(sharedScripts).map((node) => ({
    ...node,
    parentId: storedScriptMap.get(node.id)?.parentId ?? null,
  }));

  if (folderNodes.length === 0 && sharedNodes.length === 0) {
    return defaultWorkspaceScriptNodes(labels);
  }

  return [...folderNodes, ...sharedNodes];
}

export function serializeSharedScripts(nodes: WorkspaceScriptNode[]) {
  return JSON.stringify(
    toSharedScriptRecords(nodes)
      .sort((left, right) => left.id.localeCompare(right.id))
      .map((item) => ({
        ...item,
        commands: [...item.commands],
      })),
  );
}
