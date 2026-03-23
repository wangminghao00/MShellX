import type { ScriptRecord } from "@models/scripts/script-model";
import { ensureApiArray, ensureApiSuccess, ensureApiValue, tauriInvoke } from "@services/client/tauri-client";

export const SCRIPTS_CHANGED_EVENT = "mshellx:scripts-changed";

function cloneRecord(record: ScriptRecord): ScriptRecord {
  return {
    ...record,
    commands: [...record.commands],
  };
}

function emitScriptsChanged() {
  if (typeof window === "undefined") {
    return;
  }
  window.dispatchEvent(new CustomEvent(SCRIPTS_CHANGED_EVENT));
}

export async function listScripts() {
  return ensureApiArray(await tauriInvoke<ScriptRecord[]>("scripts_list")).map(cloneRecord);
}

export async function getScript(id: string) {
  const response = await tauriInvoke<ScriptRecord | null>("scripts_get", { id });
  const record = ensureApiSuccess(response);
  return record ? cloneRecord(record) : null;
}

export async function createScript(record: ScriptRecord) {
  const created = ensureApiValue(await tauriInvoke<ScriptRecord>("scripts_upsert", { record }));
  emitScriptsChanged();
  return cloneRecord(created);
}

export async function updateScript(id: string, patch: Partial<ScriptRecord>) {
  const current = await getScript(id);
  if (!current) {
    throw new Error(`Script not found: ${id}`);
  }
  const updated: ScriptRecord = {
    ...current,
    ...patch,
    id,
    commands: patch.commands ? [...patch.commands] : [...current.commands],
  };
  const next = ensureApiValue(await tauriInvoke<ScriptRecord>("scripts_upsert", { record: updated }));
  emitScriptsChanged();
  return cloneRecord(next);
}

export async function deleteScript(id: string) {
  await tauriInvoke("scripts_delete", { id });
  emitScriptsChanged();
}

export async function replaceScripts(records: ScriptRecord[]) {
  const next = ensureApiArray(
    await tauriInvoke<ScriptRecord[]>("scripts_replace", {
      request: {
        records: records.map(cloneRecord),
      },
    }),
  );
  emitScriptsChanged();
  return next.map(cloneRecord);
}
