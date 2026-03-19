export type ScriptType = "shell" | "workflow";

export type ScriptRecord = {
  id: string;
  name: string;
  type: ScriptType;
  commands: string[];
  createdAt: number;
  updatedAt: number;
};

export type ScriptSeed = {
  name: string;
  type: ScriptType;
  commands: string[];
};

export function normalizeCommands(commands: string[]): string[] {
  return commands.map((item) => item.trim()).filter((item) => item.length > 0);
}

export function parseShCommands(rawContent: string): string[] {
  const lines = rawContent.split(/\r?\n/);
  const commands: string[] = [];
  let buffer = "";

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    buffer = buffer ? `${buffer} ${line}` : line;
    if (buffer.endsWith("\\")) {
      buffer = buffer.slice(0, -1).trim();
      continue;
    }

    commands.push(buffer);
    buffer = "";
  }

  if (buffer) commands.push(buffer);
  return normalizeCommands(commands);
}

function isScriptType(value: unknown): value is ScriptType {
  return value === "shell" || value === "workflow";
}

export function isScriptRecord(value: unknown): value is ScriptRecord {
  if (!value || typeof value !== "object") return false;
  const obj = value as Partial<ScriptRecord>;
  return (
    typeof obj.id === "string" &&
    typeof obj.name === "string" &&
    isScriptType(obj.type) &&
    Array.isArray(obj.commands) &&
    obj.commands.every((item) => typeof item === "string") &&
    typeof obj.createdAt === "number" &&
    Number.isFinite(obj.createdAt) &&
    typeof obj.updatedAt === "number" &&
    Number.isFinite(obj.updatedAt)
  );
}

export function sortScripts(items: ScriptRecord[]): ScriptRecord[] {
  return [...items].sort((a, b) => b.updatedAt - a.updatedAt);
}
