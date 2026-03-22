import {
  sortScripts,
  type ScriptRecord,
} from "@models/scripts/script-model";
import {
  ensureApiArray,
  ensureApiSuccess,
  ensureApiValue,
  tauriInvoke,
} from "@services/client/tauri-client";

export const SCRIPTS_CHANGED_EVENT = "mshellx:scripts-changed";

function cloneRecord(record: ScriptRecord): ScriptRecord {
  return {
    ...record,
    commands: [...record.commands],
  };
}

function emitScriptsChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SCRIPTS_CHANGED_EVENT));
  }
}

export async function listScripts() {
  return sortScripts(
    ensureApiArray(await tauriInvoke<ScriptRecord[]>("scripts_list")).map(cloneRecord),
  );
}

export async function getScript(id: string) {
  const records = await listScripts();
  return records.find((record) => record.id === id) ?? null;
}

export async function createScript(record: ScriptRecord) {
  const created = ensureApiValue(
    await tauriInvoke<ScriptRecord>("scripts_create", { request: cloneRecord(record) }),
  );
  emitScriptsChanged();
  return cloneRecord(created);
}

export async function updateScript(id: string, patch: Partial<ScriptRecord>) {
  const updated = ensureApiValue(
    await tauriInvoke<ScriptRecord>("scripts_update", {
      id,
      request: {
        ...patch,
        commands: patch.commands ? [...patch.commands] : undefined,
      },
    }),
  );
  emitScriptsChanged();
  return cloneRecord(updated);
}

export async function deleteScript(id: string) {
  ensureApiSuccess(await tauriInvoke("scripts_delete", { id }));
  emitScriptsChanged();
}

export async function replaceScripts(records: ScriptRecord[]) {
  const next = ensureApiArray(
    await tauriInvoke<ScriptRecord[]>("scripts_replace_all", {
      request: {
        records: records.map(cloneRecord),
      },
    }),
  );
  emitScriptsChanged();
  return sortScripts(next.map(cloneRecord));
}

